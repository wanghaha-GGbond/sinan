import { type NextRequest, NextResponse } from "next/server"
import { and, desc, eq, isNull, ne, sql } from "drizzle-orm"
import { z } from "zod"

import { companies } from "@/db/schema/companies"
import { moderationEvents } from "@/db/schema/moderation-events"
import { promiseRecords } from "@/db/schema/promise-records"
import { hasAttackWord, hasSensitive } from "@/lib/content-guard"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { pendingReports } from "../open-reports"
import { requireModerator } from "@/lib/server/auth"

const headers = { "Cache-Control": "private, no-store" }
const actionSchema = z.object({
  action: z.enum(["approve", "reject", "dismiss", "hide"]),
  reportId: z.uuid().optional(),
  reason: z.string().trim().max(500).optional(),
})

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let moderator
  try {
    moderator = await requireModerator(request)
  } catch (error) {
    if (error instanceof Response) return error
    throw error
  }
  if (!matchesFormOwner(request, moderator.userId, true)) {
    return NextResponse.json({ error: ownerChanged }, { status: 409, headers })
  }
  const { id } = await params
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: "记录编号无效" }, { status: 400, headers })
  }
  const parsed = actionSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: "请检查审核操作，处理原因限 500 字" }, { status: 400, headers })
  }
  const { action, reportId } = parsed.data
  const isReport = action === "dismiss" || action === "hide"
  if (isReport !== !!reportId) {
    return NextResponse.json({ error: "举报编号与操作不匹配" }, { status: 400, headers })
  }
  const needsReason = action === "reject" || action === "hide"
  const reason = needsReason ? parsed.data.reason : null
  if (needsReason && !reason) {
    return NextResponse.json({ error: "请填写处理原因" }, { status: 400, headers })
  }
  if (reason && (hasSensitive(reason) || hasAttackWord(reason))) {
    return NextResponse.json({ error: "请移除处理原因中的个人信息或攻击性内容" }, { status: 400, headers })
  }

  try {
    const { db } = await import("@/db/client")
    const targetStatus = action === "hide" ? "hidden" : action === "reject" ? "rejected" : "visible"
    const updated = await db.transaction(async (tx) => {
      const [record] = await tx.select({ id: promiseRecords.id }).from(promiseRecords)
        .innerJoin(companies, eq(companies.id, promiseRecords.companyId))
        .where(and(
          eq(promiseRecords.id, id), eq(promiseRecords.status, isReport ? "visible" : "pending_review"),
          isNull(promiseRecords.deletedAt), ne(promiseRecords.authorUserId, moderator.userId),
          eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt),
        )).for("update", { of: promiseRecords }).limit(1)
      if (!record) return false
      if (isReport) {
        const [latest] = await tx.select({
          id: moderationEvents.id,
          self: sql<boolean>`bool_or(${moderationEvents.actorUserId} = ${moderator.userId}) over ()`,
        }).from(moderationEvents)
          .where(and(eq(moderationEvents.entityId, id), pendingReports))
          .orderBy(desc(moderationEvents.createdAt), desc(moderationEvents.id)).limit(1)
        if (!latest || latest.id !== reportId || latest.self) return false
      }
      if (action !== "dismiss") {
        await tx.update(promiseRecords).set({
          status: targetStatus, moderationReason: reason, reviewedByUserId: moderator.userId,
          reviewedAt: new Date(), updatedAt: new Date(),
        }).where(eq(promiseRecords.id, id))
      }
      await tx.insert(moderationEvents).values({
        entityType: isReport ? "promise_report" : "promise_record",
        entityId: id, actorUserId: moderator.userId, actorRole: moderator.role,
        fromStatus: isReport ? "reported" : "pending_review",
        toStatus: action === "dismiss" ? "dismissed" : targetStatus,
        reason, createdAt: sql`clock_timestamp()`,
      })
      return true
    })
    if (!updated) return NextResponse.json({ error: "记录已不可审核，请刷新队列" }, { status: 409, headers })
    return NextResponse.json({ id, status: targetStatus, reportId }, { headers })
  } catch (error) {
    console.error("PATCH promise moderation failed:", error instanceof Error ? error.name : "error")
    return NextResponse.json({ error: "审核操作失败" }, { status: 503, headers })
  }
}
