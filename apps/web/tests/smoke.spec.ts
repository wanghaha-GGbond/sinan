import { expect, test } from "@playwright/test"

test("首发首页与核心导航可访问", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "社区", exact: true })).toBeVisible()
  if ((page.viewportSize()?.width ?? 1280) < 1024) await page.getByRole("button", { name: "社区菜单", exact: true }).click()
  await page.getByRole("navigation", { name: "社区板块" }).getByRole("link", { name: "找公司", exact: true }).click()
  const hero = page.locator("main").first()
  await expect(hero.getByRole("search").getByRole("button", { name: "搜索", exact: true })).toBeVisible()
  await expect(hero.getByRole("link", { name: "公司讨论" })).toBeVisible()
  await expect(page.getByRole("link", { name: "隐私政策" })).toBeVisible()
  await expect(page.getByRole("link", { name: "用户协议" })).toBeVisible()
})

test("内部研究不向用户开放", async ({ page, request }) => {
  expect((await page.goto("/research"))?.status()).toBe(404)
  await expect(page.locator('a[href^="/research"]')).toHaveCount(0)
  expect((await request.get("/api/research")).status()).toBe(404)
})

test("合规页面与账号数据入口可访问", async ({ page }) => {
  await page.goto("/legal/privacy")
  await expect(page.getByRole("heading", { name: "在场隐私政策" })).toBeVisible()
  await page.goto("/legal/terms")
  await expect(page.getByRole("heading", { name: "在场用户协议" })).toBeVisible()
  await page.goto("/settings/account")
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings%2Faccount$/)
  await expect(page.getByRole("heading", { name: "登录在场" })).toBeVisible()
})

test("无数据库时真实数据入口明确降级而非展示 mock", async ({ page }) => {
  await page.goto("/community?view=companies")
  await expect(page.getByText("公司数据暂时不可用，请稍后再试")).toBeVisible()
  await expect(page.getByText("北辰智造科技")).toHaveCount(0)

  await page.goto("/company/northstar-tech")
  await expect(page.getByText("公司信息加载失败")).toBeVisible()
  await expect(page.getByText("北辰智造科技")).toHaveCount(0)
})

test("匿名评价要求邀请制账号登录", async ({ request }) => {
  const response = await request.post("/api/reviews", {
    data: {
      companyId: "00000000-0000-0000-0000-000000000000",
      authorRole: "anonymous",
      title: "未登录提交测试",
      content: "这段内容长度足够，但没有登录会话，因此必须在访问数据库之前被拒绝。",
      directionScore: 8,
      ratingDimensions: {
        pay_worth: 8,
        growth: 8,
        leader: 8,
        overtime_truth: 8,
        promise_delivery: 8,
      },
    },
  })
  expect(response.status()).toBe(401)
})

test("健康检查区分存活与可接流状态", async ({ request }) => {
  const live = await request.get("/api/health/live")
  expect(live.status()).toBe(200)
  expect(await live.json()).toMatchObject({ status: "ok", service: "zaichang" })

  const ready = await request.get("/api/health/ready")
  expect(ready.status()).toBe(503)
  expect(await ready.json()).toMatchObject({
    status: "not_ready",
    configuration: "invalid",
    database: "not_checked",
  })
})

test("受保护页面先登录并保留原目的地", async ({ page }) => {
  await page.goto("/submit/review?companyId=company-1")
  await expect(page).toHaveURL(/\/login\?next=%2Fsubmit%2Freview%3FcompanyId%3Dcompany-1$/)
  await expect(page.getByRole("heading", { name: "登录在场" })).toBeVisible()
  await expect(page.getByRole("link", { name: "注册" })).toHaveAttribute(
    "href",
    "/register?next=%2Fsubmit%2Freview%3FcompanyId%3Dcompany-1",
  )

  await page.goto("/settings/account")
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings%2Faccount$/)
})

test("登录表单首次提交就阻止无效输入", async ({ page }) => {
  await page.goto("/login?next=%2Fme")
  await page.getByLabel("邮箱", { exact: true }).fill("not-an-email")
  await page.getByLabel("密码", { exact: true }).fill("short")
  await page.getByRole("button", { name: "登录", exact: true }).click()
  await expect(page.getByText("邮箱格式看起来不太对,检查一下 @ 和域名")).toBeVisible()
  await expect(page.getByText("密码至少 8 位字符")).toBeVisible()
  await expect(page).toHaveURL(/\/login\?next=%2Fme$/)
})

test("登录后回到原页面并可从个人中心退出", async ({ page }) => {
  await page.goto("/login?next=%2Fme")
  await page.getByLabel("邮箱", { exact: true }).fill("test@sinanapp.cn")
  await page.getByLabel("密码", { exact: true }).fill("test1234")
  await page.getByRole("button", { name: "登录", exact: true }).click()
  await expect(page).toHaveURL("/me")
  await expect(page.getByRole("heading", { name: "个人主页", exact: true })).toBeVisible()

  await page.getByRole("button", { name: "退出登录" }).click()
  await expect(page).toHaveURL("/")
  await expect(page.getByRole("link", { name: "登录" })).toBeVisible()
})

test("移动端从社区内部访问公司", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chrome")

  await page.goto("/")
  const nav = page.getByRole("navigation", { name: "快捷导航" })
  await expect(nav.getByRole("link")).toHaveCount(3)
  await expect(nav.getByRole("link", { name: "社区", exact: true })).toHaveAttribute("aria-current", "page")
  if ((page.viewportSize()?.width ?? 1280) < 1024) await page.getByRole("button", { name: "社区菜单", exact: true }).click()
  await page.getByRole("navigation", { name: "社区板块" }).getByRole("link", { name: "找公司", exact: true }).click()
  await page.getByTestId("home-recommend-feed").getByRole("link", { name: "全部公司", exact: true }).click()
  await expect(page).toHaveURL("/companies")
})

test("Web 可安装为独立 App", async ({ request }) => {
  const response = await request.get("/manifest.webmanifest")
  expect(response.status()).toBe(200)
  expect(await response.json()).toMatchObject({
    name: "在场 · 职场方向助手",
    short_name: "在场",
    start_url: "/",
    display: "standalone",
    background_color: "#F8FFFB",
    theme_color: "#19C37D",
  })
})

test("延期页面保留 App 恢复入口且仍返回 404", async ({ request }) => {
  const response = await request.get("/auction")
  expect(response.status()).toBe(404)
  expect(response.headers()["content-type"]).toContain("text/html")
  expect(await response.text()).toContain("这条路还没画在在场上")
})

test("手机底栏直达公司榜单和独立打分", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  const nav = page.getByRole("navigation", { name: "快捷导航" })
  await expect(nav.getByRole("link")).toHaveText(["社区", "公司", "我的"])
  await nav.getByRole("link", { name: "公司" }).click()
  await expect(nav.getByRole("link", { name: "公司" })).toHaveAttribute("aria-current", "page")
  await expect(page.getByRole("heading", { name: "年度公司评分榜" })).toBeVisible()
  await page.getByRole("button", { name: "本月", exact: true }).click()
  await expect(page.getByRole("heading", { name: "本月公司评分榜" })).toBeVisible()
  await page.getByRole("link", { name: "给我的公司打分" }).click()
  await expect(page).toHaveURL(/\/rate$/)
  await expect(nav.getByRole("link", { name: "公司" })).toHaveAttribute("aria-current", "page")
})
