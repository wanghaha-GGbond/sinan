// Runtime-checked response contracts shared by Web and iOS.
//
// These guards intentionally validate the fields consumed by both clients.
// A server response that changes shape must fail as an API error instead of
// silently rendering partial or fabricated content in the native app.

import { isCBTIProfile, isCBTIProgress, isWorkStyle, workStyleQuestions, type CBTIProfile, type CBTIProgress, type WorkStyle } from "./work-style"

export type ApiUser = {
  id: string
  displayName: string | null
  role: string
  trustLevel?: number
}

export type AuthApiResponse = {
  user: ApiUser | null
  token?: string
}

export type RegistrationCodeReceipt = { message: string; retryAfter: number }

export function isRegistrationCodeReceipt(value: unknown, status: number): value is RegistrationCodeReceipt {
  return status === 202 && isRecord(value) && !("error" in value) &&
    isString(value.message) && !!value.message.trim() &&
    isNumber(value.retryAfter) && Number.isSafeInteger(value.retryAfter) &&
    value.retryAfter > 0 && value.retryAfter <= 3600
}

// The registration endpoint returns Retry-After in seconds. Fall back to
// its normal resend interval when a proxy omits that header.
export function registrationRetryAfter(header: string | null) {
  const raw = header?.trim()
  if (!raw || !/^\d+$/.test(raw)) return 60
  const seconds = Number(raw)
  return seconds > 0 ? Math.min(seconds, 3600) : 60
}

export type FollowedCompany = { id: string; name: string; shortName: string | null }
export type ForumFollows = { companyIds: string[]; companies?: FollowedCompany[] }
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isForumFollows(data: unknown): data is ForumFollows {
  if (!isRecord(data) || "error" in data) return false
  const { companyIds, companies } = data
  if (!Array.isArray(companyIds) || !companyIds.every(id => isString(id) && uuidPattern.test(id)) ||
      new Set(companyIds).size !== companyIds.length) return false
  // The optional projection must match the authenticated ID list exactly.
  return companies === undefined || (Array.isArray(companies) && companies.length === companyIds.length &&
    companies.every((item, index) => isRecord(item) && item.id === companyIds[index] &&
      isString(item.name) && item.name.trim().length > 0 && isNullableString(item.shortName)))
}

export function isFollowReceipt(data: unknown, companyId: string, following: boolean): data is { companyId: string; following: boolean } {
  return isRecord(data) && !("error" in data) && uuidPattern.test(companyId) &&
    data.companyId === companyId && data.following === following
}

export const feedbackLabels = {
  privacy: "请移除姓名、联系方式等可识别个人的信息。",
  conduct: "请描述具体事件，避免对个人作攻击性评价。",
  context: "请补充亲身经历，或把不确定的内容改成具体问题。",
  promotion: "请移除广告、引流链接或重复推广内容。",
}

export type ForumNotice = {
  id: string; postId: string; replyId: string | null; title: string; kind: "moderation" | "reply"
  status: string; feedback: keyof typeof feedbackLabels | null; createdAt: string; readAt: string | null
}
export type ForumInbox = { items: ForumNotice[]; unreadCount: number; nextCursor: string | null }

export function isForumBadge(data: unknown): data is Record<string, unknown> & { unreadCount: number } {
  return isRecord(data) && !("error" in data) && isNumber(data.unreadCount) &&
    Number.isSafeInteger(data.unreadCount) && data.unreadCount >= 0
}

function noticeId(id: unknown): id is string {
  return isString(id) && /^[a-z0-9_-]{1,128}$/i.test(id)
}

function noticeDate(date: unknown) {
  return isString(date) && /^\d{4}-\d{2}-\d{2}T/.test(date) && Number.isFinite(Date.parse(date))
}

export function isForumInbox(data: unknown): data is ForumInbox {
  if (!isForumBadge(data) || !Array.isArray(data.items)) return false
  const cursor = data.nextCursor
  if (cursor !== null && (!isString(cursor) || !cursor.trim() || cursor.length > 1024 || !data.items.length)) return false
  const seen = new Set<string>()
  return data.items.every(item => {
    if (!isRecord(item) || !noticeId(item.id) || seen.has(item.id) || !noticeId(item.postId)) return false
    seen.add(item.id)
    if (!isString(item.title) || !item.title.trim() || !noticeDate(item.createdAt) ||
        (item.readAt !== null && !noticeDate(item.readAt))) return false
    if (item.kind === "reply") return item.status === "visible" && noticeId(item.replyId) && item.feedback === null
    return item.kind === "moderation" && (item.replyId === null || noticeId(item.replyId)) &&
      isString(item.status) && ["visible", "hidden", "rejected", "pending_review"].includes(item.status) &&
      (item.feedback === null || (isString(item.feedback) && Object.hasOwn(feedbackLabels, item.feedback)))
  })
}

// Earlier servers only returned ok. If a target is present it must match
// the exact requested action, including the distinction between one and all.
export function isForumReadReceipt(data: unknown, id?: string): data is { ok: true } {
  if (!isRecord(data) || "error" in data || data.ok !== true) return false
  if (!("id" in data) && !("all" in data)) return true
  return id === undefined ? data.all === true && !("id" in data) : data.id === id && !("all" in data)
}

export const starValues = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5] as const
export const ratingDimensionKeys = ["pay_worth", "growth", "leader", "overtime_truth", "promise_delivery"] as const
type RatingKey = (typeof ratingDimensionKeys)[number]
export type RatingBreakdown = Partial<Record<RatingKey, number | null>>
export type RatingDimensionCounts = Partial<Record<RatingKey, number>>
export type EmployeeRating = {
  workStyle?: WorkStyle | null
  role: "current_employee" | "former_employee" | "intern"
  stars: number
  dimensions: Record<RatingKey, number>
}
export type CompanyRatingResult = {
  mine: EmployeeRating | null
  summary: { count: number; stars: number | null; dimensionCounts?: RatingDimensionCounts } & RatingBreakdown
}

export type CompanyApiItem = {
  cbti?: CBTIProfile
  cbtiProgress?: CBTIProgress
  ratingBreakdown?: RatingBreakdown
  ratingDimensionCounts?: RatingDimensionCounts
  employeeStars?: number | null
  ratingCount?: number
  id: string
  name: string
  registeredName: string | null
  shortName: string | null
  englishName: string | null
  aliases: string[] | null
  city: string
  industry: string
  size: string | null
  financingStage: string | null
  website: string | null
  logoUrl: string | null
  description: string | null
  reviewStatus: "pending_review" | "reviewable" | "rejected"
  claimedStatus: "unclaimed" | "claimed"
  verifiedIdentityCount: number
  source: "platform_seed" | "user_added" | "platform_verified" | "import"
  businessStatus: string | null
  foundedDate: string | null
  unifiedSocialCreditCode: string | null
  registeredAddress: string | null
  legalRepresentative: string | null
  createdAt: string
  updatedAt: string
  directionScore?: number
  recommendationRate?: number
  reviewCount?: number
  ratingSampleCount?: number
  salaryRange?: string | null
  riskLevel?: string
  riskTags?: string[]
  highlights?: string[]
}

export type ReviewApiItem = {
  id: string
  companyId: string
  departmentId?: string | null
  authorRole: string
  authorLabel: string
  title: string
  content: string | null
  summary?: string | null
  directionScore: string
  recommendToJoin?: boolean | null
  employmentStatus?: string | null
  jobTitle?: string | null
  city?: string | null
  questionnaire?: Record<string, unknown> | null
  ratingDimensions?: Record<string, unknown> | null
  officeExperienceScore?: string | null
  usefulCount: number
  isUsefulByCurrentUser?: boolean
  discussionCount: number
  tags: string[] | null
  publicAuthor: {
    label: string
    role: string
    verificationLevel: "none" | "L1" | "L2"
    verifiedForCompany: boolean
  }
  status: string
  createdAt: string
  updatedAt?: string
  reviewedAt?: string | null
}

export type ResearchListItem = {
  slug: string
  name: string
  city: string
  industry: string
  overallScore: number | null
  confidence: number
  funTag: string
  oneLine: string
}

export type ResearchSummary = {
  companies: number
  observations: number
  usableObservations: number
  externalEvidence: number
}

export type ResearchListApiResponse = {
  generatedAt: string
  summary: ResearchSummary
  companies: ResearchListItem[]
}

export type ResearchScoreDetail = {
  score: number
  confidence: number
  evidenceCount: number
  reasons?: string[]
  limitations: string[]
}

export type ResearchReport = {
  card: {
    name: string
    city: string
    industry: string
    recommendationTier: string
    oneLine: string
    departments: string[]
    candidateAdvice: string
    opportunityDetails: Array<{ signal: string; basis: string; sourceUrl: string }>
    riskDetails: Array<{ signal: string; basis: string; sourceUrl: string }>
  }
  index: {
    overallScore: number | null
    confidence: number
    funTag: string
    components: Record<string, ResearchScoreDetail>
    funIndices: Record<string, ResearchScoreDetail>
  }
  labels: { components: Record<string, string>; funIndices: Record<string, string> }
}

export type CompanySearchApiResponse = { companies: CompanyApiItem[] }
export type CompanyDetailApiResponse = { company: CompanyApiItem }
export type ReviewListApiResponse = { reviews: ReviewApiItem[] }
export type ReviewDetailApiResponse = { review: ReviewApiItem }
export type ReviewUsefulApiResponse = {
  usefulCount: number
  isUsefulByCurrentUser: boolean
}
export type ReviewMutationApiResponse = { review: ReviewApiItem; message: string }
export type DeleteAccountApiResponse = { success: true }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === "string"
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean"
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString)
}

function hasString(record: Record<string, unknown>, key: string) {
  return isString(record[key])
}

function hasNullableString(record: Record<string, unknown>, key: string) {
  return isNullableString(record[key])
}

function isApiUser(value: unknown): value is ApiUser {
  if (!isRecord(value)) return false
  return (
    hasString(value, "id") &&
    hasNullableString(value, "displayName") &&
    hasString(value, "role") &&
    (value.trustLevel === undefined || isNumber(value.trustLevel))
  )
}

export function isAuthApiResponse(value: unknown): value is AuthApiResponse {
  if (!isRecord(value) || !(value.user === null || isApiUser(value.user))) return false
  return value.token === undefined || isString(value.token)
}

// Aggregates may be fractional and older servers can omit the breakdown.
// A personal rating always contains all five answers in half-star steps.
function validBreakdown(value: Record<string, unknown>) {
  return ratingDimensionKeys.every(key => {
    const score = value[key]
    return score == null || (isNumber(score) && score >= 0.5 && score <= 5)
  })
}

// A long review can skip questions. Only compare a count with the score
// for the same dimension, never infer it from the overall sample size.
function validDimensionCounts(counts: unknown, total: unknown, scores: unknown) {
  if (counts === undefined) return true
  if (!isRecord(counts) || !isNumber(total) || !Number.isSafeInteger(total) || total < 0 || !isRecord(scores)) return false
  return ratingDimensionKeys.every(key => {
    const size = counts[key]
    return size === undefined || (isNumber(size) && Number.isSafeInteger(size) && size >= 0 &&
      size <= total && (size === 0) === (scores[key] == null))
  })
}

export function isStar(value: unknown): value is number {
  return starValues.some(stars => stars === value)
}

export function isCompanyRatingResult(value: unknown): value is CompanyRatingResult {
  if (!isRecord(value) || !isRecord(value.summary)) return false
  const { summary, mine } = value
  const { count, stars } = summary
  if (!isNumber(count) || !Number.isSafeInteger(count) || count < 0 || !validBreakdown(summary)) return false
  if (!validDimensionCounts(summary.dimensionCounts, count, summary)) return false
  if (!count) return stars === null && mine === null && ratingDimensionKeys.every(key => summary[key] == null)
  // A zero direction score from a long review contributes a legitimate zero.
  if (!isNumber(stars) || stars < 0 || stars > 5) return false
  if (mine === null) return true
  if (!isRecord(mine) || !isStar(mine.stars) || (mine.workStyle != null && !isWorkStyle(mine.workStyle)) ||
      !isString(mine.role) || !["current_employee", "former_employee", "intern"].includes(mine.role)) return false
  const answers = mine.dimensions
  return isRecord(answers) && ratingDimensionKeys.every(key => isStar(answers[key]))
}

// Long reviews may omit dimensions. Never label the overall number of
// voters as the number who answered an individual question.
export function ratingComparison({ mine, summary }: CompanyRatingResult) {
  if (!mine) return []
  return ratingDimensionKeys.map(key => {
    const count = summary.dimensionCounts?.[key] ?? null
    const average = summary.count < 2 || (count !== null && count < 2) ? null : summary[key] ?? null
    return { key, mine: mine.dimensions[key], average, count }
  })
}

export function confirmsRating(value: unknown, input: { role: string; stars: number; dimensions: Partial<EmployeeRating["dimensions"]>; workStyle?: WorkStyle | null }): value is CompanyRatingResult {
  if (!isCompanyRatingResult(value)) return false
  const { mine } = value
  return mine !== null && mine.role === input.role && mine.stars === input.stars &&
    ratingDimensionKeys.every(key => mine.dimensions[key] === input.dimensions[key]) &&
    (input.workStyle === undefined || (input.workStyle === null ? mine.workStyle === null
      : workStyleQuestions.every(({ key }) => mine.workStyle?.[key] === input.workStyle?.[key])))
}

export function isCompanyApiItem(value: unknown): value is CompanyApiItem {
  if (!isRecord(value)) return false

  const validStatus = ["pending_review", "reviewable", "rejected"].includes(String(value.reviewStatus))
  const validClaim = ["unclaimed", "claimed"].includes(String(value.claimedStatus))
  const validSource = ["platform_seed", "user_added", "platform_verified", "import"].includes(String(value.source))

  return (
    (value.cbti === undefined || isCBTIProfile(value.cbti)) &&
    (value.cbtiProgress === undefined || isCBTIProgress(value.cbtiProgress)) &&
    (value.ratingBreakdown === undefined || (isRecord(value.ratingBreakdown) && validBreakdown(value.ratingBreakdown))) &&
    validDimensionCounts(value.ratingDimensionCounts, value.ratingCount, value.ratingBreakdown) &&
    (value.employeeStars == null || (typeof value.employeeStars === "number" && value.employeeStars >= 0 && value.employeeStars <= 5)) &&
    (value.ratingCount === undefined || (Number.isSafeInteger(value.ratingCount) && Number(value.ratingCount) >= 0)) &&
    hasString(value, "id") &&
    hasString(value, "name") &&
    hasNullableString(value, "registeredName") &&
    hasNullableString(value, "shortName") &&
    hasNullableString(value, "englishName") &&
    (value.aliases === null || isStringArray(value.aliases)) &&
    hasString(value, "city") &&
    hasString(value, "industry") &&
    hasNullableString(value, "size") &&
    hasNullableString(value, "financingStage") &&
    hasNullableString(value, "website") &&
    hasNullableString(value, "logoUrl") &&
    hasNullableString(value, "description") &&
    validStatus &&
    validClaim &&
    isNumber(value.verifiedIdentityCount) &&
    validSource &&
    hasNullableString(value, "businessStatus") &&
    hasNullableString(value, "foundedDate") &&
    hasNullableString(value, "unifiedSocialCreditCode") &&
    hasNullableString(value, "registeredAddress") &&
    hasNullableString(value, "legalRepresentative") &&
    hasString(value, "createdAt") &&
    hasString(value, "updatedAt") &&
    (value.directionScore === undefined || isNumber(value.directionScore)) &&
    (value.recommendationRate === undefined || isNumber(value.recommendationRate)) &&
    (value.reviewCount === undefined || isNumber(value.reviewCount)) &&
    (value.ratingSampleCount === undefined || (isNumber(value.ratingSampleCount) && Number.isInteger(value.ratingSampleCount) && value.ratingSampleCount >= 0)) &&
    (value.salaryRange === undefined || hasNullableString(value, "salaryRange")) &&
    (value.riskLevel === undefined || isString(value.riskLevel)) &&
    (value.riskTags === undefined || isStringArray(value.riskTags)) &&
    (value.highlights === undefined || isStringArray(value.highlights))
  )
}

export function isCompanySearchApiResponse(value: unknown): value is CompanySearchApiResponse {
  return isRecord(value) && Array.isArray(value.companies) && value.companies.every(isCompanyApiItem)
}

export function isCompanyDetailApiResponse(value: unknown): value is CompanyDetailApiResponse {
  return isRecord(value) && isCompanyApiItem(value.company)
}

function isPublicAuthor(value: unknown): value is ReviewApiItem["publicAuthor"] {
  if (!isRecord(value)) return false
  return (
    hasString(value, "label") &&
    hasString(value, "role") &&
    ["none", "L1", "L2"].includes(String(value.verificationLevel)) &&
    isBoolean(value.verifiedForCompany)
  )
}

export function isReviewApiItem(value: unknown): value is ReviewApiItem {
  if (!isRecord(value)) return false
  return (
    hasString(value, "id") &&
    hasString(value, "companyId") &&
    hasString(value, "authorRole") &&
    hasString(value, "authorLabel") &&
    hasString(value, "title") &&
    hasNullableString(value, "content") &&
    (value.summary === undefined || hasNullableString(value, "summary")) &&
    hasString(value, "directionScore") &&
    (value.recommendToJoin === undefined || value.recommendToJoin === null || isBoolean(value.recommendToJoin)) &&
    (value.employmentStatus === undefined || hasNullableString(value, "employmentStatus")) &&
    (value.jobTitle === undefined || hasNullableString(value, "jobTitle")) &&
    (value.city === undefined || hasNullableString(value, "city")) &&
    (value.questionnaire === undefined || value.questionnaire === null || isRecord(value.questionnaire)) &&
    (value.ratingDimensions === undefined || value.ratingDimensions === null || isRecord(value.ratingDimensions)) &&
    (value.officeExperienceScore === undefined || hasNullableString(value, "officeExperienceScore")) &&
    isNumber(value.usefulCount) &&
    (value.isUsefulByCurrentUser === undefined || isBoolean(value.isUsefulByCurrentUser)) &&
    isNumber(value.discussionCount) &&
    (value.tags === null || isStringArray(value.tags)) &&
    isPublicAuthor(value.publicAuthor) &&
    hasString(value, "status") &&
    hasString(value, "createdAt") &&
    (value.updatedAt === undefined || hasString(value, "updatedAt")) &&
    (value.reviewedAt === undefined || hasNullableString(value, "reviewedAt"))
  )
}

export function isReviewListApiResponse(value: unknown): value is ReviewListApiResponse {
  return isRecord(value) && Array.isArray(value.reviews) && value.reviews.every(isReviewApiItem)
}

export function isReviewDetailApiResponse(value: unknown): value is ReviewDetailApiResponse {
  return isRecord(value) && isReviewApiItem(value.review)
}

export const REPORT_REASONS = [
  { id: "personal_attack", label: "人身攻击 / 辱骂" },
  { id: "privacy", label: "泄露个人隐私或商业秘密" },
  { id: "rumor", label: "恶意造谣 / 与事实明显不符" },
  { id: "mob", label: "煽动网暴 / 群体对立" },
  { id: "leader_dox", label: "公开领导姓名 / 联系方式" },
  { id: "ai_spam", label: "AI 批量垃圾内容" },
  { id: "competitor", label: "竞品恶意刷评" },
  { id: "company_astro", label: "公司控评 / 水军" },
  { id: "duplicate", label: "重复内容" },
  { id: "other", label: "其他原因" },
] as const

export type ReportReasonId = (typeof REPORT_REASONS)[number]["id"]

// A transport success is not proof that the current report was accepted.
// Legacy servers may omit reviewId. A shared device is not proof of the
// first reporter's identity, so a duplicate guest receipt may omit reason.
export function reviewReportOutcome(
  data: unknown, status: number, expected: { reviewId: string; reason: ReportReasonId; anonymous: boolean },
): "submitted" | "duplicate" | null {
  if (!isRecord(data) || "error" in data ||
      typeof data.id !== "string" || !uuidPattern.test(data.id) ||
      (data.reviewId !== undefined && data.reviewId !== expected.reviewId) ||
      typeof data.createdAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(data.createdAt) ||
      !Number.isFinite(Date.parse(data.createdAt)) ||
      new Date(data.createdAt).toISOString().slice(0, 19) !== data.createdAt.slice(0, 19)) return null
  if (status === 201 && (data.alreadyReported === undefined || data.alreadyReported === false) &&
      data.status === "open" && data.reason === expected.reason) return "submitted"
  if (status === 200 && data.alreadyReported === true &&
      typeof data.status === "string" && ["open", "reviewing", "actioned", "dismissed"].includes(data.status) &&
      ((expected.anonymous && data.reason === undefined) || REPORT_REASONS.some(item => item.id === data.reason))) return "duplicate"
  return null
}

export function isReviewUsefulApiResponse(value: unknown): value is ReviewUsefulApiResponse {
  return isRecord(value) && !("error" in value) && isNumber(value.usefulCount) && Number.isSafeInteger(value.usefulCount) && value.usefulCount >= 0 && isBoolean(value.isUsefulByCurrentUser)
}

export function isReviewMutationApiResponse(value: unknown): value is ReviewMutationApiResponse {
  return isRecord(value) && isReviewApiItem(value.review) && hasString(value, "message")
}

function isResearchListItem(value: unknown): value is ResearchListItem {
  if (!isRecord(value)) return false
  return (
    hasString(value, "slug") &&
    hasString(value, "name") &&
    hasString(value, "city") &&
    hasString(value, "industry") &&
    (value.overallScore === null || isNumber(value.overallScore)) &&
    isNumber(value.confidence) &&
    hasString(value, "funTag") &&
    hasString(value, "oneLine")
  )
}

export function isResearchListApiResponse(value: unknown): value is ResearchListApiResponse {
  if (!isRecord(value) || !hasString(value, "generatedAt") || !isRecord(value.summary)) return false
  const summary = value.summary
  return (
    isNumber(summary.companies) &&
    isNumber(summary.observations) &&
    isNumber(summary.usableObservations) &&
    isNumber(summary.externalEvidence) &&
    Array.isArray(value.companies) &&
    value.companies.every(isResearchListItem)
  )
}

function isResearchScoreDetail(value: unknown): value is ResearchScoreDetail {
  if (!isRecord(value) || !isNumber(value.score) || !isNumber(value.confidence) || !isNumber(value.evidenceCount)) return false
  return (
    (value.reasons === undefined || isStringArray(value.reasons)) &&
    isStringArray(value.limitations)
  )
}

function isResearchDetailCard(value: unknown): value is ResearchReport["card"] {
  if (!isRecord(value)) return false
  const isEvidenceList = (items: unknown): boolean =>
    Array.isArray(items) &&
    items.every((item) => isRecord(item) && hasString(item, "signal") && hasString(item, "basis") && hasString(item, "sourceUrl"))
  return (
    hasString(value, "name") &&
    hasString(value, "city") &&
    hasString(value, "industry") &&
    hasString(value, "recommendationTier") &&
    hasString(value, "oneLine") &&
    isStringArray(value.departments) &&
    hasString(value, "candidateAdvice") &&
    isEvidenceList(value.opportunityDetails) &&
    isEvidenceList(value.riskDetails)
  )
}

export function isResearchDetailApiResponse(value: unknown): value is ResearchReport {
  if (!isRecord(value) || !isResearchDetailCard(value.card) || !isRecord(value.index) || !isRecord(value.labels)) return false
  const index = value.index
  const labels = value.labels
  const isScoreMap = (items: unknown): boolean =>
    isRecord(items) && Object.values(items).every(isResearchScoreDetail)
  const isLabelMap = (items: unknown): boolean =>
    isRecord(items) && Object.values(items).every(isString)
  return (
    (index.overallScore === null || isNumber(index.overallScore)) &&
    isNumber(index.confidence) &&
    isScoreMap(index.components) &&
    isScoreMap(index.funIndices) &&
    isLabelMap(labels.components) &&
    isLabelMap(labels.funIndices)
  )
}

export function isDeleteAccountApiResponse(value: unknown): value is DeleteAccountApiResponse {
  return isRecord(value) && value.success === true
}

// URL cursors are opaque, but an empty page with a next link cannot make progress.
function validHistoryCursor(cursor: unknown, count: number) {
  return cursor === null || (count > 0 && isString(cursor) && /^[a-zA-Z0-9_-]{1,240}$/.test(cursor))
}

export type MyReview = {
  id: string
  companyId: string
  companyName: string
  title: string
  // Older dashboard responses include neither field. They cannot vouch for a public link.
  status?: string
  canOpenPublicDetail?: boolean
  score: number
  shortComment: string
  helpful: number
  commentCount: number
  createdAt: string
}

export type MyReviewPage = { reviews: MyReview[]; nextCursor: string | null }

export function isMyReviewPage(value: unknown): value is MyReviewPage {
  return isRecord(value) && !("error" in value) && Array.isArray(value.reviews)
    && validHistoryCursor(value.nextCursor, value.reviews.length) && value.reviews.every(item =>
      isRecord(item) && isString(item.id) && !!item.id.trim()
      && isString(item.companyId) && !!item.companyId.trim()
      && isString(item.companyName) && isString(item.title) && isString(item.shortComment)
      && (item.status === undefined || isString(item.status))
      && (item.canOpenPublicDetail === undefined || isBoolean(item.canOpenPublicDetail))
      && isNumber(item.score) && item.score >= 0 && item.score <= 10
      && isNumber(item.helpful) && Number.isSafeInteger(item.helpful) && item.helpful >= 0
      && isNumber(item.commentCount) && Number.isSafeInteger(item.commentCount) && item.commentCount >= 0
      && isString(item.createdAt) && Number.isFinite(Date.parse(item.createdAt)))
}

// History is private. Do not include roles, employment details or author IDs.
export type MyCompanyRating = {
  companyId: string
  companyName: string
  stars: number
  updatedAt: string
}

export type MyRatingsPage = {
  ratings: MyCompanyRating[]
  nextCursor: string | null
}

export function isMyRatingsPage(value: unknown): value is MyRatingsPage {
  return isRecord(value) && !("error" in value) && Array.isArray(value.ratings)
    && validHistoryCursor(value.nextCursor, value.ratings.length) && value.ratings.every(item =>
      isRecord(item) && isString(item.companyId) && !!item.companyId.trim() && isString(item.companyName)
      && isStar(item.stars)
      && isString(item.updatedAt) && Number.isFinite(Date.parse(item.updatedAt)))
}
