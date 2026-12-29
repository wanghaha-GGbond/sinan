import { isStar } from "@sinan/shared"
import { z } from "zod"

export const starSchema = z.number().refine(isStar, "请选择 0.5 至 5 星，每次可选半星")

export const reviewRatingDimensionsSchema = z.object({
  pay_worth: starSchema.optional(),
  growth: starSchema.optional(),
  leader: starSchema.optional(),
  overtime_truth: starSchema.optional(),
  promise_delivery: starSchema.optional(),
}).strict()

export type ReviewRatingDimensions = z.infer<typeof reviewRatingDimensionsSchema>

export const REVIEW_RATING_LABELS: Record<keyof ReviewRatingDimensions, string> = {
  pay_worth: "薪酬值得",
  growth: "成长空间",
  leader: "直属领导",
  overtime_truth: "加班真实度",
  promise_delivery: "承诺兑现",
}
