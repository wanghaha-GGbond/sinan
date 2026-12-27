import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { and, eq, isNull, or, sql } from "drizzle-orm"
import { companies } from "@/db/schema/companies"
import { companyStatistics, type CompanyStatistics } from "@/lib/server/company-statistics"
import { toPublicCompanyView } from "@/lib/server/company-view"
import { analyzePublicCBTI } from "@/lib/server/company-cbti"
import { mockCompanyToPublicView } from "@/lib/server/public-company-data"
import { companies as mockCompanies } from "@/lib/mock-data"
import { directoryPageSize, directorySort, filterAndSortCompanies } from "@/lib/company-directory"
import { getDirectoryPage } from "@/lib/server/directory-page"

const publicCacheHeaders = {
  "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
}

function publicMetrics(aggregate: CompanyStatistics | null) {
  const ratingSampleCount = Number(aggregate?.ratingCount ?? 0)
  return {
    reviewCount: Number(aggregate?.totalCount ?? 0),
    ratingSampleCount,
    directionScore: ratingSampleCount ? Number(aggregate?.avgDirection ?? 0) : 0,
    recommendationRate: ratingSampleCount
      ? Math.round((Number(aggregate?.recommendCount ?? 0) / ratingSampleCount) * 100)
      : 0,
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const q = (searchParams.get("q") ?? "").trim()
  const picker = searchParams.get("picker") === "1"
  const id = picker ? searchParams.get("id") : null
  if (picker && (q.length > 80 || (id !== null && !z.uuid().safeParse(id).success)))
    return NextResponse.json({ error: "公司查询参数无效" }, { status: 400 })
  const city = searchParams.get("city") ?? undefined
  const industry = searchParams.get("industry") ?? undefined
  const page = searchParams.has("page") ? Number(searchParams.get("page")) : null
  const sort = directorySort(searchParams.get("sort")), rated = searchParams.get("rated") === "1"
  if (page !== null && (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000))
    return NextResponse.json({ error: "页码无效" }, { status: 400 })

  // TODO: includeMySubmissions will be supported once anonymous profile auth is in place
  // const includeMySubmissions = searchParams.get("includeMySubmissions") === "true"

  try {
    if (!process.env.DATABASE_URL) {
      if (process.env.NEXT_PUBLIC_APP_ENV === "production") {
        return NextResponse.json(
          { error: "Service unavailable" },
          { status: 503 },
        )
      }

      const normalizedQuery = q.toLowerCase()
      if (page !== null) {
        const all = mockCompanies.map(mockCompanyToPublicView)
        const rows = filterAndSortCompanies(all, { query: q, city: city || "全部", sort, ratedOnly: rated })
        const start = (page - 1) * directoryPageSize
        return NextResponse.json({ companies: rows.slice(start, start + directoryPageSize), total: rows.length,
          ratedCount: rows.filter(row => (row.reviewCount ?? 0) > 0).length, cities: [...new Set(all.map(row => row.city))].sort(),
          nextPage: start + directoryPageSize < rows.length ? page + 1 : null }, { headers: publicCacheHeaders })
      }
      const matchingCompanies = mockCompanies.filter((company) => {
        const matchesQuery = !normalizedQuery || [company.name, company.shortName, company.registeredName, company.englishName, company.city, company.industry, ...(company.alias ?? [])]
          .filter(Boolean)
          .some((value) => value?.toLowerCase().includes(normalizedQuery))
        const matchesCity = !city || company.city === city
        const matchesIndustry = !industry || company.industry === industry
        return matchesQuery && matchesCity && matchesIndustry
      })
      return NextResponse.json(
        { companies: (picker ? matchingCompanies.filter(c => !id || id === c.id).slice(0, 12) : matchingCompanies).map(mockCompanyToPublicView) },
        { headers: publicCacheHeaders },
      )
    }

    if (page !== null) return NextResponse.json(await getDirectoryPage(page, q, city || "", sort, rated), { headers: { "Cache-Control": "no-store" } })
    const { db } = await import("@/db/client")

    const conditions: ReturnType<typeof and>[] = [
      eq(companies.reviewStatus, "reviewable"),
      isNull(companies.deletedAt),
    ]

    if (city) {
      conditions.push(eq(companies.city, city))
    }
    if (industry) {
      conditions.push(eq(companies.industry, industry))
    }

    // Older catalog consumers still request all public card fields, without
    // applying the mobile autocomplete limit or exposing questionnaire signals.
    if (searchParams.get("catalog") === "1" && !q && !city && !industry) {
      const rows = await db.select({
        id: companies.id, name: companies.name, shortName: companies.shortName,
        registeredName: companies.registeredName, englishName: companies.englishName,
        aliases: companies.aliases, city: companies.city, industry: companies.industry,
        createdAt: companies.createdAt, size: companies.size, description: companies.description,
        statistics: sql<CompanyStatistics | null>`case when ${companies.id} in (
          select company_id from reviews where status in ('visible', 'limited_visible') and deleted_at is null
          union all select company_id from company_ratings where work_style is not null
        ) then ${companyStatistics()} end`,
      }).from(companies).where(and(...conditions))
        .orderBy(sql`${companies.source} = 'import'`, sql`${companies.createdAt} desc`, companies.id)
      return NextResponse.json({
        companies: rows.map(({ statistics, ...company }) => ({
          ...company, ...(statistics ? { ...publicMetrics(statistics), ...analyzePublicCBTI(statistics.signals) } : {}),
        })),
      }, { headers: publicCacheHeaders })
    }

    // Keep bulk imports from displacing the entire existing suggestion list.
    const ranking = q ? [] : [sql`${companies.source} = 'import'`]
    if (q) {
      const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`
      conditions.push(or(
        sql`${companies.name} ILIKE ${pattern}`,
        sql`${companies.shortName} ILIKE ${pattern}`,
        sql`${companies.registeredName} ILIKE ${pattern}`,
        sql`${companies.englishName} ILIKE ${pattern}`,
        sql`${companies.city} ILIKE ${pattern}`,
        sql`${companies.industry} ILIKE ${pattern}`,
        sql`exists (select 1 from unnest(${companies.aliases}) term where term ilike ${pattern})`,
      ))
      ranking.push(sql`case when lower(${companies.name}) = lower(${q})
        or lower(${companies.shortName}) = lower(${q})
        or lower(${companies.registeredName}) = lower(${q})
        or exists (select 1 from unnest(${companies.aliases}) term where lower(term) = lower(${q}))
        then 0 else 1 end`)
    }

    // The discussion picker needs company labels, not the directory or a ratings aggregation.
    if (picker) {
      if (id) conditions.push(eq(companies.id, id))
      const rows = await db.select({ id: companies.id, name: companies.name, shortName: companies.shortName, city: companies.city })
        .from(companies).where(and(...conditions))
        .orderBy(...ranking, sql`${companies.createdAt} DESC`, companies.id).limit(12)
      return NextResponse.json({ companies: rows }, { headers: publicCacheHeaders })
    }
    const rows = await db
      .select({ company: companies, statistics: companyStatistics() })
      .from(companies)
      .where(and(...conditions))
      .orderBy(...ranking, sql`${companies.createdAt} DESC`, companies.id)
      .limit(50)

    if (!rows.length) return NextResponse.json({ companies: [] }, { headers: publicCacheHeaders })

    return NextResponse.json(
      {
        companies: rows.map(({ company: row, statistics: aggregate }) => ({
          ...toPublicCompanyView(row),
          ...publicMetrics(aggregate),
          ...analyzePublicCBTI(aggregate.signals),
        })),
      },
      { headers: publicCacheHeaders },
    )
  } catch (error) {
    console.error("GET /api/companies/search failed:", error)
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 }
    )
  }
}
