"use client"

import Link from "next/link"
import { useInfiniteQuery, useMutation, useMutationState, useQueryClient } from "@tanstack/react-query"
import { MailOpen, MessageCircle, ShieldCheck } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { feedbackLabels, isForumInbox, isForumReadReceipt, type ForumNotice } from "@sinan/shared"
import { formHeaders } from "@/lib/form-owner"
import { forumBody, forumFetch } from "@/components/forum/forum-client"
import { useInboxPosition } from "./inbox-reading"
import { WebButton } from "@/components/ui/web-button"

const path = "/api/forum/notifications"

function summary(item: ForumNotice) {
  if (item.kind === "reply") return "有人回复了你"
  const subject = item.replyId ? "你的回复" : "你的帖子"
  if (item.status === "visible") return subject + "已公开"
  if (item.status === "rejected") return subject + "未通过审核"
  return subject + (item.status === "pending_review" ? "正在审核" : "暂不公开")
}

export function NotificationInbox({ onDismiss }: { onDismiss?: () => void }) {
  const compact = !!onDismiss
  const { user, loading, sessionUnavailable, refresh } = useAuth()
  const client = useQueryClient()
  const key = ["forum-inbox", user?.id]
  const mutationKey = [...key, "read"]
  const inbox = useInfiniteQuery({
    queryKey: [...key, "list"], enabled: !!user && !loading && !sessionUnavailable, initialPageParam: "", gcTime: 0, retry: false,
    queryFn: async ({ pageParam, signal }) => {
      const url = path + (pageParam ? "?cursor=" + encodeURIComponent(pageParam) : "")
      const page = await forumFetch<unknown>(url, { signal, headers: formHeaders(user?.id) })
      if (!isForumInbox(page) || page.nextCursor === pageParam) throw new Error("消息数据未能确认")
      return page
    },
    getNextPageParam: page => page.nextCursor ?? undefined,
  })
  const remember = useInboxPosition(compact || loading || sessionUnavailable ? undefined : user?.id, inbox)
  const mark = useMutation({
    mutationKey, retry: false, networkMode: "always",
    mutationFn: async (id?: string) => {
      const result = await forumFetch<unknown>(path, {
        ...forumBody("PATCH", id ? { id } : { all: true }, user?.id),
        signal: AbortSignal.timeout(6_000),
      })
      if (!isForumReadReceipt(result, id)) throw new Error("无法更新已读状态")
    },
    onSuccess: () => { void client.invalidateQueries({ queryKey: key }) },
  })
  // The inbox may unmount while the update runs. Share in-flight and failed
  // attempts with the preview and a returning reader, scoped to this account.
  const attempts = useMutationState({
    filters: { mutationKey },
    select: m => ({ id: m.state.variables as string | undefined, status: m.state.status }),
  })
  const updates = new Map(attempts.map(m => [m.id, m.status]))
  function markRead(id?: string) {
    if (client.isMutating({ mutationKey, predicate: m => !id || !m.state.variables || m.state.variables === id })) return
    mark.mutate(id)
  }
  const items = Array.from(new Map(inbox.data?.pages.flatMap(page => page.items).map(item => [item.id, item])).values())
  const unavailable = inbox.isError && !inbox.isFetchNextPageError
  const unread = unavailable ? 0 : inbox.data?.pages[0]?.unreadCount ?? 0
  if (loading) return <p role="status" className="p-6">正在加载…</p>
  if (sessionUnavailable) return <WebButton variant="secondary" onClick={() => void refresh()}>重新确认登录状态</WebButton>
  if (!user) return <Link className="block p-6 text-center underline" href="/login?next=%2Fme%2Fnotifications">登录后查看消息</Link>
  return <section data-water="inbox" className={compact ? "flow-preview" : "mx-auto max-w-2xl px-4 py-6"}>
    {!compact && <>
    <Link href="/me" className="inline-flex min-h-11 items-center text-sm text-muted-foreground">← 我的</Link>
    <header className="mb-4 flex min-h-11 items-center justify-between">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h1 className="text-2xl font-semibold">消息</h1>
        <span role="status" className="text-xs text-muted-foreground">{!unavailable && items.length > 0 && (unread ? unread + " 条未读" : "全部已读")}</span>
      </div>
      {unread > 0 && <WebButton size="sm" variant="quiet" disabled={attempts.some(m => m.status === "pending")} onClick={() => markRead()}>
        {updates.get(undefined) === "pending" ? "正在更新…" : "全部标为已读"}</WebButton>}
    </header></>}
    {!compact && unread > 0 && updates.get(undefined) === "error" && <p role="alert" className="mb-2 text-sm text-destructive">未能标为已读，请重试。</p>}
    {inbox.isPending ? <p role="status">正在加载消息…</p> : unavailable ?
      <WebButton variant="secondary" onClick={() => void inbox.refetch()}>消息加载失败，重试</WebButton> :
      !items.length ? <div className="rounded-2xl bg-muted p-8 text-center"><h2>还没有新消息</h2>
        <Link className="mt-3 inline-flex min-h-11 items-center text-primary-deep" onNavigate={onDismiss} href="/community">去看看大家在聊什么 →</Link></div> :
      <ul className={compact ? "flow-notices" : "flow-notices divide-y divide-border rounded-2xl border border-border bg-card"}>
        {(compact ? items.slice(0, 3) : items).map(item => {
          const Icon = item.kind === "reply" ? MessageCircle : ShieldCheck
          const params = new URLSearchParams()
          if (item.replyId) params.set("replyId", item.replyId)
          if (!compact) params.set("from", "inbox")
          const url = "/community/" + encodeURIComponent(item.postId) + (params.size ? "?" + params : "")
          const pending = updates.get(item.id) === "pending" || updates.get(undefined) === "pending"
          return <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start">
            <Link id={compact ? undefined : "notice-" + item.id} href={url} prefetch={false}
              className="flex scroll-my-20 items-start gap-3 rounded-xl p-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
              onNavigate={() => {
                if (!compact) remember(item.id, item.postId)
                onDismiss?.()
                if (!item.readAt) markRead(item.id)
              }}>
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-tint text-primary-deep"><Icon className="size-5" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm font-medium">{summary(item)}
                  {!item.readAt && <span className="size-2 rounded-full bg-primary"><span className="sr-only">未读</span></span>}
                </div>
                <p className="my-1 truncate">{item.title}</p>
                {item.kind === "moderation" && item.status !== "visible" && item.feedback && <p className="my-1 text-sm leading-6">{feedbackLabels[item.feedback]}</p>}
                <time className="text-xs text-muted-foreground" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("zh-CN", compact ? {
                    month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
                  } : undefined)}</time>
              </div>
            </Link>
            {!compact && !item.readAt && <button type="button" aria-label={"标为已读，" + item.title}
              title="标为已读" disabled={pending} aria-busy={pending}
              className="mr-1 mt-2 grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
              onClick={() => {
                document.getElementById("notice-" + item.id)?.focus({ preventScroll: true })
                markRead(item.id)
              }}>
              <MailOpen aria-hidden className="size-[18px]" />
            </button>}
            {!item.readAt && updates.get(item.id) === "error" && <div role="alert" className="col-span-2 flex flex-wrap items-center gap-x-3 px-4 pb-1 text-sm">
              <span className="text-muted-foreground">未能标为已读</span>
              <button type="button" disabled={updates.get(undefined) === "pending"} onClick={() => markRead(item.id)}
                className="min-h-11 text-primary-deep underline">重试标为已读</button>
            </div>}
          </li>
        })}
      </ul>}
    {!compact && inbox.hasNextPage && <WebButton className="mt-4 w-full" variant="secondary" disabled={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>{inbox.isFetchNextPageError ? "重试更多消息" : "更早的消息"}</WebButton>}
  </section>
}
