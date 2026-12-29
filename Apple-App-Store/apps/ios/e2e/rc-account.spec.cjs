const { test, expect } = require("@playwright/test")
const path = require("node:path")
const build = path.resolve(__dirname, "../.build/web-test")
const button = (page, name) => page.getByRole("button", { name, exact: true })
const field = (page, name) => page.getByLabel(name, { exact: true })
const member = { id: "member-A", displayName: "测试成员甲", role: "user", trustLevel: 1 }
const password = "local-test-only"
const token = "sinan.auth.token"

// All reads and writes are intercepted, including account deletion. No credentials,
// messages or server requests are sent outside this test.
async function account(page) {
  const state = {
    user: null, errors: [], logins: [], registrations: [], deletions: [],
    auth: () => ({ json: { user: member, token: "local-session" } }),
    config: { inviteRequired: false, emailDeliveryAvailable: true },
  }
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, DELETE",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  page.on("pageerror", error => state.errors.push(error.message))
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url())
    const method = req.method(), key = method + " " + url.pathname
    const send = json => route.fulfill({ headers, json })
    if (method === "OPTIONS") return route.fulfill({ headers, status: 204 })
    if (key === "GET /api/config/register") return send(state.config)
    if (key === "GET /api/auth/me") return send({ user: state.user })
    if (key === "GET /api/forum/notifications") return send({ unreadCount: 0 })
    if (key === "GET /api/me/ratings") return send({
      ratings: [{ companyId: "10000000-0000-4000-8000-000000000002", companyName: "私密打分公司", stars: 4, updatedAt: "2026-01-01T00:00:00Z" }],
      nextCursor: null,
    })
    if (key === "POST /api/auth/login" || key === "POST /api/auth/register") {
      if (req.headers()["x-sinan-client"] !== "ios") state.errors.push("wrong client")
      const writes = key.endsWith("/login") ? state.logins : state.registrations
      writes.push(req.postDataJSON())
      return route.fulfill({ headers, ...await state.auth(writes.length) })
    }
    if (key === "DELETE /api/me/account") {
      state.deletions.push({ owner: req.headers()["x-sinan-form-owner"], body: req.postDataJSON() })
      return route.fulfill({ headers, status: 409, json: { error: "登录账号已切换" } })
    }
    if (url.origin === "https://app.example.test" && method === "GET") {
      if (req.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
      if (/^\/(assets|_expo)\//.test(url.pathname)) return route.fulfill({ path: path.join(build, url.pathname) })
      if (url.pathname === "/favicon.ico") return route.abort()
    }
    state.errors.push(key)
    return route.abort()
  })
  return state
}

test("a delivered code remains usable during a mail interruption, including leading zeroes and pasted separators", async ({ page }) => {
  const state = await account(page)
  state.config = { inviteRequired: true, emailDeliveryAvailable: false }
  state.auth = n => n === 1 ? { status: 400, json: { error: "验证码错误或已失效，请重新获取" } } :
    { status: 201, json: { user: member, token: "local-session" } }
  await page.goto("/register?next=%2Fsupport")
  await button(page, "已有验证码，继续注册").tap()
  await expect(button(page, "获取验证码")).toHaveCount(0)
  await field(page, "邮箱").fill("Local@Example.test")
  await field(page, "邀请码").fill("ab cd-5678")
  const code = field(page, "邮箱验证码")
  await code.fill("0123456")
  await field(page, "密码").fill(password)
  await field(page, "确认密码").fill(password)
  await button(page, "注册").tap()
  await expect(page.getByRole("alert")).toContainText("请输入 6 位")
  expect(state.registrations).toHaveLength(0)
  await code.fill("０１２-３４５")
  await button(page, "注册").tap()
  await expect(page.getByRole("alert")).toContainText("已失效")
  await expect(code).toHaveValue("")
  await expect(field(page, "密码")).toHaveValue(password)
  await code.fill("078 901")
  await button(page, "注册").tap()
  await expect(page).toHaveURL(/\/support$/)
  expect(state.registrations).toEqual(["012345", "078901"].map(verificationCode => ({
    email: "local@example.test", password, verificationCode, inviteCode: "ABCD5678",
  })))
  expect(state.errors).toEqual([])
})

for (const route of ["login", "register"]) test("a late " + route + " receipt cannot replace a newer session", async ({ page }) => {
  const state = await account(page)
  let release
  const delayed = new Promise(resolve => { release = resolve })
  state.auth = () => delayed
  await page.goto("/" + route + "?next=%2Fsupport")
  if (route === "login") {
    await button(page, "手机").tap()
    await field(page, "手机号").fill("+86 138-0013-8000")
  } else {
    await field(page, "邮箱").fill("local@example.test")
    await field(page, "邮箱验证码").fill("123456")
    await field(page, "确认密码").fill(password)
  }
  await field(page, "密码").fill(password)
  await button(page, route === "login" ? "登录" : "注册").tap()
  await expect.poll(() => state.logins.length + state.registrations.length).toBe(1)
  if (route === "login") expect(state.logins[0]).toEqual({ phone: "13800138000", password })
  await page.evaluate(key => {
    localStorage.setItem(key, "newer-session")
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: "newer-session", storageArea: localStorage }))
  }, token)
  await expect(page.getByRole("alert")).toContainText("登录状态已更改")
  const response = page.waitForResponse(r => r.url().endsWith("/api/auth/" + route) && r.request().method() === "POST")
  release({ status: route === "login" ? 200 : 201, json: { token: "stale-session", user: member } })
  await (await response).finished()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await expect(field(page, "密码")).toHaveValue("")
  expect(await page.evaluate(key => localStorage.getItem(key), token)).toBe("newer-session")
  expect(new URL(page.url()).pathname).toBe("/" + route)
  expect(state.errors).toEqual([])
})

test("backgrounding conceals records and clears deletion intent before checking for expiry", async ({ page }) => {
  const state = await account(page)
  state.user = member
  await page.addInitScript(key => localStorage.setItem(key, "local-session"), token)
  await page.goto("/me")
  await button(page, "我的打分").tap()
  await expect(page.getByText("私密打分公司")).toBeVisible()
  await button(page, "账号与数据").tap()
  await field(page, "确认永久注销").fill("DELETE")
  const visibility = value => page.evaluate(value => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value })
    document.dispatchEvent(new Event("visibilitychange"))
  }, value)
  await visibility("hidden")
  await expect(page.getByText("私密打分公司")).toHaveCount(0)
  await expect(page.getByText(member.displayName)).toHaveCount(0)
  await expect(field(page, "确认永久注销")).toHaveCount(0)
  state.user = null
  await visibility("visible")
  await expect(button(page, "登录")).toBeVisible()
  await expect(button(page, "我的打分")).toHaveCount(0)
  expect(state.deletions).toHaveLength(0)
  expect(state.errors).toEqual([])
})

test("deletion binds the current owner and a rejected request always requires a fresh confirmation", async ({ page }) => {
  const state = await account(page)
  state.user = member
  await page.addInitScript(key => localStorage.setItem(key, "local-session"), token)
  await page.goto("/me")
  await button(page, "账号与数据").tap()
  await field(page, "确认永久注销").fill("DELETE")
  await button(page, "永久注销账号").tap()
  await expect(page.getByRole("alert")).toContainText("未执行注销")
  await button(page, "账号与数据").tap()
  await expect(field(page, "确认永久注销")).toHaveValue("")
  expect(state.deletions).toEqual([{ owner: member.id, body: { confirmation: "DELETE" } }])
  await button(page, "退出登录").tap()
  await expect(page).toHaveURL(/\/login$/)
  expect(await page.evaluate(key => localStorage.getItem(key), token)).toBeNull()
  expect(state.errors).toEqual([])
})

test("local policies close in place without dropping registration fields or opening a website", async ({ page }) => {
  const state = await account(page)
  await page.goto("/register?next=%2Fsupport")
  await field(page, "邮箱").fill("local@example.test")
  await field(page, "密码").fill(password)
  await page.getByText("《用户协议》", { exact: true }).tap()
  await expect(page.getByText("在场用户协议", { exact: true })).toBeVisible()
  await expect(page.getByText("账号终止", { exact: true })).toBeAttached()
  await button(page, "关闭").tap()
  await expect(field(page, "邮箱")).toHaveValue("local@example.test")
  await expect(field(page, "密码")).toHaveValue(password)
  await expect(page).toHaveURL(/\/register\?next=%2Fsupport$/)
  for (const route of ["/support", "/me"]) {
    await page.goto(route)
    await button(page, "隐私政策").tap()
    await expect(page.getByText("在场隐私政策", { exact: true })).toBeVisible()
    await expect(page.getByText(/也可发送邮件至 .*@/)).toBeAttached()
    await button(page, "关闭").tap()
  }
  expect(state.errors).toEqual([])
})
