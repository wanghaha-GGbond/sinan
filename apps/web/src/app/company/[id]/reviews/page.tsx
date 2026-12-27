import Link from "next/link"
import { notFound } from "next/navigation"

import { CompanyReviewFeed } from "@/components/company/company-review-feed"
import { CompanyPageHeader } from "@/components/company/company-page-header"
import { ReviewAudience } from "@/components/review/review-audience"
import { ErrorState } from "@/components/common/error-state"
import { WebButton } from "@/components/ui/web-button"
import { reviewSelection, type ReviewQuery } from "@/lib/review-filters"
import { mapPublicReview } from "@/lib/review-mappers"
import { getPublicCompanyHeader, getPublicCompanyReviewPage } from "@/lib/server/public-company-data"

export default async function CompanyReviewsPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<ReviewQuery>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const { sort, filter, tag } = reviewSelection(query)
  let company: Awaited<ReturnType<typeof getPublicCompanyHeader>>
  let reviews: Awaited<ReturnType<typeof getPublicCompanyReviewPage>>
  try {
    ;[company, reviews] = await Promise.all([
      getPublicCompanyHeader(id, { countReviews: true }),
      getPublicCompanyReviewPage(id),
    ])
  } catch {
    return <ErrorState title="评价暂时不可用" message="真实评价加载失败，请稍后重试。" />
  }
  if (!company) notFound()
  const mappedReviews = reviews.reviews.map(mapPublicReview)
  const hasReviews = (company.reviewCount ?? 0) > 0

  return (
    <ReviewAudience viewerId={reviews.viewerId}>
    <section className="min-h-[calc(100vh-160px)] bg-background px-4 pb-6 pt-3 sm:px-8 sm:pt-2"><div className="mx-auto w-full max-w-page">
      <CompanyPageHeader company={company} active="评价" />
      <div className="mt-4 sm:mt-6">
      {mappedReviews.length === 0 && !reviews.nextCursor ? (
        <div className="rounded-xl border border-border bg-card px-4 py-10 text-center"><h2 className="text-lg font-semibold">{hasReviews ? "暂无可查看的评价" : "还没有公开评价"}</h2><p className="mt-2 text-sm text-muted-foreground">分享你在{company.name}的工作经历。</p><WebButton asChild className="mt-5"><Link href={`/submit/review?companyId=${encodeURIComponent(company.id)}`}>{hasReviews ? "写评价" : "写第一条评价"}</Link></WebButton></div>
      ) : (
        <CompanyReviewFeed key={JSON.stringify([company.id, sort, filter, tag])} companyId={company.id}
          reviews={mappedReviews} initialCursor={reviews.nextCursor}
          initialFilter={filter} initialSort={sort} initialTag={tag} />
      )}
      </div></div></section>
    </ReviewAudience>
  )
}
