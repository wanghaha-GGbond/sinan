"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { isCompanyRatingResult, type CompanyRatingResult, type WorkStyle, type RatingBreakdown as PublicBreakdown } from "@sinan/shared"
import { formHeaders } from "@/lib/form-owner"
import { REVIEW_RATING_LABELS, type ReviewRatingDimensions } from "@/lib/review-ratings"

export const dimensions = Object.keys(REVIEW_RATING_LABELS) as (keyof ReviewRatingDimensions)[]
export type Rating = {
  role: string
  stars: number
  dimensions: ReviewRatingDimensions
  workStyle?: Partial<WorkStyle> | null
  skipStyle?: boolean
}

export class RatingSessionChanged extends Error {}

export function useCompanyRating(id: string, viewer: string | undefined) {
  const key = ["company-rating", id, viewer]
  const endpoint = `/api/companies/${encodeURIComponent(id)}/ratings`
  const query = useQuery<CompanyRatingResult>({
    queryKey: key, staleTime: 0, retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(endpoint, {
        cache: "no-store", signal,
        credentials: viewer ? "same-origin" : "omit",
        headers: viewer ? formHeaders(viewer) : undefined,
      })
      if (response.status === 401 || response.status === 409) throw new RatingSessionChanged()
      if (!response.ok) throw new Error("评分暂时无法加载")
      const data = await response.json()
      if (!isCompanyRatingResult(data)) throw new Error("评分数据格式有误")
      if (!viewer && data.mine) throw new RatingSessionChanged()
      return data
    },
  })
  return { key, endpoint, query }
}

export function RatingBreakdown({ summary }: { summary: PublicBreakdown }) {
  return <dl className="my-4 space-y-4">
    {dimensions.map(k => {
      const value = summary[k]
      return <div key={k} className="grid grid-cols-[auto_1fr_auto] items-center gap-4 text-sm">
        <dt className="min-w-18">{REVIEW_RATING_LABELS[k]}</dt>
        <dd className="col-span-2 flex items-center gap-3">
          <div className="h-1.5 flex-1 rounded-full bg-muted" aria-hidden>
            {value != null && <div className="h-full rounded-full bg-[var(--orbit)]" style={{ width: value * 20 + "%" }} />}
          </div>
          {value != null ? <strong className="tabular-nums">{value.toFixed(1)}</strong> : <span className="text-xs text-muted-foreground">暂无评分</span>}
        </dd>
      </div>
    })}
  </dl>
}

export function CompanyRatingOverview({ summary, companyId }: { summary?: PublicBreakdown; companyId: string }) {
  if (!summary || !dimensions.some(key => summary[key] != null)) return null
  return <section aria-labelledby="company-rating-breakdown" className="mt-4 border-t border-border pt-5">
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <h2 id="company-rating-breakdown" className="text-lg font-bold">分项评分</h2>
      <Link href={`/company/${encodeURIComponent(companyId)}/ratings`} className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--orbit)] hover:underline">
        参与打分 →
      </Link>
    </div>
    <p className="mt-1 text-xs leading-5 text-muted-foreground">
      来自独立打分和公开评价，满分 5 分。{process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && "含示例数据。"}
    </p>
    <RatingBreakdown summary={summary} />
  </section>
}
