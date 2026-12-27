const { test, expect } = require("@playwright/test")
const path = require("node:path")
const build = path.resolve(__dirname, "../.build/web-test")
const a = {
  id: "company-a", shortName: "初晴", name: "初晴科技工作室", city: "上海", industry: "软件", size: "100 人",
  reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
  legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null, registeredName: null,
  englishName: null, aliases: null, financingStage: null, website: null, logoUrl: null,
  description: null, businessStatus: null, foundedDate: null,
  employeeStars: 4.55, ratingCount: 19,
  ratingBreakdown: { pay_worth: 4.3, growth: 3.83, leader: null, promise_delivery: 2.3 },
  ratingDimensionCounts: { pay_worth: 6, growth: 3, leader: 0, promise_delivery: 9 },
}
const b = {
  ...a, id: "company-b", name: "初晴软件工作室", city: "深圳", employeeStars: 3.9, ratingCount: 12,
  ratingBreakdown: { pay_worth: 4.1, growth: 3.81, leader: 4.6, promise_delivery: 4.5 },
  ratingDimensionCounts: { pay_worth: 8, growth: 9, leader: 7 },
}
const c = {
  ...a, id: "company-c", shortName: null, name: "星湖跨区域特种设备制造与技术支持服务有限公司",
  employeeStars: null, ratingCount: 0, directionScore: 0, ratingSampleCount: 3, ratingBreakdown: {},
  ratingDimensionCounts: {}, size: null, city: "成都",
}
const hidden = { ...a, id: "hidden", name: "未批准的名字", reviewStatus: "pending_review" }
const office = { ...a, id: "11000000-0000-4000-8000-000000000001", name: "云台设计院", shortName: null }
const companies = [a, b, c, hidden, office]
const option = company => ({ id: company.id, name: company.name, shortName: company.shortName, city: company.city })
const period = { label: "本月", leaders: [] }
const button = (page, name) => page.getByRole("button", { name, exact: true })
const slot = (page, side) => page.getByTestId("compare-" + side)
const query = page => Object.fromEntries(new URL(page.url()).searchParams)
const narrow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

// Only the local export and in-memory fixtures are reachable. A synthetic
// login is opt-in. Never allow an actual write or third-party image request.
async function open(page, href, respond = () => undefined, session = {}) {
  const errors = [], details = [], searches = [], views = []
  const user = () => session.owner ? { id: session.owner, role: "user", displayName: null } : null
  if (session.owner) await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "fixture-a"))
  page.on("pageerror", error => errors.push(error.message))
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    const { pathname } = url
    if (pathname.startsWith("/api/") && request.method() === "OPTIONS") return route.fulfill({ headers, status: 204 })
    if (pathname === "/api/auth/login" && session.login && request.method() === "POST") {
      session.owner = session.login
      return route.fulfill({ headers, json: { user: user(), token: "fixture-a" } })
    }
    if (request.method() === "GET") {
      const send = json => route.fulfill({ headers, json })
      if (pathname === "/api/auth/me") return send({ user: user() })
      if (pathname === "/api/me/comparison" && session.owner) return send({ comparison: null })
      if (pathname === "/api/forum/follows" && url.searchParams.get("include") === "companies") {
        const owner = request.headers()["x-sinan-form-owner"]
        if (!owner || owner !== session.owner || !session.followed) errors.push("unverified follows request")
        return route.fulfill({ headers, ...await session.followed(owner) })
      }
      if (pathname.endsWith("/ratings") && session.login) return send({ summary: { stars: null, count: 0 }, mine: null })
      if (pathname === "/api/forum/posts") return send({ posts: [], nextCursor: null })
      if (pathname === "/api/forum/follows") return send({ companyIds: [] })
      if (pathname === "/api/companies/leaderboard") return send({ year: period, month: period })
      if (pathname === "/api/companies/search" && url.searchParams.has("page")) {
        return send({ total: 2, companies: [a, b], cities: ["上海", "深圳"], nextPage: null })
      }
      if (pathname === "/api/companies/search" && url.searchParams.get("picker") === "1") {
        const term = url.searchParams.get("q") || ""
        searches.push(term)
        const custom = await respond({ term })
        if (custom) return route.fulfill({ headers, ...custom })
        const choices = [option(a), option(b), option(c), hidden].filter(item => item.name.includes(term))
        return send({ companies: choices })
      }
      if (/^\/api\/companies\/[^/]+\/reviews$/.test(pathname)) return send({ reviews: [], nextCursor: null })
      const company = companies.find(item => pathname === "/api/companies/" + item.id)
      if (company) {
        details.push(company.id)
        views.push(url.searchParams.get("view"))
        const custom = await respond({ company })
        if (custom) return route.fulfill({ headers, ...custom })
        return send({ company })
      }
      if (url.origin === "https://app.example.test") {
        if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (pathname.startsWith("/assets/") || pathname.startsWith("/_expo/")) return route.fulfill({ path: path.join(build, pathname) })
        if (pathname === "/favicon.ico") return route.abort()
      }
    }
    errors.push(request.method() + " " + url)
    return route.abort()
  })
  await page.goto(href)
  return { errors, details, searches, views }
}

test("company comparison stays aligned at 320px and swaps by ID without extra reads", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const { errors, details, searches, views } = await open(page, "/search")
  const compare = page.getByRole("link", { name: "公司对比" })
  await expect(compare).toBeInViewport({ ratio: 1 })
  await compare.press("Enter")
  await expect(page).toHaveURL(/\/compare$/)
  await expect(page.getByRole("tab")).toHaveCount(3)
  await expect(page.getByRole("tab", { name: "公司" })).toHaveAttribute("aria-selected", "true")
  await button(page, "选择初晴，上海 · 初晴科技工作室").tap()
  await expect(button(page, "已选择初晴，上海 · 初晴科技工作室")).toBeDisabled()
  await expect(page.getByText(hidden.name, { exact: false })).toHaveCount(0)
  await button(page, "选择初晴，深圳 · 初晴软件工作室").press("Enter")
  await expect(slot(page, "left")).toContainText(a.name)
  await expect(slot(page, "right")).toContainText(b.name)
  expect(searches).toEqual([""])
  expect(query(page)).toEqual({ left: a.id, right: b.id })
  expect(await narrow(page)).toBe(true)
  const pay = slot(page, "pay_worth")
  const growth = slot(page, "growth")
  await expect(pay).toHaveAccessibleName(/薪酬与付出，薪酬与付出是否相称，初晴科技工作室 4.3 分，6 份，初晴软件工作室 4.1 分，8 份/)
  await expect(slot(page, "leader")).toHaveAccessibleName(/初晴科技工作室暂无评分，初晴软件工作室 4.6 分，7 份/)
  await expect(slot(page, "promise_delivery")).not.toContainText("12 份")
  await expect(slot(page, "promise_delivery")).toHaveAttribute("aria-pressed", "true")
  await expect(slot(page, "interview")).toContainText("初晴软件工作室高 2.2 分")
  await growth.tap()
  await expect(slot(page, "interview")).toContainText("两家评分相同")
  await expect(slot(page, "interview")).toContainText("晋升")
  await button(page, "交换两家公司").click()
  await expect(slot(page, "right")).toContainText(a.name)
  await expect(growth).toHaveAttribute("aria-pressed", "true")
  expect(query(page)).toEqual({ left: b.id, right: a.id, focus: "growth" })
  expect(views).toEqual(["compare", "compare"])
  expect(details.slice().sort()).toEqual([a.id, b.id])
  await page.reload()
  await expect(growth).toHaveAttribute("aria-pressed", "true")
  await expect(slot(page, "left")).toContainText(b.name)
  await slot(page, "right").getByRole("link").press("Enter")
  await expect(page).toHaveURL(/\/company\/company-a$/)
  await button(page, "返回").click()
  await expect(slot(page, "left")).toContainText(b.name)
  await expect(slot(page, "right")).toContainText(a.name)
  await page.getByRole("link", { name: "去初晴软件工作室公司社区" }).tap()
  await expect(page).toHaveURL(/\/company\/company-b\/community\?/)
  expect(query(page)).toEqual({ name: b.name })
  expect(errors).toEqual([])
})

test("company details preselect one side, picker retries, deduplicates and ignores outdated searches", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await page.addInitScript(() => localStorage.setItem("sinan.app.appearance", "light"))
  let fail = true, release
  const pending = new Promise(resolve => { release = resolve })
  const { errors, searches } = await open(page, "/company/" + a.id, async ({ term }) => {
    if (term === "迟到") {
      await pending
      return { json: { companies: [option(c)] } }
    }
    if (term === "软件" && fail) {
      fail = false
      return { status: 503, json: {} }
    }
  })
  await page.getByRole("link", { name: "对比公司" }).click()
  await expect(slot(page, "left")).toContainText("19 份评分")
  expect(query(page)).toEqual({ left: a.id })
  const search = page.getByRole("textbox", { name: "搜索公司" })
  await search.fill("迟到")
  await expect.poll(() => searches.includes("迟到")).toBe(true)
  await search.fill("找不到")
  await expect(page.getByText(/没有匹配的公司/)).toBeVisible()
  release()
  await search.fill("软件")
  await button(page, "重试搜索").tap()
  await expect(search).toHaveValue("软件")
  await button(page, "选择初晴，深圳 · 初晴软件工作室").tap()
  await slot(page, "growth").click()
  await button(page, "更换右侧公司").tap()
  await button(page, "取消").tap()
  await expect(slot(page, "right")).toContainText(b.name)
  await button(page, "更换右侧公司").tap()
  await page.getByRole("button", { name: /^选择星湖/ }).tap()
  await expect(slot(page, "right")).toContainText("0.0")
  await expect(slot(page, "right")).toContainText("3 份评分")
  await expect(slot(page, "growth")).toHaveAttribute("aria-pressed", "true")
  await expect(slot(page, "interview")).toContainText("暂无可比评分")
  expect(query(page)).toEqual({ left: a.id, right: c.id, focus: "growth" })
  expect(await narrow(page)).toBe(true)
  expect(errors).toEqual([])
})

test("company comparison never exposes mismatched or unavailable details and retries only the failed side", async ({ page }) => {
  let attempts = 0
  const { errors, details } = await open(page, "/compare?left=company-a&right=company-a", ({ company }) => {
    if (company?.id !== b.id) return
    if (++attempts === 1) return { status: 503, json: {} }
    if (attempts === 2) return { json: { company: c } }
    if (attempts === 3) return { json: { company: { ...hidden, id: b.id } } }
  })
  await expect(page.getByText("请选两家不同的公司。")).toBeVisible()
  await button(page, "选择初晴，深圳 · 初晴软件工作室").click()
  const right = slot(page, "right")
  const retry = button(page, "重试加载右侧公司")
  await expect(right).toContainText("公司加载失败")
  await retry.click()
  await expect(right).toContainText("公司暂不可用")
  await expect(page.getByText(c.name)).toHaveCount(0)
  await retry.click()
  await expect.poll(() => attempts).toBe(3)
  await expect(right).toContainText("公司暂不可用")
  await expect(page.getByText(hidden.name)).toHaveCount(0)
  await retry.click()
  await expect(right).toContainText(b.name)
  expect(details.filter(id => id === a.id)).toHaveLength(1)
  expect(errors).toEqual([])
})

test("a refreshed comparison drops empty samples and both entry points reset previous selections", async ({ page }) => {
  let empty = false
  const { errors } = await open(page, "/compare?left=company-a&right=company-b", ({ company }) => {
    if (!empty || !company) return
    return { json: { company: {
      ...company, employeeStars: null, ratingCount: 0, directionScore: 0, ratingSampleCount: 0,
      ratingBreakdown: { pay_worth: null, growth: null, leader: null, overtime_truth: null, promise_delivery: null },
      ratingDimensionCounts: { pay_worth: 0, growth: 0, leader: 0, overtime_truth: 0, promise_delivery: 0 },
    } } }
  })
  await expect(slot(page, "right")).toContainText("12 份评分")
  await expect(slot(page, "pay_worth")).toContainText("4.3")
  empty = true
  await page.reload()
  for (const side of ["left", "right"]) await expect(slot(page, side)).toContainText("暂无评分")
  await expect(slot(page, "pay_worth")).toHaveAccessibleName(/初晴科技工作室暂无评分，初晴软件工作室暂无评分/)
  await expect(slot(page, "pay_worth")).not.toHaveAccessibleName(/含示例评分/)
  await expect(page.getByText(/含示例评分/)).toHaveCount(0)
  await expect(slot(page, "interview")).toContainText("暂无可比评分")
  await expect(slot(page, "right").getByRole("link", { name: "给初晴软件工作室打分" })).toHaveAttribute("href", "/company/company-b/ratings")
  await slot(page, "right").getByRole("link", { name: /查看初晴软件工作室详情/ }).click()
  await page.getByRole("link", { name: "对比公司" }).click()
  await expect(button(page, "右侧添加公司")).toBeVisible()
  expect(query(page)).toEqual({ left: b.id })
  await expect(button(page, "已选择初晴，深圳 · 初晴软件工作室")).toBeDisabled()
  await page.getByRole("tab", { name: "公司", exact: true }).click()
  await page.getByRole("link", { name: "公司对比" }).click()
  for (const side of ["左", "右"]) await expect(button(page, side + "侧添加公司")).toBeVisible()
  expect(query(page)).toEqual({})
  expect(errors).toEqual([])
})

test("ask carries only the selected company and prompt through login, then defers to a partial draft", async ({ page }) => {
  const { errors } = await open(page, "/compare?left=company-a&right=company-b&focus=growth", undefined, { login: "tester" })
  await page.getByRole("link", { name: "问问初晴软件工作室的同事" }).press("Enter")
  const target = { companyId: b.id, name: b.name, compose: "1", ask: "growth" }
  await expect(page.getByText("登录后可编辑提问", { exact: true })).toBeVisible()
  await expect(page.getByText("新人能得到哪些成长机会？", { exact: true })).toBeVisible()
  await expect(page.getByLabel("帖子标题", { exact: true })).toHaveCount(0)
  expect(query(page)).toEqual(target)
  await button(page, "登录后发帖").click()
  await page.getByRole("textbox", { name: "邮箱", exact: true }).fill("fixture@example.test")
  await page.getByPlaceholder("至少 8 位字符").fill("example-fixture")
  await button(page, "登录").click()
  const title = page.getByLabel("帖子标题", { exact: true })
  const body = page.getByLabel("帖子正文", { exact: true })
  await expect(title).toHaveValue("新人能得到哪些成长机会？")
  await expect(page.getByText("登录后可编辑提问", { exact: true })).toHaveCount(0)
  await expect(body).toHaveValue(/最近一位晋升的同事/)
  expect(query(page)).toEqual(target)
  await expect(button(page, "提问")).toHaveAttribute("aria-pressed", "true")
  await title.fill("这是一份没有正文的本地草稿")
  await body.fill("")
  await button(page, "给公司打分").click()
  await expect(page).toHaveURL(/company-b\/ratings$/)
  await button(page, "返回").click()
  await expect(title).toHaveValue("这是一份没有正文的本地草稿")
  await expect(body).toHaveValue("")
  expect(errors).toEqual([])
})

test("the followed-company picker filters privately and forgets the previous account", async ({ page }) => {
  const reads = []
  const session = {
    owner: "first",
    followed: owner => {
      reads.push(owner)
      const list = owner === "first" ? [office] : []
      return { json: { companyIds: list.map(item => item.id), companies: list.map(option) } }
    },
  }
  const { errors, searches } = await open(page, "/compare", undefined, session)
  await button(page, "我关注的公司").tap()
  const search = page.getByLabel("搜索已关注公司", { exact: true })
  await search.fill("云台")
  await expect(button(page, "选择云台设计院")).toBeVisible()
  session.owner = "second"
  await page.evaluate(() => {
    localStorage.setItem("sinan.auth.token", "fixture-b")
    window.dispatchEvent(new StorageEvent("storage", { key: "sinan.auth.token", newValue: "fixture-b", storageArea: localStorage }))
  })
  await expect(button(page, "选择云台设计院")).toHaveCount(0)
  await expect(page.getByRole("textbox", { name: "搜索公司", exact: true })).toHaveValue("")
  await button(page, "我关注的公司").click()
  await expect(page.getByText("还没有关注公司。", { exact: true })).toBeVisible()
  expect(reads).toEqual(["first", "second"])
  expect(searches).not.toContain("云台")
  expect(errors).toEqual([])
})

test("following feed enters a single-company comparison and returns to the followed list", async ({ page }) => {
  const session = {
    owner: "tester",
    followed: () => ({ json: { companyIds: [office.id], companies: [option(office)] } }),
  }
  const { errors } = await open(page, "/community?feed=following", undefined, session)
  const compare = page.getByRole("link", { name: "对比云台设计院" })
  await compare.press("Enter")
  await expect(slot(page, "left")).toContainText(office.name)
  expect(query(page)).toEqual({ left: office.id })
  await button(page, "返回").tap()
  await expect(compare).toBeVisible()
  expect(query(page)).toEqual({ feed: "following" })
  expect(errors).toEqual([])
})
