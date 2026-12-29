import { ratingDimensionKeys, type CompanyApiItem } from "./api-contracts"

export type ComparisonKey = (typeof ratingDimensionKeys)[number]

// The public picker endpoint omits full profiles and rating aggregates.
export type ComparisonChoice = Pick<CompanyApiItem, "id" | "name" | "shortName" | "city"> & { reviewStatus?: string }

export function isComparisonChoices(value: unknown): value is { companies: ComparisonChoice[] } {
  if (!value || typeof value !== "object" || !("companies" in value) || !Array.isArray(value.companies)) return false
  const seen = new Set<string>()
  return value.companies.every((item: ComparisonChoice) => {
    if (!item || typeof item.id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(item.id) || seen.has(item.id)) return false
    seen.add(item.id)
    return typeof item.name === "string" && !!item.name.trim() && typeof item.city === "string" &&
      (item.shortName === null || typeof item.shortName === "string") &&
      (item.reviewStatus === undefined || typeof item.reviewStatus === "string")
  })
}

type Company = Pick<CompanyApiItem,
  "employeeStars" | "ratingCount" | "directionScore" | "ratingSampleCount" | "reviewCount"
  | "ratingBreakdown" | "ratingDimensionCounts"
> | null | undefined

const topics: Record<ComparisonKey, { label: string; meaning: string; question: string }> = {
  pay_worth: {
    label: "薪酬与付出", meaning: "薪酬与付出是否相称",
    question: "这个岗位平时的工作量有多大？任务增加时，奖金或调薪怎么算？",
  },
  growth: {
    label: "成长空间", meaning: "工作中能否学到新技能",
    question: "团队里最近一位晋升的同事，接手了哪些新工作？谁会帮新人上手？",
  },
  leader: {
    label: "直属领导", meaning: "遇到难题时领导是否支持",
    question: "直属领导多久会和我单独聊一次？上次团队意见不一致时，最后怎么决定的？",
  },
  overtime_truth: {
    label: "工时约定", meaning: "下班时间是否与面试时说的一致",
    question: "团队通常几点下班？过去一个月，实际比这个时间晚走的有几天？",
  },
  promise_delivery: {
    label: "承诺兑现", meaning: "入职前谈好的待遇和机会是否兑现",
    question: "入职前谈好的工作地点、试用期目标和薪资调整，哪些会写进录用通知？",
  },
}

function validCount(value: number | undefined): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
}

// Use one source for both the average and its denominator. Legacy reviews
// have 0–10 scores; an explicit zero sample count rules out a fallback.
export function comparisonScore(company: Company) {
  const stars = company?.employeeStars
  const legacy = stars == null
  const count = legacy ? company?.ratingSampleCount ?? company?.reviewCount : company?.ratingCount
  const score = legacy ? company?.directionScore : stars
  if (!validCount(count) || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > (legacy ? 10 : 5)) {
    return { score: null, count: null }
  }
  return { score: legacy ? score / 2 : score, count }
}

function dimension(company: Company, key: ComparisonKey) {
  const value = company?.ratingBreakdown?.[key]
  const count = company?.ratingDimensionCounts?.[key]
  const total = company?.ratingCount
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0.5 || value > 5 ||
      (total !== undefined && !validCount(total)) ||
      (count !== undefined && (!validCount(count) || (total !== undefined && count > total)))) {
    return { value: null, count: null }
  }
  // Some older responses have means but omit counts. Overall ratingCount
  // includes people who skipped this dimension and cannot fill that gap.
  return { value: Number(value.toFixed(1)), count: count ?? null }
}

// An unrated company can still receive a breakdown with five nulls.
export function hasComparisonScore(company: Company) {
  return comparisonScore(company).score !== null ||
    ratingDimensionKeys.some(key => dimension(company, key).value !== null)
}

export function comparisonRows(left: Company, right: Company) {
  return ratingDimensionKeys.map(key => {
    const a = dimension(left, key)
    const b = dimension(right, key)
    // Compare the tenths readers actually see, never invisible precision.
    const delta = a.value === null || b.value === null ? null : Math.round(a.value * 10) - Math.round(b.value * 10)
    const higher: "left" | "right" | null = !delta ? null : delta > 0 ? "left" : "right"
    return {
      key, ...topics[key], left: a.value, right: b.value, leftCount: a.count, rightCount: b.count,
      higher, gap: delta === null ? null : Math.abs(delta) / 10,
    }
  })
}

export function isComparisonKey(value: unknown): value is ComparisonKey {
  return typeof value === "string" && ratingDimensionKeys.some(key => key === value)
}

// Deep links carry an allowlisted dimension, never a draft, the other
// company, a profile or a score. Turn it into an editable community question.
const communityTitles: Record<ComparisonKey, string> = {
  pay_worth: "工作量和薪酬回报相称吗？",
  growth: "新人能得到哪些成长机会？",
  leader: "工作遇到困难时，直属领导会怎么帮忙？",
  overtime_truth: "实际下班时间和面试时说的一样吗？",
  promise_delivery: "入职前谈好的待遇和机会都兑现了吗？",
}

export function comparisonStarter(value: unknown) {
  if (!isComparisonKey(value)) return
  return { category: "question" as const, title: communityTitles[value], content: topics[value].question }
}

export type ComparisonSelection = { left: string; right: string; focus: ComparisonKey }
export type SavedComparison = ComparisonSelection & { leftName: string; rightName: string }
export type ComparisonResponse = { comparison: SavedComparison | null }

const guid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
function validPair(left: unknown, right: unknown) {
  return typeof left === "string" && typeof right === "string" && guid.test(left) && guid.test(right) &&
    left.toLowerCase() !== right.toLowerCase()
}

export function isComparisonResponse(value: unknown): value is ComparisonResponse {
  if (!value || typeof value !== "object" || "error" in value || !("comparison" in value)) return false
  const entry = value.comparison
  return entry === null || (!!entry && typeof entry === "object" && "left" in entry && "right" in entry &&
    validPair(entry.left, entry.right) && "focus" in entry && isComparisonKey(entry.focus) &&
    "leftName" in entry && typeof entry.leftName === "string" && !!entry.leftName.trim() &&
    "rightName" in entry && typeof entry.rightName === "string" && !!entry.rightName.trim())
}

export function sameComparison(a: ComparisonSelection | null, b: ComparisonSelection | null) {
  if (!a || !b) return a === b
  return a.left.toLowerCase() === b.left.toLowerCase() && a.right.toLowerCase() === b.right.toLowerCase() && a.focus === b.focus
}

type PublicChoice = NonNullable<Company> & { id: string }
export type ComparisonActionsProps = {
  left?: PublicChoice
  right?: PublicChoice
  focus?: ComparisonKey
  onOpen: (selection: ComparisonSelection) => void
}

export function comparisonSelection({ left, right, focus }: ComparisonActionsProps): ComparisonSelection | null {
  if (!left || !right || !validPair(left.id, right.id)) return null
  const priority = focus ?? comparisonRows(left, right)
    .reduce((a, b) => (a.gap ?? -1) >= (b.gap ?? -1) ? a : b).key
  return { left: left.id.toLowerCase(), right: right.id.toLowerCase(), focus: priority }
}

export function comparisonPath({ left, right, focus }: ComparisonSelection) {
  return "/compare?" + new URLSearchParams({ left, right, focus })
}

export function comparisonCaption(saved: SavedComparison, current?: ComparisonSelection | null) {
  const label = topics[saved.focus].label
  // Both names are already visible above the action. Keep the saved topic
  // visible on narrow screens when that's the only thing that changed.
  if (current && sameComparison(saved, { ...current, focus: saved.focus })) return label
  return saved.leftName + " 和 " + saved.rightName + " · " + label
}
