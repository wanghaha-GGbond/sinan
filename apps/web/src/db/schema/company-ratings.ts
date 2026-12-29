import { check, index, jsonb, numeric, pgTable, pgView, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import type { WorkStyle } from "@sinan/shared"
import { companies } from "./companies"
import { users } from "./users"
import type { ReviewRatingDimensions } from "./reviews"

export const companyRatings = pgTable("company_ratings", {
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["current_employee", "former_employee", "intern"] }).notNull(),
  stars: numeric("stars", { mode: "number" }).notNull(),
  dimensions: jsonb("dimensions").$type<ReviewRatingDimensions>().notNull(),
  workStyle: jsonb("work_style").$type<WorkStyle>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  check("company_ratings_half_stars", sql`${t.stars} IN (0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5)`),
  primaryKey({ columns: [t.companyId, t.userId] }),
  index("company_ratings_mine").on(t.userId, t.updatedAt.desc()),
])

export const ratingSamples = pgView("company_rating_samples", {
  companyId: uuid("company_id").notNull(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull(),
  score: numeric("score").notNull(),
  dimensions: jsonb("dimensions").$type<ReviewRatingDimensions>(),
}).existing()
