const { expect, test } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const button = (root, name) => root.getByRole("button", { name, exact: true })
const employer = {
  id: "30000000-0000-4000-8000-000000000001", name: "青禾科技", shortName: null, city: "上海", industry: "软件",
  size: "集团 · 2026.09 · 119,398 人", employeeStars: 4.3, ratingCount: 12,
  reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
  legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null, registeredName: null,
  englishName: null, aliases: null, financingStage: null, website: null, logoUrl: null,
  description: null, businessStatus: null, foundedDate: null,
}
const companies = [employer, ...["100-499 人", "研发人员约114,000 人", "总部超2,000 人", null, "未知"].map((size, i) => ({
  ...employer, size, id: "other-" + i, name: "另一家公司" + i,
}))]
const card = (page, index) => page.getByTestId("company-card-" + companies[index].id)

// Serve only the export and static test responses. The directory already has staffing data.
async function directory(page) {
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner, x-sinan-fingerprint",
  }
  const errors = []
  page.on("pageerror", error => errors.push(error.message))
  const companyPath = "/api/companies/" + employer.id
  const period = { label: "本期", leaders: [{ ...employer, score: 4.35, displayScore: 4.4, reviewCount: 10 }] }
  await page.route("**/*", async route => {
    const request = route.request()
    const { origin, pathname, searchParams } = new URL(request.url())
    const send = json => route.fulfill({ headers, json })
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (request.method() === "GET") {
      if (pathname === "/api/auth/me") return send({ user: null })
      if (pathname === "/api/companies/leaderboard") return send({ year: period, month: period })
      if (pathname === "/api/companies/search") {
        const rows = companies.filter(item => item.name.includes(searchParams.get("q")))
        return send({ companies: rows, total: rows.length, cities: ["上海"], nextPage: null })
      }
      if (pathname === companyPath) return send({ company: employer })
      if (pathname === companyPath + "/ratings") return send({ mine: null, summary: { stars: 4.3, count: 12 } })
      if (pathname === companyPath + "/reviews") return send({ reviews: [], nextCursor: null })
      if (pathname === "/api/forum/posts") return send({ posts: [], nextCursor: null })
      if (origin === "https://app.example.test") {
        if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (/^\/(assets|_expo)\//.test(pathname)) return route.fulfill({ path: path.join(build, pathname) })
        if (pathname === "/favicon.ico") return route.abort()
      }
    }
    errors.push(request.method() + " " + pathname)
    return route.abort()
  })
  await page.goto("/search")
  await expect(card(page, 0)).toBeVisible()
  return errors
}

test("staff lines retain the reporting date, scope and range without treating team counts as totals", async ({ page }) => {
  const errors = await directory(page)
  const first = card(page, 0)
  const staff = first.getByText("集团员工 119,398 人 · 2026.09", { exact: true })
  await expect(staff).toBeVisible()
  await expect(card(page, 1)).toContainText("员工 100-499 人")
  for (const i of [2, 3]) {
    await expect(card(page, i)).toContainText(companies[i].size)
    await expect(card(page, i)).not.toContainText("员工")
  }
  for (const i of [4, 5]) await expect(card(page, i)).not.toContainText(/员工|未知|\d+ 人/)
  const board = page.getByTestId("company-ranking")
  await expect(board.getByRole("link", { name: /^第 1 名.*4\.4 分/ })).toBeVisible()
  await expect(board).not.toContainText(/MBTI|119,398/)
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    if (width === 390) await button(page, "切换到浅色模式").tap()
    const cta = await button(page, "给我的公司打分").boundingBox()
    const compare = await page.getByRole("link", { name: "公司对比" }).boundingBox()
    expect(cta.height).toBeGreaterThanOrEqual(44)
    expect(cta.y).toBeCloseTo(compare.y, 0)
    expect(compare.x + compare.width).toBeLessThanOrEqual(cta.x)
    expect(cta.x + cta.width).toBeLessThanOrEqual(width)
    const frame = await first.boundingBox()
    const mbti = await first.getByText(/MBTI/).boundingBox()
    const line = await staff.boundingBox()
    expect(line.y).toBeGreaterThanOrEqual(mbti.y + mbti.height)
    expect(line.x + line.width).toBeLessThan(frame.x + frame.width)
    expect(line.height).toBeLessThanOrEqual(18)
    expect(line.y + line.height).toBeLessThanOrEqual((await button(first, "给青禾科技打分").boundingBox()).y)
    if (width === 390) expect(frame.height).toBeLessThanOrEqual(120)
  }
  expect(errors).toEqual([])
})

test("the rating shortcut focuses search and lets readers inspect a company or return to browsing", async ({ page }) => {
  const errors = await directory(page)
  const field = page.getByRole("textbox", { name: "搜索公司", exact: true })
  await expect(field).toHaveAttribute("placeholder", /自己的公司/)
  await button(page, "给我的公司打分").tap()
  await expect(page).toHaveURL(/\/search\?intent=rate$/)
  await expect(field).toBeFocused()
  await field.fill("青禾")
  await expect(card(page, 0)).toBeVisible()
  await expect(card(page, 1)).toHaveCount(0)
  await expect(card(page, 0).getByRole("link")).toHaveAttribute("href", "/company/" + employer.id + "/ratings")
  await button(page, "查看青禾科技详情").tap()
  await expect(page).toHaveURL("/company/" + employer.id)
  await expect(button(page, "公司社区")).toBeVisible()
  await page.goBack()
  await expect(field).toHaveValue("青禾")
  await button(page, "给青禾科技打分").tap()
  await expect(page).toHaveURL("/company/" + employer.id + "/ratings")
  await expect(button(page, "登录后打分")).toBeVisible()
  await page.goBack()
  await button(page, "浏览其他公司").tap()
  await expect(field).toHaveValue("")
  await expect(card(page, 1)).toBeVisible()
  await expect(card(page, 0).getByRole("link")).toHaveAttribute("href", "/company/" + employer.id)
  await expect(page.getByTestId("company-ranking")).toBeVisible()
  expect(errors).toEqual([])
})
