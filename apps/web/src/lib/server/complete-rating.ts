import { and, sql } from "drizzle-orm"

import { reviews } from "@/db/schema/reviews"
import { reviewRatingDimensionsSchema } from "@/lib/review-ratings"

// Older questionnaire payloads may have keys with JSON null, strings or
// out-of-range numbers. Only a complete set of numeric ratings may count.
export const completeRating = and(...Object.keys(reviewRatingDimensionsSchema.shape).map(key =>
  sql`(${reviews.ratingDimensions} -> ${key}::text) IN ('1'::jsonb,'2'::jsonb,'3'::jsonb,'4'::jsonb,'5'::jsonb)`
))
