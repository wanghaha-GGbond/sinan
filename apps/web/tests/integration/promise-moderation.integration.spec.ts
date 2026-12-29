import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { NextRequest } from "next/server"

import { expect, test } from "../database-fixture"
import { db } from "../../src/db/client"
import { companies } from "../../src/db/schema/companies"
import { moderationEvents } from "../../src/db/schema/moderation-events"
import { promiseRecords } from "../../src/db/schema/promise-records"
import { users } from "../../src/db/schema/users"
import { formHeaders } from "../../src/lib/form-owner"
import { signToken } from "../../src/lib/server/auth"
import { GET } from "../../src/app/api/moderation/promise-records/route"
import { PATCH } from "../../src/app/api/moderation/promise-records/[id]/route"

const endpoint = "https://app.example.test/api/moderation/promise-records"
const author = randomUUID(), moderator = randomUUID(), admin = randomUUID()
const reader = randomUUID(), secondReader = randomUUID()
const companyId = randomUUID(), companyName = "审核测试" + companyId
const recordId = randomUUID(), secondId = randomUUID()
const row = {
  id: recordId, companyId, authorUserId: author, promiseCategory: "薪酬", promiseDate: "2025-02-01",
  promiseText: "入职时约定每年调薪", outcomeStatus: "partial" as const, outcomeText: "第二年调整过一次",
  evidenceType: "offer", evidenceFingerprint: "private-test-fingerprint",
}

async function headers(userId: string, owner = userId) {
  const token = await signToken({ userId, role: "moderator" })
  return { ...formHeaders(owner), Authorization: "Bearer " + token }
}
async function queue(userId = moderator) {
  return GET(new NextRequest(endpoint, { headers: await headers(userId) }))
}
async function decide(userId = moderator, id: string = recordId, reason?: string, owner: string = userId) {
  const request = new NextRequest(endpoint + "/" + id, {
    method: "PATCH", headers: await headers(userId, owner),
    body: JSON.stringify({ action: reason === undefined ? "approve" : "reject", reason }),
  })
  return PATCH(request, { params: Promise.resolve({ id }) })
}
const events = () => db.select().from(moderationEvents).where(eq(moderationEvents.entityId, recordId))

test.beforeEach(async () => {
  await db.insert(users).values([
    { id: reader }, { id: secondReader }, { id: author, trustLevel: 2 }, { id: moderator, role: "moderator" }, { id: admin, role: "admin" },
  ])
  await db.insert(companies).values({ id: companyId, name: companyName, city: "上海", industry: "软件", reviewStatus: "reviewable" })
  await db.insert(promiseRecords).values(row)
})

test.afterEach(async () => {
  await db.delete(moderationEvents).where(inArray(moderationEvents.entityId, [recordId, secondId]))
  await db.delete(promiseRecords).where(eq(promiseRecords.companyId, companyId))
  await db.delete(companies).where(eq(companies.id, companyId))
  await db.delete(users).where(inArray(users.id, [author, moderator, admin, reader, secondReader]))
})

test("promise review exposes only the company, outcome and safe fields to independent moderators", async () => {
  expect((await queue(author)).status).toBe(403)
  expect((await decide(author)).status).toBe(403)
  expect((await decide(moderator, recordId, undefined, admin)).status).toBe(409)
  expect((await decide(moderator, recordId, undefined, "")).status).toBe(409)
  expect((await decide(moderator, "invalid")).status).toBe(400)
  await db.insert(promiseRecords).values({ ...row, id: secondId, authorUserId: moderator })
  const response = await queue()
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toContain("no-store")
  const { records } = await response.json()
  expect(records.filter((r: { companyId: string }) => r.companyId === companyId)).toEqual([{
    id: recordId, companyId, companyName, reportId: null, reportReasons: null, promiseCategory: row.promiseCategory, promiseText: row.promiseText,
    promiseDate: row.promiseDate, outcomeStatus: row.outcomeStatus, outcomeText: row.outcomeText,
    evidenceType: row.evidenceType, createdAt: expect.any(String),
  }])
  expect((await decide(moderator, secondId)).status).toBe(409)
  expect(await events()).toHaveLength(0)
})

test("soft-deleted records and unavailable companies cannot appear or be approved from a stale queue", async () => {
  async function expectBlocked() {
    const response = await queue()
    expect(response.status).toBe(200)
    expect((await response.json()).records).not.toContainEqual(expect.objectContaining({ id: recordId }))
    expect((await decide()).status).toBe(409)
    expect(await events()).toHaveLength(0)
  }
  await db.update(promiseRecords).set({ deletedAt: new Date() }).where(eq(promiseRecords.id, recordId))
  await expectBlocked()
  await db.update(promiseRecords).set({ deletedAt: null }).where(eq(promiseRecords.id, recordId))
  await db.update(companies).set({ deletedAt: new Date() }).where(eq(companies.id, companyId))
  await expectBlocked()
  await db.update(companies).set({ deletedAt: null, reviewStatus: "rejected" }).where(eq(companies.id, companyId))
  await expectBlocked()
})

test("only one concurrent decision succeeds, returning a verifiable receipt and one audit entry", async () => {
  const pair = await Promise.all([decide(), decide()])
  expect(pair.map(r => r.status).sort()).toEqual([200, 409])
  const receipt = pair.find(r => r.ok)!
  expect(receipt.headers.get("cache-control")).toContain("no-store")
  expect(await receipt.json()).toEqual({ id: recordId, status: "visible" })
  const audit = await events()
  expect(audit).toHaveLength(1)
  expect(audit[0]).toMatchObject({ actorUserId: moderator, actorRole: "moderator", toStatus: "visible", reason: null })
  expect((await (await queue()).json()).records).not.toContainEqual(expect.objectContaining({ id: recordId }))
})

test("rejection validates the private reason and records the actual role", async () => {
  for (const reason of ["   ", "a".repeat(501), "发送到 author@example.com"]) {
    expect((await decide(admin, recordId, reason)).status).toBe(400)
  }
  const response = await decide(admin, recordId, " 请补充时间 ")
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ id: recordId, status: "rejected" })
  const audit = await events()
  expect(audit).toHaveLength(1)
  expect(audit[0]).toMatchObject({ actorUserId: admin, actorRole: "admin", toStatus: "rejected", reason: "请补充时间" })
  const [stored] = await db.select().from(promiseRecords).where(eq(promiseRecords.id, recordId))
  expect(stored).toMatchObject({ reviewedByUserId: admin, status: "rejected", moderationReason: "请补充时间" })
})

async function report(actorUserId = reader, reason = "privacy") {
  const [event] = await db.insert(moderationEvents).values({
    entityType: "promise_report", entityId: recordId, actorRole: "user", actorUserId,
    fromStatus: "visible", toStatus: "reported", reason,
  }).returning({ id: moderationEvents.id })
  return event.id
}

async function reviewReport(reportId: string, action = "dismiss", userId = moderator, reason?: string) {
  const request = new NextRequest(endpoint + "/" + recordId, {
    method: "PATCH", headers: await headers(userId),
    body: JSON.stringify({ action, reportId, reason }),
  })
  return PATCH(request, { params: Promise.resolve({ id: recordId }) })
}

async function queueEntry() {
  const response = await queue()
  expect(response.status).toBe(200)
  return (await response.json()).records.find((r: { id: string }) => r.id === recordId)
}

test("dismissing a report keeps the original approval and a later report can hide the record", async () => {
  expect((await decide(admin)).status).toBe(200)
  const first = await report()
  expect(await queueEntry()).toMatchObject({ reportId: first, reportReasons: ["privacy"] })
  const pair = await Promise.all([reviewReport(first), reviewReport(first)])
  expect(pair.map(r => r.status).sort()).toEqual([200, 409])
  expect(await pair.find(r => r.ok)!.json()).toEqual({ id: recordId, status: "visible", reportId: first })
  expect(await queueEntry()).toBeUndefined()
  const [stored] = await db.select().from(promiseRecords).where(eq(promiseRecords.id, recordId))
  expect(stored).toMatchObject({ status: "visible", reviewedByUserId: admin })
  const next = await report(secondReader, "attack")
  expect(await queueEntry()).toMatchObject({ reportId: next, reportReasons: ["attack"] })
  expect((await reviewReport(first, "hide", moderator, "不当内容")).status).toBe(409)
  expect((await reviewReport(next, "hide")).status).toBe(400)
  const hidden = await reviewReport(next, "hide", admin, "不当内容")
  expect(await hidden.json()).toEqual({ id: recordId, status: "hidden", reportId: next })
  expect(await queueEntry()).toBeUndefined()
  const audit = (await events()).filter(r => r.entityType === "promise_report" && r.fromStatus === "reported")
  expect(audit.map(r => r.toStatus).sort()).toEqual(["dismissed", "hidden"])
  const [removed] = await db.select().from(promiseRecords).where(eq(promiseRecords.id, recordId))
  expect(removed.status).toBe("hidden")
})

test("a moderator cannot review their own published promise or their own report", async () => {
  await db.update(promiseRecords).set({ status: "visible", authorUserId: moderator }).where(eq(promiseRecords.id, recordId))
  const first = await report()
  expect(await queueEntry()).toBeUndefined()
  expect((await reviewReport(first)).status).toBe(409)
  await db.update(promiseRecords).set({ authorUserId: author }).where(eq(promiseRecords.id, recordId))
  const self = await report(moderator, "spam")
  expect(await queueEntry()).toBeUndefined()
  expect((await reviewReport(self)).status).toBe(409)
  expect((await reviewReport(self, "dismiss", admin)).status).toBe(200)
})
