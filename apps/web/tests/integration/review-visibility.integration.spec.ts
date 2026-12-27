import { randomUUID } from "node:crypto"
import { and, eq, inArray, isNull, sql } from "drizzle-orm"
import { NextRequest } from "next/server"
import { test, expect } from "../database-fixture"
import { db } from "../../src/db/client"
import { companies } from "../../src/db/schema/companies"
import { reviewReports } from "../../src/db/schema/review-reports"
import { anonymousProfiles } from "../../src/db/schema/anonymous-profiles"
import { POST as reportReview } from "../../src/app/api/reviews/[reviewId]/reports/route"
import { POST as markReview } from "../../src/app/api/reviews/[reviewId]/useful/route"
import { reviewAuthorBlocks } from "../../src/db/schema/review-author-blocks"
import { reviews } from "../../src/db/schema/reviews"
import { companyReviewNeighbors } from "../../src/lib/server/company-review-page"
import { findPublicReview } from "../../src/lib/server/public-review-query"
import { GET as companyHistory } from "../../src/app/api/companies/[id]/reviews/route"
import { GET as list } from "../../src/app/api/reviews/route"
import { GET as detail } from "../../src/app/api/reviews/[reviewId]/route"
import { GET as discussions } from "../../src/app/api/reviews/[reviewId]/discussions/route"
import { users } from "../../src/db/schema/users"
import { reviewDiscussions } from "../../src/db/schema/review-discussions"
import { discussionUsefulVotes } from "../../src/db/schema/discussion-useful-votes"
import { signToken } from "../../src/lib/server/auth"
import { GET as dashboard } from "../../src/app/api/me/route"
import { GET as personalReviews } from "../../src/app/api/me/reviews/route"
import { DELETE as deleteAccount } from "../../src/app/api/me/account/route"
import { POST as vote } from "../../src/app/api/review-discussions/[discussionId]/useful/route"
import type { MyReview } from "../../src/lib/my-reviews"

test("personal review pages keep microsecond and UUID boundaries and exclude other accounts", async () => {
  const [company] = await db.insert(companies).values({ name: `Paging ${randomUUID()}`, city: "杭州", industry: "软件", reviewStatus: "reviewable" }).returning()
  const accounts = await db.insert(users).values([0, 1].map(() => ({ email: `${randomUUID()}@fixture.test` }))).returning()
  try {
    const common = { companyId: company.id, authorUserId: accounts[0].id, authorLabel: "匿名", title: "评价", content: "测试记录", directionScore: "8", usefulCount: 1 }
    const statuses = ["pending_review", "visible", "limited_visible", "hidden", "rejected"] as const
    const ordered = Array.from({ length: 25 }, (_, i) => ({
      ...common, id: randomUUID(), title: `我的评价 ${i}`, status: statuses[i % statuses.length],
      // First page ends in the middle of a same-microsecond pair.
      micros: Math.floor(i / 2),
    })).sort((a, b) => b.micros - a.micros || (a.id > b.id ? -1 : 1))
    await db.insert(reviews).values(ordered.map(({ micros, ...fields }) => ({
      ...fields, createdAt: sql`timestamptz '2025-01-01T00:00:00Z' + ${micros}::int * interval '1 microsecond'`,
    })))
    await db.insert(reviews).values([{ ...common, deletedAt: new Date() }, { ...common, authorUserId: accounts[1].id }])
    const tokens = await Promise.all(accounts.map(a => signToken({ userId: a.id, role: "user" })))
    const req = (path: string, token = tokens[0]) => new NextRequest(`https://fixture.test${path}`, { headers: { Authorization: `Bearer ${token}` } })
    const head = await dashboard(req("/api/me"))
    expect(head.status).toBe(200)
    const first = await head.json()
    expect(first.user.usefulCount).toBe(25)
    expect(first.myReviews.map((r: MyReview) => r.id)).toEqual(ordered.slice(0, 20).map(r => r.id))
    expect(typeof first.myReviewsNextCursor).toBe("string")
    await db.insert(reviews).values(common)
    const next = `/api/me/reviews?cursor=${first.myReviewsNextCursor}`
    // The other tab changed the shared login after this profile was opened.
    for (const [path, handler] of [["/api/me", dashboard], [next, personalReviews]] as const) {
      const switched = req(path, tokens[1])
      switched.headers.set("X-Sinan-Form-Owner", accounts[0].id)
      const conflict = await handler(switched)
      expect(conflict.status).toBe(409)
      expect(conflict.headers.get("cache-control")).toContain("no-store")
      expect(Object.keys(await conflict.json())).toEqual(["error"])
    }
    const current = req(next)
    current.headers.set("X-Sinan-Form-Owner", accounts[0].id)
    const second = await personalReviews(current)
    expect(second.status).toBe(200)
    expect(second.headers.get("cache-control")).toContain("no-store")
    const tail = await second.json()
    expect(tail.reviews.map((r: MyReview) => r.id)).toEqual(ordered.slice(20).map(r => r.id))
    expect(tail.nextCursor).toBeNull()
    const history: MyReview[] = [...first.myReviews, ...tail.reviews]
    expect(history.map(({ title, status, canOpenPublicDetail }) => ({ title, status, canOpenPublicDetail })))
      .toEqual(ordered.map(({ title, status }) => ({
        title, status, canOpenPublicDetail: status === "visible" || status === "limited_visible",
      })))
    expect((await (await personalReviews(req(next, tokens[1]))).json()).reviews).toEqual([])
    expect((await personalReviews(req(next, "invalid-fixture"))).status).toBe(401)
    expect((await personalReviews(req("/api/me/reviews?cursor=invalid"))).status).toBe(400)
  } finally {
    await db.delete(reviews).where(eq(reviews.companyId, company.id))
    await db.delete(companies).where(eq(companies.id, company.id))
    await db.delete(users).where(inArray(users.id, accounts.map(a => a.id)))
  }
})

test("private history retains records without linking inaccessible reviews or leaking author keys", async () => {
  const [author] = await db.insert(users).values({ email: `${randomUUID()}@fixture.test` }).returning()
  const [company] = await db.insert(companies).values({ name: randomUUID(), city: "杭州", industry: "软件", reviewStatus: "reviewable" }).returning()
  try {
    const [profile] = await db.insert(anonymousProfiles).values({
      userId: author.id, scopeType: "company", scopeId: company.id, displayLabel: "匿名",
    }).returning()
    const hash = randomUUID()
    await db.insert(reviews).values({
      companyId: company.id, status: "limited_visible", authorLabel: "匿名", authorUserId: author.id,
      anonymousProfileId: profile.id, authorFingerprintHash: hash, title: "可辨认的标题",
      directionScore: "8", content: "私密正文", maskedContent: "公开正文",
    })
    const token = await signToken({ userId: author.id, role: "user" })
    async function check(linked: boolean) {
      const res = await personalReviews(new NextRequest("https://fixture.test/api/me/reviews", {
        headers: { Authorization: `Bearer ${token}`, "X-Sinan-Form-Owner": author.id },
      }))
      expect(res.status).toBe(200)
      const { reviews: rows } = await res.json()
      expect(rows).toEqual([expect.objectContaining({
        title: "可辨认的标题", status: "limited_visible", canOpenPublicDetail: linked,
      })])
      for (const key of ["content", "maskedContent", "moderationReason", "authorUserId", "anonymousProfileId", "authorFingerprintHash"]) {
        expect(rows[0]).not.toHaveProperty(key)
      }
    }
    await check(true)
    for (const key of [{ blockedAnonymousProfileId: profile.id }, { blockedAuthorFingerprintHash: hash }, { blockedAuthorUserId: author.id }]) {
      await db.insert(reviewAuthorBlocks).values({ blockerUserId: author.id, ...key })
      await check(false)
      await db.delete(reviewAuthorBlocks).where(eq(reviewAuthorBlocks.blockerUserId, author.id))
    }
    await check(true)
    await db.update(companies).set({ reviewStatus: "pending_review" }).where(eq(companies.id, company.id))
    await check(false)
    await db.update(companies).set({ reviewStatus: "reviewable", deletedAt: new Date() }).where(eq(companies.id, company.id))
    await check(false)
  } finally {
    await db.delete(reviewAuthorBlocks).where(eq(reviewAuthorBlocks.blockerUserId, author.id))
    await db.delete(reviews).where(eq(reviews.authorUserId, author.id))
    await db.delete(anonymousProfiles).where(eq(anonymousProfiles.userId, author.id))
    await db.delete(companies).where(eq(companies.id, company.id))
    await db.delete(users).where(eq(users.id, author.id))
  }
})

test("parallel discussion votes, repeated requests and removals keep the public count exact", async () => {
  const [company] = await db.insert(companies).values({ name: `Votes ${randomUUID()}`, city: "杭州", industry: "软件", reviewStatus: "reviewable" }).returning()
  const accounts = await db.insert(users).values(Array.from({ length: 6 }, () => ({ email: `${randomUUID()}@fixture.test` }))).returning()
  const [review] = await db.insert(reviews).values({ companyId: company.id, authorLabel: "匿名", title: "讨论投票", content: "隔离测试", status: "visible", directionScore: "8" }).returning()
  const [thread] = await db.insert(reviewDiscussions).values({ reviewId: review.id, companyId: company.id, type: "question", authorLabel: "同事", content: "讨论", status: "visible", visibleToPublic: true }).returning()
  try {
    const tokens = await Promise.all(accounts.map(a => signToken({ userId: a.id, role: "user" })))
    const cast = (token: string, useful: boolean) => vote(new NextRequest("https://fixture.test/api/vote", {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ useful }),
    }), { params: Promise.resolve({ discussionId: thread.id }) })
    const verify = async (expected: number) => {
      const [stored] = await db.select().from(reviewDiscussions).where(eq(reviewDiscussions.id, thread.id))
      const active = await db.select().from(discussionUsefulVotes).where(and(eq(discussionUsefulVotes.discussionId, thread.id), isNull(discussionUsefulVotes.deletedAt), eq(discussionUsefulVotes.useful, true)))
      expect(stored.usefulCount).toBe(expected)
      expect(active).toHaveLength(expected)
    }
    const additions = await Promise.all([...tokens, tokens[0]].map(t => cast(t, true)))
    expect(additions.map(r => r.status)).toEqual(additions.map(() => 200))
    await verify(6)
    const removals = await Promise.all([0, 0, 1, 2].map(i => cast(tokens[i], false)))
    expect(removals.map(r => r.status)).toEqual([200, 200, 200, 200])
    await verify(3)
    expect(await (await cast(tokens[0], true)).json()).toEqual({ usefulCount: 4, isUsefulByCurrentUser: true })
    await verify(4)
    expect(await db.select({ id: discussionUsefulVotes.id }).from(discussionUsefulVotes)
      .where(eq(discussionUsefulVotes.discussionId, thread.id))).toHaveLength(6)
    await db.update(reviewDiscussions).set({ visibleToPublic: false }).where(eq(reviewDiscussions.id, thread.id))
    expect((await cast(tokens[1], true)).status).toBe(403)
    await verify(4)
    await db.update(reviewDiscussions).set({ visibleToPublic: true }).where(eq(reviewDiscussions.id, thread.id))
    const [removed, simultaneousVote, otherVote] = await Promise.all([
      deleteAccount(new NextRequest("https://fixture.test/api/me/account", { method: "DELETE",
        headers: { Authorization: `Bearer ${tokens[0]}`, "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "DELETE" }) })),
      cast(tokens[0], true), cast(tokens[1], true),
    ])
    expect(removed.status).toBe(200)
    expect(removed.headers.get("set-cookie")).toMatch(/auth_token=;/)
    expect([200, 401]).toContain(simultaneousVote.status)
    expect(otherVote.status).toBe(200)
    expect((await cast(tokens[0], true)).status).toBe(401)
    await verify(4)
  } finally {
    await db.delete(discussionUsefulVotes).where(eq(discussionUsefulVotes.discussionId, thread.id))
    await db.delete(reviewDiscussions).where(eq(reviewDiscussions.id, thread.id))
    await db.delete(reviews).where(eq(reviews.id, review.id))
    await db.delete(companies).where(eq(companies.id, company.id))
    await db.delete(users).where(inArray(users.id, accounts.map(a => a.id)))
  }
})

test("nonpublic companies hide reviews from direct, global-list and discussion API paths", async () => {
  const [company] = await db.insert(companies).values({ name: `Visibility ${randomUUID()}`, city: "杭州", industry: "软件", reviewStatus: "reviewable" }).returning()
  try {
    const [review] = await db.insert(reviews).values({ companyId: company.id, authorLabel: "匿名同事", title: "父公司可见性测试", content: "隔离测试内容，不使用正式账号和生产数据。", directionScore: "8", status: "visible" }).returning()
    const request = (path: string) => new NextRequest(`https://example.test${path}`, { headers: { Authorization: "Bearer invalid-anonymous-fixture" } })
    const params = { params: Promise.resolve({ reviewId: review.id }) }
    expect(await findPublicReview(review.id)).not.toBeNull()
    expect((await detail(request(`/api/reviews/${review.id}`), params)).status).toBe(200)
    for (const patch of [{ reviewStatus: "rejected" as const }, { reviewStatus: "pending_review" as const }, { reviewStatus: "reviewable" as const, deletedAt: new Date() }]) {
      await db.update(companies).set(patch).where(eq(companies.id, company.id))
      expect(await findPublicReview(review.id)).toBeNull()
      expect((await detail(request(`/api/reviews/${review.id}`), params)).status).toBe(404)
      expect((await discussions(request(`/api/reviews/${review.id}/discussions`), params)).status).toBe(404)
      const response = await list(request(`/api/reviews?companyId=${company.id}`))
      expect(response.status).toBe(200)
      expect((await response.json()).reviews).toEqual([])
    }
  } finally {
    await db.delete(reviews).where(eq(reviews.companyId, company.id))
    await db.delete(companies).where(eq(companies.id, company.id))
  }
})

test("company review pages preserve microseconds and ordering in both sorts, including ties and masked entries", async () => {
  const [company] = await db.insert(companies).values({ name: "分页 " + randomUUID(), city: "北京", industry: "软件", reviewStatus: "reviewable" }).returning()
  const [viewer] = await db.insert(users).values({ email: randomUUID() + "@example.test" }).returning()
  try {
    const common = { companyId: company.id, authorUserId: viewer.id, authorLabel: "匿名", title: "隔离测试", content: "原文", directionScore: "8" }
    const items = Array.from({ length: 61 }, (_, index) => ({
      ...common, id: randomUUID(), micros: Math.floor(index / 3), usefulCount: index % 2,
    }))
    await db.insert(reviews).values(items.map(({ micros, ...item }, index) => ({
      ...item, status: index === 3 ? "limited_visible" as const : "visible" as const,
      maskedContent: index === 3 ? "已脱敏" : null,
      createdAt: sql`timestamptz '2026-01-01T00:00:00Z' + ${micros}::int * interval '1 microsecond'`,
    })))
    await db.insert(reviews).values([{ ...common, status: "pending_review" }, { ...common, status: "visible", deletedAt: new Date() }])
    const token = await signToken({ userId: viewer.id, role: viewer.role })
    const page = (sort: string, cursor: string) => companyHistory(
      new NextRequest("https://fixture.test/api/companies/" + company.id + "/reviews?" + new URLSearchParams({ sort, cursor, limit: "12" }),
        { headers: { Authorization: "Bearer " + token } }),
      { params: Promise.resolve({ id: company.id }) },
    )
    for (const sort of ["latest", "useful"] as const) {
      const expected = [...items].sort((a, b) =>
        (sort === "useful" ? b.usefulCount - a.usefulCount : 0) || b.micros - a.micros || (a.id < b.id ? 1 : -1))
      const seen: string[] = []
      let cursor = ""
      for (const size of [12, 12, 12, 12, 12, 1]) {
        const result = await page(sort, cursor)
        expect(result.status).toBe(200)
        expect(result.headers.get("Cache-Control")).toContain("no-store")
        const data = await result.json()
        expect(data.reviews).toHaveLength(size)
        for (const row of data.reviews) {
          if (row.id === items[3].id) expect(row.content).toBe("已脱敏")
          expect(row).not.toHaveProperty("authorUserId")
          seen.push(row.id)
        }
        cursor = data.nextCursor ?? ""
        if (seen.length === 12) expect((await page(sort === "latest" ? "useful" : "latest", cursor)).status).toBe(400)
      }
      expect(seen).toEqual(expected.map(item => item.id))
      expect(cursor).toBe("")
      for (const index of [0, 54, 60]) {
        const { prevReview, nextReview, related } = await companyReviewNeighbors(
          company.id, seen[index], { sort, filter: "all", tag: "" }, viewer.id,
        )
        expect(prevReview?.id).toBe(seen[index - 1])
        expect(nextReview?.id).toBe(seen[index + 1])
        expect(related).toHaveLength(3)
        for (const item of related) {
          expect(Object.keys(item).sort()).toEqual(["helpful", "id", "jobCategory", "score", "shortComment"])
          expect([prevReview?.id, seen[index], nextReview?.id]).not.toContain(item.id)
        }
      }
    }
    expect((await page("latest", "not-valid")).status).toBe(400)
  } finally {
    await db.delete(reviews).where(eq(reviews.companyId, company.id))
    await db.delete(users).where(eq(users.id, viewer.id))
    await db.delete(companies).where(eq(companies.id, company.id))
  }
})

test("company filters search beyond the first batch without disclosing hidden text, tags or blocked authors", async () => {
  const [company] = await db.insert(companies).values({ name: "筛选 " + randomUUID(), city: "北京", industry: "软件", reviewStatus: "reviewable" }).returning()
  const [reader, author] = await db.insert(users).values([0, 1].map(() => ({ email: randomUUID() + "@example.test" }))).returning()
  try {
    const common = { companyId: company.id, authorLabel: "匿名", title: "体验", content: "沟通顺畅", directionScore: "8", status: "visible" as const }
    const tag = "工作|节奏"
    const questionnaire = { tags: ["", 23, "  " + tag + "  "] }
    await db.insert(reviews).values(Array.from({ length: 15 }, () => ({ ...common, usefulCount: 22 })))
    await db.insert(reviews).values(Array.from({ length: 14 }, () => ({
      ...common, authorUserId: author.id, title: "工资", usefulCount: 33, directionScore: "3", questionnaire,
    })))
    await db.insert(reviewAuthorBlocks).values({ blockerUserId: reader.id, blockedAuthorUserId: author.id })
    const [zero, boundary, masked] = await db.insert(reviews).values([
      { ...common, usefulCount: 5, directionScore: "0", content: "调整薪酬", questionnaire },
      { ...common, usefulCount: 4, directionScore: "6.5", questionnaire },
      { ...common, status: "limited_visible", usefulCount: 2, directionScore: "6.6", content: "未公开", maskedContent: "调薪", questionnaire },
      { ...common, status: "limited_visible", content: "保密工资", maskedContent: "公开" },
      { ...common, status: "limited_visible", content: "保密奖金", maskedContent: null },
      { ...common, questionnaire: { tags: "损坏数据" } },
      { ...common, questionnaire: { tags: ["1","2","3","4","5","6","7","8",tag] } },
      { ...common, status: "pending_review", title: "薪资", directionScore: "1", questionnaire },
      { ...common, deletedAt: new Date(), title: "薪资", directionScore: "1", questionnaire },
    ]).returning()
    const token = await signToken({ userId: reader.id, role: reader.role })
    const get = (query: Record<string, string>) => companyHistory(
      new NextRequest("https://fixture.test/api/companies/" + company.id + "/reviews?" + new URLSearchParams(query),
        { headers: { Authorization: "Bearer " + token } }),
      { params: Promise.resolve({ id: company.id }) },
    )
    const ids = async (query: Record<string, string>) => {
      const result = await get(query)
      expect(result.status).toBe(200)
      const data = await result.json()
      expect(data.nextCursor).toBeNull()
      return data.reviews.map((row: { id: string }) => row.id)
    }
    const first = await (await get({ limit: "12" })).json()
    expect(first.reviews).toHaveLength(12)
    expect(first.reviews.every((row: { usefulCount: number }) => row.usefulCount === 22)).toBe(true)
    expect(await ids({ filter: "low" })).toEqual([zero.id, boundary.id])
    expect(await ids({ filter: "salary" })).toEqual([zero.id, masked.id])
    expect(await ids({ tag })).toEqual([zero.id, boundary.id, masked.id])
    for (const sort of ["latest", "useful"] as const) {
      const query = { sort, filter: "salary", tag }
      const result = await (await get({ ...query, limit: "1" })).json()
      expect(result.reviews).toHaveLength(1)
      const cursor = result.nextCursor
      expect(cursor).toBeTruthy()
      const last = await ids({ ...query, cursor })
      const adjacent = await companyReviewNeighbors(company.id, result.reviews[0].id, { sort, filter: "salary", tag }, reader.id)
      expect(adjacent.prevReview).toBeUndefined()
      expect(adjacent.nextReview?.id).toBe(last[0])
      expect(adjacent.related).toEqual([])
      expect([result.reviews[0].id, ...last].sort()).toEqual([zero.id, masked.id].sort())
      expect((await get({ ...query, cursor, filter: "low" })).status).toBe(400)
      expect((await get({ ...query, cursor, tag: "其他" })).status).toBe(400)
      expect((await get({ sort, cursor })).status).toBe(400)
    }
    expect((await get({ filter: "secret" })).status).toBe(400)
    expect((await get({ tag: "长".repeat(41) })).status).toBe(400)
  } finally {
    await db.delete(reviews).where(eq(reviews.companyId, company.id))
    await db.delete(users).where(inArray(users.id, [reader.id, author.id]))
    await db.delete(companies).where(eq(companies.id, company.id))
  }
})

test("reports and helpful votes require the original viewer, and shared devices cannot fetch a previous reason", async () => {
  const [company] = await db.insert(companies).values({ name: randomUUID(), city: "杭州", industry: "软件", reviewStatus: "reviewable" }).returning()
  const [user] = await db.insert(users).values({ email: randomUUID() + "@example.test" }).returning()
  const [review] = await db.insert(reviews).values({ companyId: company.id, authorLabel: "匿名", title: "评价", content: "测试", directionScore: "7", status: "visible" }).returning()
  try {
    const token = await signToken({ userId: user.id, role: user.role })
    const fingerprint = randomUUID()
    const params = { params: Promise.resolve({ reviewId: review.id }) }
    const request = (owner: string, signedIn: boolean, reason = "privacy") => new NextRequest("https://example.test/api/reviews/" + review.id + "/reports", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + (signedIn ? token : "invalid-anonymous-fixture"),
        "X-Sinan-Form-Owner": owner, "X-Sinan-Fingerprint": fingerprint,
      },
      body: JSON.stringify({ reason, note: "仅隔离测试使用", useful: true }),
    })
    const expiredApp = request("guest", false)
    expiredApp.headers.set("X-Sinan-Client", "ios")
    expect((await reportReview(expiredApp, params)).status).toBe(401)
    expect((await reportReview(request("guest", true), params)).status).toBe(409)
    expect((await reportReview(request(user.id, false), params)).status).toBe(409)
    expect((await markReview(request(randomUUID(), true), params)).status).toBe(409)
    expect(await db.select().from(reviewReports).where(eq(reviewReports.reviewId, review.id))).toHaveLength(0)
    for (const signedIn of [true, false]) {
      const owner = signedIn ? user.id : "guest"
      const created = await reportReview(request(owner, signedIn), params)
      expect(created.status).toBe(201)
      expect(await created.json()).toMatchObject({ reviewId: review.id, status: "open", reason: "privacy" })
      const duplicate = await reportReview(request(owner, signedIn, "other"), params)
      expect(duplicate.status).toBe(200)
      const receipt = await duplicate.json()
      expect(receipt).toMatchObject({ reviewId: review.id, alreadyReported: true })
      expect(receipt).not.toHaveProperty("note")
      if (!signedIn) expect(receipt).not.toHaveProperty("reason")
    }
    expect(await db.select().from(reviewReports).where(eq(reviewReports.reviewId, review.id))).toHaveLength(2)
    await db.update(reviews).set({ status: "pending_review" }).where(eq(reviews.id, review.id))
    expect((await reportReview(request(user.id, true), params)).status).toBe(404)
  } finally {
    await db.delete(reviewReports).where(eq(reviewReports.reviewId, review.id))
    await db.delete(anonymousProfiles).where(eq(anonymousProfiles.scopeId, review.id))
    await db.delete(reviews).where(eq(reviews.id, review.id))
    await db.delete(companies).where(eq(companies.id, company.id))
    await db.delete(users).where(eq(users.id, user.id))
  }
})
