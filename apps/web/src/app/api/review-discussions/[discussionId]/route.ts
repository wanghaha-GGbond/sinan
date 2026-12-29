import { type NextRequest, NextResponse } from "next/server"
import { and, eq, inArray, isNull, sql } from "drizzle-orm"
import { z } from "zod"

import { discussionModerationEvents as events } from "@/db/schema/discussion-moderation-events"
import { reviewAuthorBlocks as blocks } from "@/db/schema/review-author-blocks"
import { reviewDiscussions as comments } from "@/db/schema/review-discussions"
import { reviews } from "@/db/schema/reviews"
import { users } from "@/db/schema/users"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { requireAuthUser } from "@/lib/server/auth"
import { checkPersistentRateLimit } from "@/lib/server/persistent-rate-limit"
import { readableReviewCondition } from "@/lib/server/review-visibility"

type Context = { params: Promise<{ discussionId: string }> }
const headers = { "Cache-Control": "private, no-store" }
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("report"), reason: z.enum(["privacy", "attack", "spam", "other"]) }).strict(),
  z.object({ action: z.literal("block"), blocked: z.boolean() }).strict(),
])
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers })
const missing = () => fail(404, "评论不存在或已不可见")

async function mutate(request: NextRequest, { params }: Context, deleting: boolean) {
  try {
    const { userId, sessionVersion } = await requireAuthUser(request)
    if (!matchesFormOwner(request, userId, request.headers.get("x-sinan-client") === "ios")) {
      return fail(409, ownerChanged)
    }
    const { discussionId } = await params
    if (!z.uuid().safeParse(discussionId).success) return missing()
    const input = deleting ? null : action.safeParse(await request.json().catch(() => null))
    if (input && !input.success) return fail(400, "请检查评论操作")
    const data = input?.data
    if (data?.action === "report") {
      const limit = await checkPersistentRateLimit("discussion-report:" + userId, { maxRequests: 30, windowSeconds: 3600 })
      if (!limit.allowed) return fail(limit.unavailable ? 503 : 429, "暂时无法举报，请稍后重试")
    }

    const { db } = await import("@/db/client")
    return await db.transaction(async tx => {
      const [active] = await tx.select({ id: users.id }).from(users)
        .where(and(eq(users.id, userId), eq(users.sessionVersion, sessionVersion ?? 0),
          eq(users.status, "active"), isNull(users.deletedAt))).for("share").limit(1)
      if (!active) return fail(401, "请重新登录")

      if (deleting) {
        // Authors must still be able to remove their own drafts under a hidden review.
        const [own] = await tx.select({ status: comments.status, author: comments.authorUserId }).from(comments)
          .where(and(eq(comments.id, discussionId), isNull(comments.deletedAt))).for("update").limit(1)
        if (!own) return missing()
        if (own.author !== userId) return fail(403, "只能删除自己的评论")
        const now = new Date()
        await tx.update(comments).set({
          status: "deleted_by_author", moderationReason: "author_deleted", deletedAt: now, updatedAt: now,
          visibleToPublic: false, visibleToAuthor: false, participatesInRanking: false,
        }).where(eq(comments.id, discussionId))
        await tx.insert(events).values({
          discussionId, actorUserId: userId, actorRole: "author", fromStatus: own.status,
          toStatus: "deleted_by_author", reason: "author_deleted",
        })
        return NextResponse.json({ discussion: {
          id: discussionId, status: "deleted_by_author", deletedAt: now.toISOString(),
        } }, { headers })
      }

      if (!data) return fail(400, "请检查评论操作")
      // A block can also hide the parent review; its author must still be unblockable.
      const [row] = await tx.select({ author: comments.authorUserId, status: comments.status }).from(comments)
        .innerJoin(reviews, and(eq(reviews.id, comments.reviewId), eq(reviews.companyId, comments.companyId)))
        .where(and(eq(comments.id, discussionId), isNull(comments.deletedAt), eq(comments.visibleToPublic, true),
          inArray(comments.status, ["visible", "limited_visible"]),
          readableReviewCondition(db, data.action === "block" ? undefined : userId)))
        .for("update", { of: comments }).limit(1)
      if (!row) return missing()
      if (row.author === userId) return fail(403, "不能举报或屏蔽自己")
      if (data.action === "block") {
        if (!row.author) return fail(409, "该评论已没有可屏蔽的账号")
        if (data.blocked) {
          await tx.insert(blocks).values({ blockerUserId: userId, blockedAuthorUserId: row.author }).onConflictDoNothing()
        } else {
          await tx.delete(blocks).where(and(eq(blocks.blockerUserId, userId), eq(blocks.blockedAuthorUserId, row.author)))
        }
        return NextResponse.json({ id: discussionId, blocked: data.blocked }, { headers })
      }

      // Locking the comment serializes retries with other reports and moderation.
      // Reporting opens a review task without changing visibility or copying the comment.
      const [existing] = await tx.select({ id: events.id }).from(events)
        .where(and(eq(events.discussionId, discussionId), eq(events.actorUserId, userId),
          eq(events.actorRole, "system"), eq(events.reason, "user_report"))).limit(1)
      if (!existing) await tx.insert(events).values({
        discussionId, actorUserId: userId, actorRole: "system", reason: "user_report", note: data.reason,
        fromStatus: row.status, toStatus: row.status, createdAt: sql`clock_timestamp()`,
      })
      return NextResponse.json({ id: discussionId, reported: true }, { headers })
    })
  } catch (error) {
    if (error instanceof Response) return error
    return fail(503, "评论操作暂时不可用")
  }
}

export function DELETE(request: NextRequest, context: Context) {
  return mutate(request, context, true)
}

export function PATCH(request: NextRequest, context: Context) {
  return mutate(request, context, false)
}
