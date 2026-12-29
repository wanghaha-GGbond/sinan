const { test, expect } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const user = { id: "viewer", displayName: "测试成员", role: "user", trustLevel: 1 }
const id = "10000000-0000-4000-8000-000000000002"
const current = { companyId: id, name: "任职公司示例", status: "verified", relationship: "current" }
const other = { ...current, companyId: "10000000-0000-4000-8000-000000000003" }
const company = {
  id, name: current.name, city: "上海", industry: "软件",
  registeredName: null, shortName: null, englishName: null, aliases: null, size: null, financingStage: null,
  website: null, logoUrl: null, description: null, businessStatus: null, foundedDate: null,
  legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null,
  reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
}

// Serve only the exported app and in-memory GET responses. No user writes.
async function profile(page, workplaces) {
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  const owners = [], errors = []
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", async route => {
    const request = route.request()
    const { origin, pathname } = new URL(request.url())
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (request.method() === "GET") {
      const send = json => route.fulfill({ headers, json })
      if (pathname === "/api/auth/me") return send({ user: workplaces ? user : null })
      if (pathname === "/api/me/ratings") return send({ ratings: [], nextCursor: null })
      if (pathname === "/api/forum/notifications") return send({ unreadCount: 0 })
      if (pathname === "/api/forum/follows") return send({ companyIds: [] })
      if (pathname === "/api/workplaces") {
        owners.push(request.headers()["x-sinan-form-owner"])
        return send({ workplaces: await workplaces })
      }
      if (pathname === "/api/companies/search") return send({ companies: [], total: 0, cities: [], nextPage: null })
      if (pathname === "/api/companies/" + id) return send({ company })
      if (pathname === "/api/companies/" + id + "/ratings") return send({ mine: null, summary: { count: 0, stars: null } })
      if (origin === "https://app.example.test") {
        if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (/^\/(assets|_expo)\//.test(pathname)) return route.fulfill({ path: path.join(build, pathname) })
        if (pathname === "/favicon.ico") return route.abort()
      }
    }
    errors.push(request.method() + " " + pathname)
    return route.abort()
  })
  await page.goto("/me")
  await expect(page.getByText(workplaces ? user.displayName : "登录在场", { exact: true })).toBeVisible()
  const rate = page.getByRole("link", { name: "给我的公司打分", exact: true })
  const persona = page.getByRole("link", { name: "测测我的工位人设", exact: true })
  await expect(rate).toHaveCount(1)
  expect(owners).toEqual([])
  return { rate, persona, errors, owners }
}

test("profile gives the rating and persona cards equal space on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const { rate, persona, errors, owners } = await profile(page)
  await expect(rate).toHaveAttribute("href", /\/search\?intent=rate$/)
  await expect(rate).toContainText("6 项星评 · 4 道工作风格选答")
  await expect(persona).toHaveAttribute("href", /\/cbti$/)
  for (let appearance = 0; appearance < 2; appearance++) {
    if (appearance) await page.getByLabel("深色模式", { exact: true }).tap()
    const a = await rate.boundingBox(), b = await persona.boundingBox()
    const star = await rate.getByTestId("rating-star").boundingBox()
    expect(star.width).toBeGreaterThanOrEqual(48)
    // Foreground SVGs need to be painted above the absolutely positioned glass.
    expect(await rate.getByTestId("rating-star").evaluate(el => getComputedStyle(el).position)).toBe("relative")
    expect(a.y + a.height).toBeLessThan(b.y)
    expect(a.height).toBeGreaterThanOrEqual(64)
    expect(a.width).toEqual(b.width)
    expect(a.x + a.width).toBeLessThanOrEqual(320)
  }
  await rate.tap()
  await expect(page.getByText("选择公司", { exact: true })).toBeVisible()
  expect(owners).toEqual([])
  expect(errors).toEqual([])
})

test("one verified current employer opens its scorecard without exposing employment details in the URL", async ({ page }) => {
  const { rate, errors, owners } = await profile(page, [current, { ...other, relationship: "former" }])
  await rate.tap()
  await expect(page).toHaveURL("https://app.example.test/company/" + id + "/ratings")
  await expect(page.getByRole("progressbar", { name: "打分进度" })).toBeVisible()
  expect(owners).toEqual([user.id])
  expect(errors).toEqual([])
})

for (const [scenario, passes] of [
  ["several current employers", [current, other]],
  ["unverified or former employment", [{ ...current, status: "pending" }, { ...other, relationship: "former" }]],
]) test(scenario + " keeps the rating target a user choice", async ({ page }) => {
  const { rate, errors, owners } = await profile(page, passes)
  await rate.tap()
  await expect(page).toHaveURL(/\/search\?intent=rate$/)
  await expect(page.getByText("选择公司", { exact: true })).toBeVisible()
  expect(owners).toEqual([user.id])
  expect(errors).toEqual([])
})

test("a late employer lookup cannot take over the persona quiz", async ({ page }) => {
  let release
  const pending = new Promise(resolve => { release = resolve })
  const { rate, persona, errors, owners } = await profile(page, pending)
  await rate.tap()
  await expect.poll(() => owners).toEqual([user.id])
  await persona.tap()
  await expect(page).toHaveURL(/\/cbti$/)
  const response = page.waitForResponse(r => r.url().endsWith("/api/workplaces") && r.request().method() === "GET")
  release([current])
  await response
  await expect(page.getByTestId("cbti-library")).toBeVisible()
  await expect(page).toHaveURL(/\/cbti$/)
  expect(errors).toEqual([])
})
