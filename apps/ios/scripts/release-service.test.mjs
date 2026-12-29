import assert from "node:assert/strict"
import test from "node:test"
import { inspectService } from "./check-release-service.mjs"

const support = "service@example.test"
const fixture = {
  "/api/health/ready": { status: "ready", database: "reachable", configuration: "valid", schema: "compatible", release: "release", authContract: 2, features: { forumAuthorBlocks: true, workplacePosition: true, companyInsights: true, reviewComments: true, reviewCommentIdempotency: true, privateSalaryRange: true, workplaceAuthorBlocks: true, halfStarRatings: true } },
  "/api/config/register": { emailVerificationRequired: true, emailDeliveryAvailable: true, inviteRequired: true },
  "/api/auth/me": { user: null },
  "/api/forum/posts": { posts: [] },
  "/api/companies/search?page=1": { companies: [{ id: "1" }] },
  "/legal/privacy": "在场隐私政策 薪资区间 mailto:" + support,
  "/legal/terms": "在场用户协议",
  "/support": "帮助与内容安全 mailto:" + support,
}

async function check(overrides = {}) {
  return inspectService(async (url, init) => {
    const path = url.slice("https://sinanapp.cn".length)
    assert.equal(url, "https://sinanapp.cn" + path)
    assert.equal(init.method, "GET")
    assert.equal(init.redirect, "error")
    assert.equal(init.credentials, "omit")
    const value = { ...fixture, ...overrides }[path]
    if (value instanceof Error) throw value
    return typeof value === "string" ? new Response(value, { headers: { "Content-Type": "text/html; charset=UTF-8" } })
      : Response.json(value)
  }, support)
}

test("public probes are anonymous and read-only, and identify invite-only registration", async () => {
  const results = await check()
  assert.equal(results.length, Object.keys(fixture).length)
  assert.ok(results.every(r => !r.error))
  assert.equal(results.find(r => r.path === "/api/config/register").inviteRequired, true)
})

test("a login shell, unavailable mail, private data and offline help pages cannot pass", async () => {
  const results = await check({
    "/api/health/ready": "<html>Sign in</html>", "/api/auth/me": { user: { id: "sensitive" } },
    "/api/forum/posts": { posts: [{ status: "pending_review" }] },
    "/api/config/register": { ...fixture["/api/config/register"], emailDeliveryAvailable: false },
    "/support": new Error("private details"), "/legal/privacy": "在场隐私政策",
  })
  assert.equal(results.filter(r => r.error).length, 6)
  assert.doesNotMatch(JSON.stringify(results), /sensitive|private details/)
})

test("the deployed backend must include company insights and workplace position verification for this client", async () => {
  const results = await check({ "/api/health/ready": { ...fixture["/api/health/ready"], features: { forumAuthorBlocks: true } } })
  assert.deepEqual(results.filter(r => r.error).map(r => r.path), ["/api/health/ready"])
})

test("an older service or policy cannot pass as ready for the current iPhone app", async () => {
  const ready = fixture["/api/health/ready"]
  for (const key of ["privateSalaryRange", "reviewCommentIdempotency", "workplaceAuthorBlocks", "halfStarRatings"]) {
    const results = await check({ "/api/health/ready": { ...ready, features: { ...ready.features, [key]: undefined } } })
    assert.deepEqual(results.filter(r => r.error).map(r => r.path), ["/api/health/ready"])
  }
  const oldPolicy = await check({ "/legal/privacy": "在场隐私政策 mailto:" + support })
  assert.deepEqual(oldPolicy.filter(r => r.error).map(r => r.path), ["/legal/privacy"])
})
