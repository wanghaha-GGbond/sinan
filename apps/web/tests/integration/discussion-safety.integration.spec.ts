import { createHash, randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { NextRequest } from "next/server"

import { expect, test } from "../database-fixture"
import { db } from "../../src/db/client"
import { companies } from "../../src/db/schema/companies"
import { discussionModerationEvents as events } from "../../src/db/schema/discussion-moderation-events"
import { reviewAuthorBlocks } from "../../src/db/schema/review-author-blocks"
import { reviewDiscussions as comments } from "../../src/db/schema/review-discussions"
import { reviews } from "../../src/db/schema/reviews"
import { securityRateLimits } from "../../src/db/schema/security-rate-limits"
import { users } from "../../src/db/schema/users"
import { formHeaders } from "../../src/lib/form-owner"
import { signToken } from "../../src/lib/server/auth"
import { DELETE, PATCH } from "../../src/app/api/review-discussions/[discussionId]/route"
import { GET as readComments } from "../../src/app/api/reviews/[reviewId]/discussions/route"
import { GET as queue } from "../../src/app/api/moderation/review-discussions/route"
import { PATCH as moderate } from "../../src/app/api/moderation/review-discussions/[discussionId]/route"

const api = "https://fixture.test/api/"
const author = randomUUID(), reader = randomUUID(), other = randomUUID(), staff = randomUUID()
const people = [author, reader, other, staff]
const companyId = randomUUID(), reviewId = randomUUID(), discussionId = randomUUID()
const context = { params: Promise.resolve({ discussionId }) }
const report = { action: "report", reason: "privacy" }
const block = { action: "block", blocked: true }

async function request(userId: string, method: string, data?: object, owner = userId) {
  const token = await signToken({ userId, role: "user" })
  return new NextRequest(api + "review-discussions/" + discussionId, {
    method,
    headers: { ...formHeaders(owner), Authorization: "Bearer " + token, "X-Sinan-Client": "ios" },
    body: data ? JSON.stringify(data) : undefined,
  })
}
async function act(data?: object, userId: string = reader, owner = userId) {
  if (!data) return DELETE(await request(userId, "DELETE", undefined, owner), context)
  return PATCH(await request(userId, "PATCH", data, owner), context)
}
async function decide(data: object) {
  return moderate(await request(staff, "PATCH", data), context)
}
async function inQueue() {
  const response = await queue(await request(staff, "GET"))
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toContain("no-store")
  return (await response.json()).discussions.find((row: { id: string }) => row.id === discussionId)
}
async function visibleTo(userId: string) {
  const response = await readComments(await request(userId, "GET"), { params: Promise.resolve({ reviewId }) })
  expect(response.status).toBe(200)
  return (await response.json()).publicDiscussions
}
const audit = () => db.select().from(events).where(eq(events.discussionId, discussionId))

test.beforeEach(async () => {
  await db.insert(users).values([{ id: author }, { id: reader }, { id: other }, { id: staff, role: "moderator" }])
  await db.insert(companies).values({ id: companyId, name: companyId, city: "杭州", industry: "软件", reviewStatus: "reviewable" })
  await db.insert(reviews).values({
    id: reviewId, companyId, authorLabel: "匿名", status: "visible", directionScore: "8", title: "真实评价", content: "测试评价正文",
  })
  await db.insert(comments).values({
    id: discussionId, companyId, reviewId, authorUserId: author, type: "question", authorLabel: "匿名同事",
    content: "私密原文", maskedContent: "脱敏后的提问", status: "limited_visible", visibleToPublic: true,
  })
})
test.afterEach(async () => {
  await db.delete(events).where(eq(events.discussionId, discussionId))
  await db.delete(comments).where(eq(comments.id, discussionId))
  await db.delete(reviews).where(eq(reviews.id, reviewId))
  await db.delete(companies).where(eq(companies.id, companyId))
  await db.delete(reviewAuthorBlocks).where(inArray(reviewAuthorBlocks.blockerUserId, people))
  await db.delete(securityRateLimits).where(inArray(securityRateLimits.key, people.map(id =>
    createHash("sha256").update("discussion-report:" + id).digest("hex"))))
  await db.delete(users).where(inArray(users.id, people))
})

test("only the current author can withdraw a comment and a concurrent retry leaves one audit event", async () => {
  expect((await act()).status).toBe(403)
  expect((await act(undefined, author, reader)).status).toBe(409)
  expect((await act(undefined, author, "")).status).toBe(409)
  await db.update(reviews).set({ deletedAt: new Date() }).where(eq(reviews.id, reviewId))
  expect((await act(report)).status).toBe(404)
  const pair = await Promise.all([act(undefined, author), act(undefined, author)])
  expect(pair.map(r => r.status).sort()).toEqual([200, 404])
  expect(await pair.find(r => r.ok)!.json()).toEqual({
    discussion: { id: discussionId, status: "deleted_by_author", deletedAt: expect.any(String) },
  })
  expect(await audit()).toHaveLength(1)
})

test("blocking uses the shared author filter without revealing the author or mutating another reader's feed", async () => {
  expect((await act(block, author)).status).toBe(403)
  expect((await act(block, reader, other)).status).toBe(409)
  for (const response of await Promise.all([act(block), act(block)])) {
    expect(await response.json()).toEqual({ id: discussionId, blocked: true })
  }
  expect(await visibleTo(reader)).toEqual([])
  expect(await visibleTo(other)).toHaveLength(1)
  expect(await (await act({ ...block, blocked: false })).json()).toEqual({ id: discussionId, blocked: false })
  expect(await visibleTo(reader)).toHaveLength(1)
})

test("duplicate reports create a single task and dismissal preserves restricted text", async () => {
  expect((await queue(await request(reader, "GET"))).status).toBe(403)
  expect((await act(report, author)).status).toBe(403)
  expect((await act({ ...report, reason: "invalid" })).status).toBe(400)
  for (const response of await Promise.all([act(report), act(report)])) {
    expect(response.headers.get("cache-control")).toContain("no-store")
    expect(await response.json()).toEqual({ id: discussionId, reported: true })
  }
  expect(await audit()).toHaveLength(1)
  const item = await inQueue()
  expect(item).toEqual({ id: discussionId, companyName: companyId, type: "question", status: "limited_visible",
    content: "脱敏后的提问", reportId: expect.any(String), reasons: ["privacy"] })
  const decision = { status: "limited_visible", expectedStatus: "limited_visible", reportId: item.reportId }
  expect((await decide(decision)).status).toBe(200)
  expect((await decide(decision)).status).toBe(409)
  expect(await inQueue()).toBeUndefined()
  expect((await visibleTo(reader))[0].content).toBe("脱敏后的提问")
})

test("pending items can be approved and a later report can be actioned only against the latest queue snapshot", async () => {
  await db.update(comments).set({ status: "pending_review", visibleToPublic: false, content: "公开提问" })
    .where(eq(comments.id, discussionId))
  expect((await act(report)).status).toBe(404)
  expect((await act(block)).status).toBe(404)
  expect(await inQueue()).toMatchObject({ id: discussionId, status: "pending_review", reportId: null })
  expect((await decide({ status: "visible", expectedStatus: "pending_review" })).status).toBe(200)
  expect((await act(report)).status).toBe(200)
  const old = await inQueue()
  expect((await act({ ...report, reason: "spam" }, other)).status).toBe(200)
  const hide = { status: "hidden", expectedStatus: "visible", reason: "privacy" }
  expect((await decide({ ...hide, reportId: old.reportId })).status).toBe(409)
  const current = await inQueue()
  expect(current.reasons.sort()).toEqual(["privacy", "spam"])
  expect((await decide({ ...hide, reportId: current.reportId })).status).toBe(200)
  expect(await visibleTo(reader)).toEqual([])
  expect(await inQueue()).toBeUndefined()
})
