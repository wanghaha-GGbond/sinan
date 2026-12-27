import { and, desc, eq, isNull, sql } from "drizzle-orm"
import { readableReviewCondition } from "./review-visibility"
import { timelineCursor, type TimelineCursor } from "./timeline-cursor"
import { companies } from "@/db/schema/companies"
import { reviews } from "@/db/schema/reviews"
import type { MyReviewPage } from "@/lib/my-reviews"

const PAGE_SIZE = 20

export async function getMyReviewPage(userId: string, cursor?: TimelineCursor): Promise<MyReviewPage & { totalUseful: number }> {
  const { db } = await import("@/db/client")
  const rows = await db.select({
    id: reviews.id,
    companyId: reviews.companyId,
    companyName: companies.name,
    title: reviews.title,
    status: reviews.status,
    canOpenPublicDetail: sql<boolean>`${readableReviewCondition(db, userId)}`,
    score: reviews.directionScore,
    shortComment: reviews.summary,
    helpful: reviews.usefulCount,
    commentCount: reviews.discussionCount,
    // PostgreSQL keeps microseconds; a JavaScript Date cursor would lose rows
    // around page boundaries. Keep the database precision in the cursor.
    createdAt: sql<string>`to_char(${reviews.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    totalUseful: cursor ? sql<number>`0` : sql<number>`sum(${reviews.usefulCount}) over ()`,
  }).from(reviews)
    .innerJoin(companies, eq(reviews.companyId, companies.id))
    .where(and(
      eq(reviews.authorUserId, userId),
      isNull(reviews.deletedAt),
      cursor ? sql`(${reviews.createdAt}, ${reviews.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)` : undefined,
    ))
    .orderBy(desc(reviews.createdAt), desc(reviews.id))
    .limit(PAGE_SIZE + 1)

  const page = rows.slice(0, PAGE_SIZE), last = page.at(-1)
  return {
    reviews: page.map((row) => ({
      id: row.id, companyId: row.companyId, companyName: row.companyName, title: row.title,
      status: row.status, canOpenPublicDetail: row.canOpenPublicDetail === true,
      score: Number(row.score), shortComment: row.shortComment ?? "", helpful: row.helpful,
      commentCount: row.commentCount, createdAt: new Date(row.createdAt).toISOString(),
    })),
    nextCursor: rows.length > PAGE_SIZE && last
      ? timelineCursor(last.createdAt, last.id)
      : null,
    totalUseful: Number(rows[0]?.totalUseful ?? 0),
  }
}
