import { createHash, randomUUID } from "node:crypto"
import { eq, inArray, sql } from "drizzle-orm"
import { NextRequest } from "next/server"
import { expect, test } from "../database-fixture"
import { db } from "../../src/db/client"
import { anonymousProfiles } from "../../src/db/schema/anonymous-profiles"
import { companies } from "../../src/db/schema/companies"
import { reviewAuthorBlocks } from "../../src/db/schema/review-author-blocks"
import { reviewDiscussions as replies } from "../../src/db/schema/review-discussions"
import { reviews } from "../../src/db/schema/reviews"
import { securityRateLimits } from "../../src/db/schema/security-rate-limits"
import { users } from "../../src/db/schema/users"
import { formHeaders } from "../../src/lib/form-owner"
import { signToken } from "../../src/lib/server/auth"
import { getOrCreateAnonymousProfile } from "../../src/lib/server/anonymous-profile"
import { GET, POST } from "../../src/app/api/reviews/[reviewId]/discussions/route"

const reviewId = randomUUID(), companyId = randomUUID(), anotherCompany = randomUUID()
const reviewer = randomUUID(), member = randomUUID(), peer = randomUUID(), muted = randomUUID()
const people = [reviewer, member, peer, muted]
const url = `https://app.example.test/api/reviews/${reviewId}/discussions`
const context = { params: Promise.resolve({ reviewId }) }
const ios = { "X-Sinan-Client": "ios", "X-Real-IP": "192.0.2.45" }
const submission = { companyId, type: "question", content: "请问每周有例行的业务分享吗？" }
const published = {
  companyId, reviewId, authorLabel: "匿名同事", type: "supplement" as const,
  status: "visible" as const, visibleToPublic: true, content: "补充一点工作经历。",
}
type Headers = Record<string, string>
async function session(userId: string, owner: string | null = userId): Promise<Headers> {
  const token = await signToken({ userId, role: "user", sessionVersion: 0 })
  return { Authorization: "Bearer " + token, ...formHeaders(owner ?? undefined) }
}
function read(headers: Headers = {}, query = "") {
  return GET(new NextRequest(url + query, { headers: { ...ios, ...headers } }), context)
}
function write(headers: Headers = {}, data: object = submission) {
  return POST(new NextRequest(url, { method: "POST", headers: { ...ios, ...headers }, body: JSON.stringify(data) }), context)
}

test.beforeEach(async () => {
  await db.insert(users).values(people.map(id => ({ id, displayName: "隔离测试" })))
  await db.insert(companies).values([companyId, anotherCompany].map(id => ({
    id, name: "评论测试" + id, city: "杭州", industry: "科技", reviewStatus: "reviewable" as const,
  })))
  await db.insert(reviews).values({ id: reviewId, companyId, authorUserId: reviewer, authorLabel: "匿名同事",
    title: "测试长评", content: "隔离测试长评正文", directionScore: "8", status: "visible" })
})

test.afterEach(async () => {
  await db.delete(reviewAuthorBlocks).where(inArray(reviewAuthorBlocks.blockerUserId, people))
  await db.delete(replies).where(eq(replies.reviewId, reviewId))
  await db.delete(reviews).where(eq(reviews.id, reviewId))
  await db.delete(anonymousProfiles).where(inArray(anonymousProfiles.userId, people))
  await db.delete(companies).where(inArray(companies.id, [companyId, anotherCompany]))
  await db.delete(securityRateLimits).where(inArray(securityRateLimits.key, people.map(id =>
    createHash("sha256").update(`review-discussion-submit:user:${id}:${ios["X-Real-IP"]}`).digest("hex"))))
  await db.delete(users).where(inArray(users.id, people))
})

test("iOS reads bind signed-in viewers to the editor and keep pending replies private", async () => {
  const active = await session(member)
  const empty = { publicDiscussions: [], myDiscussions: [], nextCursor: null }
  expect(await (await read()).json()).toEqual(empty)
  expect((await write()).status).toBe(401)
  expect((await read({ Authorization: "Bearer invalid-fixture" })).status).toBe(401)
  expect((await read(formHeaders(member))).status).toBe(401)
  for (const headers of [await session(member, null), await session(member, peer)]) {
    for (const response of [await read(headers), await write(headers)]) {
      expect(response.status).toBe(409)
      expect(response.headers.get("cache-control")).toContain("no-store")
    }
  }
  expect((await write(active, { ...submission, companyId: anotherCompany })).status).toBe(400)
  expect((await write(active, { ...submission, tags: ["contact@example.test"] })).status).toBe(400)
  expect(await db.select().from(replies).where(eq(replies.reviewId, reviewId))).toEqual([])
  const sent = await write(active)
  expect(sent.status).toBe(201)
  expect(sent.headers.get("cache-control")).toContain("no-store")
  const receipt = await sent.json()
  expect(receipt.discussion).toMatchObject({ ...submission, reviewId, status: "pending_review", isMine: true, blockable: false })
  const own = await read(active)
  expect(own.headers.get("cache-control")).toContain("no-store")
  expect(await own.json()).toEqual({ ...empty, myDiscussions: [receipt.discussion] })
  for (const privateValue of [...people, "authorUserId", "anonymousProfileId", "authorFingerprintHash"]) {
    expect(JSON.stringify(receipt)).not.toContain(privateValue)
  }
  expect(await (await read(await session(peer))).json()).toEqual(empty)
  expect(await (await read()).json()).toEqual(empty)
})

test("discussion visibility excludes blocked identities before pagination and checks parent access on both methods", async () => {
  const active = await session(member)
  const [profile] = await db.insert(anonymousProfiles).values({
    userId: muted, scopeType: "company", scopeId: companyId, displayLabel: "匿名",
  }).returning({ id: anonymousProfiles.id })
  await db.insert(reviewAuthorBlocks).values([
    { blockerUserId: member, blockedAuthorUserId: muted },
    { blockerUserId: member, blockedAnonymousProfileId: profile.id },
    { blockerUserId: member, blockedAuthorFingerprintHash: "legacy-only" },
  ])
  const hidden = { ...published, usefulCount: 100, content: "不应显示的评论" }
  await db.insert(replies).values([
    { ...hidden, authorUserId: muted }, { ...hidden, anonymousProfileId: profile.id },
    { ...hidden, authorFingerprintHash: "legacy-only" }, { ...hidden, visibleToPublic: false },
    { ...hidden, status: "limited_visible", maskedContent: null },
    { ...hidden, status: "hidden", authorUserId: member }, { ...hidden, deletedAt: new Date() },
    { ...hidden, authorUserId: member, status: "pending_review", visibleToAuthor: false },
    { ...hidden, companyId: anotherCompany },
    { ...published, authorUserId: member, usefulCount: 3 },
    { ...published, authorUserId: peer, usefulCount: 2, content: "原始隐私信息", status: "limited_visible", maskedContent: "已脱敏" },
    { ...published, authorUserId: null, usefulCount: 1 },
  ])
  const first = await (await read(active, "?limit=2")).json()
  expect(first.myDiscussions).toEqual([])
  expect(first.publicDiscussions).toMatchObject([
    { content: published.content, isMine: true, blockable: false },
    { content: "已脱敏", isMine: false, blockable: true },
  ])
  expect(JSON.stringify(first)).not.toContain("原始隐私信息")
  expect(first.nextCursor).toBeTruthy()
  const tail = await (await read(active, "?limit=2&cursor=" + first.nextCursor)).json()
  expect(tail.publicDiscussions).toMatchObject([{ isMine: false, blockable: false, usefulCount: 1 }])
  expect(tail.nextCursor).toBeNull()
  const guest = await (await read()).json()
  expect(guest.publicDiscussions).toHaveLength(6)
  expect(guest.publicDiscussions.every((item: { isMine: boolean }) => item.isMine === false)).toBe(true)
  await db.insert(reviewAuthorBlocks).values({ blockerUserId: member, blockedAuthorUserId: reviewer })
  expect((await read(active)).status).toBe(404)
  expect((await write(active)).status).toBe(404)
  expect((await read()).status).toBe(200)
  await db.update(reviews).set({ status: "hidden" }).where(eq(reviews.id, reviewId))
  expect((await read()).status).toBe(404)
  expect((await write(await session(peer))).status).toBe(404)
})

test("reply cursors retain microseconds in both sort modes and reject malformed pagination", async () => {
  await db.insert(replies).values([
    { ...published, content: "较早评论", createdAt: sql`'2026-10-01 12:00:00.000123+00'::timestamptz` },
    { ...published, content: "较晚评论", createdAt: sql`'2026-10-01 12:00:00.000987+00'::timestamptz` },
  ])
  for (const sort of ["useful", "latest"]) {
    const query = "?limit=1&sort=" + sort
    const first = await (await read({}, query)).json()
    expect(first.publicDiscussions).toMatchObject([{ content: "较晚评论" }])
    expect(first.nextCursor).toBeTruthy()
    const tail = await (await read({}, query + "&cursor=" + first.nextCursor)).json()
    expect(tail.publicDiscussions).toMatchObject([{ content: "较早评论" }])
    expect(tail.nextCursor).toBeNull()
  }
  for (const query of ["?cursor=unusable", "?limit=0", "?limit=1.5", "?sort=bad"]) {
    expect((await read({}, query)).status).toBe(400)
  }
})

test("simultaneous first comments share one company profile without crossing owners or companies", async () => {
  const profile = (userId: string, scopeId: string) =>
    getOrCreateAnonymousProfile({ userId, scope: { scopeType: "company", scopeId } })
  const concurrent = await Promise.all(Array.from({ length: 5 }, () => profile(member, companyId)))
  expect(new Set(concurrent.map(item => item.id)).size).toBe(1)
  expect((await profile(member, anotherCompany)).id).not.toBe(concurrent[0].id)
  expect((await profile(peer, companyId)).id).not.toBe(concurrent[0].id)
  expect(await db.select().from(anonymousProfiles).where(eq(anonymousProfiles.userId, member))).toHaveLength(2)
})

test("comments race on one key, keep author scope and allow independent submissions without a key", async () => {
  const active = await session(member)
  const key = randomUUID()
  const headers = { ...active, "Idempotency-Key": key }
  for (const value of ["", "not-a-uuid", key + ", " + key]) {
    expect((await write({ ...active, "Idempotency-Key": value })).status).toBe(400)
  }
  const race = await Promise.all([write(headers), write(headers)])
  expect(race.map(r => r.status).sort()).toEqual([200, 201])
  const { discussion } = await race.find(r => r.status === 201)!.json()
  const saved = race.find(r => r.status === 200)!
  expect(saved.headers.get("cache-control")).toContain("no-store")
  expect(await saved.json()).toEqual({ discussion, replayed: true })
  expect(discussion.id).not.toEqual(key)
  expect(await (await write({ ...active, "Idempotency-Key": key.toUpperCase() },
    { ...submission, content: "  " + submission.content + " " })).json()).toEqual({ discussion, replayed: true })
  expect(await db.select().from(replies).where(eq(replies.reviewId, reviewId))).toHaveLength(1)
  const other = await write({ ...await session(peer), "Idempotency-Key": key })
  expect(other.status).toBe(201)
  const otherRow = (await other.json()).discussion
  expect(otherRow.id).not.toEqual(discussion.id)
  expect((await write(active)).status).toBe(201)
  expect((await write(active)).status).toBe(201)
  expect(await db.select().from(replies).where(eq(replies.reviewId, reviewId))).toHaveLength(4)
  for (const secret of [...people, key, "authorUserId", "anonymousProfileId", "authorFingerprintHash"]) {
    expect(JSON.stringify([discussion, otherRow])).not.toContain(secret)
  }
})

test("a replay respects moderation and rejects changed, hidden, deleted or unrelated submissions", async () => {
  const headers = { ...await session(member), "Idempotency-Key": randomUUID() }
  const initial = await write(headers)
  expect(initial.status).toBe(201)
  const { discussion } = await initial.json()
  const update = (data: Partial<typeof replies.$inferInsert>) =>
    db.update(replies).set(data).where(eq(replies.id, discussion.id))
  const conflict = async (data: object = submission) => {
    const response = await write(headers, data)
    expect(response.status).toBe(422)
    expect(await response.json()).toEqual({ error: "原提交已变化，请刷新评论核对。" })
  }
  await conflict({ ...submission, type: "supplement" })
  await conflict({ ...submission, content: "另一个完全不同的问题" })
  await conflict({ ...submission, tags: ["公开数据"] })
  await update({ status: "limited_visible", visibleToPublic: true, maskedContent: "已脱敏的提问" })
  const response = await write(headers)
  expect(response.status).toBe(200)
  const masked = await response.json()
  expect(masked.discussion).toMatchObject({ id: discussion.id, content: "已脱敏的提问", status: "limited_visible" })
  expect(JSON.stringify(masked)).not.toContain(submission.content)
  await update({ maskedContent: null })
  await conflict()
  await update({ status: "hidden", visibleToPublic: false })
  await conflict()
  await update({ status: "pending_review", visibleToAuthor: false })
  await conflict()
  await update({ visibleToAuthor: true, authorUserId: peer })
  await conflict()
  await update({ authorUserId: member, companyId: anotherCompany })
  await conflict()
  await update({ companyId, deletedAt: new Date() })
  await conflict()
  expect(await db.select().from(replies).where(eq(replies.reviewId, reviewId))).toHaveLength(1)
})
