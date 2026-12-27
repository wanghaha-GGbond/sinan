"use client"
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ZaichangIcon } from "@/components/ui/zaichang-icon"
import { z } from "zod"
import { clearGuestDraft, continueAfterLogin, restoreGuestDraft } from "./guest-draft"
import { useForumCompanies, type ForumCompany } from "./use-forum-companies"
import { WebButton } from "@/components/ui/web-button"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/lib/auth-context"
import { withNext } from "@/lib/navigation"
import { useUrlSearchParams } from "@/lib/use-url-search-params"
import { forumCategories, forumCategorySchema, forumPostInput } from "@/lib/forum"
import { topicTitle } from "@/lib/cbti-topics"
import { forumFetch, forumBody } from "./forum-client"

const draftSchema = z.object({ title: z.string().max(100), content: z.string().max(3000),
  companyId: z.union([z.uuid(), z.literal("")]), category: forumCategorySchema })
export type DiscussionStarter = Pick<z.infer<typeof draftSchema>, "companyId" | "category" | "title">
export type ComposerHandle = { open: (starter?: DiscussionStarter) => void }
type Props = { composerRef: Ref<ComposerHandle>; inline: boolean; compact: boolean; companyId: string; selected?: ForumCompany; returnTo: string }

export function PostComposer(props: Props) {
  const { user, loading } = useAuth()
  if (loading) return props.inline && <div className="h-16 border-b border-border" aria-busy="true" />
  return <BoardDrafts key={user?.id || "guest"} {...props} signedIn={!!user} />
}

// In memory only. Switching boards must not send an unfinished post to a
// different company. Unmounting the hub or changing account clears the buffer.
type Draft = z.infer<typeof draftSchema>
function BoardDrafts(props: Props & { signedIn: boolean }) {
  const [drafts, setDrafts] = useState<Map<string, Draft>>(() => new Map())
  const { companyId } = props
  const remember = useCallback((value?: Draft) => {
    setDrafts(previous => {
      const updated = new Map(previous)
      if (value) updated.set(companyId, value)
      else updated.delete(companyId)
      return updated
    })
  }, [companyId])
  return <ComposerForm key={companyId} {...props} cached={drafts.get(companyId)} remember={remember} />
}

function ComposerForm({ composerRef, companyId: initialCompanyId, selected, returnTo, inline, compact, signedIn, cached, remember }:
  Props & { signedIn: boolean; cached?: Draft; remember: (value?: Draft) => void }) {
  const params = useUrlSearchParams()
  const scope = "post:" + initialCompanyId
  const [restoredGuest] = useState(() => signedIn ? restoreGuestDraft(scope, draftSchema) : undefined)
  const [draft] = useState(() => restoredGuest ?? cached)
  useEffect(() => { if (restoredGuest) clearGuestDraft() }, [restoredGuest])
  const [open, setOpen] = useState(params.get("compose") === "1" || !!restoredGuest)
  const [term, setTerm] = useState("")
  const picker = useForumCompanies(term, open && !initialCompanyId)
  const restored = useForumCompanies("", !!draft?.companyId && !initialCompanyId, draft?.companyId)
  const router = useRouter(), busy = useRef(false)
  const submission = useRef<{ signature: string; id: string } | null>(null)
  const [companyId, setCompanyId] = useState(initialCompanyId || draft?.companyId || "")
  const [category, setCategory] = useState<keyof typeof forumCategories>(draft?.category ?? "question")
  const [title, setTitle] = useState(draft?.title ?? topicTitle(params)), [content, setContent] = useState(draft?.content ?? "")
  const [pending, setPending] = useState<DiscussionStarter>()
  const [folded, setFolded] = useState(false)
  const edited = useRef(Boolean(draft))
  useEffect(() => {
    if (edited.current) remember(title || content ? { companyId, category, title, content } : undefined)
  }, [category, companyId, content, remember, title])
  const details = useRef<HTMLDetailsElement>(null)
  const body = useRef<HTMLTextAreaElement>(null)
  const [fromTopic] = useState(() => Boolean(topicTitle(params)))
  useEffect(() => {
    if (!fromTopic) return
    const frame = requestAnimationFrame(() => details.current?.scrollIntoView({ block: "start", behavior: "instant" }))
    return () => cancelAnimationFrame(frame)
  }, [fromTopic])
  const heading = useRef<HTMLInputElement>(null)
  const companySelect = useRef<HTMLSelectElement>(null)
  const choices = selected ? [selected] : picker.data ?? []
  const current = restored.data?.find(c => c.id === companyId)
  const chosen = choices.find(c => c.id === companyId) ?? current
  const [error, setError] = useState(""), [saving, setSaving] = useState(false)
  function applyStarter(starter: DiscussionStarter) {
    setError("")
    setPending(undefined)
    setTerm("")
    setCompanyId(initialCompanyId || starter.companyId)
    setCategory(starter.category)
    setTitle(starter.title)
    setContent("")
    setFolded(!!starter.companyId)
    edited.current = false
    remember()
    const target = starter.title ? body : starter.companyId ? heading : companySelect
    target.current?.focus()
  }

  useImperativeHandle(composerRef, () => ({
    open(starter) {
      if (!details.current || busy.current) return
      details.current.open = true
      setOpen(true)
      details.current.scrollIntoView({ block: "start", behavior: "instant" })
      if (!starter || (!starter.title && (title || content || edited.current))) {
        if (folded) body.current?.focus()
        else companySelect.current?.focus()
      } else if (edited.current && (title || content || term || companyId !== initialCompanyId)) {
        // Never reassign someone's draft to another company implicitly.
        setPending(starter)
      } else {
        applyStarter(starter)
      }
    },
  }))

  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy.current || pending) return
    if (!signedIn) {
      try { router.push(continueAfterLogin(returnTo, scope, { companyId, category, title, content })) }
      catch { setError("无法暂存草稿，请复制内容后登录。") }
      return
    }
    const signature = JSON.stringify({ companyId, category, title, content })
    if (submission.current?.signature !== signature) submission.current = { signature, id: crypto.randomUUID() }
    const parsed = forumPostInput.safeParse({ companyId, category, title, content, requestId: submission.current.id })
    if (!parsed.success) { setError(parsed.error.issues[0].message); return }
    busy.current = true; setSaving(true); setError("")
    try {
      const result = await forumFetch<{ post: { id: string; status: string } }>("/api/forum/posts", forumBody("POST", parsed.data))
      if (!result.post?.id || !["pending_review", "visible", "hidden", "rejected"].includes(result.post.status)) throw new Error("未能确认发帖结果，请重试")
      remember()
      router.push(`/community/${result.post.id}`)
    } catch (e) { setError(e instanceof Error ? e.message : "发帖失败，请重试") }
    finally { busy.current = false; setSaving(false) }
  }
  const field = "min-h-11 w-full rounded-lg border border-input bg-card px-3 text-base sm:text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
  return <div className={inline || open ? "relative border-b border-border bg-card" : ""}>
    <details ref={details} id="forum-composer" open={open} onToggle={e => { setOpen(e.currentTarget.open); if (!e.currentTarget.open) setPending(undefined) }} className={inline ? "scroll-mt-24" : "hidden scroll-mt-24 open:block"}>
      {inline ? <summary className={`flex min-h-16 cursor-pointer list-none items-center gap-2 pl-4 py-2.5 text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring sm:pl-6 ${compact ? "pr-16" : "pr-4"}`}>
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-tint text-primary-deep"><ZaichangIcon name="conversation" /></span>
        <span className={signedIn || open ? "flex-1 truncate" : "flex-1 truncate pr-28"}>{open ? "收起编辑器" : title || "聊点什么？"}</span>
        {(signedIn || open) && <span className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground">{open ? "收起" : "发帖"}</span>}
      </summary> : <summary className="flex min-h-11 cursor-pointer list-none items-center justify-end px-4 text-sm text-muted-foreground hover:text-foreground">收起编辑器</summary>}
    {pending && <div role="alert" className="mx-4 mb-4 rounded-xl bg-muted p-4 text-sm">
      <p>你有未发出的内容。要丢弃草稿，换个话题吗？</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <WebButton type="button" autoFocus onClick={() => { setPending(undefined); body.current?.focus() }}>继续原草稿</WebButton>
        <WebButton type="button" variant="secondary" onClick={() => applyStarter(pending)}>丢弃并切换</WebButton>
      </div>
    </div>}
    <form onChange={() => { edited.current = true }} onSubmit={submit} className="grid gap-4 px-4 pb-5 sm:px-6">
      {folded && <button type="button" onClick={() => setFolded(false)}
        className="flex min-h-11 items-center gap-2 rounded-xl bg-muted px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring">
        <span className="truncate font-medium">{chosen?.shortName || chosen?.name || "正在确认公司…"}</span>
        <span className="shrink-0 text-muted-foreground">· {forumCategories[category]}</span>
        <span className="ml-auto shrink-0 underline underline-offset-4">更改</span>
      </button>}
      <div hidden={folded} className="grid items-end gap-3 sm:grid-cols-2">
        <div className="grid gap-2 text-sm">
          {!initialCompanyId && <input type="search" aria-label="按品牌、公司或证券代码查找" className={field} placeholder="公司名、品牌或证券代码" maxLength={80}
            value={term} onChange={e => { setTerm(e.target.value); setCompanyId("") }} />}
          {picker.isError && !initialCompanyId && <button type="button" onClick={() => void picker.refetch()}>公司加载失败，重试</button>}
          <select ref={companySelect} className={field} aria-label="发帖公司" value={companyId} onChange={e => setCompanyId(e.target.value)} required>
            <option value="">{!initialCompanyId && picker.waiting ? "查找中…" : term && !choices.length ? "没有匹配的公司" : "选择公司"}</option>
            {companyId && !choices.some(c => c.id === companyId) && <option value={companyId}>{current?.name || "正在确认公司…"}</option>}
            {choices.map(c => <option key={c.id} value={c.id}>{c.name}{c.city ? " · " + c.city : ""}</option>)}
          </select>
        </div>
        <label className="grid gap-2 text-sm">话题<select className={field} value={category} onChange={e => setCategory(e.target.value as keyof typeof forumCategories)}>{Object.entries(forumCategories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <label className="grid gap-2 text-sm">标题<input ref={heading} className={field} value={title} onChange={e => setTitle(e.target.value)} minLength={4} maxLength={100} required placeholder="你想讨论什么？" /></label>
      <label className="grid gap-2 text-sm">正文<Textarea ref={body} value={content} onChange={e => setContent(e.target.value)} minLength={10} maxLength={3000} required className="min-h-36" placeholder="分享经历，或说说你正在面对的问题。" /></label>
      <p className="text-xs text-muted-foreground">匿名展示，审核后公开。请勿填写他人姓名、联系方式。</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <WebButton type="submit" formNoValidate={!signedIn} disabled={!!pending || saving || (signedIn && !!companyId && !chosen)}>
        {!signedIn ? "登录并保留草稿" : saving ? "正在提交…" : "提交帖子"}
      </WebButton>
    </form>
    </details>
    {inline && !signedIn && !open && <Link href={withNext("/login", returnTo)} className={`absolute top-2.5 inline-flex min-h-11 items-center rounded-full bg-primary-tint px-3 text-sm font-semibold text-primary-deep ${compact ? "right-14" : "right-3"}`}>登录后发帖</Link>}
  </div>
}
