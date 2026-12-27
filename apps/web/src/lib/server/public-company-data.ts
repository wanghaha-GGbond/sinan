import { and, eq, isNull, sql } from "drizzle-orm"
import { z } from "zod"

import { companyReviewNeighbors, companyReviewPage, neighborLinks } from "./company-review-page"
import { salaryWords, type ReviewSelection } from "@/lib/review-filters"
import { companies } from "@/db/schema/companies"
import { reviews } from "@/db/schema/reviews"
import { companyReviewHistoryCount, independentCompanyRatingCondition } from "./review-visibility"
import type { Company, CompanyListItem, Review, ReviewListItem } from "@/lib/types"
import { companies as mockCompanies } from "@/lib/mock-data"
import { toPublicCompanyView } from "@/lib/server/company-view"
import { toPublicReviewView } from "@/lib/server/review-view"
import { analyzePublicCBTI } from "@/lib/server/company-cbti"
import { ratingStyleSignals } from "./company-statistics"
import { ratingSummary, ratingSummaryFields } from "./ratings"
import { ratingSamples } from "@/db/schema/company-ratings"
import { summarizeCompanyDimensions } from "@/lib/server/company-dimensions"
import { extractPublicDimensionScores } from "@/lib/review-questionnaire"
import { getAuthUser } from "@/lib/server/auth"
import {
  findPublicReview,
  getBlockedReviewAuthorKeys,
  getPublicReviewMetadata,
  isReviewAuthorBlocked,
} from "@/lib/server/public-review-query"

export function mockCompanyToPublicView(company: Company): CompanyListItem {
  return {
    id: company.id,
    name: company.name,
    registeredName: company.registeredName ?? null,
    shortName: company.shortName,
    englishName: company.englishName ?? null,
    aliases: company.alias ?? null,
    city: company.city,
    industry: company.industry,
    size: company.size,
    financingStage: company.financingStage ?? company.stage ?? null,
    website: company.website ?? null,
    logoUrl: company.logoUrl ?? null,
    description: company.description ?? null,
    reviewStatus: company.reviewStatus === "pending_review" ? "pending_review" : "reviewable",
    claimedStatus: company.claimedStatus,
    verifiedIdentityCount: company.verifiedIdentityCount ?? 0,
    source: company.source === "platform_verified" ? "platform_verified" : company.source === "user_added" ? "user_added" : "platform_seed",
    businessStatus: company.businessStatus ?? null,
    foundedDate: company.foundedDate ?? null,
    unifiedSocialCreditCode: company.unifiedSocialCreditCode ?? null,
    registeredAddress: company.registeredAddress ?? null,
    legalRepresentative: company.legalRepresentative ?? null,
    createdAt: company.createdAt ?? "2026-01-01",
    updatedAt: company.updatedAt ?? company.createdAt ?? "2026-01-01",
    directionScore: company.directionScore,
    recommendationRate: company.recommendationRate,
    reviewCount: company.reviewCount,
    salaryRange: company.salaryRange,
    riskLevel: company.riskLevel,
    riskTags: company.riskTags,
    highlights: company.highlights,
    scoreDistribution: company.scoreDistribution,
    cbti: company.cbti,
    vibeTag: company.vibeTag,
  }
}

export function mockReviewToListItem(review: Review): ReviewListItem {
  const verificationLevel: "none" | "L1" | "L2" = review.trustLevel >= 2 ? "L2" : review.trustLevel >= 1 ? "L1" : "none"
  return {
    id: review.id,
    companyId: review.companyId,
    title: review.title,
    content: review.content,
    summary: review.shortComment,
    directionScore: String(review.score),
    recommendToJoin: review.score >= 7,
    employmentStatus: review.employmentStatus,
    jobTitle: review.jobCategory || review.role,
    city: review.city,
    authorRole: review.relation,
    authorLabel: review.role,
    usefulCount: review.helpful,
    isUsefulByCurrentUser: review.isUsefulByCurrentUser,
    discussionCount: review.commentCount,
    dimensionScores: review.questionnaire,
    publicAuthor: {
      label: "匿名过来人",
      role: review.relation,
      verificationLevel,
      verifiedForCompany: Boolean(review.verified),
    },
    status: "visible",
    createdAt: review.createdAt,
    tags: review.tags,
  }
}

export function getMockCompany(companyId: string) {
  return mockCompanies.find((company) => company.id === companyId) ?? null
}

function toReviewListItem(
  row: typeof reviews.$inferSelect,
  view: ReturnType<typeof toPublicReviewView>
): ReviewListItem {
  const tags = view.tags

  const dimensionScores = (() => {
    if (!row.questionnaire || typeof row.questionnaire !== "object" || Array.isArray(row.questionnaire)) return undefined
    return extractPublicDimensionScores(row.questionnaire) as ReviewListItem["dimensionScores"] | undefined
  })()

  return {
    id: view.id,
    companyId: view.companyId,
    title: view.title,
    content: view.content,
    summary: view.summary,
    directionScore: view.directionScore,
    recommendToJoin: view.recommendToJoin,
    employmentStatus: view.employmentStatus,
    jobTitle: view.jobTitle,
    city: view.city,
    authorRole: view.authorRole,
    authorLabel: view.authorLabel,
    usefulCount: view.usefulCount,
    isUsefulByCurrentUser: view.isUsefulByCurrentUser,
    discussionCount: view.discussionCount,
    dimensionScores,
    publicAuthor: view.publicAuthor,
    status: view.status,
    createdAt: view.createdAt,
    tags,
  }
}

// The forum and review routes only render the identity header. Avoid
// loading every questionnaire and computing company-wide statistics there.
export async function getPublicCompanyHeader(companyId: string, options?: { countReviews: boolean }): Promise<CompanyListItem | null> {
  if (!process.env.DATABASE_URL && process.env.NEXT_PUBLIC_APP_ENV !== "production") {
    const company = getMockCompany(companyId)
    return company ? mockCompanyToPublicView(company) : null
  }
  if (!z.guid().safeParse(companyId).success) return null
  const { db } = await import("@/db/client")
  const [record] = await db.select({
    company: companies,
    ...(options?.countReviews ? { total: companyReviewHistoryCount(companyId) } : {}),
  }).from(companies).where(and(
    eq(companies.id, companyId), eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt),
  )).limit(1)
  if (!record) return null
  const identity = toPublicCompanyView(record.company)
  return record.total == null ? identity : { ...identity, reviewCount: Number(record.total) }
}

function ratingFields(summary: Awaited<ReturnType<typeof ratingSummary>>) {
  return {
    employeeStars: summary?.stars,
    ratingCount: summary?.count,
    ratingDimensionCounts: summary?.dimensionCounts,
    // Only the already-computed public averages. Never embed a caller's vote.
    ratingBreakdown: summary ? {
      pay_worth: summary.pay_worth, growth: summary.growth, leader: summary.leader,
      overtime_truth: summary.overtime_truth, promise_delivery: summary.promise_delivery,
    } : undefined,
  }
}

// Fetch the public profile and its per-question aggregates in one snapshot.
// Comparisons never need to materialize individual surveys or author IDs.
export async function getComparisonCompany(companyId: string): Promise<CompanyListItem | null> {
  if (!process.env.DATABASE_URL) return getPublicCompanyHeader(companyId)
  if (!z.guid().safeParse(companyId).success) return null
  const { db } = await import("@/db/client")
  const [row] = await db.select({ company: companies, ...ratingSummaryFields() })
    .from(companies)
    .leftJoin(ratingSamples, eq(ratingSamples.companyId, companies.id))
    .where(and(eq(companies.id, companyId), eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt)))
    .groupBy(companies.id)
  if (!row) return null
  return { ...toPublicCompanyView(row.company), ...ratingFields(row) }
}

export async function getPublicCompanyDetail(companyId: string): Promise<CompanyListItem | null> {
  const company = await getPublicCompanyHeader(companyId)
  if (!company || !process.env.DATABASE_URL) return company
  const { db } = await import("@/db/client")
  const [summary, aggregateRows, signalRows] = await Promise.all([
    ratingSummary(companyId),
    db
      .select({
        styleResponses: ratingStyleSignals(companyId),
        avgDirection: sql<number>`round(avg(${reviews.directionScore})::numeric, 1)`,
        recommendCount: sql<number>`count(*) filter (where ${reviews.recommendToJoin} = true)`,
        totalCount: companyReviewHistoryCount(companyId),
        ratingCount: sql<number>`count(*)`,
        score0to2: sql<number>`count(*) filter (where ${reviews.directionScore} < 2)`,
        score2to4: sql<number>`count(*) filter (where ${reviews.directionScore} >= 2 and ${reviews.directionScore} < 4)`,
        score4to6: sql<number>`count(*) filter (where ${reviews.directionScore} >= 4 and ${reviews.directionScore} < 6)`,
        score6to8: sql<number>`count(*) filter (where ${reviews.directionScore} >= 6 and ${reviews.directionScore} < 8)`,
        score8to10: sql<number>`count(*) filter (where ${reviews.directionScore} >= 8)`,
      })
      .from(reviews)
      .where(
        and(
          eq(reviews.companyId, companyId),
          independentCompanyRatingCondition(),
        ),
      ),
    db
      .select({ authorUserId: reviews.authorUserId, directionScore: reviews.directionScore, questionnaire: reviews.questionnaire })
      .from(reviews)
      .where(
        and(
          eq(reviews.companyId, companyId),
          independentCompanyRatingCondition(),
        ),
      ),
  ])
  const aggregate = aggregateRows[0]

  const reviewCount = Number(aggregate?.totalCount ?? 0)
  const ratingSampleCount = Number(aggregate?.ratingCount ?? 0)

  return {
    ...company,
    directionScore: ratingSampleCount > 0 ? Number(aggregate?.avgDirection ?? 0) : 0,
    recommendationRate:
      ratingSampleCount > 0
        ? Math.round((Number(aggregate?.recommendCount ?? 0) / ratingSampleCount) * 100)
        : 0,
    reviewCount,
    ratingSampleCount,
    ...ratingFields(summary),
    salaryRange: null,
    riskTags: [],
    highlights: [],
    scoreDistribution: [
      { score: "0-2", count: Number(aggregate?.score0to2 ?? 0) },
      { score: "2-4", count: Number(aggregate?.score2to4 ?? 0) },
      { score: "4-6", count: Number(aggregate?.score4to6 ?? 0) },
      { score: "6-8", count: Number(aggregate?.score6to8 ?? 0) },
      { score: "8-10", count: Number(aggregate?.score8to10 ?? 0) },
    ],
    ...analyzePublicCBTI([...signalRows, ...aggregate.styleResponses]),
    dimensionSummary: summarizeCompanyDimensions(signalRows),
  }
}

export async function getPublicCompanyReviewPage(companyId: string, limit = 12) {
  const size = Math.min(Math.max(limit, 1), 50)
  if (!process.env.DATABASE_URL && process.env.NEXT_PUBLIC_APP_ENV !== "production") {
    const company = getMockCompany(companyId)
    // Offline fixtures have no next-page endpoint. Never call a partial
    // batch a complete set when applying filters in the browser.
    return { reviews: company ? company.reviews.map(mockReviewToListItem) : [], nextCursor: null, viewerId: undefined }
  }

  if (!z.guid().safeParse(companyId).success) return { reviews: [], nextCursor: null, viewerId: undefined }
  const reader = getAuthUser()
  const { visibleRows, metadata, nextCursor } = await companyReviewPage(companyId, "useful", size, reader)
  return {
    viewerId: (await reader)?.userId ?? null,
    reviews: visibleRows.map(row => toReviewListItem(row, toPublicReviewView(row, metadata.get(row.id)))),
    nextCursor,
  }
}

export async function getPublicReviewContext(companyId: string, reviewId: string, selection: ReviewSelection) {
  if (!process.env.DATABASE_URL && process.env.NEXT_PUBLIC_APP_ENV !== "production") {
    const company = getMockCompany(companyId)
    const review = company?.reviews.find(item => item.id === reviewId)
    if (!company || !review) return null
    const visible = company.reviews.filter(row => {
      if (selection.tag && !row.tags.includes(selection.tag)) return false
      if (selection.filter === "low") return row.score <= 6.5
      return selection.filter !== "salary" || salaryWords.test(row.title + " " + row.content)
    }).sort((a, b) => (selection.sort === "useful" ? b.helpful - a.helpful : 0) || b.createdAt.localeCompare(a.createdAt))
    const index = visible.findIndex(item => item.id === reviewId)
    const links = index < 0 ? neighborLinks([], []) : neighborLinks(visible.slice(0, index).reverse(), visible.slice(index + 1))
    return { item: mockReviewToListItem(review), viewerId: undefined, ...links }
  }

  if (!z.guid().safeParse(companyId).success || !z.guid().safeParse(reviewId).success) return null
  const [row, authUser] = await Promise.all([findPublicReview(reviewId, companyId), getAuthUser()])
  if (!row) return null
  const blockedAuthors = await getBlockedReviewAuthorKeys(authUser?.userId)
  if (isReviewAuthorBlocked(row, blockedAuthors)) return null
  const [metadata, links] = await Promise.all([
    getPublicReviewMetadata([row], authUser?.userId),
    companyReviewNeighbors(companyId, reviewId, selection, authUser?.userId),
  ])
  return { item: toReviewListItem(row, toPublicReviewView(row, metadata.get(row.id))), viewerId: authUser?.userId ?? null, ...links }
}
