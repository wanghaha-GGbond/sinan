"use client"

import Link from "next/link"
import { isForumBadge } from "@sinan/shared"
import { formHeaders } from "@/lib/form-owner"
import { useState } from "react"
import { Popover } from "@base-ui/react/popover"
import { ArrowRight, Bell, X } from "lucide-react"
import { NotificationInbox } from "./notification-inbox"
import { useQuery } from "@tanstack/react-query"
import { forumFetch } from "./forum-client"

export function ForumBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false)
  const { data, isError } = useQuery({
    queryKey: ["forum-inbox", userId, "badge"],
    queryFn: async ({ signal }) => {
      const badge = await forumFetch<unknown>("/api/forum/notifications?count=1", { signal, headers: formHeaders(userId) })
      if (!isForumBadge(badge)) throw new Error("消息数量格式错误")
      return badge
    },
    staleTime: 30_000, refetchInterval: 90_000, refetchIntervalInBackground: false, gcTime: 0, retry: false,
  })
  const count = isError ? 0 : data?.unreadCount ?? 0
  const dismiss = () => setOpen(false)
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger nativeButton={false} role="link"
      render={<Link href="/me/notifications" prefetch={false} onNavigate={event => event.preventDefault()} />}
      aria-label={count ? `消息，${count} 条未读` : "消息"}
      className="flow-bell relative grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted">
      <Bell aria-hidden className="size-5" />
      {count > 0 && <span key={count} className="flow-badge absolute right-0.5 top-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 text-primary-foreground">{count > 99 ? "99+" : count}</span>}
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner align="end" sideOffset={8} collisionPadding={12} className="z-[85]">
        <Popover.Popup data-water="notices" className="flow-inbox text-foreground">
          <header className="flex items-center justify-between pl-4 pr-1">
            <Popover.Title className="font-semibold">消息</Popover.Title>
            <Popover.Close aria-label="关闭消息" className="grid size-11 place-items-center rounded-full hover:bg-muted">
              <X className="size-4" />
            </Popover.Close>
          </header>
          <NotificationInbox onDismiss={dismiss} />
          <Link href="/me/notifications" prefetch={false} onNavigate={dismiss}
            className="flex min-h-12 items-center justify-center gap-2 rounded-full text-sm font-medium hover:bg-muted">
            查看全部消息 <ArrowRight aria-hidden className="size-4" />
          </Link>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>
}
