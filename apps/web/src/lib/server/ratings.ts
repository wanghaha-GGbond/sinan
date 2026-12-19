import { eq, sql } from "drizzle-orm"
import { ratingSamples as samples } from "@/db/schema/company-ratings"
import type { ReviewRatingDimensions } from "@/lib/review-ratings"

export async function ratingSummary(companyId: string) {
  if (!process.env.DATABASE_URL) return null
  const { db } = await import("@/db/client")
  const avg = (key: keyof ReviewRatingDimensions) =>
    sql<number | null>`round(avg((${samples.dimensions} ->> ${key}::text)::numeric), 1)::float`
  const [summary] = await db.select({
    count: sql<number>`count(*)::int`,
    stars: sql<number | null>`round(avg(${samples.score}), 1)::float`,
    pay_worth: avg("pay_worth"), growth: avg("growth"), leader: avg("leader"),
    overtime_truth: avg("overtime_truth"), promise_delivery: avg("promise_delivery"),
  }).from(samples).where(eq(samples.companyId, companyId))
  return summary
}
