const { test, expect } = require("@playwright/test")
const path = require("node:path")
const build = path.resolve(__dirname, "../.build/web-test")
const button = (page, name) => page.getByRole("button", { name, exact: true })
const field = (page, name) => page.getByLabel(name, { exact: true })
const accepted = { status: 202, json: { message: "验证码已发送", retryAfter: 60 } }
const address = "viewer@example.test", password = "test-only-password"

// Every send and registration is intercepted. No provider, mailbox, real
// account, credentials, or live application is involved.
async function registration(page, inviteRequired = false) {
  const state = { errors: [], codes: [], registrations: [], code: () => accepted }
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client",
    "Access-Control-Expose-Headers": "Retry-After",
  }
  page.on("pageerror", error => state.errors.push(error.message))
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url())
    const { pathname } = url
    if (pathname.startsWith("/api/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ headers, status: 204 })
      if (pathname === "/api/config/register" && request.method() === "GET") {
        return route.fulfill({ headers, json: { inviteRequired, emailDeliveryAvailable: true } })
      }
      if (pathname === "/api/auth/register-code" && request.method() === "POST") {
        state.codes.push(request.postDataJSON())
        const result = await state.code(state.codes.length)
        return route.fulfill({ ...result, headers: { ...headers, ...result.headers } })
      }
      if (pathname === "/api/auth/register" && request.method() === "POST") {
        state.registrations.push(request.postDataJSON())
        return route.fulfill({ headers, status: 201,
          json: { token: "fixture-only", user: { id: "member", displayName: "测试成员", role: "user" } } })
      }
    } else if (url.origin === "https://app.example.test" && request.method() === "GET") {
      if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
      if (pathname.startsWith("/assets/") || pathname.startsWith("/_expo/")) return route.fulfill({ path: path.join(build, pathname) })
      if (pathname === "/favicon.ico") return route.abort()
    }
    state.errors.push(request.method() + " " + url)
    return route.abort()
  })
  await page.goto("/register?next=%2Fsupport")
  return state
}

test("registration follows field order on a short keyboard and preserves the safe destination", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 335 })
  const state = await registration(page, true)
  const email = field(page, "邮箱"), invite = field(page, "邀请码"), code = field(page, "邮箱验证码")
  const secret = field(page, "密码"), confirm = field(page, "确认密码")
  await button(page, "注册").click()
  await expect(email).toBeFocused()
  await expect(page.getByRole("alert")).toBeInViewport()
  await email.fill("Viewer@Example.test")
  await email.press("Enter")
  await expect(invite).toBeFocused()
  await invite.fill("123")
  await button(page, "获取验证码").click()
  await expect(invite).toBeFocused()
  await expect(page.getByRole("alert")).toContainText("8 位邀请码")
  await invite.fill("abcd5678")
  await invite.press("Enter")
  await expect(code).toBeFocused()
  expect(state.codes).toEqual([])
  await button(page, "获取验证码").click()
  await expect(page.getByRole("status")).toContainText("验证码已发送")
  await expect(code).toBeFocused()
  await expect(code).toBeInViewport({ ratio: 1 })
  await code.fill("123456")
  await code.press("Enter")
  await expect(secret).toBeFocused()
  await secret.fill(password)
  await secret.press("Enter")
  await expect(confirm).toBeFocused()
  await confirm.fill("incorrect")
  await confirm.press("Enter")
  await expect(page.getByRole("alert")).toHaveText("两次密码输入不一致")
  await expect(confirm).toBeFocused()
  expect(state.registrations).toEqual([])
  await confirm.fill(password)
  await confirm.press("Enter")
  await expect(page).toHaveURL(/\/support$/)
  expect(state.codes).toEqual([{ email: address, inviteCode: "ABCD5678" }])
  expect(state.registrations).toEqual([{ email: address, inviteCode: "ABCD5678", verificationCode: "123456", password }])
  expect(state.errors).toEqual([])
})

test("a late code cannot replace a different recipient's state; login round trips clear credentials", async ({ page }) => {
  const state = await registration(page)
  let release
  const delayed = new Promise(resolve => { release = resolve })
  state.code = n => n === 1 ? delayed : accepted
  const email = field(page, "邮箱"), code = field(page, "邮箱验证码")
  await email.fill(address)
  await button(page, "获取验证码").dblclick()
  await expect(button(page, "发送中…")).toBeDisabled()
  await expect.poll(() => state.codes.length).toBe(1)
  await email.fill("second@example.test")
  await button(page, "获取验证码").click()
  await expect(page.getByRole("status")).toContainText("验证码已发送")
  await code.fill("456789")
  const response = page.waitForResponse(r => r.url().endsWith("/register-code") && r.request().postDataJSON().email === address)
  release(accepted)
  await response
  await field(page, "密码").fill(password)
  await expect(code).toHaveValue("456789")
  await email.fill("third@example.test")
  await expect(code).toHaveValue("")
  await expect(button(page, "获取验证码")).toBeEnabled()
  await expect(page.getByRole("status")).toHaveCount(0)
  await button(page, "登录").click()
  // Expo can keep inactive tabs mounted. Neither the active login form
  // nor any hidden registration inputs may retain credentials.
  const anyCredential = () => page.locator("input").evaluateAll(nodes => nodes.some(node => node.value !== ""))
  await expect(page.getByText("登录在场", { exact: true })).toBeVisible()
  await expect.poll(anyCredential).toBe(false)
  await button(page, "注册").click()
  await expect(page.getByText("注册在场", { exact: true })).toBeVisible()
  await expect(code).toHaveValue("")
  await expect.poll(anyCredential).toBe(false)
  expect(new URL(page.url()).searchParams.get("next")).toBe("/support")
  expect(state.codes).toHaveLength(2)
  expect(state.errors).toEqual([])
})

test("only a valid 202 starts a send countdown; a 429 stays in force across recipient edits", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sinan.app.appearance", "light"))
  const state = await registration(page)
  state.code = n => n === 1 ? { ...accepted, status: 200 } :
    n === 2 ? { status: 202, json: { message: "", retryAfter: 60 } } :
      { status: 429, headers: { "Retry-After": "321" }, json: {} }
  await field(page, "邮箱").fill(address)
  for (let n = 1; n <= 2; n++) {
    await button(page, "获取验证码").click()
    await expect(page.getByRole("alert")).toHaveText("未能确认发送结果，请重试。")
    await expect(button(page, "获取验证码")).toBeEnabled()
    await expect(page.getByRole("status")).toHaveCount(0)
    expect(state.codes).toHaveLength(n)
  }
  await button(page, "获取验证码").click()
  const limit = page.getByRole("button", { name: /^3\d\d 秒后重发$/ })
  await expect(limit).toBeDisabled()
  await field(page, "邮箱").fill("other@example.test")
  await expect(limit).toBeDisabled()
  await expect(page.getByRole("status")).toHaveCount(0)
  expect(state.codes).toHaveLength(3)
  expect(state.errors).toEqual([])
})
