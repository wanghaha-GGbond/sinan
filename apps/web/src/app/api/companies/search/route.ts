import { NextRequest, NextResponse } from "next/server"
import { and, eq, isNull, or, sql } from "drizzle-orm"
import { companies } from "@/db/schema/companies"
import { companyStatistics, type CompanyStatistics } from "@/lib/server/company-statistics"
import { toPublicCompanyView } from "@/lib/server/company-view"
import { inferPublicCBTI } from "@/lib/server/company-cbti"
import { mockCompanyToPublicView } from "@/lib/server/public-company-data"
import { companies as mockCompanies } from "@/lib/mock-data"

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
  const city = searchParams.get("city") ?? undefined
  const industry = searchParams.get("industry") ?? undefined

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
      const matchingCompanies = mockCompanies.filter((company) => {
        const matchesQuery = !normalizedQuery || [company.name, company.shortName, company.registeredName, company.englishName, company.city, company.industry, ...(company.alias ?? [])]
          .filter(Boolean)
          .some((value) => value?.toLowerCase().includes(normalizedQuery))
        const matchesCity = !city || company.city === city
        const matchesIndustry = !industry || company.industry === industry
        return matchesQuery && matchesCity && matchesIndustry
      })
      return NextResponse.json(
        { companies: matchingCompanies.map(mockCompanyToPublicView) },
        { headers: publicCacheHeaders },
      )
    }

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

    // The Web directory filters locally. Send its public card fields only, without
    // applying the mobile autocomplete limit or exposing questionnaire signals.
    if (searchParams.get("catalog") === "1" && !q && !city && !industry) {
      const rows = await db.select({
        id: companies.id, name: companies.name, shortName: companies.shortName,
        registeredName: companies.registeredName, englishName: companies.englishName,
        aliases: companies.aliases, city: companies.city, industry: companies.industry,
        createdAt: companies.createdAt, size: companies.size, description: companies.description,
        statistics: sql<CompanyStatistics | null>`case when ${companies.id} in (
          select company_id from reviews where status in ('visible', 'limited_visible') and deleted_at is null
        ) then ${companyStatistics()} end`,
      }).from(companies).where(and(...conditions))
        .orderBy(sql`${companies.source} = 'import'`, sql`${companies.createdAt} desc`, companies.id)
      return NextResponse.json({
        companies: rows.map(({ statistics, ...company }) => ({
          ...company, ...(statistics ? publicMetrics(statistics) : {}),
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
          cbti: inferPublicCBTI(aggregate.signals),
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
