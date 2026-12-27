import { expect, test } from "@playwright/test"

import {
  isAuthApiResponse,
  isMyRatingsPage,
  isMyReviewPage,
  isFollowReceipt,
  isForumFollows,
  isForumBadge,
  isForumInbox,
  isForumReadReceipt,
  isCompanyDetailApiResponse,
  isCompanySearchApiResponse,
  isDeleteAccountApiResponse,
  isResearchDetailApiResponse,
  isResearchListApiResponse,
  isReviewDetailApiResponse,
  isReviewListApiResponse,
  isReviewMutationApiResponse,
  isReviewUsefulApiResponse,
  reviewReportOutcome,
} from "../../../packages/shared/src/api-contracts"

import { myReviewPresentation } from "../../../packages/shared/src/my-review-presentation"

const company = {
  id: "company-1",
  name: "司南科技",
  registeredName: "司南科技有限公司",
  shortName: "司南",
  englishName: null,
  aliases: ["Sinan"],
  city: "杭州",
  industry: "软件服务",
  size: "100-300 人",
  financingStage: "A 轮",
  website: null,
  logoUrl: null,
  description: "公开公司简介",
  reviewStatus: "reviewable",
  claimedStatus: "unclaimed",
  verifiedIdentityCount: 0,
  source: "platform_seed",
  businessStatus: "存续",
  foundedDate: null,
  unifiedSocialCreditCode: null,
  registeredAddress: null,
  legalRepresentative: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  directionScore: 7.5,
  recommendationRate: 80,
  reviewCount: 2,
  riskTags: ["需核实"],
} as const

const review = {
  id: "review-1",
  companyId: company.id,
  departmentId: null,
  authorRole: "former_employee",
  authorLabel: "匿名过来人",
  title: "一段真实体验",
  content: "公开内容",
  summary: "一句话总结",
  directionScore: "7.5",
  recommendToJoin: true,
  employmentStatus: "离职员工",
  jobTitle: "工程师",
  city: "杭州",
  questionnaire: {},
  ratingDimensions: null,
  officeExperienceScore: null,
  usefulCount: 3,
  isUsefulByCurrentUser: false,
  discussionCount: 1,
  tags: ["流程清晰"],
  publicAuthor: {
    label: "匿名过来人",
    role: "former_employee",
    verificationLevel: "L1",
    verifiedForCompany: true,
  },
  status: "visible",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  reviewedAt: null,
} as const

const researchList = {
  generatedAt: "2026-01-01T00:00:00.000Z",
  summary: { companies: 1, observations: 2, usableObservations: 2, externalEvidence: 1 },
  companies: [{
    slug: "sinan",
    name: "司南科技",
    city: "杭州",
    industry: "软件服务",
    overallScore: 72,
    confidence: 60,
    funTag: "稳中有进",
    oneLine: "证据仍需持续补充。",
  }],
} as const

const researchDetail = {
  card: {
    name: "司南科技",
    city: "杭州",
    industry: "软件服务",
    recommendationTier: "谨慎考虑",
    oneLine: "证据仍需持续补充。",
    departments: ["研发"],
    candidateAdvice: "在面试中核实岗位边界。",
    opportunityDetails: [{ signal: "成长", basis: "公开资料", sourceUrl: "https://example.com/opportunity" }],
    riskDetails: [{ signal: "样本有限", basis: "当前样本较少", sourceUrl: "https://example.com/risk" }],
  },
  index: {
    overallScore: 72,
    confidence: 60,
    funTag: "稳中有进",
    components: { growth: { score: 72, confidence: 60, evidenceCount: 2, reasons: [], limitations: [] } },
    funIndices: { weekend: { score: 55, confidence: 40, evidenceCount: 1, reasons: [], limitations: ["样本有限"] } },
  },
  labels: { components: { growth: "成长动能" }, funIndices: { weekend: "双休可信" } },
} as const

test("Web and iOS accept the same core API response contracts", () => {
  expect(isAuthApiResponse({ user: { id: "user-1", displayName: "匿名用户", role: "user" }, token: "jwt" })).toBe(true)
  expect(isCompanySearchApiResponse({ companies: [company] })).toBe(true)
  expect(isCompanyDetailApiResponse({ company })).toBe(true)
  expect(isCompanyDetailApiResponse({ company: { ...company, ratingSampleCount: 0 } })).toBe(true)
  for (const ratingSampleCount of [-1, 1.5, "2", null]) {
    expect(isCompanyDetailApiResponse({ company: { ...company, ratingSampleCount } })).toBe(false)
  }
  expect(isReviewListApiResponse({ reviews: [review] })).toBe(true)
  expect(isReviewDetailApiResponse({ review })).toBe(true)
  expect(isReviewUsefulApiResponse({ usefulCount: 4, isUsefulByCurrentUser: true })).toBe(true)
  expect(isReviewMutationApiResponse({ review, message: "评价已提交" })).toBe(true)
  expect(isDeleteAccountApiResponse({ success: true })).toBe(true)
  expect(isResearchListApiResponse(researchList)).toBe(true)
  expect(
    isResearchListApiResponse({
      ...researchList,
      companies: [{ ...researchList.companies[0], overallScore: null }],
    }),
  ).toBe(true)
  expect(isResearchDetailApiResponse(researchDetail)).toBe(true)
})

test("company detail preserves per-question sample sizes without conflating skipped answers", () => {
  const detail = { ...company, ratingCount: 3, ratingBreakdown: { growth: 3.5, leader: null } }
  const accepts = (ratingDimensionCounts: unknown) =>
    isCompanyDetailApiResponse({ company: { ...detail, ratingDimensionCounts } })
  expect(accepts(undefined)).toBe(true)
  expect(accepts({ growth: 2, leader: 0 })).toBe(true)
  for (const bad of [null, [], { leader: 1 }, { growth: 0 }, { growth: 4 }, { growth: 1.5 }, { growth: -1 }, { growth: "2" }]) {
    expect(accepts(bad)).toBe(false)
  }
})

test("contract guards reject partial or incompatible responses", () => {
  const missingCompanyName: Record<string, unknown> = { ...company }
  delete missingCompanyName.name
  const malformedReview: Record<string, unknown> = { ...review, usefulCount: "3" }
  const malformedResearch: Record<string, unknown> = { ...researchList, companies: [{ ...researchList.companies[0], confidence: "60" }] }

  expect(isCompanySearchApiResponse({ companies: [missingCompanyName] })).toBe(false)
  expect(isReviewListApiResponse({ reviews: [malformedReview] })).toBe(false)
  expect(isResearchListApiResponse(malformedResearch)).toBe(false)
  expect(isDeleteAccountApiResponse({ success: "true" })).toBe(false)
})

test("both clients accept only a matching report receipt, including anonymous duplicate acknowledgements", () => {
  const request = { reviewId: "public-review", reason: "privacy" as const, anonymous: false }
  const receipt = {
    id: "72000000-0000-4000-8000-000000000001", reviewId: request.reviewId, status: "open",
    reason: "privacy", createdAt: "2026-12-26T18:54:21.973Z",
  }
  expect(reviewReportOutcome(receipt, 201, request)).toBe("submitted")
  expect(reviewReportOutcome({ ...receipt, reviewId: undefined }, 201, request)).toBe("submitted")
  expect(reviewReportOutcome(receipt, 200, request)).toBeNull()
  expect(reviewReportOutcome({ ...receipt, alreadyReported: true, reason: "other" }, 200, request)).toBe("duplicate")
  const anonymous = { ...receipt, alreadyReported: true, reason: undefined }
  expect(reviewReportOutcome(anonymous, 200, request)).toBeNull()
  expect(reviewReportOutcome(anonymous, 200, { ...request, anonymous: true })).toBe("duplicate")
  for (const invalid of [
    { reason: "other" }, { reviewId: "another" }, { reason: undefined }, { status: "dismissed" },
    { id: "" }, { error: "failed" }, { createdAt: "2026-02-30T00:00:00Z" }, { alreadyReported: true },
  ]) expect(reviewReportOutcome({ ...receipt, ...invalid }, 201, request)).toBeNull()
  for (const usefulCount of [-1, 1.5, "10", NaN, Infinity]) {
    expect(isReviewUsefulApiResponse({ usefulCount, isUsefulByCurrentUser: true })).toBe(false)
  }
})

test("follow labels and receipts must match the actual membership and requested change", () => {
  const id = "10000000-0000-4000-8000-000000000001", other = "10000000-0000-4000-8000-000000000002"
  const company = { id, name: "测试公司", shortName: null }
  const data = { companyIds: [id], companies: [company] }
  expect(isForumFollows(data)).toBe(true)
  expect(isForumFollows({ companyIds: [id] })).toBe(true)
  expect(isForumFollows({ companyIds: [], companies: [] })).toBe(true)
  for (const invalid of [
    { companyIds: [id, id] }, { companyIds: ["../other"] }, { ...data, error: "fail" },
    { ...data, companyIds: [other] }, { ...data, companies: [] }, { ...data, companies: null },
    { ...data, companies: [{ ...company, name: "  " }] }, { ...data, companies: [{ ...company, shortName: [] }] },
  ]) expect(isForumFollows(invalid)).toBe(false)
  const result = { companyId: id, following: false }
  expect(isFollowReceipt(result, id, false)).toBe(true)
  expect(isFollowReceipt(result, other, false)).toBe(false)
  expect(isFollowReceipt(result, id, true)).toBe(false)
  expect(isFollowReceipt({ ...result, error: "fail" }, id, false)).toBe(false)
})

test("inbox counts, locations, feedback and read receipts are checked before display", () => {
  const item = {
    id: "notice", title: "协作方式", postId: "post", replyId: "reply", feedback: null,
    kind: "reply", status: "visible", readAt: null, createdAt: "2026-01-01T00:00:00Z",
  }
  const page = { items: [item], unreadCount: 1, nextCursor: null }
  expect(isForumInbox(page)).toBe(true)
  expect(isForumInbox({ ...page, items: [{ ...item, kind: "moderation", feedback: "privacy", status: "hidden" }] })).toBe(true)
  expect(isForumInbox({ ...page, items: [item, item] })).toBe(false)
  expect(isForumInbox({ ...page, items: [], nextCursor: "repeat" })).toBe(false)
  for (const patch of [
    { kind: "unexpected" }, { status: "hidden" }, { replyId: null }, { postId: "../settings" },
    { title: " " }, { feedback: "constructor" }, { readAt: "yesterday" },
  ]) expect(isForumInbox({ ...page, items: [{ ...item, ...patch }] })).toBe(false)
  for (const unreadCount of [-1, 0.5, "3", 2 ** 55, Infinity]) expect(isForumBadge({ unreadCount })).toBe(false)
  expect(isForumBadge({ unreadCount: 0, error: "offline" })).toBe(false)
  expect(isForumReadReceipt({ ok: true }, item.id)).toBe(true)
  expect(isForumReadReceipt({ ok: true, id: item.id }, item.id)).toBe(true)
  expect(isForumReadReceipt({ ok: true, id: item.id })).toBe(false)
  expect(isForumReadReceipt({ ok: true, all: true }, item.id)).toBe(false)
  expect(isForumReadReceipt({ ok: true, all: true })).toBe(true)
  expect(isForumReadReceipt({ ok: true, error: "offline" })).toBe(false)
})

test("personal history keeps zero scores, distinguishes moderation and access, and rejects broken pages", () => {
  const review = {
    id: "review", companyId: "company", companyName: "公司", score: 0, title: "通勤体验", shortComment: " 通勤体验 ",
    helpful: 0, commentCount: 0, createdAt: "2026-12-01T00:00:00Z",
  }
  const rating = { companyId: "company", companyName: "公司", stars: 1, updatedAt: review.createdAt }
  const history = { reviews: [review], nextCursor: "older" }
  expect(isMyReviewPage(history)).toBe(true)
  expect(myReviewPresentation(review)).toMatchObject({ title: review.title, summary: "", label: "状态未知", canOpen: false })
  expect(myReviewPresentation({ ...review, title: "" }).title).toBe(review.title)
  for (const status of ["visible", "limited_visible"]) {
    expect(myReviewPresentation({ ...review, status }).canOpen).toBe(false)
    expect(myReviewPresentation({ ...review, status, canOpenPublicDetail: true }).canOpen).toBe(true)
  }
  for (const status of ["pending_review", "hidden", "rejected", "draft", "unknown", "deleted_by_author"]) {
    expect(myReviewPresentation({ ...review, status, canOpenPublicDetail: true }).canOpen).toBe(false)
  }
  for (const patch of [{ score: 11 }, { companyId: "" }, { createdAt: "invalid" }, { canOpenPublicDetail: "yes" }, { helpful: -1 }]) {
    expect(isMyReviewPage({ ...history, reviews: [{ ...review, ...patch }] })).toBe(false)
  }
  for (const nextCursor of ["", " ", "x".repeat(241), 1]) {
    expect(isMyReviewPage({ ...history, nextCursor })).toBe(false)
    expect(isMyRatingsPage({ ratings: [rating], nextCursor })).toBe(false)
  }
  expect(isMyRatingsPage({ ratings: [rating], nextCursor: null })).toBe(true)
  expect(isMyReviewPage({ reviews: [], nextCursor: "more" })).toBe(false)
  expect(isMyRatingsPage({ ratings: [], nextCursor: "more" })).toBe(false)
})
