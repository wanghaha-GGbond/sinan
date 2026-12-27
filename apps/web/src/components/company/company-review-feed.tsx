"use client"

import Link from "next/link"
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronRight } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { useAuth } from "@/lib/auth-context"
import { reviewParams, salaryWords, type ReviewSelection } from "@/lib/review-filters"
import { mapPublicReview } from "@/lib/review-mappers"
import { extractPublicDimensionScores } from "@/lib/review-questionnaire"
import { replaceUrlSearchParams } from "@/lib/use-url-search-params"
import type { Review, ReviewListItem } from "@/lib/types"
import { useRestorePosition } from "@/components/common/reading-position"
import { ReviewCard } from "@/components/review/review-card"
import { ReviewFilters, type ReviewChoice } from "./review-filters"
import { rememberReview, reviewPosition, reviewPositionKey } from "./review-return-link"

type ReviewBatch = { reviews: Review[]; nextCursor: string | null }
type Props = {
  companyId: string; reviews: Review[]; reviewCount?: number; previewLimit?: number; initialCursor?: string | null
  initialFilter?: "all" | "low" | "salary"; initialTag?: string; initialSort?: ReviewChoice["sort"]
}

function selection({ sort, tab, tag }: ReviewChoice): ReviewSelection {
  return { sort, tag, filter: tab === "低分" ? "low" : tab === "薪资" ? "salary" : "all" }
}

// Only a complete first page can be sorted and filtered locally. Mirror the
// server's public title/body rules, never infer pay from an unpublished field.
function selectLocal(rows: Review[], { sort, tab, tag }: ReviewChoice) {
  return rows.filter(row => {
    if (tag && !row.tags.includes(tag)) return false
    if (tab === "低分") return row.score <= 6.5
    if (tab === "薪资") return salaryWords.test(row.title + "\n" + row.content)
    return true
  }).sort((a, b) => (sort === "useful" ? b.helpful - a.helpful : 0) || b.createdAt.localeCompare(a.createdAt))
}

async function loadBatch(companyId: string, choice: ReviewChoice, cursor: string, signal: AbortSignal): Promise<ReviewBatch> {
  const params = new URLSearchParams(reviewParams(selection(choice)))
  params.set("sort", choice.sort)
  params.set("limit", "12")
  if (cursor) params.set("cursor", cursor)
  const res = await fetch(`/api/companies/${encodeURIComponent(companyId)}/reviews?${params}`, { cache: "no-store", signal })
  if (!res.ok) throw new Error("评价加载失败")
  const page: { reviews: (ReviewListItem & { questionnaire?: unknown })[]; nextCursor: string | null } = await res.json()
  if (!Array.isArray(page?.reviews) ||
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

export function CompanyReviewFeed({
  companyId, reviews: initial, reviewCount, previewLimit, initialCursor = null,
  initialFilter = "all", initialTag = "", initialSort = "useful",
}: Props) {
  const { user, loading, sessionUnavailable } = useAuth()
  const client = useQueryClient()
  const saved = !previewLimit && !loading && !sessionUnavailable ? reviewPosition(client, companyId, user?.id) : undefined
  const [choice, setChoice] = useState<ReviewChoice>(() => ({
    tab: saved?.tab ?? (initialFilter === "low" ? "低分" : initialFilter === "salary" ? "薪资" : initialSort === "latest" ? "最新" : "全部"),
    tag: saved?.tag ?? initialTag,
    sort: saved?.sort ?? initialSort,
  }))
  const { tab, tag, sort } = choice
  const query = reviewParams(selection(choice))
  const path = `/company/${encodeURIComponent(companyId)}/reviews`
  const href = query ? path + "?" + query : path
  const filtered = !!tag || tab === "低分" || tab === "薪资"
  const focusAfter = useRef<{ offset: number; trigger: HTMLButtonElement } | null>(null)

  function change(next: ReviewChoice) {
    focusAfter.current = null
    setChoice(next)
    if (!previewLimit) replaceUrlSearchParams(new URLSearchParams(reviewParams(selection(next))))
  }

  const pages = useInfiniteQuery({
    queryKey: ["company-review-history", companyId, user?.id, query, previewLimit],
    initialPageParam: "",
    initialData: !initialCursor || !query ? { pages: [{ reviews: initial, nextCursor: initialCursor }], pageParams: [""] } : undefined,
    enabled: !loading && !!initialCursor,
    staleTime: Infinity, gcTime: 0, retry: false,
    queryFn: ({ pageParam, signal }) => loadBatch(companyId, choice, pageParam, signal),
    getNextPageParam: page => page.nextCursor ?? undefined,
  })
  useRestorePosition(reviewPositionKey, saved, pages)
  const rows = useMemo(() => {
    if (!initialCursor) return selectLocal(initial, choice)
    const loaded = pages.data?.pages.flatMap(page => page.reviews) ?? []
    return Array.from(new Map(loaded.map(row => [row.id, row])).values())
  }, [initial, initialCursor, pages.data, choice])
  const tags = useMemo(() => {
    const counts = new Map<string, number>()
    const known = new Map([...initial, ...rows].map(row => [row.id, row]))
    for (const review of known.values()) {
      for (const value of new Set(review.tags)) {
        if (value && value.length <= 40) counts.set(value, (counts.get(value) ?? 0) + 1)
      }
    }
    return Array.from(counts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([value]) => value)
  }, [initial, rows])

  const { hasNextPage, isFetching, isError, isFetchNextPageError, fetchNextPage } = pages
  const depth = pages.data?.pages.length ?? 0
  const advance = !rows.length && hasNextPage && !isError && depth < 5
  useEffect(() => {
    if (advance && !isFetching && !loading) void fetchNextPage({ cancelRefetch: false })
  }, [advance, isFetching, loading, fetchNextPage])
  useEffect(() => {
    if (isFetching || focusAfter.current === null) return
    const { offset, trigger } = focusAfter.current
    const first = rows[offset]
    focusAfter.current = null
    if (first && (document.activeElement === document.body || document.activeElement === trigger)) {
      document.getElementById("review-title-" + first.id)?.focus()
    }
  }, [isFetching, rows])

  const pending = pages.isPending || advance
  const failed = isError && !isFetchNextPageError
  const status = pending || failed || previewLimit ? "" :
    (hasNextPage ? "已加载 " : "共 ") + rows.length.toLocaleString("zh-CN") + " 条"
  const count = reviewCount && (initialCursor || reviewCount === initial.length) ? ` ${reviewCount.toLocaleString("zh-CN")} 条` : ""
  const visible = previewLimit ? rows.slice(0, previewLimit) : rows
  const noMatch = filtered && !pending && !failed && !hasNextPage && !visible.length

  return <section aria-label="评价列表" className={previewLimit ? "min-w-0" : "overflow-hidden rounded-xl border border-border bg-card"}>
    <div className={previewLimit ? "" : "px-3 sm:px-5"}>
      <ReviewFilters choice={choice} tags={tags} status={status} change={change} />
    </div>
    {pending ? <p role="status" className="p-5 text-sm text-muted-foreground">正在加载评价…</p>
      : failed ? <div role="alert" className="px-4 py-3 text-sm">
        评价暂时无法加载。<button type="button" className="min-h-11 px-3 underline" onClick={() => void pages.refetch()}>重新加载</button>
      </div> : !visible.length ? <div className="px-3 py-5 text-center text-sm">
        <p>{hasNextPage ? "本批暂无可见评价" : filtered ? "暂无符合条件的评价" : "暂无可见评价"}</p>
        {filtered && <button type="button" className="mt-1 min-h-11 px-3 font-medium underline"
          onClick={event => {
            event.currentTarget.closest("section")?.querySelector("select")?.focus({ preventScroll: true })
            change({ tab: sort === "latest" ? "最新" : "全部", sort, tag: "" })
          }}>清除筛选</button>}
      </div> : visible.map(review => (
        <ReviewCard key={review.id} review={review} companyId={companyId} compact preview={!!previewLimit} detailQuery={query}
          onRead={previewLimit || loading || sessionUnavailable ? undefined : () => rememberReview(
            client, user?.id, companyId, review.id, tab, tag, depth, sort,
          )}
          className={`rounded-none border-0 border-b border-border py-4 shadow-none ${previewLimit ? "px-0 sm:px-0" : "px-3 sm:px-5 sm:py-5"}`} />
      ))}
    {previewLimit ? <Link href={noMatch ? path : href} className="flex min-h-12 items-center justify-center gap-1 text-sm font-medium hover:underline">
      {filtered && !noMatch ? "查看符合条件的评价" : `查看全部${count}评价`}<ChevronRight className="size-4" aria-hidden />
    </Link> : !pending && !failed && (hasNextPage || rows.length > 0) && <div className="px-3 py-2 text-center text-sm text-muted-foreground">
      {isFetchNextPageError && <p role="alert" className="mt-2 text-destructive">更多评价加载失败，已读内容仍保留。</p>}
      {hasNextPage ? <button type="button" disabled={isFetching} onClick={event => {
        focusAfter.current = event.detail === 0 ? { offset: rows.length, trigger: event.currentTarget } : null
        void fetchNextPage({ cancelRefetch: false })
      }} className="min-h-11 w-full rounded-lg font-medium text-foreground hover:bg-muted">
        {pages.isFetchingNextPage ? "正在加载…" : isFetchNextPageError ? "重试加载更多评价" : "加载更多评价"}
      </button> : <p className="py-2">{filtered ? "已显示全部筛选结果" : "已显示全部可见评价"}</p>}
    </div>}
  </section>
}
