import { reviewReportOutcome, type ReportReasonId } from "@sinan/shared"
import { formHeaders, ownerChanged } from "@/lib/form-owner"

export { REPORT_REASONS, type ReportReasonId } from "@sinan/shared"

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

  const outcome = reviewReportOutcome(await res.json().catch(() => null), res.status, {
    reviewId: input.reviewId, reason: input.reason, anonymous: !input.owner,
  })
  if (outcome) return outcome
  throw new Error("未能确认举报结果，请重试。")
}
