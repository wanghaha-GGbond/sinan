import { eq, sql } from "drizzle-orm"
import { ratingSamples as samples } from "@/db/schema/company-ratings"
import type { ReviewRatingDimensions } from "@/lib/review-ratings"
import { validStarVote } from "./complete-rating"

export function ratingSummaryFields() {
  // An older review may omit a dimension. Use exactly the same set of
  // valid numeric votes for the mean and the corresponding sample count.
  const vote = (key: keyof ReviewRatingDimensions) => sql`case
    when ${validStarVote(sql`${samples.dimensions} -> ${key}::text`)}
    then (${samples.dimensions} ->> ${key}::text)::numeric end`
  const avg = (key: keyof ReviewRatingDimensions) => sql<number | null>`round(avg(${vote(key)}), 1)::float`
  const count = (key: keyof ReviewRatingDimensions) => sql<number>`count(${vote(key)})::int`
  return {
    // The company comparison uses a left join. Its empty row has no score.
    count: sql<number>`count(${samples.score})::int`,
    stars: sql<number | null>`round(avg(${samples.score}), 1)::float`,
    pay_worth: avg("pay_worth"), growth: avg("growth"), leader: avg("leader"),
    overtime_truth: avg("overtime_truth"), promise_delivery: avg("promise_delivery"),
    dimensionCounts: {
      pay_worth: count("pay_worth"), growth: count("growth"), leader: count("leader"),
      overtime_truth: count("overtime_truth"), promise_delivery: count("promise_delivery"),
    },
  }
}

export async function ratingSummary(companyId: string) {
  if (!process.env.DATABASE_URL) return null
  const { db } = await import("@/db/client")
  const [summary] = await db.select(ratingSummaryFields()).from(samples).where(eq(samples.companyId, companyId))
  return summary
}
