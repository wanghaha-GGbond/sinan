import { index, integer, jsonb, numeric, pgTable, pgView, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core"
import type { WorkStyle } from "@sinan/shared"
import { companies } from "./companies"
import { users } from "./users"
import type { ReviewRatingDimensions } from "./reviews"

export const companyRatings = pgTable("company_ratings", {
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["current_employee", "former_employee", "intern"] }).notNull(),
  stars: integer("stars").notNull(),
  dimensions: jsonb("dimensions").$type<ReviewRatingDimensions>().notNull(),
  workStyle: jsonb("work_style").$type<WorkStyle>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  primaryKey({ columns: [t.companyId, t.userId] }),
  index("company_ratings_mine").on(t.userId, t.updatedAt.desc()),
])

export const ratingSamples = pgView("company_rating_samples", {
  companyId: uuid("company_id").notNull(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull(),
  score: numeric("score").notNull(),
  dimensions: jsonb("dimensions").$type<ReviewRatingDimensions>(),
}).existing()
