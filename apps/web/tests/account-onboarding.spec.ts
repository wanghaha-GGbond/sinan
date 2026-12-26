import { expect, test } from "@playwright/test"

for (const inviteRequired of [true, false]) {
test(`email registration opens from mobile navigation and lands on an editable personal page (invite=${inviteRequired})`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 900 })
  const user = { id: "account-fixture", displayName: "新用户", role: "user", trustLevel: 0 }
  let registered: Record<string, unknown> | undefined
  let saved: Record<string, unknown> | undefined
  await page.route("**/api/auth/me", (route) => route.fulfill({ json: { user: null } }))
  await page.route("**/api/config/register", (route) => route.fulfill({ json: { inviteRequired, emailDeliveryAvailable: true } }))
  await page.route("**/api/auth/register-code", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ email: "person@example.test", ...(inviteRequired ? { inviteCode: "TESTABCD" } : {}) })
    await route.fulfill({ status: 202, json: { message: "验证码已发送", retryAfter: 60 } })
  })
  await page.route("**/api/auth/register", (route) => {
    registered = route.request().postDataJSON()
    return route.fulfill({ status: 201, json: { user } })
  })
  await page.route("**/api/me", (route) => route.fulfill({ json: {
    user: { ...user, reputationScore: 0 }, stats: { directionPoints: 0, nextLevelPoints: 100, streakDays: 0, helpedCount: 0 },
    dailyTasks: [], badges: [], myReviews: [], favoriteCompanies: [], verifications: [], invites: { total: 0, used: 0, unused: [] },
  } }))
  await page.route("**/api/me/profile", (route) => {
    saved = route.request().postDataJSON()
    return route.fulfill({ json: { updated: true, pendingReview: [] } })
  })
  await page.goto("/")
  await page.getByRole("button", { name: "社区菜单", exact: true }).click()
  await page.getByRole("link", { name: "注册", exact: true }).click()
  await expect(page).toHaveURL(/\/register$/)
  await page.getByRole("textbox", { name: "邮箱", exact: true }).fill("Person@Example.test")
  if (inviteRequired) await page.getByLabel("邀请码", { exact: true }).fill("TESTABCD")
  else await expect(page.getByLabel("邀请码", { exact: true })).toHaveCount(0)
  await page.getByRole("button", { name: "获取验证码" }).click()
  await expect(page.getByRole("status")).toContainText("验证码已发送")
  await expect(page.getByRole("button", { name: /秒后重发/ })).toBeDisabled()
  await page.getByRole("textbox", { name: "邮箱验证码", exact: true }).fill("135790")
  await page.getByLabel("密码", { exact: true }).fill("RegistrationTest123!")
  await page.getByLabel("确认密码", { exact: true }).fill("RegistrationTest123!")
  await page.screenshot({ path: testInfo.outputPath("email-register-375.png"), fullPage: true })
  await page.getByRole("button", { name: "注册", exact: true }).click()
  await expect(page).toHaveURL(/\/me$/)
  expect(registered).toEqual({ email: "person@example.test", verificationCode: "135790", password: "RegistrationTest123!", ...(inviteRequired ? { inviteCode: "TESTABCD" } : {}) })
  await expect(page.getByRole("heading", { name: "个人主页", exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "个人主页", exact: true })).toBeVisible()
  await page.getByRole("button", { name: /编辑个人资料/ }).click()
  await page.getByLabel("昵称", { exact: true }).fill("新的昵称")
  await page.getByRole("button", { name: "保存资料", exact: true }).click()
  await expect(page.getByText("资料已保存", { exact: true })).toBeVisible()
  expect(saved?.displayName).toBe("新的昵称")
  await expect(page.getByRole("link", { name: "账号与数据", exact: true }).first()).toHaveAttribute("href", "/settings/account")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath("personal-page-375.png"), fullPage: true })
})
}

test("a failed email delivery is actionable and never claims a code was sent", async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({ json: { user: null } }))
  await page.route("**/api/config/register", (route) => route.fulfill({ json: { inviteRequired: false, emailDeliveryAvailable: true } }))
  await page.route("**/api/auth/register-code", (route) => route.fulfill({ status: 503, json: { error: "验证码发送失败，请稍后重试" } }))
  await page.goto("/register")
  await page.getByRole("textbox", { name: "邮箱", exact: true }).fill("person@example.test")
  await page.getByRole("button", { name: "获取验证码" }).click()
  await expect(page.locator("form").getByRole("alert")).toHaveText("验证码发送失败，请稍后重试")
  await expect(page.getByText("验证码已发送，请查看邮箱", { exact: true })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "获取验证码" })).toBeEnabled()
})

test("an unavailable mail provider is visible and does not accept registration", async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({ json: { user: null } }))
  await page.route("**/api/config/register", (route) => route.fulfill({ json: { inviteRequired: true, emailDeliveryAvailable: false } }))
  await page.goto("/register")
  await expect(page.getByText("邮箱验证暂不可用，请稍后再试。", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "获取验证码" })).toBeDisabled()
  await expect(page.getByRole("button", { name: "注册", exact: true })).toBeDisabled()
})

test("registration checks delivery before enabling a form and retries without losing an invitation", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  let availability: "failure" | "offline" | "online" = "failure"
  await page.route("**/api/config/register", route => availability === "failure"
    ? route.fulfill({ status: 503, json: {} })
    : route.fulfill({ json: { inviteRequired: true, emailDeliveryAvailable: availability === "online" } }))
  await page.goto("/register?invite=TESTABCD&next=%2Fcompany%2Fexample%2Fratings")
  const main = page.getByRole("main")
  await expect(main.getByRole("alert")).toContainText("暂时无法加载")
  await expect(main.getByLabel("邮箱", { exact: true })).toHaveCount(0)
  const retry = main.getByRole("button", { name: "重新检查" })
  availability = "offline"
  await retry.click()
  await expect(main.getByText("邮箱验证暂不可用，请稍后再试。")).toBeInViewport()
  await expect(main.getByRole("link", { name: "已有账号登录" })).toHaveAttribute("href", "/login?next=%2Fcompany%2Fexample%2Fratings")
  await expect(main.getByLabel("邮箱", { exact: true })).toBeDisabled()
  await expect(main.getByLabel("密码", { exact: true })).toHaveCount(0)
  availability = "online"
  await retry.click()
  await expect(main.getByLabel("邀请码", { exact: true })).toHaveValue("TESTABCD")
  await expect(main.getByRole("button", { name: "获取验证码" })).toBeEnabled()
  await expect(main.getByRole("link", { name: "登录", exact: true })).toHaveAttribute("href", "/login?next=%2Fcompany%2Fexample%2Fratings")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test("a guest can return to the original task from recovery and see field errors on an empty attempt", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  const main = page.getByRole("main")
  for (const [destination, label] of [
    ["/company/example/ratings", "登录后继续给公司打分"],
    ["/company/example/community?compose=1&draft=test", "登录后继续编辑帖子"],
    ["/community/example?draft=test", "登录后继续编辑回复"],
  ]) {
    const login = "/login?next=" + encodeURIComponent(destination)
    await page.goto(login)
    await expect(main.getByText(label)).toBeVisible()
    await main.getByRole("link", { name: "忘记密码？" }).click()
    const back = main.getByRole("link", { name: "返回登录" })
    await expect(back).toHaveAttribute("href", login)
    await back.click()
    await expect(main.getByText(label)).toBeVisible()
  }
  await main.getByRole("button", { name: "登录", exact: true }).click()
  await expect(main.getByText("请输入邮箱", { exact: true })).toBeVisible()
  await expect(main.getByText("请输入密码", { exact: true })).toBeVisible()
  const password = main.getByLabel("密码", { exact: true })
  await expect(password).toHaveAttribute("type", "password")
  await main.getByRole("button", { name: "显示密码" }).click()
  await expect(password).toHaveAttribute("type", "text")
  await main.getByRole("button", { name: "隐藏密码" }).click()
  await expect(password).toHaveAttribute("type", "password")
  await page.goto("/forgot-password?next=%2F%2Fexample.invalid")
  await expect(main.getByRole("link", { name: "返回登录" })).toHaveAttribute("href", "/login?next=%2F")
})

test("registration accepts only confirmed delivery, observes retry intervals and resets on address edits", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 518 })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  await page.route("**/api/config/register", route => route.fulfill({ json: { inviteRequired: false, emailDeliveryAvailable: true } }))
  let deliveries = 0
  await page.route("**/api/auth/register-code", route => {
    deliveries++
    if (deliveries === 1) return route.fulfill({ status: 200, json: { message: "验证码已发送", retryAfter: 150 } })
    if (deliveries === 2) return route.fulfill({ status: 202, json: { message: " ", retryAfter: 150 } })
    if (deliveries === 4) return route.fulfill({ status: 429, headers: { "Retry-After": "245" }, json: { error: "请稍后再试" } })
    return route.fulfill({ status: 202, json: { message: "验证码已发送", retryAfter: 150 } })
  })
  await page.goto("/register")
  const email = page.getByLabel("邮箱", { exact: true })
  const code = page.getByLabel("邮箱验证码", { exact: true })
  const send = page.getByRole("button", { name: "获取验证码" })
  const alert = page.locator("form").getByRole("alert")
  await send.click()
  await expect(email).toBeFocused()
  await expect(email).toHaveAccessibleDescription("请输入有效邮箱")
  await email.fill("reader@example.test")
  for (let i = 1; i <= 2; i++) {
    await send.click()
    await expect.poll(() => deliveries).toBe(i)
    await expect(alert).toHaveText("未能确认发送结果，请重试。")
    await expect(page.locator("form").getByRole("status")).toHaveCount(0)
    await expect(send).toBeEnabled()
  }
  await email.fill("second@example.test")
  await send.click()
  await expect(page.locator("form").getByRole("status")).toContainText("验证码已发送")
  await expect(page.getByRole("button", { name: /1\d\d 秒后重发/ })).toBeDisabled()
  await code.fill("135790")
  await email.fill("third@example.test")
  await expect(code).toHaveValue("")
  await expect(send).toBeEnabled()
  await expect(page.locator("form").getByRole("status")).toHaveCount(0)
  await send.click()
  await expect(alert).toHaveText("请稍后再试")
  await expect(page.getByRole("button", { name: /2\d\d 秒后重发/ })).toBeDisabled()
  await email.fill("fourth@example.test")
  await expect(page.getByRole("button", { name: /2\d\d 秒后重发/ })).toBeDisabled()
  expect(deliveries).toBe(4)
})

test("registration ignores a stale email response and focuses field errors without implicit submission", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 518 })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  await page.route("**/api/config/register", route => route.fulfill({ json: { inviteRequired: true, emailDeliveryAvailable: true } }))
  let release!: () => void
  const hold = new Promise<void>(resolve => { release = resolve })
  let deliveries = 0, submissions = 0
  await page.route("**/api/auth/register-code", async route => {
    deliveries++
    await hold
    await route.fulfill({ status: 202, json: { message: "验证码已发送", retryAfter: 80 } })
  })
  await page.route("**/api/auth/register", route => {
    submissions++
    return route.fulfill({ status: 400, json: { error: "验证码错误或已失效，请重新获取" } })
  })
  const query = "?next=" + encodeURIComponent("/community?feed=following")
  await page.goto("/register" + query)
  const email = page.getByLabel("邮箱", { exact: true })
  const invite = page.getByLabel("邀请码", { exact: true })
  const code = page.getByLabel("邮箱验证码", { exact: true })
  const password = page.getByLabel("密码", { exact: true })
  const confirm = page.getByLabel("确认密码", { exact: true })
  const send = page.getByRole("button", { name: "获取验证码" })
  const register = page.getByRole("button", { name: "注册", exact: true })
  await email.fill("old@example.test")
  await send.click()
  await expect(invite).toBeFocused()
  await invite.fill("TESTABCD")
  try {
    await send.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click() })
    await expect.poll(() => deliveries).toBe(1)
    await expect(page.getByRole("button", { name: "发送中…" })).toBeDisabled()
    await email.fill("new@example.test")
  } finally { release() }
  await expect(send).toBeEnabled()
  await register.click()
  await expect(code).toBeFocused()
  await code.fill("135790")
  await password.fill("Example-1234!")
  await confirm.fill("Example-1234?")
  await register.click()
  await expect(confirm).toBeFocused()
  await expect(confirm).toHaveAccessibleDescription("两次密码输入不一致")
  await page.screenshot({ path: info.outputPath("registration-mismatch-320.png") })
  await confirm.fill("Example-1234!")
  await confirm.press("Enter")
  await expect(register).toBeFocused()
  expect(submissions).toBe(0)
  await register.click()
  await expect(code).toBeFocused()
  await expect(code).toHaveAccessibleDescription("验证码错误或已失效，请重新获取")
  await expect(page.locator("form").getByRole("status")).toHaveCount(0)
  expect(deliveries).toBe(1)
  expect(submissions).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage, history.state]))).not.toMatch(/new@example|135790|Example-1234/)
  await page.getByRole("link", { name: "登录", exact: true }).click()
  await expect(page).toHaveURL("/login" + query)
  await expect(page.locator("#login-email")).toHaveValue("")
  await page.getByRole("link", { name: "注册", exact: true }).click()
  await expect(page).toHaveURL("/register" + query)
  for (const field of [email, invite, code, password, confirm]) await expect(field).toHaveValue("")
})
