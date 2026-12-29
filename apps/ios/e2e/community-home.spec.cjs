const { test, expect } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const brand = "10000000-0000-4000-8000-000000000001"
const names = ["字节跳动", "腾讯", "示例创新", "第四公司", "国际物流", "云计算", "杭城设备", "示例工程", "上海研发与国际工程技术服务有限公司"]
const posts = names.map((companyName, index) => ({
  id: "post-" + index, companyId: index === 0 ? brand : "company-" + index, companyName,
  category: "question", title: "团队协作怎么进行？", content: "希望了解跨团队协作与工作节奏的真实情况。",
  status: "visible", authorLabel: "匿名成员", isMine: false, createdAt: "2026-01-01T00:00:00Z",
  usefulCount: index, replyCount: index + 1, isUseful: false, logoUrl: "https://untrusted.example.test/tracking.png",
}))
const link = (page, name) => page.getByRole("link", { name, exact: true })

// Serve only the local export and synthetic read responses. Fail on unexpected
// API calls, writes or third-party assets, even when a post contains a logo URL.
async function home(page, { image, firstFailure = false, publicLink, directory = false } = {}) {
  const errors = []
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    const { pathname } = url
    if (pathname.startsWith("/api/") && request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (request.method() === "GET") {
      if (pathname === "/api/auth/me") return route.fulfill({ headers, json: { user: null } })
      if (pathname === "/api/forum/explore" && !url.search) return route.fulfill({ headers, json: { companies: [], nextCursor: null } })
      if (pathname === "/api/forum/posts/post-0/share" && publicLink) return publicLink(route, headers)
      if (pathname === "/api/companies/search" && directory) {
        const companies = posts.filter(p => p.companyName.includes(url.searchParams.get("q") || ""))
          .map(p => ({ id: p.companyId, name: p.companyName, city: "深圳" }))
        return route.fulfill({ headers, json: { companies, total: companies.length, nextPage: null } })
      }
      if (pathname === "/api/forum/posts") {
        if (firstFailure) {
          firstFailure = false
          return route.fulfill({ headers, status: 503, json: {} })
        }
        const id = url.searchParams.get("companyId")
        const category = url.searchParams.get("category")
        const selected = posts.filter(item => (!id || item.companyId === id) && (!category || item.category === category))
        return route.fulfill({ headers, json: { posts: selected, nextCursor: null } })
      }
      if (url.origin === "https://app.example.test") {
        if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (pathname.includes("/company-logos/") && image) return image(route, pathname)
        if (pathname.startsWith("/assets/") || pathname.startsWith("/_expo/")) return route.fulfill({ path: path.join(build, pathname) })
        if (pathname === "/favicon.ico") return route.abort()
      }
    }
    errors.push(request.method() + " " + url)
    return route.abort()
  })
  await page.goto("/", { waitUntil: "domcontentloaded" })
  return errors
}

test("home keeps the first discussion usable while a local logo loads or fails", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 518 })
  let release
  const pending = new Promise(resolve => { release = resolve })
  const images = []
  const errors = await home(page, { image: async (route, pathname) => {
    images.push(pathname)
    await pending
    return route.abort()
  } })
  const company = link(page, "字节跳动 ›")
  await expect.poll(() => images.length).toBeGreaterThan(0)
  await expect(company.getByText("字", { exact: true })).toBeVisible()
  const before = await company.boundingBox()
  expect(before.height).toBeGreaterThanOrEqual(44)
  expect(before.width).toBeGreaterThanOrEqual(44)
  const bottom = await page.getByRole("tab", { name: "社区", exact: true }).boundingBox()
  for (const name of ["赞同，0 人", "1 条回复"]) {
    const action = page.getByRole("button", { name, exact: true })
    await expect(action).toBeInViewport({ ratio: 1 })
    const box = await action.boundingBox()
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.y + box.height).toBeLessThanOrEqual(bottom.y)
  }
  release()
  await expect(company.locator("img")).toHaveCount(0)
  await expect(company.getByText("字", { exact: true })).toBeVisible()
  expect(await company.boundingBox()).toEqual(before)
  // This second company has a known name but an unverified ID.
  await expect(link(page, "腾讯 ›").getByText("腾", { exact: true })).toBeVisible()
  expect(new Set(images).size).toBe(1)
  await company.tap()
  await expect(page.getByText("公司社区", { exact: true })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe("/company/" + brand + "/community")
  expect(errors).toEqual([])
})

test("community retry and keyboard navigation reach the last orbit and the post link once", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.addInitScript(() => localStorage.setItem("sinan.app.appearance", "light"))
  const errors = await home(page, { firstFailure: true })
  await expect(page.getByRole("alert")).toContainText("讨论暂时加载失败")
  await page.getByRole("button", { name: "重新加载社区" }).click()
  const first = link(page, "字节跳动 ›")
  await expect(first.locator("img")).toHaveCount(1)
  await expect(first.getByText("字", { exact: true })).toHaveCount(0)
  await expect(link(page, names[3] + "社区")).toBeInViewport({ ratio: 0.99 })
  await link(page, names[0] + "社区").focus()
  for (const name of names.slice(1)) {
    await page.keyboard.press("Tab")
    await expect(link(page, name + "社区")).toBeFocused()
  }
  await expect(link(page, names.at(-1) + "社区")).toBeInViewport({ ratio: 0.99 })
  await page.keyboard.press("Enter")
  await expect(page.getByText("公司社区", { exact: true })).toBeVisible()
  expect(new URL(page.url()).searchParams.get("companyId")).toBe(posts.at(-1).companyId)
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(first).toBeInViewport()
  await expect(link(page, names.at(-1) + "社区")).toBeInViewport({ ratio: 0.99 })
  await expect(link(page, names.at(-1) + "社区")).toBeFocused()
  await page.keyboard.press("Shift+Tab")
  await expect(link(page, names.at(-2) + "社区")).toBeFocused()
  await first.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByText("公司社区", { exact: true })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe("/company/" + brand + "/community")
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(first).toBeInViewport()
  await page.setViewportSize({ width: 390, height: 844 })
  await link(page, "腾讯社区").tap()
  await expect(page.getByText("公司社区", { exact: true })).toBeVisible()
  expect(new URL(page.url()).searchParams.get("companyId")).toBe(posts[1].companyId)
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(first).toBeInViewport()
  expect(errors).toEqual([])
})

test("the original planet is rendered, cycles between rooms and requests the selected topic", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const errors = await home(page)
  const planet = link(page, "进入工作体验星球")
  await expect(planet).toBeInViewport({ ratio: 1 })
  await expect.poll(() => planet.locator("img").evaluate(img => img.naturalWidth)).toBeGreaterThan(400)
  expect((await planet.boundingBox()).width).toBeGreaterThan(160)
  await page.getByRole("button", { name: "下一颗星球" }).tap()
  await expect(link(page, "进入字节跳动星球")).toHaveAttribute("href", new RegExp("companyId=" + brand))
  await page.getByRole("button", { name: "上一颗星球" }).tap()
  await planet.tap()
  await expect(page).toHaveURL(/\/community\?category=experience$/)
  await expect(page.getByText("这个话题还没有公开讨论。")).toBeVisible()
  expect(errors).toEqual([])
})

test("the directory searches companies directly and Back preserves the search", async ({ page }) => {
  const errors = await home(page, { directory: true })
  await link(page, "发现公司社区").tap()
  const search = page.getByRole("textbox", { name: "搜索公司社区" })
  await search.fill("示例工程")
  await link(page, "示例工程社区").tap()
  await expect(page.getByText("公司社区", { exact: true })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe("/company/company-7/community")
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(search).toHaveValue("示例工程")
  expect(errors).toEqual([])
})

test("share rechecks public visibility without authorization and exposes only a clean post URL", async ({ page }) => {
  await page.addInitScript(() => {
    window.sharedPosts = []
    Object.defineProperty(navigator, "share", { value: async data => { window.sharedPosts.push(data) } })
  })
  const auth = []
  const errors = await home(page, { publicLink: async (route, headers) => {
    auth.push(await route.request().headerValue("authorization"))
    if (auth.length === 1) return route.fulfill({ headers, status: 404, json: { error: "帖子暂不可分享" } })
    return route.fulfill({ headers, json: { title: posts[0].title, company: posts[0].companyName } })
  } })
  const share = page.getByRole("button", { name: "分享", exact: true }).first()
  await share.tap()
  await expect(page.getByText("暂时无法分享，请稍后再试")).toBeVisible()
  expect(await page.evaluate(() => window.sharedPosts)).toEqual([])
  await share.tap()
  await expect.poll(() => page.evaluate(() => window.sharedPosts.length)).toBe(1)
  const [post] = await page.evaluate(() => window.sharedPosts)
  expect(Object.keys(post)).toEqual(["url"])
  expect(new URL(post.url).pathname).toBe("/community/post-0")
  expect(new URL(post.url).search + new URL(post.url).hash).toBe("")
  expect(auth).toEqual([null, null])
  expect(errors).toEqual([])
})
