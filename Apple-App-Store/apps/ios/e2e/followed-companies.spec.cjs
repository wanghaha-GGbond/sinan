const { test, expect } = require("@playwright/test")
const path = require("node:path")
const build = path.resolve(__dirname, "../.build/web-test")
const companies = Array.from({ length: 12 }, (_, i) => ({
  id: "20000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
  name: i === 0 ? "初晴科技工作室" : i === 9 ? "初晴软件工作室" : "上海国际研发和制造技术服务有限公司" + (i + 1),
  shortName: i === 0 || i === 9 ? "初晴" : "研发" + (i + 1),
}))
const post = {
  id: "post-A", companyId: companies[0].id, companyName: companies[0].name, category: "question",
  title: "已关注的团队如何协作？", content: "希望了解跨团队协作与工作节奏。",
  status: "visible", authorLabel: "匿名成员", isMine: false, createdAt: "2026-01-01T00:00:00Z",
  usefulCount: 1, replyCount: 0, isUseful: false,
}
const list = items => ({ companyIds: items.map(item => item.id), companies: items })
const feed = (...posts) => ({ posts, nextCursor: null })
const button = (page, name) => page.getByRole("button", { name, exact: true })
const link = (page, i) => page.getByRole("link", { name: companies[i].name + "社区", exact: true })
const label = (page, text) => page.getByText(text, { exact: true })
function delay() {
  let release
  const pending = new Promise(resolve => { release = resolve })
  return { pending, release }
}

// No live network, account or write is used. Public reads must remain
// anonymous; each private read must name the current fixture owner.
async function offline(page) {
  const state = {
    owner: "member-A", errors: [], directory: 0, discussions: 0, writes: [],
    companies: () => ({ json: list(companies) }), posts: () => ({ json: feed() }),
  }
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  page.on("pageerror", error => state.errors.push(error.message))
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    const { pathname, searchParams } = url
    const method = request.method()
    if (pathname.startsWith("/api/")) {
      if (method === "OPTIONS") return route.fulfill({ headers, status: 204 })
      const send = response => route.fulfill({ headers, ...response })
      if (pathname === "/api/auth/me" && method === "GET") return send({ json: {
        user: state.owner ? { id: state.owner, role: "user", displayName: null } : null,
      } })
      if (pathname === "/api/me/ratings" && method === "GET") return send({ json: { ratings: [], nextCursor: null } })
      if (pathname === "/api/forum/notifications" && method === "GET" && searchParams.get("count") === "1") {
        return send({ json: { unreadCount: 0 } })
      }
      const following = searchParams.get("feed") === "following"
      const owner = request.headers()["x-sinan-form-owner"]
      if (following || pathname === "/api/forum/follows") {
        if (!state.owner || owner !== state.owner) state.errors.push("unverified owner: " + owner)
      } else if (owner) state.errors.push("owner on public request")
      // The empty public feed mounts its first discovery page before switching tabs.
      if (pathname === "/api/forum/explore" && method === "GET" && !url.search) {
        return send({ json: { companies: [], nextCursor: null } })
      }
      if (pathname === "/api/forum/posts" && method === "GET") {
        if (!following) return send({ json: feed() })
        return send(await state.posts(++state.discussions))
      }
      if (pathname === "/api/forum/follows") {
        if (method === "GET" && searchParams.get("include") === "companies") return send(await state.companies(++state.directory))
        if (method === "GET" && !url.search) return send({ json: { companyIds: list(companies).companyIds } })
        if (method === "PUT" && state.write) {
          const body = request.postDataJSON()
          state.writes.push(body)
          return send(state.write(body))
        }
      }
    } else if (url.origin === "https://app.example.test" && method === "GET") {
      if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
      if (pathname.startsWith("/assets/") || pathname.startsWith("/_expo/")) return route.fulfill({ path: path.join(build, pathname) })
      if (pathname === "/favicon.ico") return route.abort()
    }
    state.errors.push(method + " " + url)
    return route.abort()
  })
  return state
}

test("followed companies remain usable through a slow or failed feed and return to the filtered list", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 518 })
  const state = await offline(page)
  const slow = delay()
  state.posts = n => n === 1 ? slow.pending : { json: feed() }
  await page.goto("/")
  const following = page.getByRole("tab", { name: "关注", exact: true })
  await following.click()
  await expect(label(page, "已关注 12 家")).toBeInViewport()
  await expect(link(page, 2)).toBeInViewport({ ratio: 1 })
  await expect(link(page, 3)).toHaveCount(0)
  expect((await link(page, 0).boundingBox()).height).toBeGreaterThanOrEqual(44)
  slow.release({ status: 503, json: {} })
  await expect(label(page, "讨论暂时加载失败，请重试。")).toBeVisible()
  await button(page, "查看全部").click()
  const search = page.getByLabel("搜索已关注公司", { exact: true })
  await search.fill("无此公司")
  await expect(label(page, "没有匹配的公司，试试其他名称或简称。")).toBeVisible()
  await button(page, "清空搜索").click()
  await expect(search).toBeFocused()
  await page.setViewportSize({ width: 320, height: 335 })
  await search.fill("研发12")
  await expect(link(page, 11)).toBeInViewport({ ratio: 0.99 })
  await search.press("Enter")
  await expect(search).not.toBeFocused()
  await page.setViewportSize({ width: 320, height: 518 })
  await expect(link(page, 0)).toHaveCount(0)
  await search.fill("初晴")
  await expect(link(page, 0)).toBeVisible()
  await expect(link(page, 9)).toBeVisible()
  expect(state.directory).toBe(1)
  await link(page, 9).press("Enter")
  await expect(label(page, "公司社区")).toBeVisible()
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ companyId: companies[9].id, name: companies[9].name })
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(following).toHaveAttribute("aria-selected", "true")
  await expect(search).toHaveValue("初晴")
  await expect(link(page, 9)).toBeInViewport()
  await button(page, "收起").click()
  await expect(label(page, "关注的公司暂无公开讨论。")).toBeVisible()
  await expect(label(page, "还没有关注公司")).toHaveCount(0)
  expect(state.directory).toBe(2)
  expect(state.discussions).toBe(2)
  expect(state.errors).toEqual([])
})

test("missing names, retryable errors, empty follows and guests are distinct", async ({ page }) => {
  const state = await offline(page)
  state.companies = n => n === 1 ? { json: { companyIds: [companies[0].id] } } :
    n === 2 ? { status: 503, json: {} } : { json: list([]) }
  await page.goto("/community?feed=following")
  await expect(page.getByRole("alert")).toContainText("已关注 1 家")
  await expect(page.getByText(companies[0].id)).toHaveCount(0)
  await expect(label(page, "还没有关注公司")).toHaveCount(0)
  await button(page, "重试公司列表").click()
  await expect(page.getByRole("alert")).toHaveText("公司列表暂不可用。")
  await button(page, "重试公司列表").click()
  await expect(label(page, "还没有关注公司")).toBeVisible()
  await expect(label(page, "关注的公司暂无公开讨论。")).toHaveCount(0)
  state.owner = null
  await page.reload()
  await expect(button(page, "登录")).toBeVisible()
  await expect(button(page, "重试公司列表")).toHaveCount(0)
  expect(state.directory).toBe(3)
  expect(state.discussions).toBe(1)
  expect(state.errors).toEqual([])
})

test("either private read can deny the session and immediately hide the other result", async ({ page }) => {
  const state = await offline(page)
  const directory = delay(), posts = delay()
  state.companies = n => n === 1 ? directory.pending : { json: list([companies[9]]) }
  state.posts = n => n === 1 ? { json: feed(post) } : posts.pending
  await page.goto("/community?feed=following")
  await expect(label(page, post.title)).toBeVisible()
  directory.release({ status: 409, json: {} })
  await expect(button(page, "刷新当前账号")).toBeVisible()
  await expect(label(page, post.title)).toHaveCount(0)
  state.owner = "member-B"
  await button(page, "刷新当前账号").click()
  await expect(link(page, 9)).toBeVisible()
  posts.release({ status: 401, json: {} })
  await expect(button(page, "重新登录")).toBeVisible()
  await expect(link(page, 9)).toHaveCount(0)
  expect(state.errors).toEqual([])
})

test("an external account change cancels late reads and follow writes require the right company receipt", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem("sinan.app.appearance", "light"))
  const state = await offline(page)
  const old = delay()
  state.companies = () => state.owner === "member-A" ? old.pending : { json: list([companies[9]]) }
  state.posts = () => ({ json: state.owner === "member-A" ? feed(post) : feed() })
  await page.goto("/community?feed=following")
  await expect(label(page, post.title)).toBeVisible()
  await expect.poll(() => state.directory).toBe(1)
  state.owner = "member-B"
  await page.evaluate(() => {
    const key = "sinan.auth.token", newValue = "test-only"
    localStorage.setItem(key, newValue)
    window.dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea: localStorage }))
  })
  await button(page, "刷新当前账号").click()
  await expect(link(page, 9)).toBeVisible()
  old.release({ json: list([companies[0]]) })
  await expect(label(page, "关注的公司暂无公开讨论。")).toBeVisible()
  await expect(link(page, 0)).toHaveCount(0)
  await expect(label(page, post.title)).toHaveCount(0)
  await link(page, 9).tap()
  state.write = body => ({ json: state.writes.length === 1 ? { ...body, companyId: companies[0].id } : body })
  await button(page, "已关注").click()
  await button(page, "重试取消关注").click()
  await expect(button(page, "关注")).toBeEnabled()
  expect(state.writes).toEqual(Array(2).fill({ companyId: companies[9].id, following: false }))
  expect(state.errors).toEqual([])
})

for (const fromProfile of [false, true]) {
  test("company Back restores the personal following list " + (fromProfile ? "from profile" : "from a direct link"), async ({ page }) => {
    const state = await offline(page)
    await page.goto(fromProfile ? "/me" : "/community?feed=following")
    if (fromProfile) await page.getByRole("link", { name: /关注的公司动态/ }).click()
    await button(page, "查看全部").click()
    const search = page.getByLabel("搜索已关注公司", { exact: true })
    await search.fill("研发12")
    await link(page, 11).click()
    await expect(label(page, "公司社区")).toBeVisible()
    await expect(page.getByRole("tab", { name: "社区", exact: true })).toHaveAttribute("aria-selected", "true")
    await expect(page).toHaveURL(new RegExp("/company/" + companies[11].id + "/community"))
    if (fromProfile) await button(page, "返回").click()
    else await page.goBack({ waitUntil: "domcontentloaded" })
    await expect(page).toHaveURL(/community\?feed=following/)
    await expect(search).toHaveValue("研发12")
    await expect(link(page, 11)).toBeInViewport()
    expect(state.errors).toEqual([])
  })
}
