import { and, desc, eq, isNull, sql } from "drizzle-orm"
import { NextRequest, NextResponse } from "next/server"
import type { MyRatingsPage } from "@sinan/shared"
import { companies } from "@/db/schema/companies"
import { companyRatings } from "@/db/schema/company-ratings"
import { getAuthUserFromRequest } from "@/lib/server/auth"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { parseTimelineCursor, timelineCursor } from "@/lib/server/timeline-cursor"

const headers = { "Cache-Control": "private, no-store" }
const pageSize = 10

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUserFromRequest(request, { reportUnavailable: true })
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401, headers })
    if (!matchesFormOwner(request, user.userId)) return NextResponse.json({ error: ownerChanged }, { status: 409, headers })
    const raw = request.nextUrl.searchParams.get("cursor")
    const cursor = raw === null ? undefined : parseTimelineCursor(raw)
    if (raw !== null && !cursor) return NextResponse.json({ error: "分页链接无效，请重新打开打分记录" }, { status: 400, headers })

    const { db } = await import("@/db/client")
    const rows = await db.select({
      companyId: companyRatings.companyId,
      companyName: sql<string>`coalesce(nullif(${companies.shortName}, ''), ${companies.name})`,
      stars: companyRatings.stars,
      // Keep the full timestamp precision for ratings changed in the same millisecond.
      updatedAt: sql<string>`to_char(${companyRatings.updatedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    }).from(companyRatings)
      .innerJoin(companies, eq(companies.id, companyRatings.companyId))
      .where(and(
        eq(companyRatings.userId, user.userId),
        isNull(companies.deletedAt),
        eq(companies.reviewStatus, "reviewable"),
        cursor ? sql`(${companyRatings.updatedAt}, ${companyRatings.companyId}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)` : undefined,
      ))
      .orderBy(desc(companyRatings.updatedAt), desc(companyRatings.companyId))
      .limit(pageSize + 1)
    const ratings = rows.slice(0, pageSize)
    const last = ratings.at(-1)
    return NextResponse.json<MyRatingsPage>({
      ratings: ratings.map(row => ({ ...row, updatedAt: new Date(row.updatedAt).toISOString() })),
      nextCursor: rows.length > pageSize && last ? timelineCursor(last.updatedAt, last.companyId) : null,
    }, { headers })
  } catch {
    return NextResponse.json({ error: "打分记录暂时无法加载，请重试" }, { status: 503, headers })
  }
}
