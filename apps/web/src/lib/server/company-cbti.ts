import { isWorkStyle, describeWorkStyle } from "@sinan/shared"
import type { CBTIProfile, CBTIProgress } from "@/lib/types"
import { sanitizePublicQuestionnaire, type PublicReviewQuestionnaire } from "@/lib/review-questionnaire"

export const CBTI_MIN_AXIS_SAMPLES = 5
export type SignalRow = {
  authorUserId?: string | null
  directionScore?: unknown
  questionnaire?: unknown
  workStyle?: unknown
}

function numeric(q: PublicReviewQuestionnaire, key: string, threshold: number, positiveAbove = true) {
  const value = q[key]
  return typeof value === "number" ? (positiveAbove ? value >= threshold : value < threshold) : null
}

/** Call with latest-public-review rows. Each known account contributes once per axis.
 * Anonymous history without a remaining account link cannot establish a sample.
 * No default axes or conversion of legacy five-point ratings into ten-point answers. */
export function analyzePublicCBTI(rows: SignalRow[]): { cbti?: CBTIProfile; cbtiProgress: CBTIProgress } {
  const independent = new Map<string, SignalRow>()
  for (const row of rows) {
    // Structured standalone answers supersede the author's latest long review,
    // irrespective of query ordering. No star score is converted to a style.
    if (row.authorUserId && (isWorkStyle(row.workStyle) || !independent.has(row.authorUserId))) {
      independent.set(row.authorUserId, row)
    }
  }
  const direct = [...independent.values()].map(row => row.workStyle).filter(isWorkStyle)
  const questionnaires = [...independent.values()].map(row => isWorkStyle(row.workStyle) ? null : sanitizePublicQuestionnaire(row.questionnaire)).filter((q): q is PublicReviewQuestionnaire => q !== null)
  const axes = [
    questionnaires.map(q => typeof q.companyPace === "string" ? ["very_fast", "fast"].includes(q.companyPace) : typeof q.overtimeLevel === "string" ? ["very_high", "high"].includes(q.overtimeLevel) : numeric(q, "workLifeBalanceScore", 6.6, false)),
    questionnaires.map(q => typeof q.managementStyle === "string" ? ["process_clear", "process_heavy"].includes(q.managementStyle) : numeric(q, "managementClarityScore", 7.2)),
    questionnaires.map(q => typeof q.growthExperience === "string" ? ["very_fast", "team_dependent"].includes(q.growthExperience) : numeric(q, "growthScore", 7.4)),
    questionnaires.map(q => typeof q.collaborationStyle === "string" ? ["cross_team", "within_team"].includes(q.collaborationStyle) : numeric(q, "collaborationScore", 7)),
  ].map(votes => votes.filter((vote): vote is boolean => vote !== null))
  for (const answer of direct) {
    axes[0].push(answer.pace === "R")
    axes[1].push(answer.management === "P")
    axes[2].push(answer.growth === "G")
    axes[3].push(answer.collaboration === "C")
  }
  const [paceReady, managementReady, growthReady, collaborationReady] = axes.map(votes => votes.length >= CBTI_MIN_AXIS_SAMPLES)
  const ready = { pace: paceReady, management: managementReady, growth: growthReady, collaboration: collaborationReady }
  const complete = Object.values(ready).every(Boolean)
  // Never expose vote direction or a tie while any axis is below threshold.
  const tied = complete && axes.some(votes => votes.filter(Boolean).length * 2 === votes.length)
  const cbtiProgress = { minimum: CBTI_MIN_AXIS_SAMPLES, ready, tied }
  if (!complete || tied) return { cbtiProgress }
  const [fast, process, growing, collaborative] = axes.map(votes => votes.filter(Boolean).length > votes.length / 2)
  const pace = fast ? "R" : "S"
  const management = process ? "P" : "F"
  const growth = growing ? "G" : "B"
  const collaboration = collaborative ? "C" : "I"
  const style = describeWorkStyle({ pace, management, growth, collaboration })
  const sampleSize = Math.min(...axes.map(votes => votes.length))
  const cbti: CBTIProfile = {
    ...style,
    summary: style.summary + "基于匿名打分与公开评价中的工作方式回答，不代表所有岗位或团队。",
    axes: { pace, management, growth, collaboration },
    // Existing API field: sample-strength heuristic, not a calibrated probability.
    confidence: Math.min(0.8, Number((0.45 + Math.min(0.35, sampleSize / 80)).toFixed(2))),
    generatedBy: "derived",
    updatedAt: new Date().toISOString().slice(0, 10),
  }
  return { cbti, cbtiProgress }
}

export function inferPublicCBTI(rows: SignalRow[]) {
  return analyzePublicCBTI(rows).cbti
}
