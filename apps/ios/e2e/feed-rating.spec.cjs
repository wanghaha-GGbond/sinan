const { test, expect } = require("@playwright/test")
const path = require("node:path")
const build = path.resolve(__dirname, "../.build/web-test")

const post = n => ({
  id: "post-" + n, companyId: "10000000-0000-4000-8000-000000000002", companyName: "示例科技",
  category: "question", title: "公司讨论 " + n, content: "同事之间如何交流工作经验？", status: "visible",
  authorLabel: "匿名同事", createdAt: "2026-01-01T00:00:00Z", isMine: false, usefulCount: n, replyCount: 0, isUseful: false,
})
const entries = (start, count) => Array.from({ length: count }, (_, index) => post(start + index))
const button = (page, name) => page.getByRole("button", { name, exact: true })
const tab = (page, name) => page.getByRole("tab", { name, exact: true })
const title = (page, number) => page.getByText(post(number).title, { exact: true })
const rating = page => page.getByTestId("feed-rating")

async function feed(page, respond) {
  const errors = [], reads = []
  page.on("pageerror", error => errors.push(error.message))
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner, x-sinan-fingerprint",
  }
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname
    const send = json => route.fulfill({ json, headers })
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (req.method() === "GET") {
      if (p === "/api/auth/me") return send({ user: null })
      if (p === "/api/forum/posts") {
        if (url.searchParams.has("preview")) return send({ id: null })
        const cursor = url.searchParams.get("cursor")
        reads.push(cursor)
        const data = await respond(cursor, url.searchParams)
        return data ? send(data) : route.fulfill({ status: 503, headers, json: {} })
      }
      if (p === "/api/forum/explore") return send({ companies: [], nextCursor: null })
      if (p === "/api/companies/search") return send({ companies: [], total: 0, cities: [], nextPage: null })
      if (url.origin === "https://app.example.test") {
        if (req.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (p.startsWith("/assets/") || p.startsWith("/_expo/")) return route.fulfill({ path: path.join(build, p) })
        if (p === "/favicon.ico") return route.abort()
      }
    }
    errors.push(req.method() + " " + p)
    return route.abort()
  })
  await page.goto("/")
  return { errors, reads }
}

test("the planet offers two distinct employers or topics even if adjacent posts share a label", async ({ page }) => {
  const posts = entries(1, 4).map(p => ({ ...p, category: "experience" }))
  Object.assign(posts[2], { companyId: "other", companyName: "另一家公司" })
  posts[3].category = "question"
  const { errors } = await feed(page, () => ({ posts, nextCursor: null }))
  const satellite = name => page.getByRole("link", { name, exact: true })
  await expect(satellite("示例科技 · 公司讨论 1")).toBeVisible()
  await expect(satellite("示例科技 · 公司讨论 2")).toHaveCount(0)
  await expect(satellite("另一家公司 · 公司讨论 3")).toBeVisible()
  await button(page, "下一颗星球").tap()
  await expect(satellite("工作体验 · 公司讨论 1")).toBeVisible()
  await expect(satellite("提问 · 公司讨论 4")).toBeVisible()
  expect(errors).toEqual([])
})

test("a single invitation follows four posts, remembers Back and stays closed across refreshes", async ({ page }) => {
  const { errors } = await feed(page, () => ({ posts: entries(1, 9), nextCursor: null }))
  const card = rating(page)
  await expect(card).toHaveCount(1)
  await expect(card.getByText("你觉得自己的公司怎么样？")).toBeVisible()
  const cta = page.getByRole("link", { name: "给我的公司打分", exact: true })
  await expect(cta).toHaveCount(1)
  await expect(cta).toHaveAttribute("href", "/search?intent=rate")
  await cta.scrollIntoViewIfNeeded()
  const y = (await card.boundingBox()).y
  expect((await title(page, 4).boundingBox()).y).toBeLessThan(y)
  expect((await title(page, 5).boundingBox()).y).toBeGreaterThan(y)
  expect((await cta.boundingBox()).height).toBeGreaterThanOrEqual(44)
  await cta.tap()
  await expect(page).toHaveURL(/\/search\?intent=rate$/)
  await page.goBack()
  await expect(card).toBeInViewport()
  await expect.poll(async () => Math.abs((await card.boundingBox()).y - y)).toBeLessThan(15)
  await button(page, "关闭评分邀请").tap()
  await expect(card).toHaveCount(0)
  await expect(cta).toHaveCount(0)
  await expect(title(page, 9)).toHaveCount(1)
  await button(page, "刷新讨论").tap()
  await expect(title(page, 9)).toHaveCount(1)
  await expect(card).toHaveCount(0)
  expect(errors).toEqual([])
})

test("overlap and empty pages do not strand the reader; retry resumes on the failed cursor", async ({ page }) => {
  let failed = false
  const { reads, errors } = await feed(page, cursor => {
    if (!cursor) return { posts: entries(1, 8), nextCursor: "overlap" }
    if (cursor === "overlap") return { posts: entries(7, 2), nextCursor: "empty" }
    if (cursor === "empty") return { posts: [], nextCursor: "more" }
    if (!failed) { failed = true; return null }
    return { posts: [post(8), post(9), post(9), post(10)], nextCursor: null }
  })
  await button(page, "更多讨论").scrollIntoViewIfNeeded()
  await button(page, "加载失败，重试").tap()
  await expect(title(page, 10)).toHaveCount(1)
  for (const i of [1, 7, 8, 9]) await expect(title(page, i)).toHaveCount(1)
  await expect(rating(page)).toHaveCount(1)
  await expect(button(page, "刷新动态 ↑")).toBeVisible()
  expect(reads).toEqual([null, "overlap", "empty", "more", "more"])
  expect(errors).toEqual([])
})

test("empty first page follows a valid cursor and places a short-feed invitation only on the latest feed", async ({ page }) => {
  const { reads, errors } = await feed(page, (cursor, params) => {
    if (params.get("sort") === "useful") return { posts: [post(22)], nextCursor: null }
    return cursor ? { posts: entries(1, 2), nextCursor: null } : { posts: [], nextCursor: "first" }
  })
  await expect(title(page, 2)).toBeVisible()
  await expect(rating(page)).toHaveCount(1)
  expect(reads).toEqual([null, "first"])
  await tab(page, "最多赞同").tap()
  await expect(title(page, 22)).toBeVisible()
  await expect(rating(page)).toHaveCount(0)
  await expect(title(page, 1)).toHaveCount(0)
  await tab(page, "最新").tap()
  await expect(rating(page)).toHaveCount(1)
  await expect(title(page, 22)).toHaveCount(0)
  expect(errors).toEqual([])
})

test("cyclic pages stop at an explicit retry and preserve loaded posts", async ({ page }) => {
  const { reads, errors } = await feed(page, cursor =>
    cursor ? { posts: [], nextCursor: "loop" } : { posts: entries(1, 6), nextCursor: "loop" })
  await button(page, "更多讨论").scrollIntoViewIfNeeded()
  await expect(button(page, "加载失败，重试")).toBeVisible()
  await expect(title(page, 6)).toHaveCount(1)
  expect(reads).toEqual([null, "loop"])
  expect(errors).toEqual([])
})
