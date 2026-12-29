import { createHash, randomUUID } from "node:crypto"
import { eq, inArray, sql } from "drizzle-orm"
import { NextRequest } from "next/server"

import { expect, test } from "../database-fixture"
import { db } from "../../src/db/client"
import { anonymousProfiles } from "../../src/db/schema/anonymous-profiles"
import { companies } from "../../src/db/schema/companies"
import { companyEvents, companySentimentDaily } from "../../src/db/schema/company-sentiment"
import { departments } from "../../src/db/schema/departments"
import { moderationEvents } from "../../src/db/schema/moderation-events"
import { promiseRecords } from "../../src/db/schema/promise-records"
import { reviewAuthorBlocks } from "../../src/db/schema/review-author-blocks"
import { reviews } from "../../src/db/schema/reviews"
import { securityRateLimits } from "../../src/db/schema/security-rate-limits"
import { users } from "../../src/db/schema/users"
import { formHeaders } from "../../src/lib/form-owner"
import { signToken } from "../../src/lib/server/auth"
import { GET as departmentPage } from "../../src/app/api/companies/[id]/departments/route"
import { GET as companyReviews } from "../../src/app/api/companies/[id]/reviews/route"
import { GET as sentiment } from "../../src/app/api/companies/[id]/sentiment/route"
import { POST as submitReview } from "../../src/app/api/reviews/route"
import { GET as reviewDetail } from "../../src/app/api/reviews/[reviewId]/route"
import { reviewDiscussions } from "../../src/db/schema/review-discussions"
import { DELETE as closeAccount } from "../../src/app/api/me/account/route"
import { GET as myReceipts } from "../../src/app/api/me/promise-records/route"
import { GET as publicPromises, POST as submitPromise } from "../../src/app/api/promise-records/route"
import { PATCH as actOnPromise } from "../../src/app/api/promise-records/[id]/route"

const api = "https://app.example.test/api/"
const ios = { "X-Sinan-Client": "ios" }
const request = (path: string) => new NextRequest(api + path, { headers: ios })
const context = (id: string) => ({ params: Promise.resolve({ id }) })
const hash = (value: string) => createHash("sha256").update(value).digest("hex")
const now = Date.now()
const date = (offset: number) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10)
const companyId = randomUUID(), otherId = randomUUID(), departmentId = randomUUID(), otherDepartment = randomUUID()
const ids = [companyId, otherId]
const authors = Array.from({ length: 10 }, () => randomUUID())
const insights = () => departmentPage(request(`companies/${companyId}/departments?insights=1`), context(companyId))
const trend = () => sentiment(request(`companies/${companyId}/sentiment`), context(companyId))
const promises = () => publicPromises(request("promise-records?companyId=" + companyId))

test.beforeEach(async () => {
  await db.insert(companies).values(ids.map(id => ({
    id, name: "隔离测试" + id, city: "上海", industry: "软件", reviewStatus: "reviewable" as const,
  })))
  await db.insert(departments).values([
    { id: departmentId, companyId, name: "独立试验组" },
    { id: otherDepartment, companyId: otherId, name: "外部试验组" },
    { companyId, name: "停用部门", status: "inactive" },
  ])
})

test.afterEach(async () => {
  await db.delete(moderationEvents).where(inArray(moderationEvents.actorUserId, authors))
  await db.delete(reviewAuthorBlocks).where(inArray(reviewAuthorBlocks.blockerUserId, authors))
  await db.delete(securityRateLimits).where(inArray(securityRateLimits.key, authors.map(id => hash("promise-report:" + id))))
  await db.delete(promiseRecords).where(inArray(promiseRecords.companyId, ids))
  await db.delete(companyEvents).where(inArray(companyEvents.companyId, ids))
  await db.delete(companySentimentDaily).where(inArray(companySentimentDaily.companyId, ids))
  await db.delete(reviewDiscussions).where(inArray(reviewDiscussions.companyId, ids))
  await db.delete(reviews).where(inArray(reviews.companyId, ids))
  await db.delete(departments).where(inArray(departments.companyId, ids))
  await db.delete(companies).where(inArray(companies.id, ids))
  await db.delete(anonymousProfiles).where(inArray(anonymousProfiles.userId, authors))
  await db.delete(securityRateLimits).where(inArray(securityRateLimits.key, authors.map(id => hash("promise-submit:" + id))))
  await db.delete(securityRateLimits).where(inArray(securityRateLimits.key, [
    hash("review-submit:user:" + authors[0]), hash("review-submit:ip:" + companyId),
  ]))
  await db.delete(users).where(inArray(users.id, authors))
})

test("long reviews preserve half stars independently of the ten-point questionnaire", async () => {
  const userId = authors[0]
  await db.insert(users).values({ id: userId, trustLevel: 1 })
  const token = await signToken({ userId, role: "user", sessionVersion: 0 })
  const ratings = { pay_worth: 0.5, growth: 1.5, leader: 2.5, overtime_truth: 3.5, promise_delivery: 4.5 }
  const questionnaire = { growthScore: 9, salaryScore: 0, stabilityScore: 10 }
  const submit = (ratingDimensions: object) => submitReview(new NextRequest(api + "reviews", {
    method: "POST",
    headers: { ...ios, ...formHeaders(userId), Authorization: "Bearer " + token, "x-forwarded-for": companyId },
    body: JSON.stringify({
      companyId, departmentId, authorRole: "intern", title: "第一次参加团队周会",
      content: "团队每周会留出时间，一起回顾任务进展和下一阶段的安排，也会给新人提供交流机会。",
      ratingDimensions, directionScore: 7.5, questionnaire,
    }),
  }))
  expect((await submit({ growth: 1.5 })).status).toBe(400)
  expect((await submit({ ...ratings, growth: 1.25 })).status).toBe(400)
  const response = await submit(ratings)
  expect(response.status).toBe(201)
  expect((await response.json()).review).toMatchObject({
    ratingDimensions: ratings, questionnaire, directionScore: "7.5", status: "pending_review",
  })
  const rows = await db.select().from(reviews).where(eq(reviews.companyId, companyId))
  expect(rows).toMatchObject([{ ratingDimensions: ratings, questionnaire, directionScore: "7.5" }])
})

test("only five independent complete department ratings unlock scores, never per-review department labels", async () => {
  const directory = await departmentPage(request(`companies/${companyId}/departments`), context(companyId))
  expect(directory.status).toBe(200)
  expect(await directory.json()).toEqual({ companyId, departments: [{ id: departmentId, name: "独立试验组" }] })
  await db.insert(users).values(authors.slice(0, 6).map((id, index) => ({ id, trustLevel: index === 5 ? 0 : 1 })))
  const ratings = { pay_worth: 4, growth: 4, leader: 3, overtime_truth: 5, promise_delivery: 2 }
  const entry = (authorUserId: string) => ({
    companyId, departmentId, authorUserId, departmentHint: "小组内部代号", authorLabel: "匿名同事",
    title: "评价标题", content: "隔离测试内容", directionScore: "8", status: "visible" as const, ratingDimensions: ratings,
  })
  const reviewId = randomUUID()
  await db.insert(reviews).values([
    { ...entry(authors[0]), id: reviewId },
    ...authors.slice(1, 4).map(entry),
    { ...entry(authors[0]), createdAt: new Date("2020-01-01"), ratingDimensions: { ...ratings, growth: 1 } },
    { ...entry(authors[4]), ratingDimensions: { growth: 1 } },
    // Older JSON with all five keys is still incomplete if one score isn't a valid number.
    ...[null, "4", "4.5", 4.25, 6].map(growth => ({
      ...entry(authors[4]), ratingDimensions: sql`${JSON.stringify({ ...ratings, growth })}::jsonb`,
    })),
    { ...entry(authors[4]), status: "hidden" },
    { ...entry(authors[4]), deletedAt: new Date() },
    { ...entry(authors[4]), companyId: otherId },
    entry(authors[5]),
  ])
  const below = await insights()
  expect(below.status).toBe(200)
  expect(below.headers.get("cache-control")).toContain("no-store")
  expect(await below.json()).toEqual({ companyId, insights: [] })

  const assertPrivate = async () => {
    const list = await companyReviews(request(`companies/${companyId}/reviews`), context(companyId))
    const detail = await reviewDetail(request("reviews/" + reviewId), { params: Promise.resolve({ reviewId }) })
    for (const response of [list, detail]) {
      expect(response.status).toBe(200)
      const data = await response.json()
      expect(data.reviews ?? [data.review]).toContainEqual(expect.objectContaining({
        id: reviewId, departmentId: null, departmentHint: null,
      }))
      for (const privateValue of [departmentId, "独立试验组", "小组内部代号", ...authors]) {
        expect(JSON.stringify(data)).not.toContain(privateValue)
      }
    }
  }
  await assertPrivate()
  await db.insert(reviews).values({ ...entry(authors[4]), ratingDimensions: { ...ratings, growth: 0.5 } })
  expect(await (await insights()).json()).toEqual({ companyId, insights: [{
    id: departmentId, name: "独立试验组", verifiedAuthorCount: 5, reviewCount: 6, ratings: { ...ratings, growth: 3.3 },
  }] })
  await assertPrivate()
  await db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, authors[4]))
  expect(await (await insights()).json()).toEqual({ companyId, insights: [] })
  await db.update(users).set({ deletedAt: null, status: "suspended" }).where(eq(users.id, authors[4]))
  expect(await (await insights()).json()).toEqual({ companyId, insights: [] })
})

test("department averages round 4.35 to 4.4 before converting to floating point", async () => {
  await db.insert(users).values(authors.map(id => ({ id, trustLevel: 1 })))
  const ratings = { pay_worth: 0.5, leader: 5, overtime_truth: 2.5, promise_delivery: 1 }
  await db.insert(reviews).values(authors.map((authorUserId, index) => ({
    companyId, departmentId, authorUserId, authorLabel: "匿名同事", status: "visible" as const,
    title: "分项评分", content: "部门均分隔离测试", directionScore: "8",
    ratingDimensions: { ...ratings, growth: index < 7 ? 4.5 : 4 },
  })))
  const response = await insights()
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ companyId, insights: [{
    id: departmentId, name: "独立试验组", verifiedAuthorCount: 10, reviewCount: 10,
    ratings: { ...ratings, growth: 4.4 },
  }] })
})

test("sentiment returns only observed daily samples and scoped events in chronological order", async () => {
  expect(await (await trend()).json()).toEqual({ companyId, points: [], events: [] })
  const point = (days: number, score: string, sampleCount: number) =>
    ({ companyId, date: date(days), score, sampleCount, components: { privateWeight: 5 } })
  await db.insert(companySentimentDaily).values([
    point(-2, "80.5", 4), point(-7, "0.0", 3), point(-4, "98.0", 0),
    point(-95, "72.0", 8), point(3, "78.0", 1), { ...point(-2, "96.5", 6), companyId: otherId },
  ])
  const event = (days: number) => ({ companyId, eventDate: date(days), title: "公开消息", category: "业务", sourceUrl: null })
  await db.insert(companyEvents).values([event(-3), event(4), event(-99), { ...event(-3), companyId: otherId }])
  const result = await trend()
  expect(result.status).toBe(200)
  expect(await result.json()).toEqual({
    companyId,
    points: [{ date: date(-7), score: 0, sampleCount: 3 }, { date: date(-2), score: 80.5, sampleCount: 4 }],
    events: [{ date: date(-3), title: "公开消息", category: "业务", sourceUrl: null }],
  })
  await db.update(companies).set({ reviewStatus: "pending_review" }).where(eq(companies.id, companyId))
  for (const response of await Promise.all([trend(), insights(), promises()])) expect(response.status).toBe(404)
})

test("iOS promises require the same signed-in L2 owner, store only a fingerprint and stay private until approved", async () => {
  const author = authors[0]
  await db.insert(users).values({ id: author, trustLevel: 1 })
  const token = await signToken({ userId: author, role: "user", sessionVersion: 0 })
  const fields = {
    companyId, promiseCategory: "薪酬", promiseText: "每年进行两次调薪评估", promiseDate: date(-7),
    outcomeText: "已按计划组织两次评估", outcomeStatus: "kept", evidenceType: "email",
  }
  const evidenceReference = "仅限审核的原始邮件标记"
  const post = (owner?: string, overrides: object = {}, cookieOnly = false) => submitPromise(new NextRequest(api + "promise-records", {
    method: "POST",
    headers: { ...ios, ...formHeaders(owner), ...(cookieOnly ? { cookie: "auth_token=" + token } : { Authorization: "Bearer " + token }) },
    body: JSON.stringify({ ...fields, departmentId, evidenceReference, ...overrides }),
  }))
  expect((await post(author)).status).toBe(403)
  await db.update(users).set({ trustLevel: 2 }).where(eq(users.id, author))
  expect((await post(author, {}, true)).status).toBe(401)
  for (const response of [await post(), await post(authors[1])]) {
    expect(response.status).toBe(409)
    expect(response.headers.get("cache-control")).toContain("no-store")
  }
  expect((await post(author, { departmentId: otherDepartment })).status).toBe(400)
  expect((await post(author, { promiseDate: date(3) })).status).toBe(400)
  expect((await post(author, { evidenceReference: "personal@example.test" })).status).toBe(400)
  const receipts = (owner?: string, id = companyId) => myReceipts(new NextRequest(api + "me/promise-records?companyId=" + id, {
    headers: { ...ios, ...formHeaders(owner), Authorization: "Bearer " + token },
  }))
  const stored = () => db.select().from(promiseRecords).where(eq(promiseRecords.companyId, companyId))
  expect(await stored()).toEqual([])
  const accepted = await post(author)
  expect(accepted.status).toBe(201)
  expect(accepted.headers.get("cache-control")).toContain("no-store")
  const rows = await stored()
  expect(rows).toHaveLength(1)
  const [row] = rows
  expect(row).toMatchObject({
    authorUserId: author, departmentId, status: "pending_review",
    evidenceFingerprint: hash(fields.evidenceType + ":" + evidenceReference),
  })
  expect(JSON.stringify(row)).not.toContain(evidenceReference)
  expect((await receipts()).status).toBe(409)
  expect((await receipts(authors[1])).status).toBe(409)
  expect(await (await receipts(author, otherId)).json()).toEqual({ companyId: otherId, records: [] })
  const mine = await receipts(author)
  expect(mine.headers.get("cache-control")).toContain("private, no-store")
  expect(await mine.json()).toEqual({ companyId, records: [
    { id: row.id, status: "pending_review", category: fields.promiseCategory, date: fields.promiseDate, submittedAt: row.createdAt.toISOString() },
  ] })
  expect(await accepted.json()).toEqual({ record: { id: row.id, status: "pending_review" } })
  expect(await (await promises()).json()).toEqual({ records: [] })

  await db.update(promiseRecords).set({ status: "visible" }).where(eq(promiseRecords.id, row.id))
  expect(await (await promises()).json()).toEqual({
    records: [{ ...fields, id: row.id, departmentId: null, createdAt: row.createdAt.toISOString() }],
  })
  await db.update(promiseRecords).set({ deletedAt: new Date() }).where(eq(promiseRecords.id, row.id))
  expect(await (await receipts(author)).json()).toEqual({ companyId, records: [] })
  expect(await (await promises()).json()).toEqual({ records: [] })
})

test("closing an account withdraws private reviews, their comments and pending promises from moderation", async () => {
  const author = authors[0]
  await db.insert(users).values({ id: author, trustLevel: 2 })
  const token = await signToken({ userId: author, role: "user", sessionVersion: 0 })
  const headers = { ...ios, ...formHeaders(author), Authorization: "Bearer " + token }
  const item = { companyId, authorUserId: author, authorLabel: "匿名", title: "未公开标题", content: "本条评价还没有通过审核", directionScore: "7" }
  const [privateRow, publicRow] = await db.insert(reviews).values([
    { ...item, departmentId, departmentHint: "保密项目组", status: "pending_review" },
    { ...item, title: "既有公开评价", status: "visible" },
  ]).returning()
  await db.insert(reviewDiscussions).values({
    reviewId: publicRow.id, companyId, authorUserId: author, authorLabel: "匿名", type: "question", content: "希望了解更多工作细节", status: "pending_review",
  })
  const result = await submitPromise(new NextRequest(api + "promise-records", {
    method: "POST", headers, body: JSON.stringify({ companyId, promiseCategory: "晋升", promiseDate: date(-1),
      promiseText: "每年评审两次", outcomeText: "已经进行两次评审", outcomeStatus: "kept", evidenceType: "policy", evidenceReference: "公开制度条款" }),
  }))
  expect(result.status).toBe(201)
  const closed = await closeAccount(new NextRequest(api + "me/account", {
    method: "DELETE", headers, body: JSON.stringify({ confirmation: "DELETE" }),
  }))
  expect(closed.status).toBe(200)
  const [withdrawn] = await db.select().from(reviews).where(eq(reviews.id, privateRow.id))
  const [retained] = await db.select().from(reviews).where(eq(reviews.id, publicRow.id))
  const [comment] = await db.select().from(reviewDiscussions).where(eq(reviewDiscussions.reviewId, publicRow.id))
  expect(withdrawn).toMatchObject({ authorUserId: null, status: "deleted_by_author", departmentId: null, departmentHint: null, content: "" })
  expect(retained).toMatchObject({ authorUserId: null, status: "visible", title: "既有公开评价" })
  expect(comment).toMatchObject({ authorUserId: null, status: "deleted_by_author", visibleToAuthor: false, content: "" })
  expect(await db.select().from(promiseRecords).where(eq(promiseRecords.companyId, companyId))).toHaveLength(0)
})

test("promise reads are viewer-specific, reports are idempotent and blocks hide the author only for the reader", async () => {
  const [author, reader] = authors
  await db.insert(users).values([{ id: author }, { id: reader }])
  const token = await signToken({ userId: reader, role: "user", sessionVersion: 0 })
  const signed = { ...ios, Authorization: "Bearer " + token }
  const headers = { ...signed, ...formHeaders(reader) }
  const item = {
    companyId, authorUserId: author, promiseCategory: "薪酬", promiseDate: date(-7), promiseText: "每年一次调薪",
    outcomeStatus: "kept" as const, outcomeText: "已按计划进行", evidenceType: "policy", evidenceFingerprint: hash("private"),
    status: "visible" as const,
  }
  const [target, second, mine, pending, removed] = await db.insert(promiseRecords).values([
    item, { ...item, promiseDate: date(-6) }, { ...item, authorUserId: reader },
    { ...item, status: "pending_review" }, { ...item, deletedAt: new Date() },
  ]).returning()
  const read = (h: HeadersInit = headers) => publicPromises(new NextRequest(api + "promise-records?companyId=" + companyId, { headers: h }))
  const report = { action: "report", reason: "privacy" }
  const block = { action: "block", blocked: true }
  const act = (id: string, data: object, h: HeadersInit = headers) => actOnPromise(new NextRequest(api + "promise-records/" + id, {
    method: "PATCH", headers: h, body: JSON.stringify(data),
  }), context(id))

  const guest = await read(ios)
  expect(guest.headers.get("cache-control")).toBe("private, no-store")
  expect(await guest.json()).toEqual({ records: expect.any(Array) })
  for (const [h, status] of [[signed, 409], [{ ...signed, ...formHeaders(author) }, 409],
    [{ ...headers, Authorization: "Bearer invalid" }, 401]] as const) {
    expect((await read(h)).status).toBe(status)
    expect((await act(target.id, report, h)).status).toBe(status)
  }
  expect((await act(target.id, block, ios)).status).toBe(401)
  const personal = await read()
  expect(personal.headers.get("cache-control")).toBe("private, no-store")
  const page = await personal.json()
  expect(page.myIds).toEqual([mine.id])
  expect(page.records).toHaveLength(3)
  for (const secret of [author, reader, item.evidenceFingerprint, "anonymousProfileId"]) expect(JSON.stringify(page)).not.toContain(secret)
  for (const action of [report, block]) {
    expect((await act(mine.id, action)).status).toBe(403)
    for (const id of [pending.id, removed.id]) expect((await act(id, action)).status).toBe(404)
  }
  expect((await act(target.id, { ...report, reason: "free text" })).status).toBe(400)
  const responses = await Promise.all([act(target.id, report), act(target.id, report)])
  for (const response of responses) expect(await response.json()).toEqual({ id: target.id, reported: true })
  expect(await db.select().from(moderationEvents).where(eq(moderationEvents.actorUserId, reader))).toEqual([
    expect.objectContaining({ entityType: "promise_report", entityId: target.id, actorRole: "user",
      fromStatus: "visible", toStatus: "reported", reason: "privacy" }),
  ])
  expect(await (await act(target.id, block)).json()).toEqual({ id: target.id, blocked: true })
  expect(await (await read()).json()).toEqual({ myIds: [mine.id], records: [expect.objectContaining({ id: mine.id })] })
  expect((await (await read(ios)).json()).records).toHaveLength(3)
  expect(await (await act(second.id, { ...block, blocked: false })).json()).toEqual({ id: second.id, blocked: false })
  expect((await (await read()).json()).records).toHaveLength(3)
  await db.update(companies).set({ deletedAt: new Date() }).where(eq(companies.id, companyId))
  expect((await act(target.id, block)).status).toBe(404)
  expect((await read()).status).toBe(404)
})
