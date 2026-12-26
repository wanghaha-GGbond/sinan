import type { ReviewRelation } from "@sinan/shared"
export type CompanyRiskLevel = "低" | "中" | "高"
export type CompanyReviewStatus = "pending_review" | "reviewable" | "rejected"

export type RatingDimension = {
  key: string
  label: string
  score: number
  description: string
}

// Matches the shape returned by /api/companies/search (GET)
export type CompanyListItem = {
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
  verifiedIdentityCount?: number
  source: "platform_seed" | "user_added" | "platform_verified" | "import"
  businessStatus: string | null
  foundedDate: string | null
  unifiedSocialCreditCode: string | null
  registeredAddress: string | null
  legalRepresentative: string | null
  createdAt: string
  updatedAt: string
  // aggregated fields (may not be present for all results)
  directionScore?: number
  recommendationRate?: number
  reviewCount?: number
  ratingSampleCount?: number
  employeeStars?: number | null
  ratingBreakdown?: import("@sinan/shared").RatingBreakdown
  ratingCount?: number
  salaryRange?: string | null
  riskLevel?: string
  riskTags?: string[]
  highlights?: string[]
  scoreDistribution?: { score: string; count: number }[]
  cbti?: CBTIProfile
  cbtiProgress?: CBTIProgress
  dimensionSummary?: import("./company-score-dimensions").CompanyDimensionSummary[]
  vibeTag?: CompanyVibeTag
}

export type ApiResponse<T> = { data: T; loading: false; error: null } |
                             { data: null; loading: true; error: null } |
                             { data: null; loading: false; error: string }

// Shape returned by GET /api/reviews
export type ReviewListItem = {
  id: string
  companyId: string
  title: string
  content: string | null
  summary: string | null
  directionScore: string
  recommendToJoin: boolean | null
  employmentStatus: string | null
  jobTitle: string | null
  city: string | null
  authorRole: string
  authorLabel: string
  usefulCount: number
  isUsefulByCurrentUser?: boolean
  discussionCount: number
  dimensionScores?: Partial<Pick<ReviewQuestionnaire, "salaryScore" | "growthScore" | "workLifeBalanceScore" | "managementClarityScore" | "collaborationScore" | "stabilityScore" | "integrityScore">>
  publicAuthor?: {
    label: string
    role: string
    verificationLevel: "none" | "L1" | "L2"
    verifiedForCompany: boolean
  }
  status: string
  createdAt: string
  tags: string[] | null
}

export type Review = {
  id: string
  companyId: string
  role: string
  relation: ReviewRelation
  tenure: string
  score: number
  title: string
  content: string
  tags: string[]
  helpful: number
  commentCount: number
  shortComment: string
  jobCategory: string
  employmentStatus: ReviewRelation
  trustLevel: number
  city: string
  comments: Array<{ id: string; author: string; content: string }>
  createdAt: string
  verifiedHint: string
  verified?: boolean
  isUsefulByCurrentUser?: boolean
  questionnaire?: ReviewQuestionnaire
}

export type ReviewDiscussionType = "question" | "supplement"
export type ReviewDiscussionStatus =
  | "draft"
  | "local_pending"
  | "pending_review"
  | "visible"
  | "limited_visible"
  | "hidden"
  | "rejected"
  | "deleted_by_author"
export type ReviewDiscussionModerationReason =
  | "sensitive_info"
  | "personal_attack"
  | "privacy"
  | "spam"
  | "off_topic"
  | "duplicate"
  | "author_deleted"
  | "none"

export type ReviewDiscussionVisibility = {
  visibleToAuthor: boolean
  visibleToPublic: boolean
  participatesInRanking: boolean
  statusLabel?: string
}

export type ReviewDiscussionItem = {
  id: string
  reviewId: string
  companyId: string
  type: ReviewDiscussionType
  authorRole:
    | "job_seeker"
    | "current_employee"
    | "former_employee"
    | "interviewee"
    | "intern"
    | "contractor"
    | "anonymous"
  authorLabel: string
  content: string
  maskedContent?: string
  createdAt: string
  updatedAt?: string
  usefulCount: number
  replyCount?: number
  isUsefulByCurrentUser?: boolean
  status: ReviewDiscussionStatus
  moderationReason?: ReviewDiscussionModerationReason
  tags?: string[]
  source?: "mock" | "local"
  createdByCurrentUser?: boolean
  pendingSync?: boolean
  visibleToAuthor?: boolean
  visibleToPublic?: boolean
  participatesInRanking?: boolean
  reviewedAt?: string
  score?: number
  /** Threaded replies — loaded on demand */
  replies?: ReplyItem[]
}

export type ReplyItem = {
  id: string
  discussionId: string
  authorLabel: string
  authorRole: string
  content: string
  createdAt: string
  usefulCount: number
  isUsefulByCurrentUser?: boolean
  /** Nested replies (max 2 levels deep) */
  replies?: ReplyItem[]
}

export type ReviewQuestionnaire = {
  salaryScore?: number
  growthScore?: number
  workLifeBalanceScore?: number
  managementClarityScore?: number
  collaborationScore?: number
  stabilityScore?: number
  integrityScore?: number
  interviewExperienceScore?: number
  canteenScore?: number
  officeEnvironmentScore?: number
  restroomScore?: number
  afternoonTeaScore?: number
  workstationComfortScore?: number
  commuteConvenienceScore?: number
  officeEquipmentScore?: number
  overallOfficeExperienceScore?: number
  companyPace?: "very_fast" | "fast" | "stable" | "very_stable"
  managementStyle?: "flexible" | "balanced_process" | "process_clear" | "process_heavy"
  growthExperience?: "very_fast" | "team_dependent" | "average" | "limited"
  collaborationStyle?: "cross_team" | "within_team" | "individual" | "high_friction"
  overtimeLevel?: "very_high" | "high" | "normal" | "low"
  promiseKeeping?: "mostly_kept" | "partially_kept" | "often_changed" | "unknown"
}

export type CBTIAxis = {
  pace: "R" | "S"
  management: "F" | "P"
  growth: "G" | "B"
  collaboration: "C" | "I"
}

export type CBTIProgress = {
  minimum: number
  // Published only as threshold flags, never individual responses or small counts.
  ready: Record<keyof CBTIAxis, boolean>
  tied: boolean
}

export type CBTIProfile = {
  code: string
  title: string
  summary: string
  axes: CBTIAxis
  confidence: number
  generatedBy: "mock" | "ai" | "derived"
  updatedAt: string
}

export type CompanyVibeTag = {
  id: string
  name: string
  shortName: string
  summary: string
  signals: string[]
  riskLevel: "low" | "medium" | "high"
  tone: "positive" | "neutral" | "caution"
  confidence: number
  generatedBy: "mock" | "ai"
  updatedAt: string
}

export type RatingInsight = {
  label: string
  count: number
  summary: string
}

export type CompassBrief = {
  id: string
  text: string
  score: number
  helpful: number
  source: Review["relation"]
}

export type Company = {
  id: string
  claimedStatus: "unclaimed" | "claimed"
  verifiedIdentityCount?: number
  name: string
  registeredName?: string
  shortName: string
  alias?: string[]
  englishName?: string
  unifiedSocialCreditCode?: string
  registeredAddress?: string
  legalRepresentative?: string
  businessStatus?: string
  foundedDate?: string
  industry: string
  city: string
  size: string
  stage: string
  financingStage?: string | null
  website?: string | null
  description?: string | null
  directionScore: number
  recommendationRate: number
  reviewCount: number
  salaryRange: string | null
  riskLevel: CompanyRiskLevel | string
  riskTags: string[]
  trustLevel: string
  highlights: string[]
  compassBriefs: CompassBrief[]
  lowScoreReasons: RatingInsight[]
  recommendationReasons: RatingInsight[]
  dimensions: RatingDimension[]
  scoreDistribution: { score: string; count: number }[]
  trend: { month: string; score: number; reviews: number }[]
  reviews: Review[]
  cbti?: CBTIProfile
  vibeTag?: CompanyVibeTag
  scoreCanteen?: number
  scoreOfficeEnvironment?: number
  scoreRestroom?: number
  scoreAfternoonTea?: number
  scoreWorkstationComfort?: number
  scoreCommuteConvenience?: number
  scoreOfficeEquipment?: number
  scoreOfficeExperience?: number
  source?: "mock" | "user_added" | "platform_verified"
  createdByUser?: boolean
  pendingReview?: boolean
  reviewStatus?: CompanyReviewStatus
  createdAt?: string
  updatedAt?: string
  logoUrl?: string | null
}

export type RatingDraft = {
  companyId: string
  directionScore: number
  dimensions: Record<string, number>
  relation: Review["relation"]
  role: string
  title: string
  content: string
  tags: string[]
  interviewDifficulty?: number
  salaryRange?: string
}

export type DailyTask = {
  id: string
  title: string
  rewardPoints: number
  progress: number
  target: number
  completed: boolean
  /** Where the "去完成" button should take the user. */
  href?: string
  /** Optional tooltip when the task is locked / requires a company. */
  hint?: string
}

export type MyReviewEntry = Review & {
  companyId: string
  companyName: string
}

export type BadgeProgress = {
  id: string
  name: string
  description: string
  unlocked: boolean
  progress?: number
  target?: number
}

export type CurrentUser = {
  username: string
  trustLevel: number
  directionPoints: number
  nextLevelPoints: number
  streakDays: number
  helpedCount: number
  badges: string[]
}

export type RecommendedCompanyItem = {
  id: string
  companyId: string
  companyName: string
  industry: string
  city: string
  size: string
  stage: string
  directionScore: number
  reviewCount: number
  recommendationRate: number
  recommendReason: string
  matchedPreferences: string[]
  highlightedMetrics: {
    label: string
    score: number
  }[]
  cbtiCode?: string
  cbtiTitle?: string
  vibeTagName?: string
  vibeTagSummary?: string
  officeExperienceScore?: number
  recentReviewCount: number
  recentViewCount: number
}
