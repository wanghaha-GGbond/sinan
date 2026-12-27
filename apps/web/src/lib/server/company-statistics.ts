import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm"
import { companies } from "@/db/schema/companies"
import { reviews } from "@/db/schema/reviews"
import { companyRatings } from "@/db/schema/company-ratings"
import { analyzePublicCBTI, type SignalRow } from "./company-cbti"
import { companyReviewHistoryCount, independentCompanyRatingCondition } from "./review-visibility"

export type CompanyStatistics = {
  totalCount: number
  ratingCount: number
  avgDirection: number | null
  recommendCount: number
  signals: SignalRow[]
}

// The only two inputs to a public company profile. Identifiers stay inside
// this server-side aggregation. Never return either projection to the client.
export function ratingStyleSignals(companyId: string | SQL) {
  return sql<SignalRow[]>`coalesce((
    select jsonb_agg(jsonb_build_object(
      'authorUserId', ${companyRatings.userId}, 'workStyle', ${companyRatings.workStyle}
    )) from ${companyRatings}
    where ${companyRatings.companyId} = ${companyId} and ${companyRatings.workStyle} is not null
  ), '[]'::jsonb)`
}

function reviewSignals() {
  return sql<SignalRow[]>`coalesce(jsonb_agg(jsonb_build_object(
    'authorUserId', ${reviews.authorUserId}, 'questionnaire', ${reviews.questionnaire}
  )) filter (where ${reviews.questionnaire} is not null), '[]'::jsonb)`
}

/** Keep the legacy catalog at one trip to the database. */
export function companyStatistics() {
  const id = sql`companies.id`
  return sql<CompanyStatistics>`(
    select json_build_object(
      'totalCount', ${companyReviewHistoryCount(id)},
      'ratingCount', count(*),
      'avgDirection', round(avg(${reviews.directionScore})::numeric, 1),
      'recommendCount', count(*) filter (where ${reviews.recommendToJoin} = true),
      'signals', ${reviewSignals()} || ${ratingStyleSignals(id)}
    ) from ${reviews}
    where ${reviews.companyId} = ${id} and ${independentCompanyRatingCondition()}
  )`
}

/** Resolve the visible page or the union of both leaderboards in one bounded
 * batch. Never expand the whole directory into one row per contributor. */
export async function publicStylesForCompanies(companyIds: string[]) {
  const ids = [...new Set(companyIds)]
  const result = new Map<string, ReturnType<typeof analyzePublicCBTI>>()
  if (!ids.length) return result
  const { db } = await import("@/db/client")
  const rows = await db.select({
    id: companies.id,
    signals: sql<SignalRow[]>`(select ${reviewSignals()} from ${reviews}
      where ${reviews.companyId} = companies.id and ${independentCompanyRatingCondition()})
      || ${ratingStyleSignals(sql`companies.id`)}`,
  }).from(companies).where(and(inArray(companies.id, ids), eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt)))
  for (const row of rows) result.set(row.id, analyzePublicCBTI(row.signals))
  return result
}
