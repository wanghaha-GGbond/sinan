import { expect, test, type Page } from "@playwright/test"

const companyId = "10000000-0000-4000-8000-000000000002"
const postId = "20000000-0000-4000-8000-000000000001"
const replyId = "30000000-0000-4000-8000-000000000001"
const createdAt = "2026-11-07T12:00:00Z"
const post = {
  id: postId, companyId, companyName: "测试公司", title: "怎么提前了解团队协作方式？",
  content: "想知道不同团队平时是怎么安排跨部门项目和沟通的。\n".repeat(20),
  status: "visible", category: "experience", authorLabel: "匿名成员", createdAt,
  isMine: false, isUseful: false, usefulCount: 2, replyCount: 2,
}
const reply = {
  id: replyId, authorLabel: "匿名成员", createdAt, isMine: false, isPostAuthor: false, status: "visible",
  content: "大家的优先级不同，可以提前问问团队近期的方向。\n".repeat(14),
}
const other = { ...reply, id: "30000000-0000-4000-8000-000000000002", content: "另一条回复" }
const draft = "我的看法是先安排一次见面，然后商量接下来的计划。\n".repeat(12)
const detail = `/community/${postId}?replyId=${replyId}`

async function fixture(page: Page, guest = false) {
  const session = { user: guest ? "" : "member" }
  const writes: { content: string; parentReplyId: string; requestId: string }[] = []
  await page.setViewportSize(guest ? { width: 390, height: 844 } : { width: 320, height: 568 })
  await page.addInitScript(dark => localStorage.setItem("sinan:theme", dark ? "dark" : "light"), guest)
  await page.route("**/api/**", route => {
    const request = route.request()
    const url = new URL(request.url())
    const send = (json: unknown, status = 200) => route.fulfill({ json, status })
    if (url.pathname === "/api/auth/login") session.user = "member"
    if (["/api/auth/login", "/api/auth/me"].includes(url.pathname)) {
      return send({ user: session.user ? { id: session.user, role: "user" } : null })
    }
    if (url.pathname === "/api/forum/notifications") return send({ items: [], unreadCount: 0, nextCursor: null })
    if (url.pathname === "/api/forum/posts/" + postId) return send({
      post, replies: [other], myReplies: [], focusedReply: url.searchParams.get("replyId") === replyId ? reply : null, nextCursor: null,
    })
    if (url.pathname.endsWith("/replies") && request.method() === "POST") {
      writes.push(request.postDataJSON())
      return writes.length === 1 ? send({ error: "模拟网络故障" }, 503) : send({ reply: { id: "30000000-0000-4000-8000-000000000123", status: "pending_review" } })
    }
    return route.abort()
  })
  const input = page.getByLabel("写回复")
  const row = page.locator("#reply-" + replyId)
  async function quote(query: string) {
    await page.goto(detail + query)
    await expect(row).toBeFocused()
    await row.getByRole("button", { name: "回复", exact: true }).press("Enter")
    await expect(input).toBeFocused()
    await input.fill(draft)
  }
  return { writes, input, session, quote }
}

test("a long quoted reply fits above the tabs, survives leaving and retries only once", async ({ page }) => {
  const { writes, input, quote } = await fixture(page)
  await quote("&from=inbox")
  await page.setViewportSize({ width: 320, height: 350 })
  await expect.poll(() => page.evaluate(() => {
    const box = document.querySelector(".flow-reply")!.getBoundingClientRect()
    const top = document.querySelector(".web-nav")!.getBoundingClientRect().bottom
    const tabs = document.querySelector('nav[data-water="tabs"]')!.getBoundingClientRect().top
    return box.top >= top && box.bottom <= tabs && document.documentElement.scrollWidth <= innerWidth
  })).toBe(true)
  await input.dispatchEvent("keydown", { key: "Enter", code: "Enter", ctrlKey: true, isComposing: true, keyCode: 229 })
  await input.press("Enter")
  await expect(input).toHaveValue(draft + "\n")
  expect(writes).toEqual([])
  await input.press("Control+Enter")
  await expect(page.getByText("模拟网络故障")).toBeVisible()
  await page.getByRole("link", { name: /返回消息/ }).click()
  await expect(page).toHaveURL("/me/notifications")
  await page.goBack()
  await expect(input).toHaveValue(draft + "\n")
  await expect(page.getByRole("button", { name: "取消引用" })).toBeVisible()
  await page.getByRole("button", { name: "提交回复" }).click()
  await expect(page.getByText("回复已提交")).toBeVisible()
  await expect(input).toHaveValue("")
  expect(writes).toHaveLength(2)
  expect(writes[0]).toMatchObject({ parentReplyId: replyId, content: draft + "\n" })
  expect(writes[1]).toEqual(writes[0])
})

test("guest cancellation and in-tab login keep the quoted company reply in memory only", async ({ page }) => {
  const { writes, input, quote } = await fixture(page, true)
  await quote("&forum=" + companyId + "&sort=useful")
  const save = page.getByRole("button", { name: "登录并保留回复" })
  await save.click()
  await page.waitForURL(/login\?next=/)
  const next = new URL(page.url()).searchParams.get("next")!
  expect(next).toContain("forum=" + companyId)
  expect(next).toContain("replyId=" + replyId)
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]))
  expect(stored + decodeURIComponent(next)).not.toContain("我的看法")
  await page.goBack()
  await expect(input).toHaveValue(draft)
  await save.click()
  await page.locator("#login-email").fill("reader@example.test")
  await page.locator("#login-password").fill("only-for-local-tests")
  await page.locator('form button[type="submit"]').click()
  await expect(input).toHaveValue(draft)
  await expect(page.getByRole("button", { name: "提交回复" })).toBeEnabled()
  await expect(page.getByRole("link", { name: /返回公司论坛/ })).toHaveAttribute("href", `/company/${companyId}/community?sort=useful`)
  expect(writes).toEqual([])
  await page.reload()
  await expect(input).toHaveValue("")
})

test("another session cannot see a previous account's text or reply target", async ({ page }) => {
  const { session, input, quote, writes } = await fixture(page)
  await quote("")
  for (const user of ["another-reader", "member"]) {
    session.user = user
    const checked = page.waitForResponse(response => response.url().endsWith("/api/auth/me"))
    await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "sinan.web.session-change", newValue: "refresh" })))
    await checked
    await expect(input).toHaveValue("")
    await expect(page.getByRole("button", { name: "取消引用" })).toHaveCount(0)
  }
  expect(writes).toEqual([])
})

test("a login in another window cannot claim the guest reply waiting on sign-in", async ({ page }) => {
  const { session, input, quote, writes } = await fixture(page, true)
  await quote("")
  await page.getByRole("button", { name: "登录并保留回复" }).click()
  await expect(page.locator("#login-email")).toBeVisible()
  session.user = "another-reader"
  await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "sinan.web.session-change", newValue: "refresh" })))
  await expect(page.getByRole("button", { name: "提交回复" })).toBeVisible()
  await expect(input).toHaveValue("")
  await expect(page.getByRole("button", { name: "取消引用" })).toHaveCount(0)
  expect(writes).toEqual([])
})
