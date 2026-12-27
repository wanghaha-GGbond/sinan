"use client"

import Link from "next/link"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { useEffect, type ComponentProps } from "react"
import { historyEntry, type ReadingPosition } from "@/components/common/reading-position"

export const reviewTabs = ["全部", "高赞", "最新", "低分", "薪资"] as const
export type FeedTab = (typeof reviewTabs)[number]
export const reviewPositionKey = ["company-review-position"]
type Position = ReadingPosition & {
  companyId: string
  reviewId: string
  tab: FeedTab
  sort: "latest" | "useful"
  tag: string
}

export function rememberReview(client: QueryClient, owner: string | undefined, companyId: string,
  reviewId: string, tab: FeedTab, tag: string, depth: number, sort: "latest" | "useful" = "useful") {
  const link = document.getElementById("review-title-" + reviewId)
  if (!link) return
  client.setQueryData<Position>(reviewPositionKey, {
    companyId, reviewId, tab, tag, sort, owner, targetId: link.id, entry: historyEntry(),
    top: link.getBoundingClientRect().top, depth: Math.min(5, depth), returning: false,
  })
}

export function reviewPosition(client: QueryClient, companyId: string, owner?: string) {
  const saved = client.getQueryData<Position>(reviewPositionKey)
  return saved?.returning && saved.companyId === companyId && saved.owner === owner &&
    (!saved.entry || saved.entry === historyEntry()) ? saved : undefined
}

type Props = Omit<ComponentProps<"a">, "href"> & { companyId: string; reviewId: string; detailQuery?: string }

export function ReviewReturnLink({ companyId, reviewId, detailQuery, ...props }: Props) {
  const client = useQueryClient()
  // Arm only on arrival. Browser Back must match the originating history
  // entry, while the explicit return link creates a fresh list entry.
  useEffect(() => {
    const saved = client.getQueryData<Position>(reviewPositionKey)
    if (saved?.companyId === companyId && saved.reviewId === reviewId && !saved.returning) {
      client.setQueryData<Position>(reviewPositionKey, { ...saved, returning: true })
    }
  }, [client, companyId, reviewId])
  return <Link {...props} href={`/company/${encodeURIComponent(companyId)}/reviews${detailQuery ? "?" + detailQuery : ""}`} onNavigate={() => {
    const saved = client.getQueryData<Position>(reviewPositionKey)
    if (saved?.companyId === companyId && saved.reviewId === reviewId) {
      client.setQueryData<Position>(reviewPositionKey, { ...saved, returning: true, entry: undefined })
    }
  }} />
}
