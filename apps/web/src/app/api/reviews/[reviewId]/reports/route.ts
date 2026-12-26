import { REPORT_REASONS } from "@sinan/shared"
import { NextRequest, NextResponse } from "next/server"
import { and, eq, inArray, isNull } from "drizzle-orm"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { publicReviewCompanyCondition } from "@/lib/server/review-visibility"
import { reviews } from "@/db/schema/reviews"
import { reviewReports } from "@/db/schema/review-reports"
import { getAuthUserFromRequest } from "@/lib/server/auth"
import { getOrCreateAnonymousProfile } from "@/lib/server/anonymous-profile"
import { getRateLimitKey } from "@/lib/server/rate-limit"
import { checkPersistentRateLimit } from "@/lib/server/persistent-rate-limit"
import {
  hashClientFingerprint,
  normalizeClientFingerprint,
} from "@/lib/server/fingerprint"

const VALID_REASONS = REPORT_REASONS.map(option => option.id)

type ReportReason = (typeof VALID_REASONS)[number]

const MAX_NOTE_LENGTH = 200

/**
 * POST /api/reviews/:reviewId/reports
 *
 * Submit a report on a single review. Authenticated users get
 * reporter_user_id attached; unauthenticated visitors fall back to a
 * fingerprint-backed anonymous profile scoped to the review.
 *
 * One open report per (user, review) — duplicate POSTs return the
 * existing report instead of creating a new one, so the UI can show
 * the original reason.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ reviewId: string }> }
) {
  const { reviewId } = await params

  const contentLength = Number(request.headers.get("content-length") ?? "")
  if (Number.isFinite(contentLength) && contentLength > 16 * 1024) {
    return NextResponse.json({ error: "举报请求过大" }, { status: 413 })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "举报内容无效" }, { status: 400 })
  }
  const reason = String(body.reason ?? "").trim() as ReportReason
  if (!VALID_REASONS.includes(reason)) {
    return NextResponse.json(
      { error: `reason must be one of: ${VALID_REASONS.join(", ")}` },
      { status: 400 }
    )
  }

  const noteRaw = body.note ? String(body.note).trim() : undefined
  const note = noteRaw ? noteRaw.slice(0, MAX_NOTE_LENGTH) : undefined

  try {
    const authUser = await getAuthUserFromRequest(request)
    const reporterUserId = authUser?.userId ?? null
    // An expired native bearer must not silently turn a member report into
    // an anonymous write, even with a legacy device fingerprint attached.
    if (!reporterUserId && request.headers.get("authorization")?.startsWith("Bearer ") &&
        request.headers.get("x-sinan-client") === "ios") {
      return NextResponse.json({ error: "登录已过期，请重新登录" }, { status: 401 })
    }
    if (!matchesFormOwner(request, reporterUserId ?? "guest")) {
      return NextResponse.json({ error: ownerChanged }, { status: 409 })
    }
    const { db } = await import("@/db/client")

    // 1. Resolve review (must be visible, not deleted)
    const [review] = await db
      .select({ id: reviews.id, companyId: reviews.companyId })
      .from(reviews)
      .where(and(
        eq(reviews.id, reviewId), isNull(reviews.deletedAt),
        inArray(reviews.status, ["visible", "limited_visible"]), publicReviewCompanyCondition(),
      ))
      .limit(1)

    if (!review) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 })
    }

    // 2. Identify reporter — auth user OR anonymous profile via fingerprint.
    // Reports are an abuse-sensitive write path, so apply both a proxy/IP
    // bucket and an identity bucket before creating any profile or report.
    let reporterAnonymousProfileId: string | null = null
    let reporterFingerprintHash: string | null = null

    const rawFingerprint =
      request.headers.get("x-sinan-fingerprint") ??
      request.cookies.get("sinan_anon_fp")?.value ??
      null
    const fingerprint = normalizeClientFingerprint(rawFingerprint)

    const ipLimit = await checkPersistentRateLimit(
      `review-report:ip:${getRateLimitKey(request, "/api/reviews/:reviewId/reports")}`,
      { maxRequests: 30, windowSeconds: 10 * 60 },
    )
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "举报操作过于频繁，请稍后再试", retryAfter: ipLimit.retryAfter },
        { status: 429 },
      )
    }

    if (!reporterUserId) {
      if (!fingerprint) {
        // Need at least some identity — fingerprint header is the bare minimum.
        return NextResponse.json(
          { error: "Reporter identity required (login or fingerprint)" },
          { status: 400 }
        )
      }
      const identityLimit = await checkPersistentRateLimit(
        `review-report:fingerprint:${hashClientFingerprint(fingerprint)}`,
        { maxRequests: 5, windowSeconds: 10 * 60 },
      )
      if (!identityLimit.allowed) {
        return NextResponse.json(
          { error: "举报操作过于频繁，请稍后再试", retryAfter: identityLimit.retryAfter },
          { status: 429 },
        )
      }
      reporterFingerprintHash = hashClientFingerprint(fingerprint)
      const profile = await getOrCreateAnonymousProfile({
        fingerprintHash: reporterFingerprintHash,
        scope: { scopeType: "review", scopeId: reviewId },
      })
      reporterAnonymousProfileId = profile.id
    } else {
      const identityLimit = await checkPersistentRateLimit(
        `review-report:user:${reporterUserId}`,
        { maxRequests: 20, windowSeconds: 10 * 60 },
      )
      if (!identityLimit.allowed) {
        return NextResponse.json(
          { error: "举报操作过于频繁，请稍后再试", retryAfter: identityLimit.retryAfter },
          { status: 429 },
        )
      }
    }

    // 3. Dedup: if an authenticated user already has an open report on this
    // review, return the existing one. Anonymous dedup is best-effort.
    if (reporterUserId) {
      const [existing] = await db
        .select()
        .from(reviewReports)
        .where(
          and(
            eq(reviewReports.reviewId, reviewId),
            eq(reviewReports.reporterUserId, reporterUserId)
          )
        )
        .limit(1)
      if (existing) {
        return NextResponse.json(
          {
            id: existing.id,
            reviewId,
            status: existing.status,
            reason: existing.reason,
            createdAt: existing.createdAt.toISOString(),
            alreadyReported: true,
          },
          { status: 200 }
        )
      }
    } else if (reporterFingerprintHash) {
      const [existing] = await db
        .select()
        .from(reviewReports)
        .where(
          and(
            eq(reviewReports.reviewId, reviewId),
            eq(reviewReports.reporterFingerprintHash, reporterFingerprintHash),
          ),
        )
        .limit(1)
      if (existing) {
        return NextResponse.json(
          {
            id: existing.id,
            reviewId,
            status: existing.status,
            // A shared device fingerprint is not proof of the original reporter.
            createdAt: existing.createdAt.toISOString(),
            alreadyReported: true,
          },
          { status: 200 },
        )
      }
    }

    // 4. Insert
    const [row] = await db
      .insert(reviewReports)
      .values({
        reviewId,
        companyId: review.companyId,
        reporterUserId,
        reporterAnonymousProfileId,
        reporterFingerprintHash,
        reason,
        note: note ?? null,
      })
      .returning()

    return NextResponse.json(
      {
        id: row.id,
        reviewId,
        status: row.status,
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[review-reports] POST failed", error)
    return NextResponse.json(
      { error: "Internal error submitting report" },
      { status: 500 }
    )
  }
}
