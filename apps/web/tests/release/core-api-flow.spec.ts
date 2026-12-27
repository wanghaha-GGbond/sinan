import { randomUUID } from "node:crypto"

import { expect, test } from "../release-fixture"
import { eq, inArray } from "drizzle-orm"

import { db } from "../../src/db/client"
import { anonymousProfiles } from "../../src/db/schema/anonymous-profiles"
import { companies } from "../../src/db/schema/companies"
import { invites } from "../../src/db/schema/invites"
import { moderationEvents } from "../../src/db/schema/moderation-events"
import { reviews } from "../../src/db/schema/reviews"
import { reviewUsefulVotes } from "../../src/db/schema/review-useful-votes"
import { users } from "../../src/db/schema/users"
import { pulseCheckins } from "../../src/db/schema/pulse-checkins"
import { hashPassword, signToken } from "../../src/lib/server/auth"
import { issueRegistrationCode } from "../../src/lib/server/registration-codes"
import { releaseTestProxyHeaders } from "../../scripts/release-network.mjs"

// Simulate a trusted proxy on the local test server; each run owns its bucket.
const testClientId = randomUUID().replaceAll("-", "")
test.use({ extraHTTPHeaders: releaseTestProxyHeaders(testClientId, process.env.RELEASE_BASE_URL) })

let inviterId = ""
let moderatorId = ""
let companyId = ""
let companyAlias = ""
let registeredUserId = ""
let reviewId = ""
let inviteCode = ""
let moderatorToken = ""

test.beforeAll(async () => {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 10)
  inviteCode = `R${suffix.slice(0, 7)}`.toUpperCase()
  const passwordHash = await hashPassword("ReleaseTest123!")
  const createdUsers = await db.insert(users).values([
    { email: `inviter-${suffix}@integration.sinan.test`, displayName: "Release Inviter", passwordHash },
    { email: `moderator-${suffix}@integration.sinan.test`, displayName: "Release Moderator", passwordHash, role: "moderator" },
  ]).returning({ id: users.id, role: users.role })
  inviterId = createdUsers[0].id
  moderatorId = createdUsers[1].id
  moderatorToken = await signToken({ userId: moderatorId, role: "moderator" })

  await db.insert(invites).values({ code: inviteCode, inviterUserId: inviterId })
  const [company] = await db.insert(companies).values({
    name: `Release Company ${suffix}`,
    shortName: `Release ${suffix}`,
    aliases: [`Alias ${suffix}`],
    city: "上海",
    industry: "软件服务",
    reviewStatus: "reviewable",
    website: "https://example.test/official",
    description: "隔离公司资料展示验收，不代表真实公司。",
  }).returning({ id: companies.id })
  companyId = company.id
  companyAlias = `Alias ${suffix}`
})

test.afterAll(async () => {
  if (reviewId) await db.delete(moderationEvents).where(eq(moderationEvents.entityId, reviewId))
  if (reviewId) await db.delete(reviewUsefulVotes).where(eq(reviewUsefulVotes.reviewId, reviewId))
  if (reviewId) await db.delete(reviews).where(eq(reviews.id, reviewId))
  if (registeredUserId) await db.delete(anonymousProfiles).where(eq(anonymousProfiles.userId, registeredUserId))
  await db.delete(invites).where(eq(invites.code, inviteCode))
  if (companyId) await db.delete(companies).where(eq(companies.id, companyId))
  const ids = [inviterId, moderatorId, registeredUserId].filter(Boolean)
  if (ids.length) await db.delete(users).where(inArray(users.id, ids))
})

test("邀请注册、评价审核公开和账号注销形成真实数据库闭环", async ({ request }) => {
  // This story performs many sequential API/DB round trips. Remote Neon
  // latency is not comparable with CI's loopback PostgreSQL container.
  if (process.env.DATABASE_ADAPTER === "neon") test.setTimeout(180_000)
  const email = `release-user-${randomUUID()}@integration.sinan.test`
  let verificationCode = ""
  // Isolated release fixtures capture delivery in memory; production delivery
  // remains enabled only through the actual provider, never a fixed-code bypass.
  await issueRegistrationCode(email, async (message) => { verificationCode = message.text.match(/\d{6}/)![0] })
  const registrationData = { email, verificationCode, password: "ReleaseTest123!", inviteCode }
  const invalid = await request.post("/api/auth/register", {
    headers: { "X-Sinan-Client": "ios" },
    data: { ...registrationData, displayName: email, yearsOfExperience: -1 },
  })
  expect(invalid.status()).toBe(400)
  const registerResponse = await request.post("/api/auth/register", {
    headers: { "X-Sinan-Client": "ios" },
    data: { ...registrationData, displayName: " 新人报到 ", jobBand: " 初级 ", yearsOfExperience: 0, trustLevel: 99 },
  })
  expect(registerResponse.status()).toBe(201)
  const registration = await registerResponse.json()
  registeredUserId = registration.user.id
  const userToken = registration.token as string
  expect(userToken).toBeTruthy()
  const [verified] = await db.select({ emailVerifiedAt: users.emailVerifiedAt, trustLevel: users.trustLevel })
    .from(users).where(eq(users.id, registeredUserId))
  expect(verified.emailVerifiedAt).not.toBeNull()
  expect(verified.trustLevel).toBe(0)
  expect(registration.user.displayName).toBe("新人报到")
  const beforeEdit = await request.get("/api/me", { headers: { Authorization: `Bearer ${userToken}` } })
  expect((await beforeEdit.json()).user).toMatchObject({ displayName: "新人报到", jobBand: "初级", yearsOfExperience: 0 })

  const profileResponse = await request.patch("/api/me/profile", {
    headers: { Authorization: `Bearer ${userToken}`, "X-Sinan-Client": "ios" },
    data: { displayName: "测试昵称", jobBand: null, yearsOfExperience: null, highlightMoment: "仅本人可见的待审核高光", declinedOffer: null },
  })
  expect(profileResponse.status()).toBe(200)
  const ownProfile = await request.get("/api/me", { headers: { Authorization: `Bearer ${userToken}` } })
  expect(ownProfile.status()).toBe(200)
  const ownData = await ownProfile.json()
  expect(ownData.user).toMatchObject({ displayName: "测试昵称", jobBand: null, yearsOfExperience: null })
  expect(ownData.user.highlightMoment).toBe("仅本人可见的待审核高光")
  const publicProfile = await request.get(`/api/users/${registeredUserId}`)
  expect(publicProfile.status()).toBe(200)
  const publicData = await publicProfile.json()
  expect(publicData.highlightMoment).toBeNull()
  expect(publicData).not.toHaveProperty("email")

  const loginResponse = await request.post("/api/auth/login", {
    headers: { "X-Sinan-Client": "ios" },
    data: { email, password: "ReleaseTest123!" },
  })
  expect(loginResponse.status()).toBe(200)
  expect((await loginResponse.json()).user.id).toBe(registeredUserId)

  const pulseHeaders = { Authorization: `Bearer ${userToken}` }
  const checkIn = await request.post("/api/me/pulse", { headers: pulseHeaders, data: { energy: 10, pressure: 1, workMinutes: 480, endMinute: 1080 } })
  expect(checkIn.status()).toBe(200)
  const personalPulse = await request.get("/api/me/pulse", { headers: pulseHeaders })
  expect(personalPulse.status()).toBe(200)
  expect(personalPulse.headers()["cache-control"]).toBe("private, no-store")
  expect((await personalPulse.json()).summary).toMatchObject({ days: 1, score: 100, workMinutes: 480 })
  const unverifiedOptIn = await request.post("/api/me/pulse", { headers: pulseHeaders, data: { energy: 10, pressure: 1, companyId, shareWithCompany: true } })
  expect(unverifiedOptIn.status()).toBe(403)
  const companyPulse = await request.get(`/api/companies/${companyId}/pulse`)
  expect(companyPulse.status()).toBe(200)
  expect((await companyPulse.json()).points).toEqual([])

  const searchResponse = await request.get(
    `/api/companies/search?q=${encodeURIComponent(`Release Company`)}`,
  )
  expect(searchResponse.status()).toBe(200)
  const search = await searchResponse.json()
  expect(search.companies.some((item: { id: string }) => item.id === companyId)).toBe(true)

  const detailBeforeReview = await request.get(`/api/companies/${companyId}`)
  expect(detailBeforeReview.status()).toBe(200)
  expect((await detailBeforeReview.json()).company.reviewCount).toBe(0)

  const reviewResponse = await request.post("/api/reviews", {
    headers: { Authorization: `Bearer ${userToken}`, "X-Sinan-Client": "ios" },
    data: {
      companyId,
      authorRole: "current_employee",
      title: "Release 真实闭环评价",
      content: "这是一条用于 staging 发布验收的真实数据库评价，验证提交、审核、公开与注销流程。",
      directionScore: 8,
      jobTitle: "测试工程师",
    },
  })
  expect(reviewResponse.status()).toBe(201)
  const submitted = await reviewResponse.json()
  reviewId = submitted.review.id
  expect(submitted.review.status).toBe("pending_review")
  expect(submitted.review.ratingDimensions).toBeNull()

  const queueResponse = await request.get("/api/moderation/reviews", {
    headers: { Authorization: `Bearer ${moderatorToken}`, "X-Sinan-Client": "ios" },
  })
  expect(queueResponse.status()).toBe(200)
  const queue = await queueResponse.json()
  expect(queue.reviews.some((item: { id: string }) => item.id === reviewId)).toBe(true)

  const moderationResponse = await request.patch(`/api/moderation/reviews/${reviewId}`, {
    headers: { Authorization: `Bearer ${moderatorToken}`, "X-Sinan-Client": "ios" },
    data: { action: "approve" },
  })
  expect(moderationResponse.status()).toBe(200)

  const publicResponse = await request.get(`/api/companies/${companyId}/reviews`)
  expect(publicResponse.status()).toBe(200)
  const publicReviews = await publicResponse.json()
  expect(publicReviews.reviews.some((item: { id: string }) => item.id === reviewId)).toBe(true)

  const usefulResponse = await request.post(`/api/reviews/${reviewId}/useful`, {
    headers: { Authorization: `Bearer ${userToken}`, "X-Sinan-Client": "ios" },
    data: { useful: true },
  })
  expect(usefulResponse.status()).toBe(200)
  expect(await usefulResponse.json()).toMatchObject({
    usefulCount: 1,
    isUsefulByCurrentUser: true,
  })

  const detailAfterReview = await request.get(`/api/companies/${companyId}`)
  expect(detailAfterReview.status()).toBe(200)
  const publicCompany = (await detailAfterReview.json()).company
  expect(publicCompany.reviewCount).toBe(1)
  expect(publicCompany.directionScore).toBe(8)

  const catalogResponse = await request.get("/api/companies/search?catalog=1")
  expect(catalogResponse.status()).toBe(200)
  const catalog = (await catalogResponse.json()).companies
  expect(catalog).toContainEqual(expect.objectContaining({ id: companyId, reviewCount: 1, directionScore: 8 }))
  const byAlias = await request.get(`/api/companies/search?q=${encodeURIComponent(companyAlias)}`)
  expect((await byAlias.json()).companies[0]).toMatchObject({ id: companyId })

  const companyPageResponse = await request.get(`/company/${companyId}`)
  expect(companyPageResponse.status()).toBe(200)
  const companyPageHtml = await companyPageResponse.text()
  expect(companyPageHtml).toContain("Release 真实闭环评价")
  expect(companyPageHtml).not.toContain("MVP mock")

  const reviewsPageResponse = await request.get(`/company/${companyId}/reviews`)
  expect(reviewsPageResponse.status()).toBe(200)
  expect(await reviewsPageResponse.text()).toContain("Release 真实闭环评价")

  const reviewPageResponse = await request.get(`/company/${companyId}/reviews/${reviewId}`)
  expect(reviewPageResponse.status()).toBe(200)
  const reviewPageHtml = await reviewPageResponse.text()
  expect(reviewPageHtml).toContain("Release 真实闭环评价")
  expect(reviewPageHtml).toContain("首发 Beta 暂不开放公开追问")

  // Research is internal, not another personal account feature. Registration
  // must not grant access to its database or published source records.
  for (const token of [null, userToken]) {
    for (const path of ["/api/research", "/api/research/bytedance"]) {
      const response = await request.get(path, token ? { headers: { Authorization: `Bearer ${token}` } } : {})
      expect(response.status()).toBe(404)
      expect(response.headers()["cache-control"]).toContain("no-store")
      expect(await response.json()).toEqual({ error: "Not found" })
    }
  }

  const deleteResponse = await request.delete("/api/me/account", {
    headers: { Authorization: `Bearer ${userToken}`, "X-Sinan-Client": "ios" },
    data: { confirmation: "DELETE" },
  })
  expect(deleteResponse.status()).toBe(200)
  expect(await db.select().from(pulseCheckins).where(eq(pulseCheckins.userId, registeredUserId))).toEqual([])

  const [reviewAfterDeletion] = await db
    .select({ authorUserId: reviews.authorUserId, anonymousProfileId: reviews.anonymousProfileId })
    .from(reviews)
    .where(eq(reviews.id, reviewId))
    .limit(1)
  expect(reviewAfterDeletion.authorUserId).toBeNull()
  expect(reviewAfterDeletion.anonymousProfileId).toBeNull()

  const [userAfterDeletion] = await db
    .select({ email: users.email, phone: users.phone, passwordHash: users.passwordHash, status: users.status })
    .from(users)
    .where(eq(users.id, registeredUserId))
    .limit(1)
  expect(userAfterDeletion).toMatchObject({ email: null, phone: null, passwordHash: null, status: "deleted" })

  const sessionAfterDeletion = await request.get("/api/auth/me", {
    headers: { Authorization: `Bearer ${userToken}`, "X-Sinan-Client": "ios" },
  })
  expect(sessionAfterDeletion.status()).toBe(200)
  expect((await sessionAfterDeletion.json()).user).toBeNull()
})
