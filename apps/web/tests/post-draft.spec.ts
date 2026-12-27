import { expect, test, type Page } from "@playwright/test"

const company = "10000000-0000-4000-8000-000000000002"
const path = "/community?companyId=" + company + "&compose=1&sort=useful"
const title = "面试后一般多久收到反馈？"
const content = "岗位交流已经结束，希望提前安排接下来的时间。"

async function fixture(page: Page, width: number) {
  const state = { account: "", posts: 0 }
  await page.setViewportSize({ width, height: width === 320 ? 568 : 844 })
  await page.addInitScript(theme => localStorage.setItem("sinan:theme", theme), width === 320 ? "light" : "dark")
  await page.route("**/api/**", route => {
    const request = route.request()
    const api = new URL(request.url()).pathname
    const send = (json: unknown) => route.fulfill({ json })
    if (api === "/api/config/register") return send({ inviteRequired: false, emailDeliveryAvailable: true })
    if (api === "/api/auth/login" || api === "/api/auth/register") state.account = "local-reader"
    if (api.startsWith("/api/auth/")) return send({ user: state.account ? { id: state.account, role: "user" } : null })
    if (api === "/api/companies/search") return send({ companies: [{ id: company, name: "测试公司", city: "北京" }] })
    if (api === "/api/forum/follows") return send({ companyIds: [] })
    if (api === "/api/forum/notifications") return send({ unreadCount: 0, items: [], nextCursor: null })
    if (api === "/api/forum/posts") {
      if (request.method() === "POST") state.posts++
      return send({ posts: [], nextCursor: null })
    }
    return route.abort()
  })
  const editor = page.locator("#forum-composer")
  const heading = editor.getByLabel("标题", { exact: true })
  const body = editor.getByLabel("正文", { exact: true })
  const topic = editor.getByLabel("话题", { exact: true })
  const resume = editor.getByRole("button", { name: "登录并保留草稿" })
  const submit = editor.getByRole("button", { name: "提交帖子" })
  const storage = () => page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state, decodeURIComponent(new URL(location.href).searchParams.get("next") ?? location.href)]))

  await page.goto(path)
  await topic.selectOption("interview")
  await heading.fill(title)
  await body.fill(content)
  await expect(editor.getByText(/仅当前标签页.*刷新/)).toBeVisible()
  await resume.click()
  await expect(page.locator("#login-email")).toBeVisible()
  const snapshot = await storage()
  expect(snapshot).not.toContain(title)
  expect(snapshot).not.toContain(content)
  return { state, editor, heading, body, topic, resume, submit, storage }
}

test("guest post survives cancelled login and registration in this tab without posting or persisting text", async ({ page }) => {
  const { state, editor, heading, body, topic, resume, submit, storage } = await fixture(page, 320)
  await page.goBack()
  await expect(heading).toHaveValue(title)
  await expect(body).toHaveValue(content)
  await resume.click()
  await page.locator("#login-email").waitFor()
  await page.getByRole("main").getByRole("link", { name: "注册", exact: true }).click()
  await expect(page).toHaveURL(url => url.pathname === "/register")
  await page.locator("#registration-email").fill("reader@example.test")
  await page.locator("#registration-code").fill("123456")
  await page.getByPlaceholder("8–128 位字符").fill("only-for-local-tests")
  await page.getByLabel("确认密码", { exact: true }).fill("only-for-local-tests")
  await page.getByRole("button", {name:"下一步"}).click()
  await page.getByLabel("昵称", {exact:true}).fill("周五见")
  await page.getByRole("button", {name:"注册",exact:true}).click()
  await expect(submit).toBeEnabled()
  await expect(heading).toHaveValue(title)
  await expect(body).toHaveValue(content)
  await expect(topic).toHaveValue("interview")
  await expect(editor.getByLabel("发帖公司")).toHaveValue(company)
  await expect(page).toHaveURL(url => url.searchParams.get("sort") === "useful")
  expect(await storage()).not.toContain(content)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.goBack()
  await expect(page).toHaveURL(url => url.pathname === "/community" && url.searchParams.get("companyId") === company)
  await expect(submit).toBeEnabled()
  await expect(body).toHaveValue("")
  expect(state.posts).toBe(0)
})

test("a different tab signing in cannot claim or replay the guest post", async ({ page }) => {
  const { state, heading, body, submit, resume } = await fixture(page, 390)
  async function change(account: string) {
    state.account = account
    const checked = page.waitForResponse(response => response.url().endsWith("/api/auth/me"))
    await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "sinan.web.session-change", newValue: "refresh" })))
    await checked
  }
  await change("another-reader")
  await expect(submit).toBeEnabled()
  await expect(heading).toHaveValue("")
  await expect(body).toHaveValue("")
  await change("")
  await expect(resume).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(path)
  await expect(body).toHaveValue("")
  expect(state.posts).toBe(0)
})

test("reloading the login page drops a post and returning removes only its legacy storage slot", async ({ page }) => {
  const { state, heading, body, submit } = await fixture(page, 320)
  await page.evaluate(() => {
    sessionStorage.setItem("zaichang:forum:sign-in", "obsolete")
    sessionStorage.setItem("unrelated", "preserve")
  })
  await page.reload()
  await page.locator("#login-email").fill("reader@example.test")
  await page.locator("#login-password").fill("only-for-local-tests")
  await page.locator('form button[type="submit"]').click()
  await expect(submit).toBeEnabled()
  await expect(heading).toHaveValue("")
  await expect(body).toHaveValue("")
  expect(await page.evaluate(() => [sessionStorage.getItem("zaichang:forum:sign-in"), sessionStorage.getItem("unrelated")]))
    .toEqual([null, "preserve"])
  expect(state.posts).toBe(0)
})
