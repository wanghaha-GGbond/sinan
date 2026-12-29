const { test, expect } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const id = "10000000-0000-4000-8000-000000000002"
const user = { id: "half-star-viewer", displayName: "测试成员", role: "user" }
const company = {
  id, name: "半星测试公司", city: "上海", industry: "软件", shortName: null, englishName: null, aliases: null,
  registeredName: null, size: null, financingStage: null, website: null, logoUrl: null, description: null,
  businessStatus: null, foundedDate: null, legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null,
  reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
}
const rating = {
  role: "current_employee", stars: 0.5,
  dimensions: { pay_worth: 1.5, growth: 2.5, leader: 3.5, overtime_truth: 4.5, promise_delivery: 0.5 },
}
const labels = ["总体评分", "薪酬值得", "成长空间", "直属领导", "加班真实度", "承诺兑现"]
const scores = [rating.stars, ...Object.values(rating.dimensions)]
const button = (page, name) => page.getByRole("button", { name, exact: true })
const star = (page, index, score) => button(page, labels[index] + " " + score + " 星")
const editor = "/company/" + id + "/ratings"

// No traffic leaves this fixture. An unsuccessful or rounded PUT must never
// be presented as a successful half-star submission.
async function fixture(page, initial = null) {
  const errors = [], writes = []
  let mine = initial
  const result = answer => ({ mine: answer, summary: answer
    ? { count: 4, stars: 0.75, ...answer.dimensions, pay_worth: 0.5 }
    : { count: 0, stars: null } })
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  page.on("pageerror", e => errors.push(e.message))
  await page.route("**/*", async route => {
    const req = route.request()
    const { origin, pathname } = new URL(req.url())
    const reply = (json, status = 200) => route.fulfill({ headers, status, json })
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (req.method() === "PUT" && pathname === "/api/companies/" + id + "/ratings") {
      if (req.headers()["x-sinan-form-owner"] !== user.id) errors.push("Missing owner")
      const answer = req.postDataJSON()
      writes.push(answer)
      if (writes.length === 1) return reply({ error: "本次未保存" }, 503)
      if (writes.length === 2) return reply(result({ ...answer, stars: Math.ceil(answer.stars) }))
      mine = answer
      return reply(result(mine))
    }
    if (req.method() === "GET") {
      if (pathname === "/api/auth/me") return reply({ user })
      if (pathname === "/api/companies/" + id) return reply({ company })
      if (pathname === "/api/companies/" + id + "/ratings") return reply(result(mine))
      if (pathname === "/api/me/ratings") return reply({ nextCursor: null, ratings: mine
        ? [{ companyId: id, companyName: company.name, stars: mine.stars, updatedAt: company.updatedAt }] : [] })
      if (pathname === "/api/forum/follows") return reply({ companyIds: [] })
      if (pathname === "/api/forum/notifications") return reply({ unreadCount: 0, items: [], nextCursor: null })
      if (pathname === "/api/workplaces") return reply({ workplaces: [] })
      if (origin === "https://app.example.test") {
        if (req.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (/^\/(assets|_expo)\//.test(pathname)) return route.fulfill({ path: path.join(build, pathname) })
        if (pathname === "/favicon.ico") return route.abort()
      }
    }
    errors.push(req.method() + " " + pathname)
    return route.abort()
  })
  return { errors, writes }
}

test("each star has an adjacent half and whole tap zone on a narrow iPhone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const { errors, writes } = await fixture(page)
  await page.goto(editor)
  await expect(page.getByText("点左半颗选半星，点右半颗选整星")).toBeVisible()
  await button(page, "在职员工").tap()
  await expect(button(page, "提交打分")).toBeDisabled()
  for (let i = 0; i < labels.length; i++) {
    const left = star(page, i, scores[i])
    const right = star(page, i, scores[i] + 0.5)
    await right.tap()
    await expect(right).toHaveAttribute("aria-pressed", "true")
    const a = await left.boundingBox(), b = await right.boundingBox()
    expect(a.x + a.width).toBeCloseTo(b.x)
    expect(a.y).toBeCloseTo(b.y)
    expect(a.height).toBeGreaterThanOrEqual(44)
    expect(a.width + b.width).toBeGreaterThanOrEqual(44)
    await left.tap()
    await expect(left).toHaveAttribute("aria-pressed", "true")
    await expect(right).toHaveAttribute("aria-pressed", "false")
  }
  await expect(page.getByText("0.5 星 · 非常不满意")).toBeVisible()
  await expect(page.getByText("已选 7 / 7", { exact: false })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  for (const error of ["本次未保存", "未能确认打分结果"]) {
    await button(page, "提交打分").tap()
    await expect(page.getByText(error, { exact: false })).toBeVisible()
    for (let i = 0; i < labels.length; i++) await expect(star(page, i, scores[i])).toHaveAttribute("aria-pressed", "true")
  }
  await button(page, "提交打分").tap()
  await expect(page.getByText("你的打分已计入")).toBeVisible()
  const table = page.getByRole("table")
  for (let i = 0; i < labels.length; i++) {
    const cells = table.getByRole("row").filter({ hasText: labels[i] }).getByRole("cell")
    await expect(cells.first()).toHaveText(String(scores[i]))
    if (i === 1) await expect(cells.last()).toContainText("0.5")
  }
  await button(page, "修改打分").tap()
  await expect(star(page, 0, 0.5)).toHaveAttribute("aria-pressed", "true")
  expect(writes).toEqual([rating, rating, rating])
  expect(errors).toEqual([])
})

test("private half-star history reopens exact answers and supports ten keyboard choices", async ({ page }) => {
  const { errors, writes } = await fixture(page, rating)
  await page.goto("/me")
  await button(page, "我的打分").click()
  const record = page.getByRole("link").filter({ hasText: company.name })
  await expect(record).toContainText("0.5 星")
  await record.press("Enter")
  await expect(page).toHaveURL(editor)
  for (let i = 0; i < labels.length; i++) await expect(star(page, i, scores[i])).toHaveAttribute("aria-pressed", "true")
  await star(page, 0, 0.5).focus()
  for (let n = 1; n <= 10; n++) {
    const target = star(page, 0, n / 2)
    await expect(target).toBeFocused()
    await page.keyboard.press(n % 2 ? "Enter" : "Space")
    await expect(target).toHaveAttribute("aria-pressed", "true")
    if (n < 10) await page.keyboard.press("Tab")
  }
  await expect(page.getByText("5 星 · 非常满意")).toBeVisible()
  expect(writes).toEqual([])
  expect(errors).toEqual([])
})
