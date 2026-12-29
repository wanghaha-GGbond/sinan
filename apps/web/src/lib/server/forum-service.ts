import { and, or, eq, inArray, isNull, desc, asc, lt, gt, ilike, sql, type SQL } from "drizzle-orm"
import { forumPosts, forumReplies, forumVotes, forumFollows, forumReports, forumModerationEvents } from "@/db/schema/forum"
import { reviewAuthorBlocks } from "@/db/schema/review-author-blocks"
import { forumPhotos } from "@/db/schema/workplace"
import { companies } from "@/db/schema/companies"
import { users } from "@/db/schema/users"
import { ForumError, forumCursor, parseForumCursor, forumSearchPattern, type ForumFilters, type ForumPost, type ForumReply } from "@/lib/forum"
import { hasSensitive, hasAttackWord } from "@/lib/content-guard"
import { alias } from "drizzle-orm/pg-core"
import { notifyForumDecision, unblocked } from "./forum-inbox"
import type { z } from "zod"
import type { feedbackLabels, forumPostInput } from "@/lib/forum"

type Database = typeof import("@/db/client").db
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0]
type PostRow = typeof forumPosts.$inferSelect
async function database() {
  if (!process.env.DATABASE_URL) throw new ForumError(503, "论坛暂时不可用，请稍后重试")
  return (await import("@/db/client")).db
}
async function activeUser(tx: Tx, id: string, moderator = false) {
  const [user] = await tx.select({ role: users.role }).from(users)
    .where(and(eq(users.id, id), eq(users.status, "active"), isNull(users.deletedAt))).for("update").limit(1)
  if (!user) throw new ForumError(401, "请重新登录")
  if (moderator && !["admin", "moderator"].includes(user.role)) throw new ForumError(403, "没有审核权限")
}
async function publicCompany(db: Database | Tx, id: string) {
  const [company] = await db.select({ id: companies.id }).from(companies)
    .where(and(eq(companies.id, id), eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt))).limit(1)
  if (!company) throw new ForumError(404, "公司不存在或暂不可讨论")
}
function safeContent(text: string) {
  if (hasSensitive(text) || hasAttackWord(text)) throw new ForumError(400, "请移除隐私信息或攻击性表达后再提交")
}
const usefulCount = sql<number>`(select count(*)::integer from forum_votes v where v.post_id = ${forumPosts.id})`

const hasPhoto = sql<boolean>`exists(select 1 from forum_photos fp where fp.post_id = ${forumPosts.id})`
function fields(viewer?: string) {
  const publicReply = sql`r.post_id = ${forumPosts.id} and r.status = 'visible' and r.deleted_at is null and ${unblocked(viewer, sql`r.author_user_id`) ?? sql`true`}`
  const replyCount = sql<number>`(select count(*)::integer from forum_replies r where ${publicReply})`
  const latestReply = sql<string | null>`(select left(r.content, 100) from forum_replies r
    where ${publicReply} and ${forumPosts.status} = 'visible' order by r.created_at desc, r.id desc limit 1)`
  return { row: forumPosts, latestReply, hasPhoto, companyName: companies.name, usefulCount, replyCount,
    isUseful: viewer ? sql<boolean>`exists(select 1 from forum_votes v where v.post_id = ${forumPosts.id} and v.user_id = ${viewer}::uuid)` : sql<boolean>`false` }
}
function postView(item: { row: PostRow; latestReply: string | null; hasPhoto: boolean; companyName: string; usefulCount: number; replyCount: number; isUseful: boolean }, viewer?: string): ForumPost {
  const r = item.row
  return { ...(item.latestReply ? { latestReply: item.latestReply } : {}), ...(item.hasPhoto ? { hasPhoto: true } : {}), id: r.id, companyId: r.companyId, companyName: item.companyName, category: r.category as ForumPost["category"],
    title: r.title, content: r.content, status: r.status, authorLabel: "匿名成员", isMine: Boolean(viewer && r.authorUserId === viewer),
    usefulCount: Number(item.usefulCount), replyCount: Number(item.replyCount), isUseful: item.isUseful, createdAt: r.createdAt.toISOString() }
}
function replyView(r: typeof forumReplies.$inferSelect, author: string | null, viewer?: string): ForumReply {
  return { id: r.id, content: r.content, status: r.status, authorLabel: "匿名成员", isMine: Boolean(viewer && r.authorUserId === viewer),
    isPostAuthor: Boolean(author && r.authorUserId === author), createdAt: r.createdAt.toISOString() }
}
const companyVisible = and(eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt))!

// Unpersonalized projection for crawlers and share cards. No privileged author preview.
export async function publicForumCard(id: string) {
  const db = await database()
  const [card] = await db.select({ title: forumPosts.title, company: companies.name })
    .from(forumPosts).innerJoin(companies, eq(companies.id, forumPosts.companyId))
    .where(and(eq(forumPosts.id, id), companyVisible, isNull(forumPosts.deletedAt), eq(forumPosts.status, "visible")))
    .limit(1)
  return card ?? null
}

/** A company overview needs titles, not twenty complete posts and their bodies. */
export async function companyDiscussionPreview(companyId: string, viewer?: string) {
  const db = await database()
  const posts = await db.select({ id: forumPosts.id, title: forumPosts.title, category: forumPosts.category })
    .from(forumPosts).innerJoin(companies, eq(companies.id, forumPosts.companyId))
    .where(and(companyVisible, eq(forumPosts.companyId, companyId), eq(forumPosts.status, "visible"),
      isNull(forumPosts.deletedAt), unblocked(viewer, forumPosts.authorUserId)))
    .orderBy(desc(forumPosts.createdAt), desc(forumPosts.id)).limit(3)
  return { posts }
}

// Never substitute editorial suggestions for anonymous posts or private feeds.
export async function exploreCompanies(after?: string) {
  const db = await database()
  const rows = await db.select({ id: companies.id, name: companies.name, city: companies.city, industry: companies.industry })
    .from(companies).where(and(companyVisible, after ? gt(companies.id, after) : undefined))
    .orderBy(asc(companies.id)).limit(9)
  return { companies: rows.slice(0, 8), nextCursor: rows.length > 8 ? rows[7].id : null }
}

export async function latestForumPost(companyId?: string, viewer?: string) {
  const db = await database()
  const [post] = await db.select({ id: forumPosts.id })
    .from(forumPosts).innerJoin(companies, eq(companies.id, forumPosts.companyId))
    .where(and(companyVisible, companyId ? eq(forumPosts.companyId, companyId) : undefined,
      eq(forumPosts.status, "visible"), isNull(forumPosts.deletedAt), unblocked(viewer, forumPosts.authorUserId)))
    .orderBy(desc(forumPosts.createdAt), desc(forumPosts.id)).limit(1)
  return { id: post?.id ?? null }
}

export async function getForumFeed(filters: ForumFilters, viewer?: string) {
  if (filters.feed !== "all" && !viewer) throw new ForumError(401, "登录后查看")
  const cursor = parseForumCursor(filters), db = await database()
  const conditions: (SQL | undefined)[] = [companyVisible, isNull(forumPosts.deletedAt), unblocked(viewer, forumPosts.authorUserId)]
  if (filters.companyId) conditions.push(eq(forumPosts.companyId, filters.companyId))
  if (filters.category) conditions.push(eq(forumPosts.category, filters.category))
  if (filters.q) {
    const pattern = forumSearchPattern(filters.q)
    conditions.push(or(ilike(forumPosts.title, pattern), ilike(forumPosts.content, pattern)))
  }
  conditions.push(filters.feed === "mine" ? eq(forumPosts.authorUserId, viewer!) : eq(forumPosts.status, "visible"))
  if (filters.feed === "following") conditions.push(inArray(forumPosts.companyId, db.select({ id: forumFollows.companyId }).from(forumFollows).where(eq(forumFollows.userId, viewer!))))
  if (cursor) {
    const nextTime = or(lt(forumPosts.createdAt, cursor.date), and(eq(forumPosts.createdAt, cursor.date), lt(forumPosts.id, cursor.id)))!
    conditions.push(filters.sort === "latest" ? nextTime : or(lt(usefulCount, cursor.useful), and(eq(usefulCount, cursor.useful), nextTime)))
  }
  const rows = await db.select(fields(viewer)).from(forumPosts).innerJoin(companies, eq(companies.id, forumPosts.companyId))
    .where(and(...conditions)).orderBy(...(filters.sort === "useful" ? [desc(usefulCount)] : []), desc(forumPosts.createdAt), desc(forumPosts.id)).limit(21)
  const page = rows.slice(0, 20), last = page.at(-1)
  return { posts: page.map(r => postView(r, viewer)), nextCursor: rows.length > 20 && last ? forumCursor(filters, { id: last.row.id, createdAt: last.row.createdAt, usefulCount: Number(last.usefulCount) }) : null }
}

export async function getForumDetail(id: string, viewer?: string, cursor?: string, focus?: string) {
  const db = await database()
  const [item] = await db.select(fields(viewer)).from(forumPosts).innerJoin(companies, eq(companies.id, forumPosts.companyId))
    .where(and(eq(forumPosts.id, id), isNull(forumPosts.deletedAt), companyVisible, unblocked(viewer, forumPosts.authorUserId),
      viewer ? or(eq(forumPosts.status, "visible"), eq(forumPosts.authorUserId, viewer)) : eq(forumPosts.status, "visible"))).limit(1)
  if (!item) throw new ForumError(404, "帖子不存在或暂不可见")
  const replyFilters: ForumFilters = { companyId: id, feed: "all", sort: "latest", cursor }
  const position = parseForumCursor(replyFilters)
  const parent = alias(forumReplies, "quoted")
  const visible = and(eq(forumReplies.postId, id), eq(forumReplies.status, "visible"), isNull(forumReplies.deletedAt),
    unblocked(viewer, forumReplies.authorUserId))
  // Join the current public parent instead of saving a copy of a possibly withdrawn reply.
  const query = () => db.select({ reply: forumReplies, parentId: parent.id,
    excerpt: sql<string | null>`left(${parent.content}, 80)`, parentAuthor: parent.authorUserId })
    .from(forumReplies).leftJoin(parent, and(eq(parent.id, forumReplies.parentReplyId),
      eq(parent.postId, forumReplies.postId), eq(parent.status, "visible"), isNull(parent.deletedAt), unblocked(viewer, parent.authorUserId)))
  const [rows, my, focused] = await Promise.all([
    query().where(and(visible, position ? or(gt(forumReplies.createdAt, position.date),
      and(eq(forumReplies.createdAt, position.date), gt(forumReplies.id, position.id))) : undefined))
      .orderBy(asc(forumReplies.createdAt), asc(forumReplies.id)).limit(51),
    viewer && !cursor ? db.select().from(forumReplies).where(and(eq(forumReplies.postId, id), eq(forumReplies.authorUserId, viewer),
      inArray(forumReplies.status, ["pending_review", "hidden", "rejected"]), isNull(forumReplies.deletedAt)))
      .orderBy(...(focus ? [sql`(${forumReplies.id} = ${focus}::uuid) desc`] : []),
        desc(forumReplies.createdAt), desc(forumReplies.id)).limit(20) : [],
    focus && !cursor ? query().where(and(visible, eq(forumReplies.id, focus))).limit(1) : [],
  ])
  const view = (row: typeof rows[number]): ForumReply => ({
    ...replyView(row.reply, item.row.authorUserId, viewer),
    parent: row.parentId && row.excerpt ? { id: row.parentId, excerpt: row.excerpt,
      isPostAuthor: !!row.parentAuthor && row.parentAuthor === item.row.authorUserId } : null,
  })
  const last = rows[49]?.reply
  return { post: postView(item, viewer), replies: rows.slice(0, 50).map(view),
    focusedReply: focused[0] ? view(focused[0]) : null,
    myReplies: my.map(r => replyView(r, item.row.authorUserId, viewer)), nextCursor: rows.length > 50 && last ? forumCursor(replyFilters, { ...last, usefulCount: 0 }) : null }
}

export async function readPostPhoto(id: string, viewer?: string, moderation = false) {
  const db = await database()
  if (moderation) {
    if (!viewer) throw new ForumError(403, "没有审核权限")
    const [user] = await db.select({ role: users.role }).from(users)
      .where(and(eq(users.id, viewer), eq(users.status, "active"), isNull(users.deletedAt)))
    if (!user || !["admin", "moderator"].includes(user.role)) throw new ForumError(403, "没有审核权限")
  }
  const [photo] = await db.select({ image: forumPhotos.image }).from(forumPhotos)
    .innerJoin(forumPosts, eq(forumPosts.id, forumPhotos.postId)).innerJoin(companies, eq(companies.id, forumPosts.companyId))
    .where(and(eq(forumPosts.id, id), isNull(forumPosts.deletedAt), moderation ? undefined : companyVisible,
      moderation ? undefined : unblocked(viewer, forumPosts.authorUserId),
      moderation ? undefined : or(eq(forumPosts.status, "visible"), viewer ? eq(forumPosts.authorUserId, viewer) : undefined)))
  if (!photo) throw new ForumError(404, "图片暂不可见")
  return photo
}

export async function createForumPost(userId: string, data: z.infer<typeof forumPostInput>) {
  safeContent(data.title + "\n" + data.content)
  const { photo, ...fields } = data
  const image = photo === undefined ? null : await (await import("./work-photo")).cleanPhoto(photo)
  const db = await database()
  return db.transaction(async tx => {
    await activeUser(tx, userId); await publicCompany(tx, data.companyId)
    const [row] = await tx.insert(forumPosts).values({ ...fields, authorUserId: userId, status: "pending_review" }).onConflictDoNothing().returning({ id: forumPosts.id, status: forumPosts.status })
    if (row) {
      if (image) await tx.insert(forumPhotos).values({ postId: row.id, image })
      return row
    }
    const [existing] = await tx.select().from(forumPosts).where(and(eq(forumPosts.authorUserId, userId), eq(forumPosts.requestId, data.requestId))).limit(1)
    if (!existing || existing.deletedAt || existing.title !== data.title || existing.content !== data.content || existing.companyId !== data.companyId || existing.category !== data.category) throw new ForumError(409, "提交编号已使用，请刷新后重新发帖")
    const [attachment] = await tx.select().from(forumPhotos).where(eq(forumPhotos.postId, existing.id))
    if ((attachment?.image ?? null) !== image) throw new ForumError(409, "图片已更改，请重新提交")
    return { id: existing.id, status: existing.status }
  })
}
async function lockedPost(tx: Tx, id: string, requirePublicCompany = true) {
  const [post] = await tx.select().from(forumPosts).where(and(eq(forumPosts.id, id), isNull(forumPosts.deletedAt))).for("update").limit(1)
  if (!post) throw new ForumError(404, "帖子不存在")
  if (requirePublicCompany) await publicCompany(tx, post.companyId)
  return post
}
export async function replyToForum(userId: string, id: string, content: string, requestId: string, parentReplyId?: string) {
  safeContent(content)
  const db = await database()
  return db.transaction(async tx => {
    await activeUser(tx, userId); const post = await lockedPost(tx, id)
    if (post.status !== "visible") throw new ForumError(404, "帖子暂不可回复")
    const [available] = await tx.select({ id: forumPosts.id }).from(forumPosts)
      .where(and(eq(forumPosts.id, id), unblocked(userId, forumPosts.authorUserId))).limit(1)
    if (!available) throw new ForumError(404, "帖子暂不可回复")
    if (parentReplyId) {
      const [parent] = await tx.select({ id: forumReplies.id }).from(forumReplies).where(and(
        eq(forumReplies.id, parentReplyId), eq(forumReplies.postId, id), eq(forumReplies.status, "visible"),
        isNull(forumReplies.deletedAt), unblocked(userId, forumReplies.authorUserId))).limit(1)
      if (!parent) throw new ForumError(404, "这条回复已不可见，请取消引用后重试")
    }
    const [reply] = await tx.insert(forumReplies).values({ postId: id, parentReplyId, authorUserId: userId, content, requestId, status: "pending_review" }).onConflictDoNothing().returning({ id: forumReplies.id, status: forumReplies.status })
    if (reply) return reply
    const [existing] = await tx.select().from(forumReplies).where(and(eq(forumReplies.authorUserId, userId), eq(forumReplies.requestId, requestId))).limit(1)
    if (!existing || existing.deletedAt || existing.postId !== id || existing.parentReplyId !== (parentReplyId ?? null) || existing.content !== content) throw new ForumError(409, "提交编号已使用，请刷新后重试")
    return { id: existing.id, status: existing.status }
  })
}
export async function voteForum(userId: string, id: string, useful: boolean) {
  const db = await database()
  return db.transaction(async tx => {
    await activeUser(tx, userId); const post = await lockedPost(tx, id)
    if (post.status !== "visible") throw new ForumError(404, "帖子暂不可操作")
    if (useful) await tx.insert(forumVotes).values({ postId: id, userId }).onConflictDoNothing()
    else await tx.delete(forumVotes).where(and(eq(forumVotes.postId, id), eq(forumVotes.userId, userId)))
    const [result] = await tx.select({ count: sql<number>`count(*)::integer` }).from(forumVotes).where(eq(forumVotes.postId, id))
    return { usefulCount: Number(result.count), isUseful: useful }
  })
}
export async function getForumFollows(userId: string, includeCompanies = false) {
  const db = await database()
  // Membership is independent of public activity. Read labels and IDs in
  // one snapshot, including companies without a single visible post.
  const rows = await db.select({
    id: forumFollows.companyId,
    ...(includeCompanies ? { name: companies.name, shortName: companies.shortName } : {}),
  }).from(forumFollows).innerJoin(companies, eq(companies.id, forumFollows.companyId))
    .where(and(eq(forumFollows.userId, userId), companyVisible)).orderBy(asc(forumFollows.companyId))
  return { companyIds: rows.map(r => r.id), ...(includeCompanies ? { companies: rows } : {}) }
}
export async function followForum(userId: string, companyId: string, following: boolean) {
  const db = await database()
  return db.transaction(async tx => {
    await activeUser(tx, userId); await publicCompany(tx, companyId)
    if (following) await tx.insert(forumFollows).values({ companyId, userId }).onConflictDoNothing()
    else await tx.delete(forumFollows).where(and(eq(forumFollows.companyId, companyId), eq(forumFollows.userId, userId)))
    return { companyId, following }
  })
}
// Resolve a visible target on the server. Neither the request nor the receipt
// contains the author's identity, including on repeated requests.
export async function setForumAuthorBlock(userId: string, id: string, blocked: boolean, replyId?: string) {
  const db = await database()
  return db.transaction(async tx => {
    await activeUser(tx, userId)
    const post = await lockedPost(tx, id)
    if (post.status !== "visible") throw new ForumError(404, "帖子暂不可操作")
    let author = post.authorUserId
    if (replyId) {
      const [reply] = await tx.select({ author: forumReplies.authorUserId }).from(forumReplies)
        .where(and(eq(forumReplies.id, replyId), eq(forumReplies.postId, id),
          eq(forumReplies.status, "visible"), isNull(forumReplies.deletedAt))).for("update").limit(1)
      if (!reply) throw new ForumError(404, "回复暂不可操作")
      author = reply.author
    }
    if (!author || author === userId) throw new ForumError(409, "无法屏蔽该作者")
    if (blocked) {
      await tx.insert(reviewAuthorBlocks).values({ blockerUserId: userId, blockedAuthorUserId: author }).onConflictDoNothing()
    } else {
      await tx.delete(reviewAuthorBlocks).where(and(eq(reviewAuthorBlocks.blockerUserId, userId),
        eq(reviewAuthorBlocks.blockedAuthorUserId, author)))
    }
    return { blocked }
  })
}

export async function reportForum(userId: string, id: string, reason: string, replyId?: string) {
  const db = await database()
  return db.transaction(async tx => {
    await activeUser(tx, userId); const post = await lockedPost(tx, id)
    if (post.status !== "visible") throw new ForumError(404, "帖子暂不可举报")
    if (replyId) {
      const [reply] = await tx.select({ id: forumReplies.id }).from(forumReplies)
        .where(and(eq(forumReplies.id, replyId), eq(forumReplies.postId, id), eq(forumReplies.status, "visible"), isNull(forumReplies.deletedAt))).limit(1)
      if (!reply) throw new ForumError(404, "回复暂不可举报")
    }
    await tx.insert(forumReports).values({ postId: id, replyId: replyId ?? null, reporterUserId: userId, reason, targetKey: `${replyId ? "reply" : "post"}:${replyId ?? id}` }).onConflictDoNothing()
    return { received: true }
  })
}
export async function deleteForumContent(userId: string, id: string, replyId?: string) {
  const db = await database()
  return db.transaction(async tx => {
    await activeUser(tx, userId); const post = await lockedPost(tx, id, false)
    const [reply] = replyId ? await tx.select().from(forumReplies).where(and(eq(forumReplies.id, replyId), eq(forumReplies.postId, id), isNull(forumReplies.deletedAt))).for("update").limit(1) : []
    const target = replyId ? reply : post
    if (!target) throw new ForumError(404, "内容不存在")
    if (target.authorUserId !== userId) throw new ForumError(403, "只能删除自己的内容")
    const now = new Date()
    if (replyId) await tx.update(forumReplies).set({ status: "deleted", deletedAt: now, content: "内容已由作者删除" }).where(eq(forumReplies.id, replyId))
    else await tx.update(forumPosts).set({ status: "deleted", deletedAt: now, updatedAt: now, title: "内容已删除", content: "此内容已由作者删除，不再公开。" }).where(eq(forumPosts.id, id))
    if (!replyId) await tx.delete(forumPhotos).where(eq(forumPhotos.postId, id))
    await tx.update(forumReports).set({ resolvedAt: now }).where(and(eq(forumReports.postId, id), replyId ? eq(forumReports.replyId, replyId) : undefined, isNull(forumReports.resolvedAt)))
    await tx.insert(forumModerationEvents).values({ postId: id, replyId: replyId ?? null, actorUserId: userId, fromStatus: target.status, toStatus: "deleted", reason: "author_deleted" })
    return { deleted: true }
  })
}

export type ForumQueueItem = { kind: "post" | "reply"; id: string; postId: string; companyName: string; title: string; content: string; status: string; reason?: string; hasPhoto?: boolean }
export async function getForumQueue() {
  const db = await database()
  const [posts, replies, reports] = await Promise.all([
    db.select({ post: forumPosts, hasPhoto, name: companies.name }).from(forumPosts).innerJoin(companies, eq(companies.id, forumPosts.companyId))
      .where(and(eq(forumPosts.status, "pending_review"), isNull(forumPosts.deletedAt))).orderBy(asc(forumPosts.createdAt)).limit(20),
    db.select({ reply: forumReplies, post: forumPosts, name: companies.name }).from(forumReplies).innerJoin(forumPosts, eq(forumPosts.id, forumReplies.postId)).innerJoin(companies, eq(companies.id, forumPosts.companyId))
      .where(and(eq(forumReplies.status, "pending_review"), isNull(forumReplies.deletedAt), isNull(forumPosts.deletedAt))).orderBy(asc(forumReplies.createdAt)).limit(20),
    db.select({ report: forumReports, hasPhoto, reply: forumReplies, post: forumPosts, name: companies.name }).from(forumReports).innerJoin(forumPosts, eq(forumPosts.id, forumReports.postId))
      .innerJoin(companies, eq(companies.id, forumPosts.companyId)).leftJoin(forumReplies, eq(forumReplies.id, forumReports.replyId))
      .where(and(isNull(forumReports.resolvedAt), isNull(forumPosts.deletedAt))).orderBy(asc(forumReports.createdAt)).limit(20),
  ])
  const pending: ForumQueueItem[] = [
    ...posts.map(({ post, name, hasPhoto }) => ({ hasPhoto, kind: "post" as const, id: post.id, postId: post.id, companyName: name, title: post.title, content: post.content, status: post.status })),
    ...replies.map(({ reply, post, name }) => ({ kind: "reply" as const, id: reply.id, postId: post.id, companyName: name, title: post.title, content: reply.content, status: reply.status })),
  ]
  const reported: ForumQueueItem[] = reports.map(({ report, reply, post, name, hasPhoto }) => ({ hasPhoto: !report.replyId && hasPhoto, kind: report.replyId ? "reply" : "post", id: report.replyId ?? post.id,
    postId: post.id, companyName: name, title: post.title, content: report.replyId ? reply?.content ?? "已删除" : post.content, status: reply?.status ?? post.status, reason: report.reason }))
  return { pending, reported }
}
export async function moderateForum(moderator: string, data: { kind: "post" | "reply"; id: string; postId: string; status: "visible" | "hidden" | "rejected"; expectedStatus: string; reason: string; feedback?: keyof typeof feedbackLabels }) {
  const db = await database()
  return db.transaction(async tx => {
    await activeUser(tx, moderator, true); const post = await lockedPost(tx, data.postId, data.status === "visible")
    const [reply] = data.kind === "reply" ? await tx.select().from(forumReplies).where(and(eq(forumReplies.id, data.id), eq(forumReplies.postId, post.id), isNull(forumReplies.deletedAt))).for("update").limit(1) : []
    if (data.kind === "post" && data.id !== post.id) throw new ForumError(400, "帖子编号不一致")
    const target = data.kind === "reply" ? reply : post
    if (!target) throw new ForumError(404, "内容不存在")
    if (target.status !== data.expectedStatus) throw new ForumError(409, "内容状态已变化，请刷新队列")
    // A hidden parent must prevent publishing replies, but must not prevent a
    // moderator from resolving an existing privacy/spam report on its replies.
    if (data.kind === "reply" && data.status === "visible" && post.status !== "visible") throw new ForumError(409, "请先审核公开主帖")
    if (!["pending_review", "visible", "hidden", "rejected"].includes(target.status)) throw new ForumError(409, "内容状态已变化")
    if (data.kind === "reply") await tx.update(forumReplies).set({ status: data.status }).where(eq(forumReplies.id, data.id))
    else await tx.update(forumPosts).set({ status: data.status, updatedAt: new Date() }).where(eq(forumPosts.id, data.id))
    if (target.status !== data.status) await notifyForumDecision(tx, post, reply, data.status, data.feedback)
    await tx.insert(forumModerationEvents).values({ postId: post.id, replyId: data.kind === "reply" ? data.id : null, actorUserId: moderator,
      fromStatus: target.status, toStatus: data.status, reason: data.reason })
    await tx.update(forumReports).set({ resolvedAt: new Date() }).where(and(eq(forumReports.postId, post.id),
      data.kind === "reply" ? eq(forumReports.replyId, data.id) : isNull(forumReports.replyId), isNull(forumReports.resolvedAt)))
    return { id: data.id, status: data.status }
  })
}
