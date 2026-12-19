"use client"

import Link from "next/link"
import { Bell } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { forumFetch } from "./forum-client"

export function ForumBell({ userId }: { userId: string }) {
  const { data } = useQuery({
    queryKey: ["forum-inbox", userId, "badge"],
    queryFn: ({ signal }) => forumFetch<{ unreadCount: number }>("/api/forum/notifications?count=1", { signal }),
    staleTime: 30_000, refetchInterval: 90_000, refetchIntervalInBackground: false, gcTime: 0, retry: false,
  })
  const count = data?.unreadCount ?? 0
  return <Link href="/me/notifications" prefetch={false} aria-label={count ? `消息，${count} 条未读` : "消息"}
    className="relative grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted">
    <Bell aria-hidden className="size-5" />
    {count > 0 && <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 text-primary-foreground">{count > 99 ? "99+" : count}</span>}
  </Link>
}
