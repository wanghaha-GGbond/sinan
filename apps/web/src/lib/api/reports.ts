import { z } from "zod"
import { formHeaders, ownerChanged } from "@/lib/form-owner"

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
  { id: "other", label: "其它(自由填写)" },
] as const

export type ReportReasonId = (typeof REPORT_REASONS)[number]["id"]

// Reports were previously cached by review alone, including the reason.
// This key must never be read or migrated into a visitor's current session.
export function removeLegacyReportCache() {
  try { localStorage.removeItem("sinan_review_reports_cache") } catch { /* Storage may be disabled. */ }
}

function getFingerprint(): string | null {
  if (typeof window === "undefined") return null
  try {
    let fp = window.localStorage.getItem("sinan_anon_fingerprint")
    if (!fp) {
      const bytes = new Uint8Array(16)
      if (typeof window.crypto?.getRandomValues === "function") {
        window.crypto.getRandomValues(bytes)
      } else {
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
      }
      fp = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
      window.localStorage.setItem("sinan_anon_fingerprint", fp)
    }
    return fp
  } catch {
    return null
  }
}

const receipt = z.object({
  id: z.uuid(),
  reviewId: z.string().optional(),
  reason: z.enum(REPORT_REASONS.map(option => option.id)).optional(),
  status: z.enum(["open", "reviewing", "actioned", "dismissed"]),
  createdAt: z.iso.datetime(),
  alreadyReported: z.boolean().optional(),
  error: z.never().optional(),
})

export type ReportResult = "submitted" | "duplicate"
export class ReportAccountChanged extends Error {}

export async function submitReport(input: {
  reviewId: string
  reason: ReportReasonId
  note?: string
  owner?: string
  signal: AbortSignal
}): Promise<ReportResult> {
  const headers = new Headers(formHeaders(input.owner ?? "guest"))
  if (!input.owner) {
    const fingerprint = getFingerprint()
    if (fingerprint) headers.set("x-sinan-fingerprint", fingerprint)
  }

  const res = await fetch(`/api/reviews/${encodeURIComponent(input.reviewId)}/reports`, {
    method: "POST",
    credentials: "include",
    headers,
    signal: input.signal,
    body: JSON.stringify({ reason: input.reason, note: input.note?.trim() || undefined }),
  }).catch(() => null)

  if (!res) throw new Error("网络连接中断，请稍后重试。")
  if (res.status === 409 || res.status === 401) throw new ReportAccountChanged(ownerChanged)
  if (res.status === 429) throw new Error("举报操作过于频繁，请稍后再试。")
  if (res.status === 404) throw new Error("这条评价已不可用。")
  if (!res.ok) throw new Error("举报暂时无法提交，请稍后重试。")

  const parsed = receipt.safeParse(await res.json().catch(() => null))
  if (parsed.success) {
    const report = parsed.data
    // Earlier versions omitted reviewId. A duplicate reports the original
    // reason, which may differ or be omitted to protect anonymous visitors.
    if (report.reviewId === undefined || report.reviewId === input.reviewId) {
      if (res.status === 201 && !report.alreadyReported && report.status === "open" &&
          report.reason === input.reason) return "submitted"
      if (res.status === 200 && report.alreadyReported && (report.reason || !input.owner)) return "duplicate"
    }
  }
  throw new Error("未能确认举报结果，请重试。")
}
