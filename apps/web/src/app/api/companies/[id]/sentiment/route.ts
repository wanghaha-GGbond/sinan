import { NextResponse } from "next/server"
import { and, asc, eq, gte, isNull, lte } from "drizzle-orm"

import { z } from "zod"
import { companies } from "@/db/schema/companies"
import { companyEvents, companySentimentDaily } from "@/db/schema/company-sentiment"

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "公司编号无效" }, { status: 400 })
  try {
    const { db } = await import("@/db/client")
    const [company] = await db.select({ id: companies.id }).from(companies).where(and(
      eq(companies.id, id), eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt),
    )).limit(1)
    if (!company) return NextResponse.json({ error: "公司暂不可用" }, { status: 404 })
    const today = new Date().toISOString().slice(0, 10)
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)
    const [points, events] = await Promise.all([
      db
        .select({
          date: companySentimentDaily.date,
          score: companySentimentDaily.score,
          sampleCount: companySentimentDaily.sampleCount,
        })
        .from(companySentimentDaily)
        .where(
          and(
            eq(companySentimentDaily.companyId, id),
            gte(companySentimentDaily.date, since), lte(companySentimentDaily.date, today),
            gte(companySentimentDaily.sampleCount, 1)
          )
        )
        .orderBy(asc(companySentimentDaily.date)),
      db
        .select({
          date: companyEvents.eventDate,
          title: companyEvents.title,
          category: companyEvents.category,
          sourceUrl: companyEvents.sourceUrl,
        })
        .from(companyEvents)
        .where(and(eq(companyEvents.companyId, id), gte(companyEvents.eventDate, since), lte(companyEvents.eventDate, today)))
        .orderBy(asc(companyEvents.eventDate)),
    ])
    return NextResponse.json(
      {
        companyId: id,
        points: points.map((point) => ({ ...point, score: Number(point.score) })),
        events,
      },
      { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
    )
  } catch {
    return NextResponse.json({ error: "趋势暂时无法加载" }, { status: 503 })
  }
}
