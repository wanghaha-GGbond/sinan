"use client"
import { PostPhoto } from "./photo"
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react"
import Link from "next/link"
import { z } from "zod"
import { useReplyDraft } from "./reply-draft"
import { useReplyViewport } from "./reply-viewport"
import { useInboxReturn } from "./inbox-reading"
import { useRouter, useSearchParams } from "next/navigation"
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/lib/auth-context"
import { forumReceipt, type ForumPublicationStatus, type ForumDetail, type ForumReply } from "@/lib/forum"
import { withNext } from "@/lib/navigation"
import { WebButton } from "@/components/ui/web-button"
import { Textarea } from "@/components/ui/textarea"
import { ForumActions, ForumReport } from "./forum-actions"
import { ForumByline, ForumTime, ForumTitle } from "./forum-post"
import { submitWithShortcut } from "./forum-keyboard"
import { feedHref, threadHref } from "./forum-path"
import { useThreadReturn } from "./forum-reading"
import { ZaichangIcon } from "@/components/ui/zaichang-icon"
import { forumBody, forumFetch } from "./forum-client"

export function ForumThread({ postId, inline = false, originHref, onOpenParent }: {
  postId: string; inline?: boolean; originHref?: string; onOpenParent?: () => void
}) {
  const { user, loading } = useAuth(), router = useRouter(), client = useQueryClient()
  const [error, setError] = useState(""), [deleting, setDeleting] = useState(false), lock = useRef(false)
  const params = useSearchParams()
  const back = feedHref(params)
  const fromInbox = !inline && params.get("from") === "inbox"
  const returnToFeed = useThreadReturn(postId, back, inline || fromInbox)
  const backLabel = fromInbox ? "返回消息" : !back.startsWith("/company/") ? "返回社区"
    : params.get("from") === "company" ? "返回公司概览" : "返回公司论坛"
  const returnToInbox = useInboxReturn(postId, fromInbox)
  const discussion = originHref ?? (fromInbox ? `/community/${postId}?from=inbox` : threadHref(postId, back))
  const focus = inline ? undefined : z.uuid().safeParse(params.get("replyId")).data
  const editor = useRef<ReplyEditor>(null)
  const detail = useInfiniteQuery({ queryKey: ["forum", "thread", postId, focus, user?.id ?? "anonymous"], initialPageParam: "", enabled: !loading,
    queryFn: ({ pageParam, signal }) => forumFetch<ForumDetail>(`/api/forum/posts/${postId}${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : focus ? `?replyId=${focus}` : ""}`, { signal }),
    getNextPageParam: page => page.nextCursor ?? undefined, retry: false, staleTime: 0, gcTime: 0 })
  const first = detail.data?.pages[0], post = first?.post
  const replies = Array.from(new Map((detail.data?.pages.flatMap(p => p.replies) ?? []).map(r => [r.id, r])).values())
  const focused = first?.focusedReply
  if (focused && !replies.some(r => r.id === focused.id)) replies.unshift(focused)
  const available = !!first && (replies.some(r => r.id === focus) || first.myReplies.some(r => r.id === focus))
  useEffect(() => {
    if (!focus || !available || document.activeElement?.id === "forum-reply-" + postId) return
    const row = document.getElementById("reply-" + focus)
    if (!row) return
    row.focus({ preventScroll: true })
    // An author line can be visible while the fixed tabs cover the reply.
    // Keep the first text line readable without moving an already visible one.
    const body = (row.querySelector("p:last-of-type") ?? row).getBoundingClientRect()
    const header = document.querySelector(".web-nav")?.getBoundingClientRect().bottom ?? 0
    const tabs = document.querySelector('nav[data-water="tabs"]')?.getBoundingClientRect().top || window.innerHeight
    if (body.top < header + 12 || Math.min(body.bottom, body.top + 28) > tabs) {
      row.scrollIntoView({ block: "start", behavior: "instant" })
    }
  }, [focus, available, postId])
  async function remove(replyId?: string) {
    if (lock.current || !window.confirm(replyId ? "删除这条回复？删除后不可恢复。" : "删除这篇帖子和公开讨论？删除后不可恢复。")) return
    lock.current = true; setDeleting(true); setError("")
    try {
      const result = await forumFetch<{ deleted: boolean }>(`/api/forum/posts/${postId}`, forumBody("DELETE", { replyId }))
      if (result.deleted !== true) throw new Error("未能确认删除结果")
      void client.invalidateQueries({ queryKey: ["forum-inbox", user?.id] })
      await client.invalidateQueries({ queryKey: ["forum"] })
      if (!replyId) router.push("/community?feed=mine")
    } catch (e) { setError(e instanceof Error ? e.message : "删除失败") }
    finally { lock.current = false; setDeleting(false) }
  }
  return <section data-water="thread" className={inline ? "planet-inline" : "break-normal bg-background sm:px-6"}><div className={inline ? "" : "mx-auto max-w-3xl sm:border-x sm:border-border"}>
    {!inline && <Link href={fromInbox ? "/me/notifications" : back} onNavigate={fromInbox ? returnToInbox : returnToFeed} className="inline-flex min-h-14 items-center gap-2 px-4 text-sm text-muted-foreground hover:text-foreground sm:px-6">← {backLabel}</Link>}
    {detail.isPending ? <p role="status" className="p-5">正在加载帖子…</p> : (detail.isError && !detail.isFetchNextPageError) || !post ? <div role="alert" className="rounded-xl border border-border bg-card p-6"><h1 className="text-xl font-semibold">帖子暂不可用</h1><p className="mt-2 text-sm text-muted-foreground">{detail.error?.message ?? "内容不存在或暂不可见"}</p><WebButton className="mt-4" variant="secondary" onClick={() => void detail.refetch()}>重试帖子</WebButton></div> : <>
      {!inline && <article className="forum-article border-y border-border bg-card px-4 pb-2 pt-4 sm:px-6">
        <ForumByline post={post} topicHref={`/community?category=${post.category}`} />
        <h1><ForumTitle title={post.title} /></h1>
        <p className="mt-3 whitespace-pre-wrap text-base leading-7">{post.content}</p>
        {post.hasPhoto && <PostPhoto id={post.id} />}
        {post.status !== "visible" && <p role="status" className="mt-5 rounded-lg bg-muted p-3 text-sm">{post.status === "pending_review" ? "已提交，等待审核" : post.status === "rejected" ? "未通过审核" : "暂不公开"} · 仅自己可见</p>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4 border-t border-border [&>div]:min-w-36">{post.status === "visible" && <ForumActions postId={postId} usefulCount={post.usefulCount} isUseful={post.isUseful} />}{post.isMine ? <button disabled={deleting} type="button" className="min-h-11 text-xs text-muted-foreground underline" onClick={() => void remove()}>删除帖子</button> : post.status === "visible" && <ForumReport postId={postId} />}</div>
      </article>}
      <section className="forum-replies px-4 py-4 sm:px-6" aria-label="帖子回复">
        <h2 className={inline ? "sr-only" : "text-base font-semibold"}>回复 · {post.replyCount}</h2>
        {post.status === "visible" && <ReplyForm key={user?.id ?? "guest"} postId={postId} owner={user?.id}
          ref={editor} inline={inline} discussion={discussion} replies={replies} focus={focus} onSaved={() => void client.invalidateQueries({ queryKey: ["forum"] })} />}
        {focus && !available && <p role="status" className="mt-4 text-sm text-muted-foreground">这条回复已不可见。</p>}
        {replies.length === 0 && <div className="flex items-center gap-3 py-6 text-muted-foreground"><ZaichangIcon name="reply" className="size-6" /><p className="text-sm">还没有公开回复</p></div>}
        {replies.map(r => <article key={r.id} id={"reply-" + r.id} tabIndex={-1}
          className={`scroll-mt-24 border-b border-border pt-3 outline-none last:border-0 ${focus === r.id ? "rounded-xl bg-primary-tint px-3" : ""}`}>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{r.isMine ? "我" : r.authorLabel}{r.isPostAuthor ? " · 楼主" : ""}</span>
            <ForumTime value={r.createdAt} />
          </div>
          {r.parent && <Link href={discussion + (discussion.includes("?") ? "&" : "?") + "replyId=" + r.parent.id}
            prefetch={false} onNavigate={onOpenParent}
            className="mt-2 flex min-h-11 items-center break-words border-l-2 border-primary/40 pl-3 text-sm text-muted-foreground">
            <span className="line-clamp-2">{r.parent.isPostAuthor ? "楼主" : "匿名成员"}：{r.parent.excerpt}</span></Link>}
          <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-7">{r.content}</p>
          <div className="flex flex-wrap items-start justify-between gap-4">
            {post.status === "visible" && <button type="button" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-primary-deep"
              onClick={() => editor.current?.quote(r.id)}>
              <ZaichangIcon name="reply" className="size-4" />回复</button>}
            {r.isMine ? <button type="button" disabled={deleting} onClick={() => void remove(r.id)} className="min-h-11 text-xs text-muted-foreground underline">删除回复</button> : <ForumReport postId={postId} replyId={r.id} />}
          </div>
        </article>)}
        {detail.isFetchNextPageError && <p role="alert" className="text-sm text-destructive">后续回复加载失败，已加载内容保留。</p>}
        {detail.hasNextPage && <WebButton variant="secondary" disabled={detail.isFetchingNextPage} onClick={() => void detail.fetchNextPage()}>{detail.isFetchNextPageError ? "重试更多回复" : "更多回复"}</WebButton>}
        {first?.myReplies.map(r => <div key={r.id} id={"reply-" + r.id} tabIndex={-1} className="my-3 scroll-mt-24 rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">{r.status === "pending_review" ? "等待审核" : r.status === "rejected" ? "未通过审核" : "暂不公开"} · 仅自己可见</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">{r.content}</p><button type="button" disabled={deleting} onClick={() => void remove(r.id)} className="min-h-11 text-xs underline">删除回复</button></div>)}
      </section>
    </>}
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
  </div></section>
}

type ReplyEditor = { quote: (id: string) => void }
function ReplyForm({ postId, owner, inline, discussion, replies, focus, ref, onSaved }: {
  postId: string; owner?: string; inline: boolean; discussion: string; replies: ForumReply[]
  focus?: string; ref: Ref<ReplyEditor>; onSaved: () => void
}) {
  const router = useRouter()
  const params = useSearchParams()
  const signedIn = !!owner
  const { draft, resumed, update, sent, login } = useReplyDraft(postId, owner, params.get("draft"))
  const { content, parentReplyId } = draft
  const [error, setError] = useState(""), [saving, setSaving] = useState(false), [saved, setSaved] = useState<ForumPublicationStatus | "">("")
  const lock = useRef(false)
  const input = useReplyViewport()
  const parent = replies.find(reply => reply.id === parentReplyId)
  const path = `/community/${postId}`
  const hint = "reply-hint-" + postId

  function edit(text: string, quote?: string) {
    if (lock.current) return
    update({ content: text, parentReplyId: quote })
    setSaved(""); setError("")
  }
  useImperativeHandle(ref, () => ({
    quote(id) {
      edit(content, id)
      input.current?.focus({ preventScroll: true })
    },
  }))
  useEffect(() => {
    if (!inline && resumed?.content && (!focus || resumed.parentReplyId === focus)) {
      input.current?.focus({ preventScroll: true })
    }
  }, [inline, input, resumed, focus])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (lock.current) return
    if (signedIn && content.trim().length < 2) { setError("回复至少 2 个字"); return }
    if (!signedIn) {
      try { router.push(login(discussion)) }
      catch { setError("无法暂存草稿，请复制内容后登录。") }
      return
    }
    const requestId = draft.requestId ?? crypto.randomUUID()
    update({ ...draft, requestId })
    lock.current = true; setSaving(true); setSaved(""); setError("")
    try {
      const result = await forumFetch<{ reply: unknown }>(`/api/forum/posts/${postId}/replies`,
        forumBody("POST", { content, parentReplyId, requestId }, owner))
      const receipt = forumReceipt.safeParse(result.reply)
      if (!receipt.success) throw new Error("未能确认回复结果，请重试")
      sent(requestId); setSaved(receipt.data.status); onSaved()
    } catch (e) { setError(e instanceof Error ? e.message : "回复失败") }
    finally { lock.current = false; setSaving(false) }
  }
  return <form onSubmit={submit} className="flow-reply mt-2 mb-1 rounded-2xl border border-border bg-card p-2">
    {parentReplyId && <div key={parentReplyId} className="flow-quote flex items-center gap-3 rounded-lg bg-muted pl-3 text-sm">
      <span className="flex-1 truncate">{parent ? "回复：" + parent.content : "原回复已不可见，请取消引用"}</span>
      <button type="button" className="min-h-11 px-3 text-primary-deep" disabled={saving} onClick={() => { edit(content); input.current?.focus({ preventScroll: true }) }}>取消引用</button>
    </div>}
    <Textarea ref={input} aria-describedby={hint} id={"forum-reply-" + postId} aria-label="写回复" placeholder="说说你的经历…" value={content} onKeyDown={submitWithShortcut} disabled={saving}
      onChange={e => edit(e.target.value, parentReplyId)} minLength={2} maxLength={1000} required
      className="max-h-64 min-h-12 scroll-mt-36 resize-none border-0 bg-transparent p-1 shadow-none dark:bg-transparent" />
    <div id={hint} className="flex items-center justify-between gap-1 pl-1 text-xs leading-5 text-muted-foreground">
      {content && <span>仅当前标签页暂存，刷新后清除</span>}
      {content.length >= 850 && <span className="shrink-0 tabular-nums">{content.length}/1000</span>}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap items-center justify-between gap-1 pl-1">
      <span className="text-xs text-muted-foreground">
        {saved ? <span role="status" className="flow-sent inline-block text-primary-deep">
          {saved === "pending_review" ? <><span>回复已提交</span> · 等待审核</> :
            saved === "visible" ? "回复已公开" : saved === "rejected" ? "回复未通过审核" : "回复暂不公开"}
        </span> : "匿名展示，审核后公开"}
      </span>
      {!signedIn && !content && !parentReplyId ? <WebButton asChild size="sm" variant="secondary" className="rounded-full text-xs"><Link href={withNext("/login", discussion.includes("forum=") || discussion.includes("from=inbox") ? discussion : path)}>登录后回复</Link></WebButton> :
        <WebButton size="sm" type="submit" className="rounded-full text-xs" formNoValidate={!signedIn} disabled={saving || (!!parentReplyId && !parent)}>
          {!signedIn ? "登录并保留回复" : saving ? "正在提交…" : "提交回复"}
        </WebButton>}
    </div>
  </form>
}
