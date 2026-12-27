import { NextRequest, NextResponse } from "next/server"
import { and, eq, isNull } from "drizzle-orm"
import { companies } from "@/db/schema/companies"
import { toPublicReviewView } from "@/lib/server/review-view"
import { getAuthUserFromRequest } from "@/lib/server/auth"
import type { ReviewFilter, ReviewSort } from "@/lib/review-filters"
import { companyReviewPage, parseReviewCursor } from "@/lib/server/company-review-page"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: companyId } = await params
  const { searchParams } = new URL(request.url)
  const sort = (searchParams.get("sort") ?? "useful") as ReviewSort
  const filter = searchParams.get("filter") ?? "all"
  const tag = searchParams.get("tag")?.trim() ?? ""
  if ((filter !== "low" && filter !== "salary" && filter !== "all") || tag.length > 40 || tag.includes("\0")) {
    return NextResponse.json({ error: "Invalid review filter" }, { status: 400 })
  }
  const filters: ReviewFilter = { filter, tag }
  const requestedLimit = Number(searchParams.get("limit") ?? "20")
  const limit = Math.trunc(requestedLimit)
  const rawCursor = searchParams.get("cursor") ?? null

  if (sort !== "latest" && sort !== "useful") {
    return NextResponse.json({ error: "Invalid review sort" }, { status: 400 })
  }
  if (!Number.isFinite(requestedLimit) || limit < 1 || limit > 50) {
    return NextResponse.json({ error: "limit must be between 1 and 50" }, { status: 400 })
  }

  try {
    const { db } = await import("@/db/client")

    // Verify company exists and is reviewable
    const [company] = await db
      .select({
        id: companies.id,
        reviewStatus: companies.reviewStatus,
      })
      .from(companies)
      .where(and(eq(companies.id, companyId), isNull(companies.deletedAt)))
      .limit(1)

    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 })
    }

    if (company.reviewStatus !== "reviewable") {
      return NextResponse.json(
        { error: "Company is not reviewable" },
        { status: 403 }
      )
    }

    const cursor = rawCursor ? parseReviewCursor(sort, rawCursor, companyId, filters) : null
    if (rawCursor && !cursor) return NextResponse.json({ error: "Invalid cursor" }, { status: 400 })
    const { visibleRows, metadata, nextCursor } = await companyReviewPage(
      companyId, sort, limit, getAuthUserFromRequest(request), cursor, filters
    )

    return NextResponse.json({
      reviews: visibleRows.map((row) =>
        toPublicReviewView(row, metadata.get(row.id))
      ),
      nextCursor,
    }, { headers: { "Cache-Control": "private, no-store" } })
  } catch (error) {
    console.error("GET /api/companies/:id/reviews failed:", error)
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 }
    )
  }
}
