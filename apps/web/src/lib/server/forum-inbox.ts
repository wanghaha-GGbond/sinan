import { and, or, eq, isNull, isNotNull, desc, lt, sql, type SQLWrapper } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { forumNotifications as notice, forumPosts as post, forumReplies as reply } from "@/db/schema/forum"
import { companies } from "@/db/schema/companies"
import { forumCursor, parseForumCursor, type ForumFilters } from "@/lib/forum"

type DB = typeof import("@/db/client").db
type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0]

export function unblocked(viewer: string | undefined, author: SQLWrapper) {
  if (viewer) return sql`not exists (select 1 from review_author_blocks b
    where b.blocker_user_id = ${viewer}::uuid and b.blocked_author_user_id = ${author})`
}

// The moderator action and delivery are one transaction. Never copy user text or a moderator's notes.
export async function notifyForumDecision(tx: Tx, thread: typeof post.$inferSelect,
  comment: typeof reply.$inferSelect | undefined, status: string, code?: typeof notice.$inferInsert.feedback) {
  const target = comment ?? thread
  const keys = { postId: thread.id, replyId: comment?.id ?? null }
  if (target.authorUserId) {
    const feedback = status === "visible" ? null : code ?? null
    await tx.insert(notice).values({ ...keys, recipientId: target.authorUserId, kind: "moderation", feedback })
      .onConflictDoUpdate({ target: [notice.recipientId, notice.kind, notice.postId, notice.replyId],
        set: { createdAt: new Date(), readAt: null, feedback } })
  }
  if (!comment || status !== "visible") return
  const recipients = new Set([thread.authorUserId])
  if (comment.parentReplyId) {
    const [quoted] = await tx.select({ author: reply.authorUserId }).from(reply).where(and(
      eq(reply.id, comment.parentReplyId), eq(reply.postId, thread.id), isNull(reply.deletedAt), eq(reply.status, "visible")))
    if (quoted) recipients.add(quoted.author)
  }
  for (const recipientId of recipients) {
    if (recipientId && recipientId !== comment.authorUserId) {
      await tx.insert(notice).values({ ...keys, recipientId, kind: "reply" }).onConflictDoNothing()
    }
  }
}

function availableNotices(db: DB, userId: string) {
  const parent = alias(reply, "quoted")
  // Recheck access on *every* read, including the badge count and links from old messages.
  const allowed = and(eq(notice.recipientId, userId), eq(companies.reviewStatus, "reviewable"),
    isNull(companies.deletedAt), isNull(post.deletedAt), unblocked(userId, post.authorUserId),
    or(eq(post.status, "visible"), eq(post.authorUserId, userId)),
    or(isNull(notice.replyId), and(isNotNull(reply.id), isNull(reply.deletedAt), unblocked(userId, reply.authorUserId))),
    or(eq(notice.kind, "moderation"), and(eq(post.status, "visible"), eq(reply.status, "visible"),
      or(eq(post.authorUserId, userId), and(eq(parent.authorUserId, userId), eq(parent.status, "visible"), isNull(parent.deletedAt))))))
  const available = db.select({ id: notice.id })
    .from(notice).innerJoin(post, eq(post.id, notice.postId)).innerJoin(companies, eq(companies.id, post.companyId))
    .leftJoin(reply, and(eq(reply.id, notice.replyId), eq(reply.postId, post.id)))
    .leftJoin(parent, and(eq(parent.id, reply.parentReplyId), eq(parent.postId, post.id)))
    .where(allowed)
  return sql`${notice.id} in (${available})`
}

export async function forumInbox(userId: string, cursor?: string, countOnly = false) {
  const { db } = await import("@/db/client")
  const filters: ForumFilters = { feed: "mine", sort: "latest", q: "inbox", cursor }
  const position = parseForumCursor(filters)
  const matches = availableNotices(db, userId)
  const [counts, rows] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(notice).where(and(matches, isNull(notice.readAt))),
    countOnly ? [] : db.select({ id: notice.id, kind: notice.kind, postId: notice.postId, replyId: notice.replyId,
      title: post.title, feedback: notice.feedback, status: sql<string>`coalesce(${reply.status}, ${post.status})`,
      createdAt: notice.createdAt, readAt: notice.readAt }).from(notice)
      .innerJoin(post, eq(post.id, notice.postId)).leftJoin(reply, eq(reply.id, notice.replyId)).where(and(matches, position ?
        or(lt(notice.createdAt, position.date), and(eq(notice.createdAt, position.date), lt(notice.id, position.id))) : undefined))
      .orderBy(desc(notice.createdAt), desc(notice.id)).limit(21),
  ])
  const last = rows[19]
  return { unreadCount: Number(counts[0].count), items: rows.slice(0, 20),
    nextCursor: rows.length > 20 ? forumCursor(filters, { id: last.id, createdAt: last.createdAt, usefulCount: 0 }) : null }
}

export async function readForumNotice(userId: string, id?: string) {
  const { db } = await import("@/db/client")
  await db.update(notice).set({ readAt: new Date() }).where(and(eq(notice.recipientId, userId),
    id ? eq(notice.id, id) : undefined, isNull(notice.readAt), availableNotices(db, userId)))
  return id ? { ok: true, id } : { ok: true, all: true }
}
