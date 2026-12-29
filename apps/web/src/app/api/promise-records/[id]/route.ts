import { and, eq, isNull, sql } from "drizzle-orm"
import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"

import { companies } from "@/db/schema/companies"
import { moderationEvents as events } from "@/db/schema/moderation-events"
import { promiseRecords as records } from "@/db/schema/promise-records"
import { reviewAuthorBlocks as blocks } from "@/db/schema/review-author-blocks"
import { users } from "@/db/schema/users"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { getAuthUserFromRequest } from "@/lib/server/auth"
import { checkPersistentRateLimit } from "@/lib/server/persistent-rate-limit"

const headers = { "Cache-Control": "private, no-store" }
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers })
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("report"), reason: z.enum(["privacy", "attack", "spam", "other"]) }).strict(),
  z.object({ action: z.literal("block"), blocked: z.boolean() }).strict(),
])

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await getAuthUserFromRequest(request, { reportUnavailable: true })
    if (!viewer) return fail(401, "请先登录")
    const { userId, sessionVersion } = viewer
    if (!matchesFormOwner(request, userId, true)) return fail(409, ownerChanged)
    const { id } = await params
    if (!z.uuid().safeParse(id).success) return fail(400, "记录编号无效")
    if (Number(request.headers.get("content-length")) > 4096) return fail(413, "提交内容过长")
    const parsed = action.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return fail(400, "请检查承诺记录操作")
    const data = parsed.data
    if (data.action === "report") {
      const limit = await checkPersistentRateLimit("promise-report:" + userId, { maxRequests: 30, windowSeconds: 3600 })
      if (!limit.allowed) return fail(limit.unavailable ? 503 : 429, "暂时无法举报，请稍后重试")
    }
    const { db } = await import("@/db/client")
    return await db.transaction(async tx => {
      const [active] = await tx.select({ id: users.id }).from(users)
        .where(and(eq(users.id, userId), eq(users.sessionVersion, sessionVersion ?? 0),
          eq(users.status, "active"), isNull(users.deletedAt))).for("share").limit(1)
      if (!active) return fail(401, "请重新登录")

      // Serialize retries and moderation on the same record. Do not copy any
      // evidence, author details or user-submitted text into a report.
      const [record] = await tx.select({ author: records.authorUserId }).from(records)
        .innerJoin(companies, eq(companies.id, records.companyId))
        .where(and(eq(records.id, id), eq(records.status, "visible"), isNull(records.deletedAt),
          eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt)))
        .for("update", { of: records }).limit(1)
      if (!record) return fail(404, "记录不存在或已不可见")
      if (record.author === userId) return fail(403, "不能举报或屏蔽自己")
      if (data.action === "block") {
        if (data.blocked) {
          await tx.insert(blocks).values({ blockerUserId: userId, blockedAuthorUserId: record.author }).onConflictDoNothing()
        } else {
          await tx.delete(blocks).where(and(eq(blocks.blockerUserId, userId), eq(blocks.blockedAuthorUserId, record.author)))
        }
        return NextResponse.json({ id, blocked: data.blocked }, { headers })
      }
      const [existing] = await tx.select({ id: events.id }).from(events)
        .where(and(eq(events.entityType, "promise_report"), eq(events.entityId, id), eq(events.actorRole, "user"),
          eq(events.actorUserId, userId), eq(events.toStatus, "reported"))).limit(1)
      if (!existing) await tx.insert(events).values({
        entityType: "promise_report", entityId: id, actorUserId: userId, actorRole: "user",
        fromStatus: "visible", toStatus: "reported", reason: data.reason, createdAt: sql`clock_timestamp()`,
      })
      return NextResponse.json({ id, reported: true }, { headers })
    })
  } catch {
    return fail(503, "承诺记录操作暂时不可用")
  }
}
