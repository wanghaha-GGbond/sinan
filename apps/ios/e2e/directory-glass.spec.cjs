const { expect, test } = require("@playwright/test")
const path = require("node:path")
const build = path.resolve(__dirname, "../.build/web-test")
const button = (root, name) => root.getByRole("button", { name, exact: true })
const companies = Array.from({ length: 9 }, (_, i) => ({
  id: "30000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
  name: "测试科技" + (i + 1), city: i === 2 ? "深圳" : "上海", industry: "软件",
  employeeStars: i < 6 ? 5 - i / 10 : null, ratingCount: i < 6 ? 9 : 0, reviewCount: i === 6 ? 2 : 0,
}))
const leaders = companies.slice(0, 6).map(item => ({ ...item, score: item.employeeStars, reviewCount: item.ratingCount }))
const card = (page, index) => page.getByTestId("company-card-" + companies[index].id)

// No live account or network. The public catalogue returns an unrated company
// with long reviews, and an independent monthly sample for the third place.
async function fixture(page) {
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  const state = { errors: [], reads: 0, writes: [], rated: [] }
  page.on("pageerror", error => state.errors.push(error.message))
  await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "local-test-only"))
  await page.route("**/*", async route => {
    const req = route.request()
    const url = new URL(req.url())
    const { pathname } = url
    const send = json => route.fulfill({ headers, json })
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (req.method() === "GET") {
      if (pathname === "/api/auth/me") return send({ user: { id: "member", displayName: null, role: "user" } })
      if (pathname === "/api/forum/notifications") return send({ unreadCount: 0 })
      if (pathname === "/api/companies/leaderboard") return send({
        year: { label: "本年度", leaders }, month: { label: "本月", leaders: [{ ...leaders[2], score: 4.2, reviewCount: 3 }] },
      })
      if (pathname === "/api/companies/search") {
        const rated = url.searchParams.get("rated") === "1"
        state.rated.push(rated)
        const list = rated ? companies.filter(item => item.ratingCount || item.reviewCount) : companies
        return send({ companies: list, total: list.length, cities: ["上海", "深圳"], nextPage: null })
      }
      if (url.origin === "https://app.example.test") {
        if (req.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (pathname.startsWith("/_expo/") || pathname.startsWith("/assets/")) return route.fulfill({ path: path.join(build, pathname) })
        if (pathname === "/favicon.ico") return route.abort()
      }
    }
    if (pathname === "/api/forum/follows") {
      if (req.headers()["x-sinan-form-owner"] !== "member") state.errors.push("wrong owner")
      if (req.method() === "GET") {
        state.reads++
        return send({ companyIds: [] })
      }
      if (req.method() === "PUT") {
        const body = req.postDataJSON()
        state.writes.push(body)
        // A receipt for another company must never mark this one as followed.
        return send(state.writes.length === 1 ? { ...body, companyId: companies[0].id } : body)
      }
    }
    state.errors.push(req.method() + " " + pathname)
    return route.abort()
  })
  await page.goto("/search")
  return state
}

test("the glass board preserves published ranks and opens one period comparison at a time", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const state = await fixture(page)
  const board = page.getByTestId("company-ranking")
  await expect(board.getByRole("link", { name: /^第/ })).toHaveCount(5)
  const frame = await board.boundingBox()
  expect(frame.width).toBe(358)
  expect(frame.height).toBeLessThanOrEqual(440)
  const first = await card(page, 0).boundingBox()
  const second = await card(page, 1).boundingBox()
  expect(first.width).toBe(frame.width)
  expect(first.height).toBeGreaterThanOrEqual(100)
  expect(first.height).toBeLessThanOrEqual(120)
  expect(second.y - first.y - first.height).toBeCloseTo(12, 0)
  const expand = index => button(board, companies[index].name + "年度与月度评分对照")
  await expand(0).tap()
  await expect(board.getByText("未上榜", { exact: true })).toBeVisible()
  await expand(2).tap()
  await expect(expand(0)).toHaveAttribute("aria-expanded", "false")
  await expect(board.getByText("第 1 名 · 3 份")).toBeVisible()
  await expect(board.getByText("第 3 名 · 9 份")).toBeVisible()
  await expect(board.getByRole("link", { name: "给测试科技3打分" })).toHaveAttribute("href", /\/company\/[^/]+\/ratings$/)
  await button(board, "榜内筛选").tap()
  await button(board, "深圳").tap()
  await expect(board.getByRole("link", { name: /^第/ })).toHaveCount(1)
  await expect(board.getByRole("link", { name: /^第 3 名，测试科技3/ })).toBeVisible()
  await button(board, "清除榜内筛选").tap()
  await expect(board.getByRole("link", { name: /^第/ })).toHaveCount(5)
  expect(state.errors).toEqual([])
})

test("directory confirms each bookmark receipt, then reselecting 公司 returns to filters without refetching follows", async ({ page }) => {
  const state = await fixture(page)
  const last = card(page, 8)
  const follow = button(last, "关注测试科技9")
  await follow.tap()
  await expect(last.getByRole("alert")).toBeVisible()
  await expect(follow).toHaveAttribute("aria-pressed", "false")
  await follow.tap()
  await button(last, "取消关注测试科技9").tap()
  await expect(follow).toHaveAttribute("aria-pressed", "false")
  expect(state.writes).toEqual([true, true, false].map(following => ({ companyId: companies[8].id, following })))
  const title = page.getByRole("heading", { name: "公司库", exact: true })
  await expect(title).not.toBeInViewport()
  await page.getByRole("tab", { name: "公司", exact: true }).tap()
  await expect(title).toBeInViewport({ ratio: 1 })
  await page.getByRole("checkbox", { name: "只看有评价或评分" }).tap()
  await expect(page.getByTestId("company-ranking")).toHaveCount(0)
  await expect(card(page, 6)).toContainText("2 条评价")
  await expect(card(page, 6)).toContainText("暂无评分")
  await expect(last).toHaveCount(0)
  await expect(button(page, "添加公司")).toBeVisible()
  await button(page, "清除筛选").tap()
  await expect(last).toBeVisible()
  expect(state.rated).toEqual([false, true, false])
  expect(state.reads).toBe(1)
  expect(state.errors).toEqual([])
})
