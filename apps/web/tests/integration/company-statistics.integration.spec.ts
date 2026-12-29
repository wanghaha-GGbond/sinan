import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { NextRequest } from "next/server"
import { expect, test } from "../database-fixture"
import { db } from "../../src/db/client"
import { companies } from "../../src/db/schema/companies"
import { reviews } from "../../src/db/schema/reviews"
import { GET } from "../../src/app/api/companies/search/route"
import { GET as detail } from "../../src/app/api/companies/[id]/route"
import { getPublicCompanyDetail, getPublicCompanyHeader } from "../../src/lib/server/public-company-data"
import { POST as submitCompany } from "../../src/app/api/companies/community-submissions/route"
import { users } from "../../src/db/schema/users"
import { signToken } from "../../src/lib/server/auth"

import { GET as history } from "../../src/app/api/me/ratings/route"
import { GET as read, PUT as save } from "../../src/app/api/companies/[id]/ratings/route"
import { getCompanyLeaderboard } from "../../src/lib/server/company-leaders"
import { companyRatings } from "../../src/db/schema/company-ratings"

function compare(id: string) {
  return detail(new NextRequest(`https://example.test/api/companies/${id}?view=compare`), { params: Promise.resolve({ id }) })
}

let companyId = ""
const ratingAuthorIds: string[] = []
test("database directory pages are bounded, stable and search every alias before pagination", async () => {
  const group = randomUUID()
  const fixtures = Array.from({ length: 32 }, (_, i) => ({
    name: `${group}-${String(i).padStart(2, "0")}`, city: "上海", industry: "软件",
    reviewStatus: i === 31 ? "pending_review" as const : "reviewable" as const,
    aliases: i >= 30 ? [`品牌${group}`, `000002-${group}`] : [],
  }))
  const inserted = await db.insert(companies).values(fixtures).returning({ id: companies.id })
  const get = async (params: Record<string, string>) => {
    const response = await GET(new NextRequest(`https://example.test/api/companies/search?${new URLSearchParams(params)}`))
    expect(response.status).toBe(200)
    return response.json()
  }
  try {
    const first = await get({ page: "1", q: group }), second = await get({ page: "2", q: group })
    expect(first).toMatchObject({ total: 31, ratedCount: 0, nextPage: 2 })
    expect(first.companies).toHaveLength(24); expect(second.companies).toHaveLength(7)
    expect(second.nextPage).toBeNull()
    const ids = [...first.companies, ...second.companies].map(row => row.id)
    expect(new Set(ids).size).toBe(31)
    expect(ids).toEqual([...ids].sort())
    // Even a rename that changes the alphabetical first page must not shift tied entries.
    const last = ids[ids.length - 1]
    await db.update(companies).set({ name: `*ST-${group}` }).where(eq(companies.id, last))
    const again = await get({ page: "1", q: group })
    expect(again.companies.map((row: { id: string }) => row.id)).toEqual(ids.slice(0, 24))
    const picker = await get({ picker: "1", q: group })
    expect(picker.companies).toHaveLength(12)
    expect(Object.keys(picker.companies[0]).sort()).toEqual(["city", "id", "name", "shortName"])
    expect((await get({ picker: "1", id: inserted[31].id })).companies).toEqual([])
    for (const term of fixtures[30].aliases) {
      const modes: Record<string, string>[] = [{ page: "1", q: term }, { q: term }, { picker: "1", q: term }]
      for (const mode of modes) {
        expect((await get(mode)).companies.map((row: { id: string }) => row.id)).toEqual([inserted[30].id])
      }
    }
    expect((await get({ page: "1", q: group, rated: "1" })).total).toBe(0)
  } finally { await db.delete(companies).where(inArray(companies.id, inserted.map(row => row.id))) }
})
test.afterEach(async () => {
  if (!companyId) return
  await db.delete(reviews).where(eq(reviews.companyId, companyId))
  await db.delete(companies).where(eq(companies.id, companyId))
  for (const id of ratingAuthorIds) await db.delete(users).where(eq(users.id, id))
  ratingAuthorIds.length = 0
  companyId = ""
})

test("real company submissions persist owner and pending status without exposing owner identity", async () => {
  const [owner] = await db.insert(users).values({ email: `${randomUUID()}@company-test.invalid`, displayName: "隔离测试" }).returning()
  let createdId = ""
  try {
    const token = await signToken({ userId: owner.id, role: "user" })
    const response = await submitCompany(new NextRequest("https://example.test/api/companies/community-submissions", {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ registeredName: "隔离公司提交测试", unifiedSocialCreditCode: randomUUID().replaceAll("-", "").slice(0, 18).toUpperCase(), registeredAddress: "杭州市测试园区", legalRepresentative: "测试代表", city: "杭州", industry: "软件" }),
    }))
    expect(response.status).toBe(201)
    const result = (await response.json()).company
    createdId = result.id
    expect(result.reviewStatus).toBe("pending_review")
    expect(result).not.toHaveProperty("submittedByUserId")
    const [saved] = await db.select().from(companies).where(eq(companies.id, createdId))
    expect(saved.submittedByUserId).toBe(owner.id)
    expect(await getPublicCompanyDetail(createdId)).toBeNull()
  } finally {
    if (createdId) await db.delete(companies).where(eq(companies.id, createdId))
    await db.delete(users).where(eq(users.id, owner.id))
  }
})

test("single-query catalog preserves public ratings, CBTI threshold and empty samples", async () => {
  const name = `Stats ${randomUUID()}`
  const [company] = await db.insert(companies).values({ name, city: "杭州", industry: "科技", reviewStatus: "reviewable" }).returning()
  companyId = company.id
  const request = () => GET(new NextRequest(`https://example.test/api/companies/search?q=${encodeURIComponent(name)}`))
  expect((await (await compare(company.id)).json()).company).toMatchObject({
    ratingCount: 0, employeeStars: null, ratingBreakdown: { leader: null }, ratingDimensionCounts: { leader: 0 },
  })
  const empty = await request()
  expect(empty.status).toBe(200)
  expect((await empty.json()).companies[0]).toMatchObject({ reviewCount: 0, directionScore: 0, recommendationRate: 0 })
  const base = { companyId, authorLabel: "匿名同事", title: "隔离查询测试", content: "PRIVATE_REVIEW_TEXT", status: "visible" as const }
  const authors = await db.insert(users).values(Array.from({ length: 5 }, () => ({ email: `${randomUUID()}@rating-test.invalid` }))).returning()
  ratingAuthorIds.push(...authors.map(row => row.id))
  await db.insert(reviews).values([
    ...[0, 2, 4, 8, 10].map((score, index) => ({ ...base, authorUserId: authors[index].id, directionScore: String(score), recommendToJoin: index < 3, status: index === 0 ? "limited_visible" as const : "visible" as const })),
    { ...base, directionScore: "10", status: "pending_review" },
    { ...base, directionScore: "10", status: "hidden" },
    { ...base, directionScore: "10", deletedAt: new Date() },
  ])
  const response = await request()
  const result = (await response.json()).companies[0]
  expect(result).toMatchObject({ reviewCount: 5, directionScore: 4.8, recommendationRate: 60 })
  expect(result.cbti).toBeUndefined()
  expect(JSON.stringify(result)).not.toContain("PRIVATE_REVIEW_TEXT")
  expect(result).not.toHaveProperty("statistics")
  const questionnaire = { salaryScore: 0, growthScore: 8, collaborationScore: 8, managementClarityScore: 8, workLifeBalanceScore: 8 }
  await db.update(reviews).set({ questionnaire: { salaryScore: 10 } }).where(eq(reviews.companyId, companyId))
  // Only the five public records contribute, regardless of private rows.
  const { inArray, and, isNull } = await import("drizzle-orm")
  await db.update(reviews).set({ questionnaire }).where(and(eq(reviews.companyId, companyId), inArray(reviews.status, ["visible", "limited_visible"]), isNull(reviews.deletedAt)))
  const structured = (await (await request()).json()).companies[0]
  expect(structured.cbti).toMatchObject({ generatedBy: "derived" })
  const responseDetail = await detail(new NextRequest(`https://example.test/api/companies/${companyId}`), { params: Promise.resolve({ id: companyId }) })
  expect(responseDetail.status).toBe(200)
  const publicDetail = (await responseDetail.json()).company
  expect(publicDetail).toEqual(await getPublicCompanyDetail(companyId))
  const compact = (await (await compare(companyId)).json()).company
  for (const key of ["id", "name", "city", "industry", "ratingCount", "ratingDimensionCounts", "ratingBreakdown", "employeeStars"]) {
    expect(compact[key]).toEqual(publicDetail[key])
  }
  for (const key of ["cbti", "dimensionSummary", "scoreDistribution", "submittedByUserId", "mine"]) {
    expect(compact).not.toHaveProperty(key)
  }
  for (const author of authors) expect(JSON.stringify(compact)).not.toContain(author.id)
  const header = await getPublicCompanyHeader(companyId, { countReviews: true })
  expect(header).toMatchObject({ id: companyId, reviewCount: 5 })
  for (const key of ["cbti", "ratingBreakdown", "ratingDimensionCounts", "dimensionSummary", "submittedByUserId"]) expect(header).not.toHaveProperty(key)
  expect(publicDetail).not.toHaveProperty("riskLevel")
  expect(publicDetail.dimensionSummary).toContainEqual({ key: "salaryScore", score: 0, count: 5 })
  expect(publicDetail.dimensionSummary).toContainEqual({ key: "stabilityScore", score: null, count: 0 })
  expect(JSON.stringify(publicDetail)).not.toContain("PRIVATE_REVIEW_TEXT")
  for (const author of authors) expect(JSON.stringify(publicDetail)).not.toContain(author.id)
  await db.update(companies).set({ reviewStatus: "rejected" }).where(eq(companies.id, companyId))
  expect((await (await request()).json()).companies).toEqual([])
  expect(await getPublicCompanyHeader(companyId)).toBeNull()
  expect((await compare(companyId)).status).toBe(404)
  expect((await compare("invalid")).status).toBe(404)
})

test("company ratings use the latest public review per account and never count anonymous history as independent people", async () => {
  const [company] = await db.insert(companies).values({ name: `Independent ${randomUUID()}`, city: "杭州", industry: "软件", reviewStatus: "reviewable" }).returning()
  companyId = company.id
  const authors = await db.insert(users).values(Array.from({ length: 5 }, () => ({ email: `${randomUUID()}@rating-test.invalid` }))).returning()
  ratingAuthorIds.push(...authors.map(row => row.id))
  const questionnaire = { salaryScore: 0, companyPace: "fast", managementStyle: "process_clear", growthExperience: "very_fast", collaborationStyle: "cross_team" }
  const base = { companyId, authorLabel: "匿名同事", title: "历史仍保留", content: "隔离测试的真实文本长度，仅用于测试。", directionScore: "2", status: "visible" as const, questionnaire }
  await db.insert(reviews).values(Array.from({ length: 5 }, (_, index) => ({ ...base, authorUserId: authors[0].id, createdAt: new Date(Date.UTC(2026, 0, index + 1)) })))
  let result = await getPublicCompanyDetail(companyId)
  expect(result).toMatchObject({ reviewCount: 5, ratingSampleCount: 1, directionScore: 2 })
  expect(result?.cbti).toBeUndefined()
  await db.insert(reviews).values([
    { ...base, authorUserId: authors[0].id, directionScore: "10", recommendToJoin: true, createdAt: new Date("2026-02-01T00:00:00Z") },
    { ...base, authorUserId: authors[0].id, directionScore: "0", status: "pending_review", createdAt: new Date("2026-03-01T00:00:00Z") },
    ...authors.slice(1).map(author => ({ ...base, authorUserId: author.id, directionScore: "10", recommendToJoin: true })),
    ...Array.from({ length: 5 }, () => ({ ...base, authorUserId: null, directionScore: "0" })),
  ])
  result = await getPublicCompanyDetail(companyId)
  expect(result).toMatchObject({ reviewCount: 15, ratingSampleCount: 5, directionScore: 10, recommendationRate: 100, cbti: { code: "RPGC" } })
  expect(result?.dimensionSummary).toContainEqual({ key: "salaryScore", count: 5, score: 0 })
  const catalog = await GET(new NextRequest(`https://example.test/api/companies/search?q=${encodeURIComponent(company.name)}`))
  expect((await catalog.json()).companies[0]).toMatchObject({ reviewCount: 15, ratingSampleCount: 5, directionScore: 10, cbti: { code: "RPGC" } })
  const allRows = await db.select({ id: reviews.id }).from(reviews).where(eq(reviews.companyId, companyId))
  expect(allRows).toHaveLength(16)
})

test("employee stars are private per account, override reviews and need three people to rank", async () => {
  const [company] = await db.insert(companies).values({
    name: `测试企业${randomUUID()}`, city: "上海", industry: "软件", reviewStatus: "reviewable",
  }).returning()
  companyId = company.id
  const authors = await db.insert(users).values(Array.from({ length: 3 }, () => ({ email: `${randomUUID()}@employee-test.invalid` }))).returning()
  ratingAuthorIds.push(...authors.map(row => row.id))
  const tokens = await Promise.all(authors.map(row => signToken({ userId: row.id, role: "user" })))
  const context = { params: Promise.resolve({ id: company.id }) }
  const url = `https://example.test/api/companies/${company.id}/ratings`
  const payload = { role: "intern", stars: 5, dimensions: { pay_worth: 4, growth: 4, leader: 3, overtime_truth: 2, promise_delivery: 5 } }
  // There is no Next cookies() context in a direct route call. Use an invalid bearer for guests.
  const auth = (index: number) => ({ Authorization: "Bearer " + (tokens[index] ?? "invalid") })
  const submit = (index: number, data: object = payload, origin = "https://example.test") =>
    save(new NextRequest(url, { method: "PUT", headers: { origin, "Content-Type": "application/json",
      ...auth(index) }, body: JSON.stringify(data) }), context)
  const summary = async (index = -1) => (await read(new NextRequest(url, {
    headers: auth(index),
  }), context)).json()

  expect((await submit(-1)).status).toBe(401)
  expect((await submit(0, payload, "https://foreign.test")).status).toBe(403)
  expect((await submit(0, { ...payload, dimensions: {} })).status).toBe(400)
  for (const invalid of [0, 0.25, 4.49, 5.5, "4.5", null]) {
    expect((await submit(0, { ...payload, stars: invalid })).status).toBe(400)
    expect((await submit(0, { ...payload, dimensions: { ...payload.dimensions, growth: invalid } })).status).toBe(400)
  }
  await db.insert(reviews).values({ companyId, authorUserId: authors[0].id, authorLabel: "匿名同事",
    directionScore: "6", title: "已有长评价", content: "隔离测试评价正文", status: "visible" })
  expect(await summary()).toMatchObject({ summary: { count: 1, stars: 3, growth: null, dimensionCounts: { growth: 0 } }, mine: null })
  const halves = {
    role: "intern", stars: 0.5,
    dimensions: { pay_worth: 0.5, growth: 1.5, leader: 2.5, overtime_truth: 3.5, promise_delivery: 4.5 },
  }
  const first = await submit(0, halves)
  expect(first.status).toBe(200)
  expect(await first.json()).toMatchObject({ mine: halves, summary: { count: 1, stars: 0.5, ...halves.dimensions } })
  // Even a direct write must not round arbitrary fractions into accepted halves.
  await expect(db.update(companyRatings).set({ stars: 4.49 }).where(eq(companyRatings.companyId, companyId)).execute())
    .rejects.toMatchObject({ cause: { code: "23514", constraint: "company_ratings_half_stars" } })
  expect((await summary(0)).mine).toEqual(halves)
  expect((await submit(0, { ...payload, stars: 4 })).status).toBe(200)
  expect((await submit(0)).status).toBe(200)
  expect(await summary(0)).toMatchObject({ summary: { count: 1, stars: 5, dimensionCounts: { growth: 1 } }, mine: payload })
  expect((await summary(1)).mine).toBeNull()
  const ratings = (index: number, query = "") => history(new NextRequest("https://example.test/api/me/ratings" + query, { headers: auth(index) }))
  expect((await ratings(-1)).status).toBe(401)
  expect((await ratings(0, "?cursor=invalid")).status).toBe(400)
  const readAs = (index: number, expected: string) => read(new NextRequest(url, {
    headers: { ...auth(index), "X-Sinan-Form-Owner": expected },
  }), context)
  for (const signedIn of [0, -1]) {
    const changed = await readAs(signedIn, authors[1].id)
    expect(changed.status).toBe(409)
    expect(changed.headers.get("cache-control")).toBe("private, no-store")
    expect(Object.keys(await changed.json())).toEqual(["error"])
  }
  expect((await (await readAs(0, authors[0].id)).json()).mine).toEqual(payload)
  const wrongAccount = await history(new NextRequest("https://example.test/api/me/ratings", {
    headers: { ...auth(0), "X-Sinan-Form-Owner": authors[1].id },
  }))
  expect(wrongAccount.status).toBe(409)
  expect(wrongAccount.headers.get("cache-control")).toBe("private, no-store")
  expect(Object.keys(await wrongAccount.json())).toEqual(["error"])
  const mine = await ratings(0)
  expect(mine.headers.get("cache-control")).toBe("private, no-store")
  expect(await mine.json()).toEqual({
    ratings: [{ companyId, companyName: company.shortName || company.name, stars: 5, updatedAt: expect.any(String) }],
    nextCursor: null,
  })
  expect(await (await ratings(1, "?userId=" + authors[0].id)).json()).toEqual({ ratings: [], nextCursor: null })
  // Long reviews can contribute to only some dimensions. A standalone vote
  // supersedes them even when the number of unique readers remains unchanged.
  const [partial] = await db.insert(reviews).values({ companyId, authorUserId: authors[1].id, authorLabel: "匿名",
    directionScore: "4", title: "只填成长机会", content: "本地隔离数据", status: "visible",
    ratingDimensions: { growth: 2 } }).returning({ id: reviews.id })
  expect((await summary(0)).summary).toMatchObject({
    count: 2, stars: 3.5, growth: 3, leader: 3,
    dimensionCounts: { growth: 2, leader: 1, pay_worth: 1, overtime_truth: 1, promise_delivery: 1 },
  })
  expect((await submit(1)).status).toBe(200)
  expect((await summary()).summary).toMatchObject({ count: 2, stars: 5, growth: 4, dimensionCounts: { growth: 2, leader: 2 } })
  await db.delete(reviews).where(eq(reviews.id, partial.id))
  expect((await getCompanyLeaderboard()).year.leaders.find(row => row.id === companyId)).toBeUndefined()
  expect((await submit(2)).status).toBe(200)
  const leaders = await getCompanyLeaderboard()
  for (const board of [leaders.year, leaders.month]) {
    expect(board.leaders.find(row => row.id === companyId)).toMatchObject({ score: 5, reviewCount: 3 })
  }
  const guest = await summary()
  expect(guest).toMatchObject({ mine: null, summary: { count: 3, stars: 5, growth: 4, dimensionCounts: { growth: 3 } } })
  for (const author of authors) expect(JSON.stringify(guest)).not.toContain(author.id)
  const overview = await getPublicCompanyDetail(companyId)
  expect(overview).toMatchObject({ employeeStars: 5, ratingCount: 3, reviewCount: 1 })
  expect(overview?.ratingBreakdown).toEqual(payload.dimensions)
  expect(overview?.ratingDimensionCounts).toEqual(guest.summary.dimensionCounts)
  expect((await (await compare(companyId)).json()).company).toMatchObject({
    ratingCount: 3, employeeStars: 5, ratingDimensionCounts: guest.summary.dimensionCounts, ratingBreakdown: payload.dimensions,
  })
  // Updating a whole-star vote keeps the same account and denominator.
  const updated = { ...halves, stars: 4.5 }
  expect((await submit(0, updated)).status).toBe(200)
  const averages = { pay_worth: 2.8, growth: 3.2, leader: 2.8, overtime_truth: 2.5, promise_delivery: 4.8 }
  expect(await summary(0)).toMatchObject({
    mine: updated, summary: { count: 3, stars: 4.8, ...averages, dimensionCounts: guest.summary.dimensionCounts },
  })
  expect((await (await ratings(0)).json()).ratings).toMatchObject([{ companyId, stars: 4.5 }])
  expect((await (await compare(companyId)).json()).company).toMatchObject({
    employeeStars: 4.8, ratingCount: 3, ratingBreakdown: averages, ratingDimensionCounts: guest.summary.dimensionCounts,
  })
  const page = await GET(new NextRequest("https://example.test/api/companies/search?page=1&q=" + encodeURIComponent(company.name)))
  expect((await page.json()).companies).toContainEqual(expect.objectContaining({ id: companyId, employeeStars: 4.8 }))
  const reranked = await getCompanyLeaderboard()
  for (const board of [reranked.year, reranked.month]) {
    expect(board.leaders.find(row => row.id === companyId)).toMatchObject({ score: 4.83, reviewCount: 3 })
  }
  expect(overview).not.toHaveProperty("mine")
  for (const author of authors) expect(JSON.stringify(overview)).not.toContain(author.id)
  await db.update(companies).set({ reviewStatus: "rejected" }).where(eq(companies.id, companyId))
  expect((await submit(0)).status).toBe(404)
  expect((await (await ratings(0)).json()).ratings).toEqual([])
  expect((await read(new NextRequest(url, { headers: auth(-1) }), context)).status).toBe(404)
  expect((await getCompanyLeaderboard()).month.leaders.find(row => row.id === companyId)).toBeUndefined()
})

test("rankings display 4.35 as 4.4 while preserving their original score and sort precision", async () => {
  const [firm] = await db.insert(companies).values({
    name: `榜单取整-${randomUUID()}`, industry: "软件", city: "上海", reviewStatus: "reviewable",
  }).returning({ id: companies.id })
  const authors = await db.insert(users).values(Array.from({ length: 10 }, () => ({
    email: `${randomUUID()}@ranking.invalid`,
  }))).returning({ id: users.id })
  try {
    await db.insert(companyRatings).values(authors.map(({ id }, index) => ({
      companyId: firm.id, userId: id, role: "current_employee" as const, stars: index < 7 ? 4.5 : 4,
      dimensions: { pay_worth: 5, growth: 5, leader: 5, overtime_truth: 5, promise_delivery: 5 },
    })))
    const board = await getCompanyLeaderboard()
    for (const { leaders } of [board.year, board.month]) {
      expect(leaders.find(item => item.id === firm.id)).toMatchObject({ score: 4.35, displayScore: 4.4, reviewCount: 10 })
    }
  } finally {
    await db.delete(companies).where(eq(companies.id, firm.id))
    await db.delete(users).where(inArray(users.id, authors.map(row => row.id)))
  }
})

test("monthly and annual leaderboards can show twenty eligible companies", async () => {
  const firms = await db.insert(companies).values(Array.from({ length: 21 }, () => ({
    name: `榜单测试-${randomUUID()}`, industry: "软件", city: "上海", reviewStatus: "reviewable" as const,
  }))).returning({ id: companies.id })
  const authors = await db.insert(users).values(Array.from({ length: 3 }, () => ({
    email: `${randomUUID()}@ranking.invalid`,
  }))).returning({ id: users.id })
  try {
    await db.insert(companyRatings).values(firms.flatMap((firm, index) => authors.map(author => ({
      companyId: firm.id, userId: author.id, role: "current_employee" as const, stars: index === 20 ? 1 : 5,
      dimensions: { pay_worth: 5, growth: 5, leader: 5, overtime_truth: 5, promise_delivery: 5 },
    }))))
    const token = await signToken({ userId: authors[0].id, role: "user" })
    const seen = new Set<string>()
    let cursor = ""
    for (const size of [10, 10, 1]) {
      const page = await history(new NextRequest("https://example.test/api/me/ratings" + (cursor ? "?cursor=" + cursor : ""), {
        headers: { Authorization: "Bearer " + token, "X-Sinan-Form-Owner": authors[0].id },
      }))
      const { ratings, nextCursor } = await page.json()
      expect(ratings).toHaveLength(size)
      for (const item of ratings) seen.add(item.companyId)
      cursor = nextCursor
    }
    expect(cursor).toBeNull()
    expect(seen).toEqual(new Set(firms.map(row => row.id)))
    const data = await getCompanyLeaderboard()
    for (const { leaders } of [data.year, data.month]) {
      expect(leaders).toHaveLength(20)
      expect(leaders.every(row => row.score === 5 && row.reviewCount >= 3)).toBe(true)
      expect(new Set(leaders.map(row => row.id)).size).toBe(20)
    }
  } finally {
    await db.delete(companies).where(inArray(companies.id, firms.map(row => row.id)))
    await db.delete(users).where(inArray(users.id, authors.map(row => row.id)))
  }
})

test("work style stays private until five distinct accounts, then updates across company surfaces", async () => {
  const name = "风格样本" + randomUUID()
  const [company] = await db.insert(companies).values({
    name, city: "杭州", industry: "技术", reviewStatus: "reviewable",
  }).returning({ id: companies.id })
  companyId = company.id
  const authors = await db.insert(users).values(Array.from({ length: 5 }, () => ({
    email: randomUUID() + "@workstyle.invalid",
  }))).returning({ id: users.id })
  ratingAuthorIds.push(...authors.map(a => a.id))
  const tokens = await Promise.all(authors.map(a => signToken({ userId: a.id, role: "user" })))
  const url = `https://example.test/api/companies/${companyId}/ratings`
  const context = { params: Promise.resolve({ id: companyId }) }
  const payload = {
    stars: 5, role: "current_employee",
    dimensions: { pay_worth: 4, growth: 3, leader: 4, overtime_truth: 5, promise_delivery: 3 },
  }
  const stable = { pace: "S", management: "P", growth: "B", collaboration: "I" }
  const fast = { pace: "R", management: "F", growth: "G", collaboration: "C" }
  const headers = (i: number) => ({
    Authorization: "Bearer " + tokens[i], "X-Sinan-Form-Owner": authors[i].id, "Content-Type": "application/json",
  })
  const submit = (i: number, workStyle?: unknown) => save(new NextRequest(url, {
    method: "PUT", headers: headers(i), body: JSON.stringify({ ...payload, workStyle }),
  }), context)
  const mine = async (i: number) => (await (await read(new NextRequest(url, { headers: headers(i) }), context)).json()).mine

  for (const invalid of [{ pace: "R" }, { ...fast, pace: "X" }, { ...fast, name: "private" }]) {
    expect((await submit(0, invalid)).status).toBe(400)
  }
  // This account has both types of response. Its standalone answer prevails.
  await db.insert(reviews).values({
    companyId, authorUserId: authors[0].id, authorLabel: "匿名", status: "visible", title: "工作方式测试",
    directionScore: "8", content: "独立样本边界", questionnaire: {
      companyPace: "fast", managementStyle: "flexible", growthExperience: "very_fast", collaborationStyle: "cross_team",
    },
  })
  for (const i of [0, 1, 2, 3]) expect((await submit(i, i < 3 ? stable : fast)).status).toBe(200)
  expect(await mine(0)).toEqual({ ...payload, workStyle: stable })
  expect(await mine(4)).toBeNull()
  expect((await getPublicCompanyDetail(companyId))?.cbti).toBeUndefined()
  expect((await submit(0)).status).toBe(200) // An older client edits stars.
  expect((await mine(0)).workStyle).toEqual(stable)
  expect((await submit(4, fast)).status).toBe(200)

  const check = async (code: string) => {
    const boards = await getCompanyLeaderboard()
    const cards = [
      await getPublicCompanyDetail(companyId),
      boards.year.leaders.find(r => r.id === companyId),
      boards.month.leaders.find(r => r.id === companyId),
    ]
    for (const query of ["?q=" + name, "?page=1&q=" + name, "?catalog=1"]) {
      const response = await GET(new NextRequest("https://example.test/api/companies/search" + query))
      expect(response.status).toBe(200)
      cards.push((await response.json()).companies.find((c: { id: string }) => c.id === companyId))
    }
    for (const card of cards) {
      expect(card).toMatchObject({ cbti: { code, generatedBy: "derived" }, cbtiProgress: { minimum: 5, tied: false } })
      expect(JSON.stringify(card)).not.toMatch(/"workStyle"|"authorUserId"|"questionnaire"|"signals"/)
      for (const { id } of authors) expect(JSON.stringify(card)).not.toContain(id)
    }
  }
  await check("SPBI")
  // Explicit opt-out removes only this answer. The public long review still counts.
  const cleared = await submit(0, null)
  expect((await cleared.json()).mine).toEqual({ ...payload, workStyle: null })
  expect(await mine(0)).toEqual(payload)
  await check("RFGC")
  expect((await submit(4, null)).status).toBe(200)
  expect(await getPublicCompanyDetail(companyId)).toMatchObject({ ratingCount: 5, employeeStars: 5 })
  expect((await getPublicCompanyDetail(companyId))?.cbti).toBeUndefined()
})
