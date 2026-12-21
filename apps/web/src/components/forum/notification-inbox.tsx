"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { MessageCircle, ShieldCheck } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { feedbackLabels, type ForumInbox, type ForumNotice } from "@/lib/forum"
import { forumBody, forumFetch } from "@/components/forum/forum-client"
import { WebButton } from "@/components/ui/web-button"

const path = "/api/forum/notifications"

function summary(item: ForumNotice) {
  if (item.kind === "reply") return "有人回复了你"
  return (item.replyId ? "你的回复" : "你的帖子") + (item.status === "visible" ? "已公开" : item.status === "rejected" ? "未通过审核" : "暂不公开")
}

export function NotificationInbox({ onDismiss }: { onDismiss?: () => void }) {
  const compact = !!onDismiss
  const { user, loading } = useAuth()
  const client = useQueryClient()
  const router = useRouter()
  const key = ["forum-inbox", user?.id]
  const inbox = useInfiniteQuery({
    queryKey: [...key, "list"], enabled: !!user, initialPageParam: "", gcTime: 0, retry: false,
    queryFn: ({ pageParam, signal }) => forumFetch<ForumInbox>(path + (pageParam ? "?cursor=" + encodeURIComponent(pageParam) : ""), { signal }),
    getNextPageParam: page => page.nextCursor ?? undefined,
  })
  const mark = useMutation({
    mutationFn: async (id?: string) => {
      const result = await forumFetch<{ ok: boolean }>(path, forumBody("PATCH", id ? { id } : { all: true }))
      if (!result.ok) throw new Error("无法更新已读状态")
    },
    onSuccess: () => { void client.invalidateQueries({ queryKey: key }) },
  })
  const items = Array.from(new Map(inbox.data?.pages.flatMap(page => page.items).map(item => [item.id, item])).values())
  const unread = inbox.data?.pages[0]?.unreadCount ?? 0
  if (loading) return <p role="status" className="p-6">正在加载…</p>
  if (!user) return <Link className="block p-6 text-center underline" href="/login?next=%2Fme%2Fnotifications">登录后查看消息</Link>
  return <section data-water="inbox" className={compact ? "flow-preview" : "mx-auto max-w-2xl px-4 py-6"}>
    {!compact && <>
    <Link href="/me" className="inline-flex min-h-11 items-center text-sm text-muted-foreground">← 我的</Link>
    <header className="mb-4 flex min-h-11 items-center justify-between">
      <h1 className="text-2xl font-semibold">消息</h1>
      {unread > 0 && <WebButton size="sm" variant="quiet" disabled={mark.isPending} onClick={() => mark.mutate(undefined)}>全部标为已读</WebButton>}
    </header></>}
    {mark.isError && <p role="alert" className="text-sm text-destructive">未能标为已读，请重试。</p>}
    {inbox.isPending ? <p role="status">正在加载消息…</p> : inbox.isError && !inbox.isFetchNextPageError ?
      <WebButton variant="secondary" onClick={() => void inbox.refetch()}>消息加载失败，重试</WebButton> :
      !items.length ? <div className="rounded-2xl bg-muted p-8 text-center"><h2>还没有新消息</h2>
        <Link className="mt-3 inline-flex min-h-11 items-center text-primary-deep" onNavigate={onDismiss} href="/community">去看看大家在聊什么 →</Link></div> :
      <ul className={compact ? "flow-notices" : "flow-notices divide-y divide-border rounded-2xl border border-border bg-card"}>
        {(compact ? items.slice(0, 3) : items).map(item => {
          const Icon = item.kind === "reply" ? MessageCircle : ShieldCheck
          const url = "/community/" + item.postId + (item.replyId ? "?replyId=" + item.replyId : "")
          return <li key={item.id}>
            <Link href={url} prefetch={false} className="flex items-start gap-3 rounded-xl p-4 hover:bg-muted"
              onNavigate={e => {
                onDismiss?.()
                if (item.readAt) return
                if (compact) {
                  // Let navigation proceed even if the preview unmounts during the PATCH.
                  mark.mutate(item.id)
                  return
                }
                e.preventDefault()
                mark.mutate(item.id, { onSettled: () => router.push(url) })
              }}>
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-tint text-primary-deep"><Icon className="size-5" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm font-medium">{summary(item)}
                  {!item.readAt && <span className="size-2 rounded-full bg-primary"><span className="sr-only">未读</span></span>}
                </div>
                <p className="my-1 truncate">{item.title}</p>
                {item.feedback && <p className="my-1 text-sm leading-6">{feedbackLabels[item.feedback]}</p>}
                <time className="text-xs text-muted-foreground" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("zh-CN", compact ? {
                    month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
                  } : undefined)}</time>
              </div>
            </Link>
          </li>
        })}
      </ul>}
    {!compact && inbox.hasNextPage && <WebButton className="mt-4 w-full" variant="secondary" disabled={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>{inbox.isFetchNextPageError ? "重试更多消息" : "更早的消息"}</WebButton>}
  </section>
}
