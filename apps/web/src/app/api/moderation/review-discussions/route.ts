import { type NextRequest, NextResponse } from "next/server"
import { and, asc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm"

import { companies } from "@/db/schema/companies"
import { discussionModerationEvents as events } from "@/db/schema/discussion-moderation-events"
import { reviewDiscussions as comments } from "@/db/schema/review-discussions"
import { reviews } from "@/db/schema/reviews"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { requireModerator } from "@/lib/server/auth"
import { readableReviewCondition } from "@/lib/server/review-visibility"
import { openReports } from "./open-reports"

const headers = { "Cache-Control": "private, no-store" }

export async function GET(request: NextRequest) {
  try {
    const { userId } = await requireModerator(request)
    if (!matchesFormOwner(request, userId)) return NextResponse.json({ error: ownerChanged }, { status: 409, headers })
    const { db } = await import("@/db/client")
    const reports = db.select({
      commentId: events.discussionId,
      latest: sql<string>`(array_agg(${events.id} order by ${events.createdAt} desc, ${events.id} desc))[1]`.as("latest_report"),
      reasons: sql<string[]>`array_agg(distinct ${events.note})`.as("reasons"),
    }).from(events).where(openReports).groupBy(events.discussionId).as("reports")
    const discussions = await db.select({
      id: comments.id, companyName: companies.name, type: comments.type, status: comments.status,
      content: sql<string | null>`case when ${comments.status} = 'limited_visible' then ${comments.maskedContent} else ${comments.content} end`,
      reportId: reports.latest, reasons: reports.reasons,
    }).from(comments)
      .innerJoin(reviews, and(eq(reviews.id, comments.reviewId), eq(reviews.companyId, comments.companyId)))
      .innerJoin(companies, eq(companies.id, comments.companyId))
      .leftJoin(reports, eq(reports.commentId, comments.id))
      .where(and(
        readableReviewCondition(db), isNull(comments.deletedAt),
        or(isNull(comments.authorUserId), ne(comments.authorUserId, userId)),
        or(eq(comments.status, "pending_review"), and(
          inArray(comments.status, ["visible", "limited_visible"]), eq(comments.visibleToPublic, true), isNotNull(reports.latest),
        )),
      ))
      .orderBy(sql`${reports.latest} is null`, asc(comments.createdAt), asc(comments.id)).limit(100)
    return NextResponse.json({ discussions }, { headers })
  } catch (error) {
    if (error instanceof Response) return error
    return NextResponse.json({ error: "评论队列加载失败" }, { status: 503, headers })
  }
}
