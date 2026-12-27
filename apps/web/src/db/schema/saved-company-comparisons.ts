import { sql } from "drizzle-orm"
import { check, pgTable, text, uuid } from "drizzle-orm/pg-core"
import { ratingDimensionKeys } from "@sinan/shared"
import { companies } from "./companies"
import { users } from "./users"

export const savedComparisons = pgTable("saved_company_comparisons", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  left: uuid("left_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  right: uuid("right_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  focus: text("focus", { enum: ratingDimensionKeys }).notNull(),
}, t => [
  check("different_companies", sql`${t.left} <> ${t.right}`),
  check("comparison_focus", sql`${t.focus} IN ('pay_worth', 'growth', 'leader', 'overtime_truth', 'promise_delivery')`),
])
