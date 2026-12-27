import Link from "next/link"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { notFound } from "next/navigation"

import { ReviewCard } from "@/components/review/review-card"
import { ReviewAudience } from "@/components/review/review-audience"
import { ErrorState } from "@/components/common/error-state"
import { ReviewReturnLink } from "@/components/company/review-return-link"
import { WebButton } from "@/components/ui/web-button"
import { mapPublicReview } from "@/lib/review-mappers"
import { reviewSelection, reviewParams, type ReviewQuery } from "@/lib/review-filters"
import { getPublicCompanyHeader, getPublicReviewContext } from "@/lib/server/public-company-data"

export default async function ReviewDetailPage({ params, searchParams }: {
  params: Promise<{ id: string; reviewId: string }>
  searchParams: Promise<ReviewQuery>
}) {
  const [{ id, reviewId }, query] = await Promise.all([params, searchParams])
  const selection = reviewSelection(query)
  const detailQuery = reviewParams(selection)
  let company: Awaited<ReturnType<typeof getPublicCompanyHeader>>
  let context: Awaited<ReturnType<typeof getPublicReviewContext>>
  try {
    ;[company, context] = await Promise.all([
      getPublicCompanyHeader(id),
      getPublicReviewContext(id, reviewId, selection),
    ])
  } catch {
    return <ErrorState title="评价暂时不可用" message="评价加载失败，请稍后重试。" />
  }
  if (!company || !context) notFound()
  const { item: reviewItem, prevReview, nextReview, related } = context
  const review = mapPublicReview(reviewItem)
  const base = `/company/${encodeURIComponent(id)}`
  const detail = (key: string) => `${base}/reviews/${encodeURIComponent(key)}${detailQuery ? "?" + detailQuery : ""}`
  const city = reviewItem.city?.trim()
  const tags = Array.from(new Set(review.tags.filter(Boolean)))

  return (
    <ReviewAudience viewerId={context.viewerId}>
    <section className="mx-auto flex w-full min-w-0 max-w-section flex-col gap-4 px-4 pt-2 pb-8 [overflow-wrap:anywhere] sm:px-6 sm:pt-4">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
        <WebButton asChild variant="quiet" className="shrink-0 gap-1 px-1.5">
          <ReviewReturnLink companyId={id} reviewId={review.id} detailQuery={detailQuery}>
            <ChevronLeft className="size-4" aria-hidden />
            返回公司评价流
          </ReviewReturnLink>
        </WebButton>
        <h1 className="min-w-0 text-base font-semibold text-foreground">
          <Link href={base} className="inline-flex min-h-11 max-w-full items-center gap-1 hover:underline">
            <span className="min-w-0 text-balance">{company.shortName || company.name}</span>
            <ChevronRight className="size-4 shrink-0" aria-hidden />
          </Link>
          <span className="sr-only">评价详情</span>
        </h1>
      </header>

      <ReviewCard key={review.id} review={review} companyId={id} compact expanded showDetailLink={false} className="min-w-0" />

      {(city || tags.length > 0) && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm leading-6 text-muted-foreground">
          {city && <span className="min-w-0">{city}</span>}
          {tags.map(tag => <span key={tag} className="min-w-0">#{tag}</span>)}
        </div>
      )}

      <p id="followups" className="scroll-mt-24 text-xs leading-5 text-muted-foreground">
        首发 Beta 暂不开放公开追问。公司社区的讨论独立公开，请勿透露姓名、联系方式或具体团队信息。
      </p>

      {(prevReview || nextReview) && (
        <nav aria-label="相邻评价" className="grid grid-cols-2 gap-2">
          {prevReview && (
            <WebButton asChild variant="secondary" className="gap-1 px-1">
              <Link href={detail(prevReview.id)}>
                <ChevronLeft className="size-4" aria-hidden />
                上一条评价
              </Link>
            </WebButton>
          )}
          {nextReview && (
            <WebButton asChild variant="secondary" className="col-start-2 gap-1 px-1">
              <Link href={detail(nextReview.id)}>
                下一条评价
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            </WebButton>
          )}
        </nav>
      )}

      {related.length > 0 && (
        <section className="min-w-0 space-y-2">
          <h2 className="text-base font-semibold text-foreground">同公司的其他评价</h2>
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {related.map(item => (
              <Link key={item.id} href={detail(item.id)}
                className="flex min-h-11 min-w-0 items-center gap-3 px-4 py-3 hover:bg-muted">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm leading-6 font-medium text-foreground">{item.shortComment}</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {[item.jobCategory?.trim(), `有用 ${item.helpful}`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {Number.isFinite(item.score) && (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    <strong className="text-base text-foreground">{item.score.toFixed(1)}</strong> / 10
                  </span>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}
    </section>
    </ReviewAudience>
  )
}
