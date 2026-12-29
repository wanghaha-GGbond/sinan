import { useSyncExternalStore } from "react"
import { onAccountChange } from "./api"

export const roles = {
  在职员工: "current_employee", 离职员工: "former_employee", 面试者: "interviewee", 实习生: "intern", "外包 / 派遣": "contractor",
}
export type Role = keyof typeof roles
export const dimensions = [
  ["salaryScore", "薪资兑现", "pay_worth"],
  ["workLifeBalanceScore", "工作生活平衡", "overtime_truth"],
  ["managementClarityScore", "管理水平", "leader"],
  ["growthScore", "成长空间", "growth"],
  ["collaborationScore", "团队氛围"],
  ["stabilityScore", "稳定性"],
  ["integrityScore", "诚信度", "promise_delivery"],
] as const
export type Scores = Partial<Record<typeof dimensions[number][0], number>>

export const emptyDraft = {
  department: undefined as { id: string; name: string } | undefined,
  role: undefined as Role | undefined, jobTitle: "", score: undefined as number | undefined,
  scores: {} as Scores, title: "", content: "", tags: [] as string[], salary: "",
}
export type Draft = typeof emptyDraft

// Only an explicit "暂存并离开" creates this slot. Do not serialize private
// fields, approval checkboxes, session credentials or company response objects.
type Paused = {
  owner: string; companyId: string; companyName: string; step: number; draft: Draft; expires: number
}
let paused: Paused | undefined
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function forgetPausedReview() {
  if (timer) clearTimeout(timer)
  timer = undefined
  paused = undefined
  listeners.forEach(listener => listener())
}

export function keepReviewsFor(owner: string | null) {
  if (paused && owner !== paused.owner) forgetPausedReview()
}
onAccountChange(keepReviewsFor)

export function pauseReview(value: Omit<Paused, "expires">) {
  if (timer) clearTimeout(timer)
  const duration = 15 * 60_000
  paused = { ...value, expires: Date.now() + duration }
  timer = setTimeout(forgetPausedReview, duration)
  listeners.forEach(listener => listener())
}

export function usePausedReview(owner?: string) {
  return useSyncExternalStore(subscribe, () =>
    paused && paused.owner === owner && paused.expires > Date.now() ? paused : undefined, () => undefined)
}
