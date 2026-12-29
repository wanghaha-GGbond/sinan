const { test, expect } = require("@playwright/test")
const path = require("node:path")
const build = path.resolve(__dirname, "../.build/web-test")
const id = "30000000-0000-4000-8000-000000000042"
const company = {
  id, name: "示例科技", shortName: "示例科技", city: "深圳", industry: "软件", employeeStars: null, ratingCount: 0,
  reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
  legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null, registeredName: null,
  englishName: null, aliases: null, size: null, financingStage: null, website: null, logoUrl: null,
  description: null, businessStatus: null, foundedDate: null,
}
const member = { id: "member", displayName: null, role: "user", trustLevel: 0 }
const link = (root, name) => root.getByRole("link", { name, exact: true })
const button = (root, name) => root.getByRole("button", { name, exact: true })

async function home(page, { signedIn = false, paginate = false } = {}) {
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner, x-sinan-fingerprint",
  }
  const state = { errors: [], privateReads: [], card: page.getByTestId("community-workplace") }
  if (signedIn) await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "test-only"))
  page.on("pageerror", error => state.errors.push(error.message))
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    const p = url.pathname
    const send = json => route.fulfill({ headers, json })
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (request.method() === "POST" && p === "/api/auth/login") {
      signedIn = true
      return send({ user: member, token: "test-only" })
    }
    if (request.method() === "GET") {
      if (p === "/api/auth/me") return send({ user: signedIn ? member : null })
      if (p === "/api/forum/posts") {
        const first = paginate && !url.searchParams.has("cursor")
        const posts = first ? Array.from({ length: 6 }, (_, n) => ({
          id: "post-" + n, companyId: id, companyName: company.name, category: "question",
          title: "给新同事的建议 " + n, content: "欢迎补充你的经验。", status: "visible",
          authorLabel: "匿名成员", isMine: false, createdAt: company.createdAt, usefulCount: 0, replyCount: 0, isUseful: false,
        })) : []
        return send({ posts, nextCursor: first ? "next" : null })
      }
      if (p === "/api/forum/explore") return send({ companies: [company], nextCursor: null })
      if (p === "/api/companies/search") return send({ companies: [company], cities: ["深圳"], total: 1, nextPage: null })
      if (p === "/api/companies/" + id) return send({ company })
      if (p.startsWith("/api/workplaces") && signedIn) {
        state.privateReads.push(p)
        if (p === "/api/workplaces/" + id) return send({ pass: null, messages: [], nextCursor: null })
        if (p === "/api/workplaces") return send({ workplaces: [
          { id: "existing", companyId: id, relationship: "current", status: "verified", name: "仅自己可见的公司", joined: true },
        ] })
      }
      if (url.origin === "https://app.example.test") {
        if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (p.startsWith("/assets/") || p.startsWith("/_expo/")) return route.fulfill({ path: path.join(build, p) })
        if (p === "/favicon.ico") return route.abort()
      }
    }
    state.errors.push(request.method() + " " + p)
    return route.abort()
  })
  await page.goto("/")
  return state
}

test("one collapsible workplace card follows the final post, above the company prompts", async ({ page }) => {
  const { card, errors, privateReads } = await home(page, { paginate: true })
  await expect(button(page, "更多讨论")).toBeVisible()
  await expect(card).toHaveCount(0)
  await button(page, "更多讨论").scrollIntoViewIfNeeded()
  const topic = page.getByTestId("discovery-topic")
  await expect(topic).toBeVisible()
  await expect(card).toHaveCount(1)
  expect((await card.boundingBox()).y).toBeLessThan((await topic.boundingBox()).y)
  const rating = page.getByTestId("feed-rating")
  await expect(rating).toHaveCount(1)
  await expect(link(page, "给我的公司打分")).toHaveCount(1)
  await expect(link(card, "给我的公司打分")).toHaveCount(0)
  const toggle = button(card, "加入同事圈")
  await toggle.tap()
  await expect(toggle).toHaveAttribute("aria-expanded", "false")
  await expect(card.getByRole("link")).toHaveCount(0)
  await expect(topic).toBeVisible()
  await toggle.tap()
  await expect(link(card, "我的认证记录")).toHaveCount(0)
  for (const [name, href] of [["补充公司资料", "/add-company"], ["给我的公司打分", "/search?intent=rate"], ["申请任职认证", "/search?intent=verify"]]) {
    const cta = link(name === "给我的公司打分" ? rating : card, name)
    await expect(cta).toHaveAttribute("href", href)
    const box = await cta.boundingBox()
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width)
  }
  await link(rating, "给我的公司打分").tap()
  await expect(button(page, "给示例科技打分")).toBeVisible()
  expect(privateReads).toEqual([])
  expect(errors).toEqual([])
})

test("guests can choose a company from the empty feed and return to its verification screen after login", async ({ page }) => {
  const { card, errors, privateReads } = await home(page)
  await expect(page.getByTestId("feed-rating")).toHaveCount(0)
  await expect(link(card, "给我的公司打分")).toHaveAttribute("href", "/search?intent=rate")
  await link(card, "申请任职认证").tap()
  await expect(page).toHaveURL(/\/search\?intent=verify$/)
  await page.getByTestId("company-card-" + id).getByRole("link").first().tap()
  await button(page, "登录后申请认证").tap()
  expect(privateReads).toEqual([])
  await page.getByRole("textbox", { name: "邮箱", exact: true }).fill("member@example.test")
  await page.getByPlaceholder("至少 8 位字符").fill("only-for-local-tests")
  await button(page, "登录").tap()
  await expect(page).toHaveURL(new RegExp("/company/" + id + "/colleagues$"))
  await expect(button(page, "提交任职认证")).toBeDisabled()
  expect(privateReads).toContain("/api/workplaces/" + id)
  expect(errors).toEqual([])
})

test("private workplace records load only after the member explicitly opens them", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sinan.app.appearance", "light"))
  const { card, errors, privateReads } = await home(page, { signedIn: true })
  await expect(link(card, "我的认证记录")).toBeVisible()
  expect(privateReads).toEqual([])
  await link(card, "我的认证记录").tap()
  await expect(page.getByText("仅自己可见的公司")).toBeVisible()
  expect(privateReads).toEqual(["/api/workplaces"])
  expect(errors).toEqual([])
})
