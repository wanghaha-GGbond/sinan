const { test, expect } = require("@playwright/test")
const path = require("node:path")
const build = path.resolve(__dirname, "../.build/web-test")
const notice = {
  id: "private", postId: "post", replyId: null, title: "未公开的转岗经历",
  kind: "moderation", status: "rejected", feedback: "privacy", readAt: null, createdAt: "2026-01-01T00:00:00Z",
}
const visibility = (page, value) => page.evaluate(value => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value })
  document.dispatchEvent(new Event("visibilitychange"))
}, value)
const nextRender = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))

async function inbox(page) {
  const state = { owner: "first", checks: [], reads: [], errors: [], older: null }
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  page.on("pageerror", error => state.errors.push(error.message))
  await page.route("**/*", async route => {
    const request = route.request()
    const { origin, pathname, searchParams } = new URL(request.url())
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (request.method() === "GET") {
      if (pathname === "/api/auth/me") {
        state.checks.push(state.owner)
        const user = state.owner && { id: state.owner, displayName: "测试成员", role: "user" }
        return route.fulfill({ headers, json: { user } })
      }
      if (pathname === "/api/forum/notifications") {
        const owner = request.headers()["x-sinan-form-owner"]
        state.reads.push(owner)
        if (searchParams.has("cursor")) return route.fulfill({ headers, json: await state.older })
        const first = owner === "first"
        return route.fulfill({ headers, json: {
          items: first ? [notice] : [], unreadCount: first ? 1 : 0, nextCursor: first ? "older" : null,
        } })
      }
      if (origin === "https://app.example.test") {
        if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (/^\/(assets|_expo)\//.test(pathname)) return route.fulfill({ path: path.join(build, pathname) })
        if (pathname === "/favicon.ico") return route.abort()
      }
    }
    state.errors.push(request.method() + " " + pathname)
    return route.abort()
  })
  await page.goto("/notifications")
  await expect(page.getByText(notice.title)).toBeVisible()
  return state
}

test("hiding the inbox removes moderation details and defers account changes until resume", async ({ page }) => {
  const state = await inbox(page)
  await expect(page.getByText(/请移除姓名/)).toBeVisible()
  await visibility(page, "hidden")
  await expect(page.getByText(notice.title)).toHaveCount(0)
  await expect(page.getByText(/请移除姓名|条未读/)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "全部标为已读" })).toHaveCount(0)

  state.owner = "second"
  await page.evaluate(() => {
    const key = "sinan.auth.token", newValue = "another-test-session"
    localStorage.setItem(key, newValue)
    window.dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea: localStorage }))
  })
  await nextRender(page)
  expect(state.checks).toEqual(["first"])
  await visibility(page, "visible")
  await visibility(page, "visible")
  await expect(page.getByText("还没有消息")).toBeVisible()
  await expect(page.getByText(notice.title)).toHaveCount(0)
  expect(state.checks).toEqual(["first", "second"])
  expect(state.reads).toEqual(["first", "second"])
  expect(state.errors).toEqual([])
})

test("an older page arriving in the background cannot restore messages before an expired session is checked", async ({ page }) => {
  const state = await inbox(page)
  let release
  state.older = new Promise(resolve => { release = resolve })
  await page.getByRole("button", { name: "更早的消息" }).tap()
  await expect.poll(() => state.reads.length).toBe(2)
  await visibility(page, "hidden")
  state.owner = null
  const response = page.waitForResponse(r => r.request().method() === "GET" && r.url().includes("cursor=older"))
  release({ items: [{ ...notice, id: "late", title: "之前的审核通知" }], unreadCount: 2, nextCursor: null })
  await (await response).finished()
  await nextRender(page)
  await expect(page.getByText(/之前的审核通知|未公开的转岗经历|条未读/)).toHaveCount(0)
  await visibility(page, "visible")
  await expect(page.getByText("登录后查看消息")).toBeVisible()
  expect(state.checks).toEqual(["first", null])
  expect(state.reads).toEqual(["first", "first"])
  expect(state.errors).toEqual([])
})
