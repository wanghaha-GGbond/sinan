import { and, sql, type SQL } from "drizzle-orm"

import { reviews } from "@/db/schema/reviews"
import { reviewRatingDimensionsSchema } from "@/lib/review-ratings"

// Compare JSON values before casting. Older rows can include strings, nulls
// and arbitrary objects. They must never count as votes or break the query.
export function validStarVote(value: SQL) {
  return sql`(${value}) = ANY ('{0.5,1,1.5,2,2.5,3,3.5,4,4.5,5}'::jsonb[])`
}

// Department and sentiment statistics require all five valid answers.
export const completeRating = and(...Object.keys(reviewRatingDimensionsSchema.shape).map(key =>
  validStarVote(sql`${reviews.ratingDimensions} -> ${key}::text`)
))
