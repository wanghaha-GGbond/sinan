import { and, eq, gte, isNull, lt, sql } from "drizzle-orm"

import { companies } from "@/db/schema/companies"
import { ratingSamples } from "@/db/schema/company-ratings"

export type CompanyLeader = {
  id: string
  name: string
  city: string
  industry: string
  website: string | null
  logoUrl: string | null
  score: number | null
  reviewCount: number
}

export type CompanyLeaderboardData = {
  year: { label: string; leaders: CompanyLeader[] }
  month: { label: string; leaders: CompanyLeader[] }
  featured: CompanyLeader[]
}

function chinaDateParts(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "numeric",
  }).formatToParts(now)
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
  }
}

export function currentChinaMonth(now = new Date()) {
  const { year, month } = chinaDateParts(now)
  return {
    start: new Date(Date.UTC(year, month - 1, 1) - 8 * 60 * 60 * 1000),
    end: new Date(Date.UTC(year, month, 1) - 8 * 60 * 60 * 1000),
    label: `${year}年${month}月`,
  }
}

export function currentChinaYear(now = new Date()) {
  const { year } = chinaDateParts(now)
  return {
    start: new Date(Date.UTC(year, 0, 1) - 8 * 60 * 60 * 1000),
    end: new Date(Date.UTC(year + 1, 0, 1) - 8 * 60 * 60 * 1000),
    label: `${year}年度`,
  }
}

export async function getCompanyLeaderboard(): Promise<CompanyLeaderboardData> {
  const now = new Date()
  const year = currentChinaYear(now)
  const month = currentChinaMonth(now)
  const empty = {
    year: { label: year.label, leaders: [] },
    month: { label: month.label, leaders: [] },
    featured: [] as CompanyLeader[],
  }

  if (!process.env.DATABASE_URL) return empty

  try {
    const { db } = await import("@/db/client")
    const rankedBetween = (start: Date, end: Date) => db
      .select({
        id: companies.id,
        name: companies.shortName,
        fullName: companies.name,
        city: companies.city,
        industry: companies.industry,
        website: companies.website,
        logoUrl: companies.logoUrl,
        score: sql<number>`round(avg(${ratingSamples.score})::numeric, 2)`,
        reviewCount: sql<number>`count(*)`,
      })
      .from(ratingSamples)
      .innerJoin(companies, eq(ratingSamples.companyId, companies.id))
      .where(and(
        gte(ratingSamples.submittedAt, start),
        lt(ratingSamples.submittedAt, end),
        eq(companies.reviewStatus, "reviewable"),
        isNull(companies.deletedAt),
      ))
      .groupBy(companies.id)
      .having(sql`count(*) >= 3`)
      .orderBy(sql`avg(${ratingSamples.score}) DESC`, sql`count(*) DESC`, companies.id)
      .limit(20)

    const [annualRows, monthlyRows, featuredRows] = await Promise.all([
      rankedBetween(year.start, year.end),
      rankedBetween(month.start, month.end),
      db.select({
        id: companies.id,
        name: companies.shortName,
        fullName: companies.name,
        city: companies.city,
        industry: companies.industry,
        website: companies.website,
        logoUrl: companies.logoUrl,
      })
        .from(companies)
        .where(and(eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt)))
        .orderBy(sql`${companies.source} = 'import'`, companies.id)
        .limit(8),
    ])

    const toLeaders = (rows: typeof annualRows): CompanyLeader[] => rows.map((row) => ({
      id: row.id,
      name: row.name ?? row.fullName,
      city: row.city,
      industry: row.industry,
      website: row.website,
      logoUrl: row.logoUrl,
      score: Number(row.score),
      reviewCount: Number(row.reviewCount),
    }))

    return {
      year: { label: year.label, leaders: toLeaders(annualRows) },
      month: { label: month.label, leaders: toLeaders(monthlyRows) },
      featured: featuredRows.map((row) => ({
        id: row.id,
        name: row.name ?? row.fullName,
        city: row.city,
        industry: row.industry,
        website: row.website,
        logoUrl: row.logoUrl,
        score: null,
        reviewCount: 0,
      })),
    }
  } catch (error) {
    console.error("Company leaderboard unavailable:", error)
    return empty
  }
}
