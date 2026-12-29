const { test, expect } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const button = (page, name) => page.getByRole("button", { name, exact: true })
const field = (page, name) => page.getByLabel(name, { exact: true })
const key = "sinan.auth.token"
const password = "test-password-only"
const user = { id: "current", displayName: "当前测试成员", role: "user" }
const session = { user, token: "confirmed" }

// Start with a previous account. All writes stay in this fixture and public
// recovery/registration calls must never include the existing bearer.
async function setup(page, handlers) {
  const errors = []
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
    "Access-Control-Expose-Headers": "Retry-After",
  }
  await page.addInitScript(key => localStorage.setItem(key, "previous"), key)
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", async route => {
    const req = route.request(), { origin, pathname } = new URL(req.url())
    const action = req.method() + " " + pathname
    if (req.method() === "OPTIONS") return route.fulfill({ headers, status: 204 })
    if (handlers[action]) {
      if (pathname !== "/api/auth/me" && req.headers().authorization) errors.push("Unexpected bearer on " + action)
      const result = await handlers[action](req)
      return route.fulfill({ ...result, headers: { ...headers, ...result.headers } })
    }
    if (action === "GET /api/auth/me") return route.fulfill({ headers, json: { user: null } })
    if (action === "GET /api/forum/notifications") return route.fulfill({ headers, json: { unreadCount: 0 } })
    if (action === "GET /api/me/ratings") {
      if (req.headers().authorization !== "Bearer confirmed" || req.headers()["x-sinan-form-owner"] !== user.id) errors.push("Wrong owner")
      return route.fulfill({ headers, json: { ratings: [], nextCursor: null } })
    }
    if (origin === "https://app.example.test" && req.method() === "GET") {
      if (req.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
      if (/^\/(assets|_expo)\//.test(pathname)) return route.fulfill({ path: path.join(build, pathname) })
      if (pathname === "/favicon.ico") return route.abort()
    }
    errors.push(action)
    return route.abort()
  })
  return errors
}

test("recovery requires a clean 202 and honors server throttling and resend after background time", async ({ page }) => {
  await page.clock.install()
  const sent = []
  const errors = await setup(page, {
    "POST /api/auth/forgot-password": req => {
      sent.push(req.postDataJSON())
      if (sent.length === 1) return { status: 200, json: { message: "响应不完整" } }
      if (sent.length === 2) return { status: 202, json: { message: "响应冲突", error: "错误" } }
      if (sent.length === 3) return { status: 429, headers: { "Retry-After": "180" }, json: {} }
      return { status: 202, json: { message: "如果该邮箱已注册，会收到重置链接。" } }
    },
  })
  await page.goto("/login?next=%2Fnotifications")
  await button(page, "手机").tap()
  await button(page, "忘记密码？").tap()
  const email = field(page, "注册邮箱")
  await email.fill("Local@Example.test")
  for (let i = 0; i < 2; i++) {
    await button(page, "发送重置链接").tap()
    await expect(page.getByRole("alert")).toContainText("未能确认发送结果")
    await expect(page.getByRole("status")).toHaveCount(0)
  }
  await button(page, "发送重置链接").tap()
  const wait = page.getByRole("button", { name: /^1\d\d 秒后重发$/ })
  await expect(wait).toBeDisabled()
  await email.fill("Other@Example.test")
  await email.press("Enter")
  await expect(wait).toBeDisabled()
  expect(sent).toHaveLength(3)
  await page.clock.fastForward(181000)
  await button(page, "发送重置链接").tap()
  await expect(page.getByRole("status")).toContainText("如果该邮箱已注册")
  await expect(page.getByText(/15 分钟/)).toBeVisible()
  await email.press("Enter")
  await page.clock.fastForward(61000)
  await button(page, "重新发送重置链接").tap()
  await expect(page.getByRole("status")).toContainText("如果该邮箱已注册")
  expect(sent).toEqual(["local", "local", "local", "other", "other"].map(name => ({ email: name + "@example.test" })))
  await button(page, "返回登录").tap()
  await expect(field(page, "邮箱")).toHaveValue("Other@Example.test")
  await expect(page.getByText("登录后查看回复和审核结果")).toBeVisible()
  expect(errors).toEqual([])
})

for (const route of ["login", "register"]) test(route + " does not transfer secrets to another address or persist an ambiguous receipt", async ({ page }) => {
  const registering = route === "register"
  const writes = []
  const errors = await setup(page, {
    "GET /api/config/register": () => ({ json: { inviteRequired: false, emailDeliveryAvailable: true } }),
    "POST /api/auth/register-code": () => ({ status: 202, json: { message: "验证码已发送", retryAfter: 60 } }),
    ["POST /api/auth/" + route]: req => {
      writes.push(req.postDataJSON())
      if (writes.length === 1) return { status: registering ? 200 : 202, json: session }
      return { status: registering ? 201 : 200, json: session }
    },
  })
  await page.goto("/" + route + "?next=%2Fsupport")
  const email = field(page, "邮箱"), secret = field(page, "密码")
  const code = field(page, "邮箱验证码"), confirmation = field(page, "确认密码")
  await email.fill("first@example.test")
  if (registering) {
    await button(page, "获取验证码").tap()
    await expect(page.getByRole("status")).toContainText("验证码已发送")
    await code.fill("123456")
    await confirmation.fill(password)
  }
  await secret.fill(password)
  await email.fill("second@example.test")
  await expect(secret).toHaveValue("")
  if (registering) {
    await expect(confirmation).toHaveValue("")
    await expect(code).toHaveValue("")
    await code.fill("045678")
    await confirmation.fill(password)
  }
  await secret.fill(password)
  const submit = button(page, registering ? "注册" : "登录")
  await submit.tap()
  await expect(page.getByRole("alert")).toContainText(registering ? "未能确认注册结果" : "服务响应格式错误")
  expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe("previous")
  expect(writes).toEqual([{ email: "second@example.test", password, ...(registering ? { verificationCode: "045678" } : {}) }])
  await submit.tap()
  await expect(page).toHaveURL(/\/support$/)
  expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe("confirmed")
  expect(errors).toEqual([])
})

test("a delayed account read cannot restore a stale profile after local credentials change", async ({ page }) => {
  let release
  const pending = new Promise(resolve => { release = resolve })
  const errors = await setup(page, {
    "GET /api/auth/me": req => req.headers().authorization === "Bearer previous" ? pending : { json: { user } },
  })
  const started = page.waitForRequest(req => req.method() === "GET" && req.url().endsWith("/api/auth/me"))
  await page.goto("/me", { waitUntil: "domcontentloaded" })
  await started
  // Same-window storage writes don't generate the cross-tab storage event.
  await page.evaluate(k => localStorage.setItem(k, "confirmed"), key)
  release({ json: { user: { ...user, id: "old", displayName: "旧账号" } } })
  const retry = button(page, "无法读取账号，点此重试")
  await expect(retry).toBeVisible()
  await expect(page.getByText("旧账号")).toHaveCount(0)
  await retry.tap()
  await expect(page.getByText(user.displayName)).toBeVisible()
  expect(errors).toEqual([])
})

test("login keeps invalid input focused and conceals a revealed password while awaiting a receipt", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 335 })
  let release
  const pending = new Promise(resolve => { release = resolve })
  const writes = []
  const errors = await setup(page, {
    "POST /api/auth/login": req => { writes.push(req.postDataJSON()); return pending },
  })
  await page.goto("/login?next=%2Fsupport")
  const email = field(page, "邮箱"), secret = field(page, "密码")
  const reveal = button(page, "显示密码")
  await expect(email).toHaveAttribute("autocomplete", "username")
  await expect(secret).toHaveAttribute("autocomplete", "current-password")
  await expect(reveal).toBeDisabled()
  await email.fill("viewer@example.test")
  await secret.fill("short")
  await secret.press("Enter")
  await expect(page.getByRole("alert")).toContainText("密码至少")
  await expect(secret).toBeFocused()
  await secret.fill(password)
  await reveal.tap()
  await expect(secret).toHaveJSProperty("type", "text")
  await expect(secret).toHaveValue(password)
  await button(page, "登录").tap()
  await expect(button(page, "登录中...")).toBeDisabled()
  await expect(secret).toHaveJSProperty("type", "password")
  await expect(reveal).toBeDisabled()
  await expect(button(page, "手机")).toBeDisabled()
  await expect.poll(() => writes.length).toBe(1)
  release({ status: 401, json: { error: "账号或密码有误" } })
  await expect(page.getByRole("alert")).toContainText("账号或密码有误")
  await expect(secret).toHaveJSProperty("type", "password")
  await expect(secret).toHaveValue(password)
  await expect(reveal).toBeEnabled()
  await reveal.tap()
  await button(page, "手机").tap()
  await expect(secret).toHaveJSProperty("type", "password")
  await expect(secret).toHaveValue("")
  await secret.fill(password)
  await expect(secret).toHaveJSProperty("type", "password")
  expect(writes).toEqual([{ email: "viewer@example.test", password }])
  expect(errors).toEqual([])
})

test("registration reveals one password at a time and hides both on app switch", async ({ page }) => {
  const errors = await setup(page, {
    "GET /api/config/register": () => ({ json: { inviteRequired: true, emailDeliveryAvailable: true } }),
  })
  await page.goto("/register")
  const secret = field(page, "密码"), confirmation = field(page, "确认密码")
  await expect(field(page, "邀请码")).toHaveAttribute("autocomplete", "off")
  await expect(field(page, "邮箱验证码")).toHaveAttribute("autocomplete", "one-time-code")
  for (const input of [secret, confirmation]) {
    await expect(input).toHaveAttribute("autocomplete", "new-password")
    await input.fill(password)
    await expect(input).toHaveJSProperty("type", "password")
  }
  await button(page, "显示密码").tap()
  await expect(secret).toHaveJSProperty("type", "text")
  await button(page, "显示确认密码").tap()
  await expect(secret).toHaveJSProperty("type", "password")
  await expect(confirmation).toHaveJSProperty("type", "text")
  for (const value of ["hidden", "visible"]) {
    await page.evaluate(value => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value })
      document.dispatchEvent(new Event("visibilitychange"))
    }, value)
    await expect(confirmation).toHaveJSProperty("type", "password")
    await expect(confirmation).toHaveValue(password)
  }
  expect(errors).toEqual([])
})
