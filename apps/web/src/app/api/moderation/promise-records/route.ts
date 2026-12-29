import { type NextRequest, NextResponse } from "next/server"
import { and, asc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm"

import { companies } from "@/db/schema/companies"
import { moderationEvents as events } from "@/db/schema/moderation-events"
import { pendingReports } from "./open-reports"
import { promiseRecords } from "@/db/schema/promise-records"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { requireModerator } from "@/lib/server/auth"

const headers = { "Cache-Control": "private, no-store" }

export async function GET(request: NextRequest) {
  let moderator
  try {
    moderator = await requireModerator(request)
  } catch (error) {
    if (error instanceof Response) return error
    throw error
  }
  if (!matchesFormOwner(request, moderator.userId)) {
    return NextResponse.json({ error: ownerChanged }, { status: 409, headers })
  }
  try {
    const { db } = await import("@/db/client")
    const reports = db.select({
      record: events.entityId,
      latest: sql<string>`(array_agg(${events.id} order by ${events.createdAt} desc, ${events.id} desc))[1]`.as("latest_report"),
      reasons: sql<string[]>`array_agg(distinct ${events.reason})`.as("report_reasons"),
    }).from(events).where(pendingReports).groupBy(events.entityId)
      .having(sql`count(*) filter (where ${events.actorUserId} = ${moderator.userId}) = 0`).as("reports")
    const rows = await db
      .select({
        id: promiseRecords.id,
        companyId: promiseRecords.companyId,
        reportId: reports.latest,
        reportReasons: reports.reasons,
        companyName: companies.name,
        promiseCategory: promiseRecords.promiseCategory,
        promiseText: promiseRecords.promiseText,
        promiseDate: promiseRecords.promiseDate,
        outcomeText: promiseRecords.outcomeText,
        outcomeStatus: promiseRecords.outcomeStatus,
        evidenceType: promiseRecords.evidenceType,
        createdAt: promiseRecords.createdAt,
      })
      .from(promiseRecords)
      .innerJoin(companies, eq(promiseRecords.companyId, companies.id))
      .leftJoin(reports, eq(reports.record, promiseRecords.id))
      .where(and(
        or(eq(promiseRecords.status, "pending_review"), and(eq(promiseRecords.status, "visible"), isNotNull(reports.latest))),
        isNull(promiseRecords.deletedAt),
        ne(promiseRecords.authorUserId, moderator.userId),
        eq(companies.reviewStatus, "reviewable"),
        isNull(companies.deletedAt),
      ))
      .orderBy(sql`${reports.latest} is null`, asc(promiseRecords.createdAt), asc(promiseRecords.id))
      .limit(100)
    return NextResponse.json({ records: rows }, { headers })
  } catch {
    return NextResponse.json({ error: "审核队列加载失败" }, { status: 503, headers })
  }
}
