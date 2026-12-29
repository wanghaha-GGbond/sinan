import { NextRequest } from "next/server"
import { signToken } from "../../src/lib/server/auth"
import { GET as follows, PUT as changeFollow } from "../../src/app/api/forum/follows/route"
import { GET as posts } from "../../src/app/api/forum/posts/route"
import { GET as explore } from "../../src/app/api/forum/explore/route"
import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { expect, test } from "../database-fixture"
import { db } from "../../src/db/client"
import { companies } from "../../src/db/schema/companies"
import { users } from "../../src/db/schema/users"
import { forumPosts, forumReplies, forumFollows, forumModerationEvents } from "../../src/db/schema/forum"
import { reviewAuthorBlocks } from "../../src/db/schema/review-author-blocks"
import { createForumPost, getForumFeed, getForumDetail, moderateForum, voteForum, replyToForum, followForum, deleteForumContent, reportForum, getForumQueue } from "../../src/lib/server/forum-service"
import { forumInbox, readForumNotice } from "../../src/lib/server/forum-inbox"
import type { ForumFilters } from "../../src/lib/forum"
const companyIds: string[] = [], userIds: string[] = []
test.afterEach(async () => {
  if (companyIds.length) { await db.delete(forumPosts).where(inArray(forumPosts.companyId, companyIds)); await db.delete(forumFollows).where(inArray(forumFollows.companyId, companyIds)); await db.delete(companies).where(inArray(companies.id, companyIds)) }
  if (userIds.length) { await db.delete(reviewAuthorBlocks).where(inArray(reviewAuthorBlocks.blockerUserId, userIds)); await db.delete(users).where(inArray(users.id, userIds)) }
  companyIds.length = userIds.length = 0
})
async function fixture() {
  const [company] = await db.insert(companies).values({ name: "论坛隔离测试 " + randomUUID(), city: "上海", industry: "软件", reviewStatus: "reviewable" }).returning()
  companyIds.push(company.id)
  const people = await db.insert(users).values(["owner", "reader", "moderator"].map((name, i) => ({ displayName: name, email: `${randomUUID()}@forum.test`, role: i === 2 ? "moderator" as const : "user" as const }))).returning()
  userIds.push(...people.map(p => p.id))
  const [owner, reader, moderator] = people
  const input = { requestId: randomUUID(), companyId: company.id, category: "question" as const, title: "团队怎样安排工作？", content: "想了解团队之间的协作方式与日常工作节奏。" }
  const filters: ForumFilters = { companyId: company.id, feed: "all", sort: "latest" }
  return { company, owner, reader, moderator, input, filters }
}
test("global and company search respect literal text, moderation and followed-company scope", async () => {
  const f = await fixture(), g = await fixture(), token = randomUUID()
  const [first] = await db.insert(forumPosts).values({ ...f.input, title: token + " 工作讨论", content: `${token} 50%_\\ 的真实工作经历。`, authorUserId: f.owner.id, status: "visible" }).returning()
  const [second] = await db.insert(forumPosts).values({ ...g.input, title: token + " 面试交流", authorUserId: g.owner.id, status: "visible" }).returning()
  await createForumPost(f.owner.id, { ...f.input, requestId: randomUUID(), title: token + " 待审内容" })
  const all = { feed: "all" as const, sort: "latest" as const, q: token }
  expect(new Set((await getForumFeed(all)).posts.map(p => p.id))).toEqual(new Set([first.id, second.id]))
  expect((await getForumFeed({ ...all, companyId: f.company.id })).posts.map(p => p.id)).toEqual([first.id])
  expect((await getForumFeed({ ...all, companyId: f.company.id, q: "50%_\\" })).posts.map(p => p.id)).toEqual([first.id])
  expect((await getForumFeed({ ...all, feed: "mine" }, f.owner.id)).posts).toHaveLength(2)
  expect((await getForumFeed({ ...all, feed: "following" }, f.reader.id)).posts).toHaveLength(0)
  await followForum(f.reader.id, f.company.id, true)
  expect((await getForumFeed({ ...all, feed: "following" }, f.reader.id)).posts.map(p => p.id)).toEqual([first.id])
  await db.insert(reviewAuthorBlocks).values({ blockerUserId: f.reader.id, blockedAuthorUserId: f.owner.id })
  expect((await getForumFeed({ ...all, companyId: f.company.id }, f.reader.id)).posts).toHaveLength(0)
})
test("forum moderation protects pending content, identity and parent visibility", async () => {
  const f = await fixture(), post = await createForumPost(f.owner.id, f.input)
  expect((await getForumFeed(f.filters)).posts).toEqual([])
  expect((await getForumFeed({ ...f.filters, feed: "mine" }, f.owner.id)).posts[0].status).toBe("pending_review")
  await expect(getForumDetail(post.id, f.reader.id)).rejects.toMatchObject({ status: 404 })
  const action = { kind: "post" as const, id: post.id, postId: post.id, status: "visible" as const, expectedStatus: "pending_review", reason: "测试通过" }
  await expect(moderateForum(f.reader.id, action)).rejects.toMatchObject({ status: 403 })
  await moderateForum(f.moderator.id, action)
  await expect(moderateForum(f.moderator.id, action)).rejects.toMatchObject({ status: 409 })
  const json = JSON.stringify(await getForumDetail(post.id))
  for (const secret of [f.owner.id, f.owner.email!, "authorUserId", "requestId", "anonymousProfileId"]) expect(json).not.toContain(secret)
  const reply = await replyToForum(f.reader.id, post.id, "可以按项目了解团队节奏。", randomUUID())
  expect((await getForumDetail(post.id)).replies).toHaveLength(0)
  expect((await getForumDetail(post.id, f.reader.id)).myReplies).toHaveLength(1)
  await moderateForum(f.moderator.id, { ...action, kind: "reply", id: reply.id })
  expect((await getForumDetail(post.id)).replies).toHaveLength(1)
  await reportForum(f.reader.id, post.id, "other", reply.id)
  expect((await getForumQueue()).reported).toHaveLength(1)
  await moderateForum(f.moderator.id, { ...action, expectedStatus: "visible", status: "hidden" })
  await expect(getForumDetail(post.id, f.reader.id)).rejects.toMatchObject({ status: 404 })
  expect((await getForumFeed(f.filters)).posts).toHaveLength(0)
  await expect(moderateForum(f.moderator.id, { ...action, kind: "reply", id: reply.id, expectedStatus: "visible" })).rejects.toMatchObject({ status: 409 })
  await moderateForum(f.moderator.id, { ...action, kind: "reply", id: reply.id, expectedStatus: "visible", status: "hidden" })
  expect((await getForumQueue()).reported).toHaveLength(0)
  expect(await db.select().from(forumModerationEvents).where(eq(forumModerationEvents.postId, post.id))).toHaveLength(4)
})
test("forum writes idempotent, concurrent votes consistent, follow and deletion isolated", async () => {
  const f = await fixture(), repeated = await Promise.all(Array.from({ length: 4 }, () => createForumPost(f.owner.id, f.input)))
  expect(new Set(repeated.map(r => r.id)).size).toBe(1)
  const id = repeated[0].id
  await moderateForum(f.moderator.id, { kind: "post", id, postId: id, status: "visible", expectedStatus: "pending_review", reason: "测试通过" })
  await Promise.all(Array.from({ length: 5 }, () => voteForum(f.reader.id, id, true)))
  expect((await getForumDetail(id, f.reader.id)).post).toMatchObject({ usefulCount: 1, isUseful: true })
  await voteForum(f.owner.id, id, true); await voteForum(f.reader.id, id, false)
  expect((await getForumDetail(id)).post.usefulCount).toBe(1)
  const requestId = randomUUID(), replies = await Promise.all([replyToForum(f.reader.id, id, "正常回复内容", requestId), replyToForum(f.reader.id, id, "正常回复内容", requestId)])
  expect(replies[0].id).toBe(replies[1].id)
  expect((await getForumFeed({ ...f.filters, feed: "following" }, f.reader.id)).posts).toHaveLength(0)
  await followForum(f.reader.id, f.company.id, true)
  expect((await getForumFeed({ ...f.filters, feed: "following" }, f.reader.id)).posts).toHaveLength(1)
  await db.insert(reviewAuthorBlocks).values({ blockerUserId: f.reader.id, blockedAuthorUserId: f.owner.id })
  expect((await getForumFeed(f.filters, f.reader.id)).posts).toHaveLength(0)
  await expect(deleteForumContent(f.reader.id, id)).rejects.toMatchObject({ status: 403 })
  await deleteForumContent(f.owner.id, id)
  await expect(getForumDetail(id)).rejects.toMatchObject({ status: 404 })
  await expect(voteForum(f.reader.id, id, true)).rejects.toMatchObject({ status: 404 })
})
test("forum pagination uses complete ties and archived companies never leak posts", async () => {
  const f = await fixture()
  await db.insert(forumPosts).values(Array.from({ length: 25 }, (_, i) => ({ ...f.input, requestId: randomUUID(), title: `测试帖子 ${i}`, status: "visible", authorUserId: f.owner.id, createdAt: new Date("2026-11-07T00:00:00Z") })))
  for (const sort of ["latest", "useful"] as const) {
    const first = await getForumFeed({ ...f.filters, sort }), second = await getForumFeed({ ...f.filters, sort, cursor: first.nextCursor! })
    expect(first.posts).toHaveLength(20); expect(second.posts).toHaveLength(5)
    expect(new Set([...first.posts, ...second.posts].map(p => p.id)).size).toBe(25)
  }
  const post = (await getForumFeed(f.filters)).posts[0]
  await db.insert(forumReplies).values(Array.from({ length: 52 }, () => ({ postId: post.id, content: "回复分页测试", status: "visible", createdAt: new Date("2026-11-07T00:00:00Z") })))
  const first = await getForumDetail(post.id), next = await getForumDetail(post.id, undefined, first.nextCursor!)
  const outside = next.replies[1]
  const focused = await getForumDetail(post.id, f.owner.id, undefined, outside.id)
  expect(focused.focusedReply?.id).toBe(outside.id)
  expect(focused.replies).toHaveLength(50)
  expect(first.replies).toHaveLength(50); expect(next.replies).toHaveLength(2)
  expect(new Set([...first.replies, ...next.replies].map(r => r.id)).size).toBe(52)
  await db.update(companies).set({ reviewStatus: "pending_review" }).where(eq(companies.id, f.company.id))
  expect((await getForumFeed(f.filters)).posts).toEqual([])
  await expect(getForumDetail(post.id)).rejects.toMatchObject({ status: 404 })
})

test("thread replies: approval, self suppression, reads, deleted quotes and live access checks", async () => {
  const { owner, reader, moderator, input } = await fixture()
  const p = await createForumPost(owner.id, input)
  const decide = (id: string, status: "visible" | "hidden" | "rejected", expectedStatus = "pending_review") =>
    moderateForum(moderator.id, { kind: p.id === id ? "post" : "reply", id, postId: p.id, status, expectedStatus, reason: "internal-note" })
  await decide(p.id, "visible")
  const first = await replyToForum(reader.id, p.id, "每周会有项目复盘", randomUUID())
  expect((await forumInbox(owner.id)).unreadCount).toBe(1)
  await expect(replyToForum(owner.id, p.id, "还在审核", randomUUID(), first.id)).rejects.toMatchObject({ status: 404 })
  await decide(first.id, "visible")
  const messages = await forumInbox(owner.id)
  expect(messages.unreadCount).toBe(2)
  expect(JSON.stringify(messages)).not.toContain("internal-note")
  await readForumNotice(reader.id, messages.items[0].id)
  expect((await forumInbox(owner.id, undefined, true)).unreadCount).toBe(2)
  await readForumNotice(owner.id)
  const key = randomUUID()
  const follow = await replyToForum(owner.id, p.id, "跨组也会一起吗？", key, first.id)
  // Only the sender can see an awaiting-review reply. Its quote is read
  // from the current public parent just like the eventual published reply.
  const pending = await getForumDetail(p.id, owner.id)
  expect(pending.myReplies[0]).toMatchObject({ id: follow.id, status: "pending_review", parent: { id: first.id, excerpt: "每周会有项目复盘" } })
  expect((await getForumDetail(p.id, reader.id)).myReplies).toEqual([])
  expect((await getForumDetail(p.id)).replies.map(item => item.id)).toEqual([first.id])
  await expect(replyToForum(owner.id, p.id, "跨组也会一起吗？", key)).rejects.toMatchObject({ status: 409 })
  expect((await forumInbox(reader.id)).items.map(n => n.kind)).toEqual(["moderation"])
  await decide(follow.id, "visible")
  expect((await forumInbox(owner.id)).unreadCount).toBe(1)
  expect((await forumInbox(reader.id)).unreadCount).toBe(2)
  expect((await getForumDetail(p.id, reader.id, undefined, follow.id)).focusedReply?.parent?.excerpt).toBe("每周会有项目复盘")
  await deleteForumContent(reader.id, p.id, first.id)
  expect((await getForumDetail(p.id)).replies[0].parent).toBeNull()
  expect((await forumInbox(reader.id)).items).toHaveLength(0)
  await decide(follow.id, "hidden", "visible")
  expect((await getForumDetail(p.id, owner.id)).myReplies.find(row => row.id === follow.id)?.parent).toBeNull()
  expect((await forumInbox(owner.id)).items.find(n => n.replyId === follow.id)?.status).toBe("hidden")
  expect((await getForumDetail(p.id, reader.id, undefined, follow.id)).focusedReply).toBeNull()
})

test("inbox never grants access through a hidden post, blocked author or unrelated reply", async () => {
  const { owner, reader, moderator, input } = await fixture()
  const [p, other] = await db.insert(forumPosts).values([input, { ...input, requestId: randomUUID() }]
    .map(value => ({ ...value, authorUserId: owner.id, status: "visible" }))).returning()
  const comment = await replyToForum(reader.id, p.id, "这是一条测试回答", randomUUID())
  const action = { kind: "reply" as const, postId: p.id, id: comment.id, expectedStatus: "pending_review", reason: "只限内部" }
  await moderateForum(moderator.id, { ...action, status: "visible" })
  await expect(replyToForum(owner.id, other.id, "错误引用", randomUUID(), comment.id)).rejects.toMatchObject({ status: 404 })
  expect((await forumInbox(owner.id)).unreadCount).toBe(1)
  await db.insert(reviewAuthorBlocks).values({ blockerUserId: owner.id, blockedAuthorUserId: reader.id })
  expect((await forumInbox(owner.id)).unreadCount).toBe(0)
  // A bulk action must not consume messages the recipient cannot see.
  expect(await readForumNotice(owner.id)).toEqual({ ok: true, all: true })
  await db.delete(reviewAuthorBlocks).where(eq(reviewAuthorBlocks.blockerUserId, owner.id))
  expect((await forumInbox(owner.id)).unreadCount).toBe(1)
  await db.insert(reviewAuthorBlocks).values({ blockerUserId: owner.id, blockedAuthorUserId: reader.id })
  const view = await getForumDetail(p.id, owner.id, undefined, comment.id)
  expect(view.focusedReply).toBeNull()
  expect(view.post.replyCount).toBe(0)
  await expect(replyToForum(owner.id, p.id, "不可见回复", randomUUID(), comment.id)).rejects.toMatchObject({ status: 404 })
  await moderateForum(moderator.id, { ...action, status: "rejected", expectedStatus: "visible", feedback: "privacy" })
  const decision = (await forumInbox(reader.id)).items[0]
  expect(decision).toMatchObject({ status: "rejected", feedback: "privacy" })
  expect(JSON.stringify(decision)).not.toContain("只限内部")
  await moderateForum(moderator.id, { ...action, kind: "post", id: p.id, status: "hidden", expectedStatus: "visible" })
  expect((await forumInbox(reader.id)).items).toHaveLength(0)
})

test("follow shortcuts include quiet companies, omit withdrawn ones and reject another session's private feed", async () => {
  const f = await fixture(), other = await fixture()
  const token = await signToken({ userId: f.reader.id, role: "user" })
  function request(path: string, owner?: string, write = false) {
    return new NextRequest("https://fixture.test/api/forum/" + path, {
      method: write ? "PUT" : "GET",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json",
        ...(owner ? { "X-Sinan-Form-Owner": owner } : {}) },
      body: write ? JSON.stringify({ companyId: f.company.id, following: false }) : undefined,
    })
  }
  const path = "follows?include=companies"
  await followForum(f.reader.id, f.company.id, true)
  await followForum(f.owner.id, other.company.id, true)
  const res = await follows(request(path, f.reader.id))
  expect(res.headers.get("Cache-Control")).toBe("private, no-store")
  expect(await res.json()).toEqual({
    companyIds: [f.company.id], companies: [{ id: f.company.id, name: f.company.name, shortName: null }],
  })
  expect((await follows(request(path, f.owner.id))).status).toBe(409)
  expect((await changeFollow(request("follows", f.owner.id, true))).status).toBe(409)
  for (const feed of ["following", "mine"]) {
    expect((await posts(request("posts?feed=" + feed, f.owner.id))).status).toBe(409)
  }
  expect(await (await follows(request("follows"))).json()).toEqual({ companyIds: [f.company.id] })
  await db.update(companies).set({ deletedAt: new Date() }).where(eq(companies.id, f.company.id))
  expect(await (await follows(request(path))).json()).toEqual({ companyIds: [], companies: [] })
})

test("latest head and previews respect moderation, deletions and member blocks while paging", async () => {
  const f = await fixture()
  const createdAt = new Date("2026-11-28T00:00:00Z")
  await db.insert(forumPosts).values(Array.from({ length: 43 }, (_, i) => ({
    ...f.input, title: "同一时刻的讨论 " + i, requestId: randomUUID(), authorUserId: f.owner.id, status: "visible", createdAt,
  })))
  const first = await getForumFeed(f.filters)
  const id = first.posts[0].id
  const next = await getForumFeed({ ...f.filters, cursor: first.nextCursor! })
  const end = await getForumFeed({ ...f.filters, cursor: next.nextCursor! })
  expect(new Set([...first.posts, ...next.posts, ...end.posts].map(p => p.id)).size).toBe(43)
  expect(end.nextCursor).toBeNull()
  const token = await signToken({ userId: f.reader.id, role: "user" })
  const probe = () => posts(new NextRequest("https://fixture.test/api/forum/posts?preview=latest&companyId=" + f.company.id,
    { headers: { authorization: "Bearer " + token } })).then(r => r.json())
  expect(await probe()).toEqual({ id })
  await createForumPost(f.owner.id, f.input)
  expect(await probe()).toEqual({ id })
  await db.insert(forumReplies).values(["visible", "visible", "hidden", "pending_review", "visible"].map((status, i) => ({
    postId: id, status, authorUserId: i === 1 ? f.reader.id : f.moderator.id,
    createdAt: new Date(createdAt.getTime() + i), deletedAt: i === 4 ? new Date() : null, content: "回复内容 " + i,
  })))
  expect((await getForumFeed(f.filters)).posts[0]).toMatchObject({ latestReply: "回复内容 1", replyCount: 2 })
  await db.insert(reviewAuthorBlocks).values({ blockerUserId: f.owner.id, blockedAuthorUserId: f.reader.id })
  expect((await getForumFeed(f.filters, f.owner.id)).posts[0]).toMatchObject({ latestReply: "回复内容 0", replyCount: 1 })
  await db.update(companies).set({ reviewStatus: "pending_review" }).where(eq(companies.id, f.company.id))
  expect(await probe()).toEqual({ id: null })
})

test("exploration pages contain distinct public companies, no member data or synthetic posts", async () => {
  const prefix = randomUUID().slice(0, 24)
  const id = (n: number) => prefix + String(n).padStart(12, "0")
  const rows = Array.from({ length: 12 }, (_, i) => ({
    id: id(i + 1), name: "话题分页样本 " + i, city: "杭州", industry: "软件",
    reviewStatus: i === 1 ? "pending_review" as const : "reviewable" as const, deletedAt: i === 2 ? new Date() : null,
  }))
  await db.insert(companies).values(rows)
  companyIds.push(...rows.map(row => row.id))
  const fetch = (query: string) => explore(new NextRequest("https://fixture.test/api/forum/explore?" + query))
  const first = await (await fetch("after=" + id(0))).json()
  expect(first.companies).toHaveLength(8)
  expect(first.companies[0]).toEqual({ id: id(1), name: rows[0].name, city: "杭州", industry: "软件" })
  expect(first.companies[1].id).toBe(id(4))
  expect(first.nextCursor).toBe(id(10))
  const next = await (await fetch("after=" + first.nextCursor)).json()
  expect(next.companies.slice(0, 2).map((c: { id: string }) => c.id)).toEqual([id(11), id(12)])
  expect((await fetch("after=oops")).status).toBe(400)
  expect((await fetch("feed=mine")).status).toBe(400)
})
