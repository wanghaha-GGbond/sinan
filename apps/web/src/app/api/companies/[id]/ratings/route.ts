import { isWorkStyle, type WorkStyle } from "@sinan/shared"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { and, eq, isNull } from "drizzle-orm"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { companyRatings } from "@/db/schema/company-ratings"
import { users } from "@/db/schema/users"
import { reviewRatingDimensionsSchema } from "@/lib/review-ratings"
import { getAuthUserFromRequest } from "@/lib/server/auth"
import { companies } from "@/db/schema/companies"
import { checkPersistentRateLimit } from "@/lib/server/persistent-rate-limit"
import { forumOriginAllowed } from "@/lib/server/forum-http"
import { ratingSummary } from "@/lib/server/ratings"

type Context = { params: Promise<{ id: string }> }
const input = z.object({
  workStyle: z.custom<WorkStyle>(isWorkStyle).nullable().optional(),
  stars: z.number().int().min(1).max(5), dimensions: reviewRatingDimensionsSchema.required(),
  role: z.enum(["current_employee", "former_employee", "intern"]),
}).strict()
const ownRating = {
  role: companyRatings.role, stars: companyRatings.stars,
  dimensions: companyRatings.dimensions, workStyle: companyRatings.workStyle,
}

// Older clients omit the four answers on edit. Preserve any existing answers.
// An explicit null is an opt-out and needs a matching write receipt.
function personal(row: Pick<typeof companyRatings.$inferSelect, keyof typeof ownRating> | undefined, clearing = false) {
  if (!row) return null
  const { workStyle, ...stars } = row
  return workStyle || clearing ? row : stars
}

const headers = { "Cache-Control": "private, no-store" }
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers })

async function handler(request: NextRequest, { params }: Context) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return fail("请选择有效的公司", 400)
  if (!process.env.DATABASE_URL) return fail("评分服务暂不可用", 503)
  try {
    const user = await getAuthUserFromRequest(request, { reportUnavailable: true })
    const { db } = await import("@/db/client")
    const publicCompany = and(eq(companies.id, id), eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt))
    if (request.method === "GET") {
      // A second tab may have changed the cookie after the form resolved its viewer.
      if (!matchesFormOwner(request, user?.userId ?? "")) return fail(ownerChanged, 409)
      const [company] = await db.select({ id: companies.id }).from(companies).where(publicCompany)
      if (!company) return fail("该公司尚未开放评分", 404)
      const [summary, own] = await Promise.all([
        ratingSummary(id),
        user ? db.select(ownRating)
          .from(companyRatings).where(and(eq(companyRatings.companyId, id), eq(companyRatings.userId, user.userId))) : [],
      ])
      return NextResponse.json({ summary, mine: personal(own[0]) }, { headers })
    }
    if (!user) return fail("请先登录", 401)
    if (!matchesFormOwner(request, user.userId)) return fail(ownerChanged, 409)
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") return fail("请检查评分格式", 415)
    const parsed = input.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return fail(parsed.error.issues.some(issue => issue.path[0] === "workStyle")
      ? "请答完四道工作方式题，或跳过这一组" : "请填写身份、总体评分和全部五项评分", 400)
    const origin = request.headers.get("origin")
    if (origin && !forumOriginAllowed(origin, request.url, request.headers.get("host"))) return fail("请从本站提交", 403)
    const limit = await checkPersistentRateLimit("ratings:" + user.userId, { maxRequests: 30, windowSeconds: 3600 })
    if (!limit.allowed) return limit.unavailable ? fail("请稍后再试", 503) : fail("操作频繁，请稍后再试", 429)
    const updated = await db.transaction(async tx => {
      const [active] = await tx.select({ id: users.id }).from(users)
        .where(and(eq(users.id, user.userId), eq(users.status, "active"), isNull(users.deletedAt))).for("update")
      if (!active) return 401
      const [company] = await tx.select({ id: companies.id }).from(companies).where(publicCompany).for("share")
      if (!company) return 404
      const [saved] = await tx.insert(companyRatings).values({ ...parsed.data, userId: user.userId, companyId: id })
        .onConflictDoUpdate({
          target: [companyRatings.companyId, companyRatings.userId],
          set: { ...parsed.data, updatedAt: new Date() },
        }).returning(ownRating)
      return saved
    })
    if (updated === 404) return fail("该公司尚未开放评分", 404)
    if (updated === 401) return fail("请重新登录", 401)
    return NextResponse.json({ mine: personal(updated, parsed.data.workStyle === null), summary: await ratingSummary(id) }, { headers })
  } catch {
    return fail("暂时无法处理评分，请稍后重试", 503)
  }
}

export { handler as GET, handler as PUT }
