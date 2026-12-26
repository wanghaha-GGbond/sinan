"use client"

import Link from "next/link"
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/lib/auth-context"
import { mapPublicReview } from "@/lib/review-mappers"
import { extractPublicDimensionScores } from "@/lib/review-questionnaire"
import { ChevronDown, SlidersHorizontal } from "lucide-react"
import { useMemo, useState } from "react"

import { EmptyState } from "@/components/common/state-blocks"
import { ReviewCard } from "@/components/review/review-card"
import type { Review, ReviewListItem } from "@/lib/types"
import { useRestorePosition } from "@/components/common/reading-position"
import { rememberReview, reviewPosition, reviewPositionKey, reviewTabs as tabs, type FeedTab } from "./review-return-link"

function byTab(reviews: Review[], tab: FeedTab) {
  if (tab === "高赞") return [...reviews].sort((a, b) => b.helpful - a.helpful)
  if (tab === "最新") return [...reviews].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  if (tab === "低分") return [...reviews].filter((review) => review.score <= 6.5)
  if (tab === "薪资") {
    return [...reviews].filter((review) => /薪资|调薪|奖金|兑现/.test(review.content + review.shortComment))
  }
  return reviews
}

type ReviewBatch = { reviews: Review[]; nextCursor: string | null }
type Props = { companyId: string; reviews: Review[]; reviewCount?: number; previewLimit?: number; initialCursor?: string | null }

async function loadBatch(companyId: string, sort: string, cursor: string, signal: AbortSignal): Promise<ReviewBatch> {
  const params = new URLSearchParams({ sort, limit: "12" })
  if (cursor) params.set("cursor", cursor)
  const res = await fetch(`/api/companies/${encodeURIComponent(companyId)}/reviews?${params}`, { cache: "no-store", signal })
  if (!res.ok) throw new Error("评价加载失败")
  const page: { reviews: (ReviewListItem & { questionnaire?: unknown })[]; nextCursor: string | null } = await res.json()
  if (!Array.isArray(page.reviews) ||
    (page.nextCursor !== null && (typeof page.nextCursor !== "string" || !page.nextCursor || page.nextCursor === cursor)) ||
    page.reviews.some(r => !r?.id || r.companyId !== companyId || typeof r.title !== "string" ||
      (r.tags != null && (!Array.isArray(r.tags) || !r.tags.every(t => typeof t === "string"))))) {
    throw new Error("评价数据暂不可用")
  }
  return {
    reviews: page.reviews.map(row => mapPublicReview({ ...row, dimensionScores: extractPublicDimensionScores(row.questionnaire) })),
    nextCursor: page.nextCursor,
  }
}

export function CompanyReviewFeed({ companyId, reviews: initial, reviewCount, previewLimit, initialCursor = null }: Props) {
  const { user, loading, sessionUnavailable } = useAuth()
  const client = useQueryClient()
  const saved = !previewLimit && !loading && !sessionUnavailable ? reviewPosition(client, companyId, user?.id) : undefined
  const [selectedTag, setSelectedTag] = useState(saved?.tag ?? "")
  const [activeTab, setActiveTab] = useState<FeedTab>(saved?.tab ?? "全部")
  const [showMoreFilters, setShowMoreFilters] = useState(Boolean(saved?.tag))
  const sort = activeTab === "最新" && initialCursor ? "latest" : "useful"
  const pages = useInfiniteQuery({
    queryKey: ["company-review-history", companyId, user?.id, sort, previewLimit],
    initialPageParam: "",
    initialData: sort === "useful" ? { pages: [{ reviews: initial, nextCursor: initialCursor }], pageParams: [""] } : undefined,
    enabled: !loading && !!initialCursor,
    staleTime: Infinity, gcTime: 0, retry: false,
    queryFn: ({ pageParam, signal }) => loadBatch(companyId, sort, pageParam, signal),
    getNextPageParam: page => page.nextCursor ?? undefined,
  })
  useRestorePosition(reviewPositionKey, saved, pages, 120)
  const reviews = useMemo(() => {
    if (!initialCursor) return initial
    const rows = pages.data?.pages.flatMap(page => page.reviews) ?? []
    return Array.from(new Map(rows.map(row => [row.id, row])).values())
  }, [initial, initialCursor, pages.data])
  const tags = useMemo(() => {
    const counter = new Map<string, number>()
    for (const review of reviews) {
      for (const tag of review.tags) {
        counter.set(tag, (counter.get(tag) ?? 0) + 1)
      }
    }
    return Array.from(counter.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10)
  }, [reviews])

  const filteredReviews = useMemo(() => {
    const fromTab = byTab(reviews, activeTab)
    if (!selectedTag) return fromTab
    return fromTab.filter((review) => review.tags.includes(selectedTag))
  }, [activeTab, reviews, selectedTag])
  const viewCount = reviewCount ?? filteredReviews.length
  const more = pages.hasNextPage || (previewLimit && viewCount > reviews.length)
  const filtering = selectedTag || activeTab === "低分" || activeTab === "薪资"
  const visibleReviews = previewLimit ? filteredReviews.slice(0, previewLimit) : filteredReviews

  return (
    <div className="web-surface web-surface-base overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 sm:px-5 pb-3 pt-3">
        <div className="mr-1 flex items-center gap-2 text-sm font-semibold text-foreground">
          <SlidersHorizontal className="size-4 text-muted-foreground" aria-hidden="true" />
          筛选评价
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          显示
          <select aria-label="评价分类" value={activeTab} onChange={(event) => { setSelectedTag(""); setActiveTab(event.target.value as FeedTab) }} className="min-h-11 rounded-lg border border-input bg-card px-3 focus-visible:outline-2 focus-visible:outline-ring">
            {tabs.map((tab) => <option key={tab} value={tab}>{tab}</option>)}
          </select>
        </label>
        {tags.length ? <button type="button" className="min-h-11 rounded-lg border border-border px-3 text-sm" aria-expanded={showMoreFilters} onClick={() => setShowMoreFilters((current) => !current)}>主题筛选</button> : null}
      </div>

      {showMoreFilters ? (
        <div className="flex gap-2 overflow-x-auto px-3 sm:px-5 pb-1" aria-label="评价主题筛选">
          {tags.map(([tag]) => (
            <button
              key={tag}
              type="button"
              data-testid={`review-filter-${tag}`}
              onClick={() => setSelectedTag(tag)}
              aria-pressed={selectedTag === tag}
              className={`min-h-11 shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                selectedTag === tag
                  ? "border-primary-surface-border bg-secondary text-secondary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted"
              }`}
            >
              #{tag}
            </button>
          ))}
        </div>
      ) : null}

      {selectedTag ? (
        <div className="flex items-center gap-2 px-3 sm:px-5 text-sm text-muted-foreground">
          <span>正在看：#{selectedTag}</span>
          <button
            type="button"
            data-testid="review-filter-clear"
            className="min-h-11 px-2 font-medium text-primary-hover"
            onClick={() => setSelectedTag("")}
          >
            清除
          </button>
        </div>
      ) : null}

      <div className="flex items-center justify-between border-b border-border px-3 sm:px-5 py-1.5">
        <p role="status" className="text-sm text-muted-foreground">
          {filtering ? `已加载 ${reviews.length} 条，符合筛选 ${filteredReviews.length} 条`
            : more && !previewLimit ? `已加载 ${reviews.length} 条评价` : `${viewCount.toLocaleString()} 条评价`}
        </p>
      </div>

      {pages.isPending ? <p role="status" className="p-5">正在加载评价…</p>
        : pages.isError && !pages.isFetchNextPageError ? <div role="alert" className="p-5">
          评价暂时无法加载。<button type="button" className="min-h-11 px-3 underline" onClick={() => void pages.refetch()}>重新加载</button>
        </div> : filteredReviews.length === 0 ? (
        <EmptyState title={more ? "已加载的评价中暂无匹配结果" : "暂无符合条件的评价"}
          description={more ? "查看更多评价，或试试其他分类。" : "试试其他分类。"} />
      ) : (
        visibleReviews.map((review) => (
          <ReviewCard key={review.id} review={review} companyId={companyId} compact preview={Boolean(previewLimit)}
            onRead={previewLimit || loading || sessionUnavailable ? undefined : () => rememberReview(
              client, user?.id, companyId, review.id, activeTab, selectedTag, pages.data?.pages.length ?? 1,
            )}
            className="rounded-none border-0 border-b border-border px-3 sm:px-5 py-4 sm:py-5 shadow-none last:border-b-0" />
        ))
      )}

      <div className="border-t border-border px-3 sm:px-5 py-4 text-sm text-muted-foreground">
        {previewLimit ? (
          <Link href={`/company/${companyId}/reviews`} className="flex min-h-11 items-center justify-center gap-1 font-medium text-foreground hover:text-primary-hover">
            查看全部 {(reviewCount ?? filteredReviews.length).toLocaleString()} 条评价
            <ChevronDown className="size-4" aria-hidden="true" />
          </Link>
        ) : pages.hasNextPage ? <>
          {pages.isFetchNextPageError && <p role="alert" className="mb-2 text-center text-destructive">更多评价加载失败，已读内容仍保留。</p>}
          <button type="button" disabled={pages.isFetching} onClick={() => void pages.fetchNextPage({ cancelRefetch: false })}
            className="flex min-h-11 w-full items-center justify-center gap-1 rounded-full border border-border font-medium text-foreground hover:bg-muted disabled:opacity-60">
            {pages.isFetchingNextPage ? "正在加载…" : pages.isFetchNextPageError ? "重试加载更多评价" : "加载更多评价"}
            <ChevronDown className="size-4" aria-hidden />
          </button>
        </> : pages.isSuccess ? (filtering ? "已显示全部筛选结果" : "已显示全部可见评价") : null}
      </div>
    </div>
  )
}
