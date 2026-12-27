"use client"
import { PhotoPicker } from "./photo"
import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type Ref } from "react"
import { ChevronUp, PenLine, Search } from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import { submitWithShortcut } from "./forum-keyboard"
import { z } from "zod"
import { comparisonStarter } from "@sinan/shared/src/company-comparison"
import { useGuestDraft } from "./guest-draft"
import { useForumCompanies, type ForumCompany } from "./use-forum-companies"
import { WebButton } from "@/components/ui/web-button"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/lib/auth-context"
import { forumCategories, forumCategorySchema, forumPostInput, forumReceipt } from "@/lib/forum"
import { topicTitle } from "@/lib/cbti-topics"
import { threadHref } from "./forum-path"
import { forumFetch, forumBody } from "./forum-client"

const draftSchema = z.object({ title: z.string().max(100), content: z.string().max(3000),
  companyId: z.union([z.uuid(), z.literal("")]), category: forumCategorySchema })
export type DiscussionStarter = Pick<z.infer<typeof draftSchema>, "companyId" | "category" | "title">
export type ComposerHandle = { open: (starter?: DiscussionStarter) => void }
type Props = { composerRef: Ref<ComposerHandle>; inline: boolean; companyId: string; selected?: ForumCompany; returnTo: string }

// Focus synchronously for mobile keyboards, then scroll after <details> and
// any template fields have settled. Never pull focus back from a newer action.
function focusAndReveal(target?: HTMLElement | null, editor?: HTMLDetailsElement | null) {
  if (!target) return
  target.focus({ preventScroll: true })
  requestAnimationFrame(() => {
    if (document.activeElement !== target) return
    if (editor?.open) editor.scrollIntoView({ block: "start", behavior: "instant" })
    const viewport = window.visualViewport
    const offset = viewport?.offsetTop ?? 0
    const header = document.querySelector(".web-nav,.forum-header")?.getBoundingClientRect().bottom ?? 0
    const tabs = document.querySelector('nav[data-water="tabs"]')?.getBoundingClientRect().top || window.innerHeight
    const top = Math.max(header, offset) + 8
    const bottom = Math.min(tabs, offset + (viewport?.height ?? window.innerHeight)) - 8
    const box = target.getBoundingClientRect()
    const shift = box.top < top ? box.top - top : Math.max(0, box.bottom - bottom)
    if (shift) window.scrollBy({ top: shift, behavior: "instant" })
  })
}

export function PostComposer(props: Props) {
  const { user, loading } = useAuth()
  if (loading) return props.inline && <div className="h-16 border-b border-border" aria-busy="true" />
  return <BoardDrafts key={user?.id || "guest"} {...props} owner={user?.id} />
}

// Keep each board's unfinished post (including photos) in this tab's memory.
// Leaving the hub or changing accounts discards the entire buffer.
type BoardDraft = z.infer<typeof draftSchema> & { photo?: string; submission?: { signature: string; id: string } }
type BoardProps = Props & { owner?: string }

function BoardDrafts(props: BoardProps) {
  const [drafts, setDrafts] = useState(() => new Map<string, BoardDraft>())
  const { companyId } = props
  const remember = useCallback((draft?: BoardDraft) => {
    setDrafts(previous => {
      const next = new Map(previous)
      if (draft) next.set(companyId, draft)
      else next.delete(companyId)
      return next
    })
  }, [companyId])
  return <ComposerForm key={companyId} {...props} cached={drafts.get(companyId)} remember={remember} />
}

function ComposerForm({ composerRef, companyId: initialCompanyId, selected, returnTo, inline, owner, cached, remember }:
  BoardProps & { cached?: BoardDraft; remember: (draft?: BoardDraft) => void }) {
  const signedIn = !!owner
  // During a client transition window.location can still refer to the
  // company overview. Read the incoming URL from the App Router instead.
  const params = useSearchParams()
  const scope = "post:" + initialCompanyId
  const { draft: handoff, continueAfterLogin } = useGuestDraft(scope, draftSchema, owner)
  const [draft] = useState<BoardDraft | undefined>(() => handoff ?? cached)
  const requested = params.getAll("compose").length === 1 && params.get("compose") === "1"
  // Only one public template may seed an empty editor. A restored post owns
  // every field, including any title or body the author deliberately cleared.
  const [initial] = useState(() => {
    if (draft || !requested || params.has("draft")) return draft
    if (params.has("ask")) {
      if (initialCompanyId && params.getAll("ask").length === 1 && !params.has("cbtiTopic")) return comparisonStarter(params.get("ask"))
      return
    }
    const title = topicTitle(params)
    if (title) return { title, content: "", category: "question" as const }
  })
  const [open, setOpen] = useState(requested || !!handoff)
  const openedBy = useRef<HTMLElement | null>(null)
  const [term, setTerm] = useState("")
  const picker = useForumCompanies(term, open && !initialCompanyId)
  const router = useRouter(), busy = useRef(false)
  const [companyId, setCompanyId] = useState(initialCompanyId || draft?.companyId || "")
  const restored = useForumCompanies("", !!companyId && !initialCompanyId && !picker.data?.some(item => item.id === companyId), companyId)
  // Follow filters only until a draft, explicit topic or first edit owns the choice.
  const [selectedCategory, setSelectedCategory] = useState(initial?.category)
  const category = selectedCategory ?? forumCategorySchema.safeParse(params.get("category")).data ?? "question"
  const [title, setTitle] = useState(initial?.title ?? ""), [content, setContent] = useState(initial?.content ?? "")
  const [pending, setPending] = useState<DiscussionStarter>()
  const [folded, setFolded] = useState(false)
  const [photo, setPhoto] = useState(draft?.photo)
  const submission = useRef(draft?.submission)
  const edited = useRef(Boolean(draft))
  useEffect(() => {
    if (edited.current) remember({ companyId, category, title, content, photo, submission: submission.current })
  }, [companyId, category, title, content, photo, remember])
  const details = useRef<HTMLDetailsElement>(null)
  const body = useRef<HTMLTextAreaElement>(null)
  const heading = useRef<HTMLInputElement>(null)
  const companySelect = useRef<HTMLSelectElement>(null)
  const choices = selected ? [selected] : picker.data ?? []
  const current = restored.data?.find(c => c.id === companyId)
  const chosen = choices.find(c => c.id === companyId) ?? current
  const [error, setError] = useState(""), [saving, setSaving] = useState(false)
  function focusEditor() {
    const field = title ? body : companyId ? heading : companySelect
    focusAndReveal(field.current, details.current)
  }
  const focusOnArrival = useEffectEvent(focusEditor)
  useEffect(() => {
    if ((!requested && !handoff) || !details.current) return
    details.current.open = true
    focusOnArrival()
  }, [requested, handoff])
  function applyStarter(starter: DiscussionStarter) {
    setError("")
    setPending(undefined)
    setTerm("")
    setCompanyId(initialCompanyId || starter.companyId)
    setSelectedCategory(starter.category)
    setTitle(starter.title)
    setPhoto(undefined)
    setContent("")
    setFolded(!!starter.companyId)
    edited.current = false
    remember()
    const target = starter.title ? body : starter.companyId ? heading : companySelect
    focusAndReveal(target.current, details.current)
  }

  useImperativeHandle(composerRef, () => ({
    open(starter) {
      if (!details.current || busy.current) return
      if (!details.current.open && document.activeElement instanceof HTMLElement) openedBy.current = document.activeElement
      details.current.open = true
      setOpen(true)
      if (!starter || (!starter.title && (inline || title || content || edited.current))) {
        focusEditor()
      } else if (edited.current && (photo || title || content || term || companyId !== initialCompanyId)) {
        // Never reassign someone's draft to another company implicitly.
        details.current.scrollIntoView({ block: "start", behavior: "instant" })
        setPending(starter)
      } else {
        applyStarter(starter)
      }
    },
  }))

  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy.current || pending) return
    if (!signedIn) {
      try { router.push(continueAfterLogin(returnTo, { companyId, category, title, content })) }
      catch { setError("无法暂存草稿，请复制内容后登录。") }
      return
    }
    const signature = JSON.stringify({ companyId, category, title, content, photo })
    if (submission.current?.signature !== signature) submission.current = { signature, id: crypto.randomUUID() }
    const parsed = forumPostInput.safeParse({ companyId, category, title, content, photo, requestId: submission.current.id })
    if (!parsed.success) { setError(parsed.error.issues[0].message); return }
    remember({ companyId, category, title, content, photo, submission: submission.current })
    busy.current = true; setSaving(true); setError("")
    try {
      const result = await forumFetch<{ post: unknown }>("/api/forum/posts" + (photo ? "?photo=1" : ""), forumBody("POST", parsed.data, owner))
      // The editor remounts on account or company changes. A late receipt
      // belongs only to the form that submitted it.
      if (!details.current) return
      const receipt = forumReceipt.safeParse(result.post)
      if (!receipt.success) throw new Error("未能确认发帖结果，请重试")
      remember()
      router.push(threadHref(receipt.data.id, returnTo))
    } catch (e) { setError(e instanceof Error ? e.message : "发帖失败，请重试") }
    finally { busy.current = false; setSaving(false) }
  }
  const field = "min-h-11 w-full min-w-0 rounded-xl border border-input bg-card px-3 text-base sm:text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
  const companyLabel = chosen?.shortName || chosen?.name || "正在确认公司…"
  return <div className="forum-editor">
    <details ref={details} id="forum-composer" open={open}
      onKeyDown={event => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing || pending) return
        event.currentTarget.open = false
        setOpen(false)
      }}
      onToggle={event => {
        const expanded = event.currentTarget.open
        setOpen(expanded)
        if (expanded && !open) focusEditor()
        if (!expanded) {
          setPending(undefined)
          const trigger = openedBy.current
          openedBy.current = null
          if (trigger?.isConnected) focusAndReveal(trigger)
          else if (inline) focusAndReveal(details.current?.querySelector("summary"))
        }
      }} className={inline ? "" : "hidden open:block"}>
      <summary className="forum-editor-trigger">
        <PenLine size={17} aria-hidden />
        <span className="min-w-0 flex-1 truncate">{open ? "发起讨论" : title || "发帖"}</span>
        {open && <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">收起编辑器<ChevronUp size={16} aria-hidden /></span>}
      </summary>
    {pending && <div role="alert" className="mx-4 mb-4 rounded-xl bg-muted p-4 text-sm">
      <p>你有未发出的内容。要丢弃草稿，换个话题吗？</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <WebButton type="button" autoFocus onClick={() => { setPending(undefined); focusEditor() }}>继续原草稿</WebButton>
        <WebButton type="button" variant="secondary" onClick={() => applyStarter(pending)}>丢弃并切换</WebButton>
      </div>
    </div>}
    <form onChange={() => {
      if (!edited.current) setSelectedCategory(previous => previous ?? category)
      edited.current = true
      setError("")
    }} onSubmit={submit} className="grid gap-3 px-4 pb-4 sm:px-5">
      {folded && <button type="button" onClick={() => setFolded(false)}
        className="flex min-h-11 items-center gap-2 rounded-xl bg-muted px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring">
        <span className="truncate font-medium">{companyLabel}</span>
        <span className="shrink-0 text-muted-foreground">· {forumCategories[category]}</span>
        <span className="ml-auto shrink-0 underline underline-offset-4">更改</span>
      </button>}
      <div hidden={folded} className="forum-editor-target">
        {!initialCompanyId && <label className="relative col-span-full flex items-center">
          <Search size={16} className="pointer-events-none absolute left-3 text-muted-foreground" aria-hidden />
          <input type="search" aria-label="按品牌、公司或证券代码查找" className={field + " pl-9"} placeholder="搜索公司、品牌或证券代码" maxLength={80}
            value={term} onChange={e => { setTerm(e.target.value); setCompanyId("") }} />
        </label>}
        {picker.isError && !initialCompanyId && <button type="button" className="col-span-full min-h-11 text-sm" onClick={() => void picker.refetch()}>公司加载失败，重试</button>}
        {initialCompanyId ? <div className="flex min-h-11 min-w-0 items-center gap-2 text-sm font-medium">
          <input type="hidden" aria-label="发帖公司" value={companyId} />
          <span className="truncate" title={chosen?.name}>{companyLabel}</span>
        </div> :
          <select ref={companySelect} className={field} aria-label="发帖公司" value={companyId} onChange={e => setCompanyId(e.target.value)} required>
            <option value="">{picker.waiting ? "查找中…" : term && !choices.length ? "没有匹配的公司" : "选择公司"}</option>
            {companyId && !choices.some(c => c.id === companyId) && <option value={companyId}>{current?.name || "正在确认公司…"}</option>}
            {choices.map(c => <option key={c.id} value={c.id}>{c.name}{c.city ? " · " + c.city : ""}</option>)}
          </select>}
        <select aria-label="话题" className={field} value={category} onChange={e => setSelectedCategory(e.target.value as keyof typeof forumCategories)}>
          {Object.entries(forumCategories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <input ref={heading} aria-label="标题" className="forum-editor-title" value={title} onChange={e => setTitle(e.target.value)}
        minLength={4} maxLength={100} required placeholder="标题，想聊点什么？" />
      <Textarea ref={body} aria-label="正文" value={content} onChange={e => setContent(e.target.value)}
        onKeyDown={submitWithShortcut} minLength={10} maxLength={3000} required
        className="max-h-[45dvh] min-h-28 resize-none border-none bg-transparent p-1 text-base leading-7 shadow-none dark:bg-transparent"
        placeholder="分享经历，或说说你正在面对的问题。" />
      {signedIn && process.env.NEXT_PUBLIC_NATIVE_PHOTOS !== "off" && <PhotoPicker value={photo} disabled={saving} change={value => { edited.current = true; setPhoto(value) }} />}
      <div className="text-xs leading-5 text-muted-foreground">
        <div className="flex items-start justify-between gap-2">
          <p>匿名发布，审核后公开。<br />请隐去姓名和联系方式。</p>
          <span className="shrink-0 tabular-nums">{content.length < 10 ? "至少 10 字" : content.length + "/3000"}</span>
        </div>
        {!signedIn && <p id="post-login-hint" className="mt-1">仅当前标签页暂存 15 分钟，刷新即清除。</p>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <WebButton type="submit" className="scroll-mb-20 rounded-full" aria-describedby={signedIn ? undefined : "post-login-hint"}
        formNoValidate={!signedIn} disabled={!!pending || saving || (signedIn && !!companyId && !chosen)}>
        {!signedIn ? "登录并保留草稿" : saving ? "正在提交…" : "提交帖子"}
      </WebButton>
    </form>
    </details>
  </div>
}
