import { index, pgTable, text, timestamp, unique, uuid, type AnyPgColumn } from "drizzle-orm/pg-core"
import { companies } from "./companies"
import { users } from "./users"
import { forumPosts } from "./forum"

export const workplacePasses = pgTable("workplace_passes", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  relationship: text("relationship").notNull().$type<"current" | "former">(),
  position: text("position"),
  status: text("status").notNull().default("pending").$type<"pending" | "verified" | "rejected" | "revoked">(),
  proof: text("proof"),
  joinedAt: timestamp("joined_at", { withTimezone: true }),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
}, t => [unique().on(t.userId, t.companyId), index("workplace_passes_review").on(t.status, t.submittedAt)])

export const workplaceMessages = pgTable("workplace_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestId: uuid("request_id").notNull(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
  parentId: uuid("parent_id").references((): AnyPgColumn => workplaceMessages.id, { onDelete: "set null" }),
  content: text("content").notNull(),
  status: text("status").notNull().default("visible").$type<"visible" | "reported" | "hidden">(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [unique().on(t.authorId, t.requestId), index("workplace_messages_feed").on(t.companyId, t.status, t.createdAt.desc(), t.id.desc())])

export const forumPhotos = pgTable("forum_photos", {
  postId: uuid("post_id").primaryKey().references(() => forumPosts.id, { onDelete: "cascade" }),
  image: text("image").notNull(),
})
