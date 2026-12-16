"use client"
import { useEffect, useRef, useState } from "react"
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
import { forumFetch, forumBody } from "./forum-client"

const draftSchema = z.object({ title: z.string().max(100), content: z.string().max(3000),
  companyId: z.union([z.uuid(), z.literal("")]), category: forumCategorySchema })
type Props = { inline: boolean; compact: boolean; prompt: string; companyId: string; selected?: ForumCompany; returnTo: string }

export function PostComposer(props: Props) {
  const { user, loading } = useAuth()
  if (loading) return props.inline && <div className="h-16 border-b border-border" aria-busy="true" />
  return <ComposerForm key={(user?.id || "guest") + ":" + props.companyId} {...props} signedIn={!!user} />
}

function ComposerForm({ companyId: initialCompanyId, selected, returnTo, prompt, inline, compact, signedIn }: Props & { signedIn: boolean }) {
  const params = useUrlSearchParams()
  const scope = "post:" + initialCompanyId
  const [draft] = useState(() => signedIn ? restoreGuestDraft(scope, draftSchema) : undefined)
  useEffect(() => { if (draft) clearGuestDraft() }, [draft])
  const [open, setOpen] = useState(params.get("compose") === "1" || !!draft)
  const [term, setTerm] = useState("")
  const picker = useForumCompanies(term, open && !initialCompanyId)
  const restored = useForumCompanies("", !!draft?.companyId && !initialCompanyId, draft?.companyId)
  const router = useRouter(), busy = useRef(false)
  const submission = useRef<{ signature: string; id: string } | null>(null)
  const [companyId, setCompanyId] = useState(initialCompanyId || draft?.companyId || "")
  const [category, setCategory] = useState<keyof typeof forumCategories>(draft?.category ?? "question")
  const [title, setTitle] = useState<string | undefined>(draft?.title), [content, setContent] = useState(draft?.content ?? "")
  const effectiveTitle = title ?? prompt
  const choices = selected ? [selected] : picker.data ?? []
  const current = restored.data?.find(c => c.id === companyId)
  const [error, setError] = useState(""), [saving, setSaving] = useState(false)
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy.current) return
    if (!signedIn) {
      try { router.push(continueAfterLogin(returnTo, scope, { companyId, category, title: effectiveTitle, content })) }
      catch { setError("无法暂存草稿，请复制内容后登录。") }
      return
    }
    const signature = JSON.stringify({ companyId, category, title: effectiveTitle, content })
    if (submission.current?.signature !== signature) submission.current = { signature, id: crypto.randomUUID() }
    const parsed = forumPostInput.safeParse({ companyId, category, title: effectiveTitle, content, requestId: submission.current.id })
    if (!parsed.success) { setError(parsed.error.issues[0].message); return }
    busy.current = true; setSaving(true); setError("")
    try {
      const result = await forumFetch<{ post: { id: string; status: string } }>("/api/forum/posts", forumBody("POST", parsed.data))
      if (!result.post?.id || !["pending_review", "visible", "hidden", "rejected"].includes(result.post.status)) throw new Error("未能确认发帖结果，请重试")
      router.push(`/community/${result.post.id}`)
    } catch (e) { setError(e instanceof Error ? e.message : "发帖失败，请重试") }
    finally { busy.current = false; setSaving(false) }
  }
  const field = "min-h-11 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
  return <div className={inline || open ? "relative border-b border-border bg-card" : ""}>
    <details id="forum-composer" open={open} onToggle={e => setOpen(e.currentTarget.open)} className={inline ? "scroll-mt-24" : "hidden scroll-mt-24 open:block"}>
      {inline ? <summary className={`flex min-h-16 cursor-pointer list-none items-center gap-2 pl-4 py-2.5 text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring sm:pl-6 ${compact ? "pr-16" : "pr-4"}`}>
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-tint text-primary-deep"><ZaichangIcon name="conversation" /></span>
        <span className={signedIn || open ? "flex-1 truncate" : "flex-1 truncate pr-28"}>{open ? "收起编辑器" : effectiveTitle || "聊点什么？"}</span>
        {(signedIn || open) && <span className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground">{open ? "收起" : "发帖"}</span>}
      </summary> : <summary className="flex min-h-11 cursor-pointer list-none items-center justify-end px-4 text-sm text-muted-foreground hover:text-foreground">收起编辑器</summary>}
    <form onSubmit={submit} className="grid gap-4 px-4 pb-5 sm:px-6">
      <div className="grid items-end gap-3 sm:grid-cols-2">
        <div className="grid gap-2 text-sm">
          {!initialCompanyId && <input type="search" aria-label="按品牌、公司或证券代码查找" className={field} placeholder="公司名、品牌或证券代码" maxLength={80}
            value={term} onChange={e => { setTerm(e.target.value); setCompanyId("") }} />}
          {picker.isError && !initialCompanyId && <button type="button" onClick={() => void picker.refetch()}>公司加载失败，重试</button>}
          <select className={field} aria-label="发帖公司" value={companyId} onChange={e => setCompanyId(e.target.value)} required>
            <option value="">{!initialCompanyId && picker.waiting ? "查找中…" : term && !choices.length ? "没有匹配的公司" : "选择公司"}</option>
            {companyId && !choices.some(c => c.id === companyId) && <option value={companyId}>{current?.name || "正在确认公司…"}</option>}
            {choices.map(c => <option key={c.id} value={c.id}>{c.name}{c.city ? " · " + c.city : ""}</option>)}
          </select>
        </div>
        <label className="grid gap-2 text-sm">话题<select className={field} value={category} onChange={e => setCategory(e.target.value as keyof typeof forumCategories)}>{Object.entries(forumCategories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <label className="grid gap-2 text-sm">标题<input className={field} value={effectiveTitle} onChange={e => setTitle(e.target.value)} minLength={4} maxLength={100} required placeholder="你想讨论什么？" /></label>
      <label className="grid gap-2 text-sm">正文<Textarea value={content} onChange={e => setContent(e.target.value)} minLength={10} maxLength={3000} required className="min-h-36" placeholder="分享经历，或说说你正在面对的问题。" /></label>
      <p className="text-xs text-muted-foreground">匿名展示，审核后公开。请勿填写他人姓名、联系方式。</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <WebButton type="submit" formNoValidate={!signedIn} disabled={saving || (signedIn && !!companyId && !current && !choices.some(c => c.id === companyId))}>
        {!signedIn ? "登录并保留草稿" : saving ? "正在提交…" : "提交帖子"}
      </WebButton>
    </form>
    </details>
    {inline && !signedIn && !open && <Link href={withNext("/login", returnTo)} className={`absolute top-2.5 inline-flex min-h-11 items-center rounded-full bg-primary-tint px-3 text-sm font-semibold text-primary-deep ${compact ? "right-14" : "right-3"}`}>登录后发帖</Link>}
  </div>
}
