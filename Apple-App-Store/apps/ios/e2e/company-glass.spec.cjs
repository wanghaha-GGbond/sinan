const { test, expect } = require("@playwright/test")
const path = require("node:path")
const build = path.resolve(__dirname, "../.build/web-test")
const id = "10000000-0000-4000-8000-000000000002"
const company = {
  id, name: "示例科技", shortName: "示例科技", city: "深圳", industry: "软件", employeeStars: 4.3, ratingCount: 12,
  reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
  legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null, registeredName: "示例科技有限公司",
  englishName: null, aliases: null, size: "10000 人以上", financingStage: null, website: null, logoUrl: null,
  description: "测试简介", businessStatus: null, foundedDate: null,
}
const headers = {
  "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST",
  "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client",
}
const data = {
  ["/api/companies/" + id]: { company },
  ["/api/companies/" + id + "/reviews"]: { reviews: [], nextCursor: null },
  ["/api/companies/" + id + "/ratings"]: { mine: null, summary: { stars: 4.3, count: 12 } },
  "/api/forum/posts": { posts: [], nextCursor: null },
}

async function fixture(page) {
  let user = null
  const errors = []
  const button = name => page.getByRole("button", { name, exact: true })
  let requests = 0
  await page.setViewportSize({ width: 320, height: 568 })
  await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "test-only"))
  page.on("pageerror", e => errors.push(e.message))
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (request.method() === "POST" && url.pathname === "/api/auth/login") {
      user = { id: "member", displayName: "测试成员", role: "user", trustLevel: 0 }
      return route.fulfill({ headers, json: { user, token: "member-test-token" } })
    }
    if (request.method() === "GET") {
      if (url.pathname === "/api/auth/me") return route.fulfill({ headers, json: { user } })
      if (url.pathname === "/api/promise-records") {
        if (request.headers().authorization || url.searchParams.get("companyId") !== id) errors.push("invalid public request")
        const record = {
          id: "case", companyId: ++requests === 1 ? "wrong" : id, promiseCategory: "薪酬",
          promiseDate: "2025-01-02", promiseText: "测试承诺", outcomeText: "测试结果",
          outcomeStatus: "kept", evidence: "私人证据",
        }
        return route.fulfill({ headers, json: { records: [record] } })
      }
      if (Object.hasOwn(data, url.pathname)) return route.fulfill({ headers, json: data[url.pathname] })
      if (url.origin === "https://app.example.test") {
        if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (url.pathname.startsWith("/_expo/") || url.pathname.startsWith("/assets/")) {
          return route.fulfill({ path: path.join(build, url.pathname) })
        }
        if (url.pathname === "/favicon.ico") return route.abort()
      }
    }
    errors.push(request.method() + " " + url.pathname)
    return route.abort()
  })

  return { button, errors, requests: () => requests }
}

test("company sections keep all ten rating choices and reject another company's promise records", async ({ page }) => {
  const { button, errors, requests } = await fixture(page)
  await page.goto("/company/" + id)
  await button("公司简介").tap()
  await expect(page.getByText("测试简介")).toBeVisible()
  await button("承诺").tap()
  await expect(page.getByText("测试结果")).toHaveCount(0)
  await button("重试承诺记录").tap()
  await expect(page.getByText("测试结果")).toBeVisible()
  await expect(page.getByText("私人证据")).toHaveCount(0)
  await button("关闭承诺记录").tap()
  await button("评分").tap()
  await button("前员工").tap()
  for (const label of ["总体评分", "薪酬值得", "成长空间", "直属领导", "加班真实度", "承诺兑现"]) {
    await button(label + " 4 星").tap()
  }
  for (const choice of ["马上调整", "一线自己定", "接手新挑战", "各自攻关"]) await button(choice).tap()
  await expect(page.getByText("RFGI", { exact: true })).toBeVisible()
  await expect(page.getByText("已答 10 / 10")).toBeVisible()
  await button("承诺").tap()
  await expect(page.getByText("测试结果")).toBeVisible()
  await button("关闭承诺记录").tap()
  await button("评价").tap()
  await expect(page.getByText("公开长评价")).toBeInViewport()
  await button("评分").tap()
  await expect(page.getByText("已答 10 / 10")).toBeVisible()
  await expect(button("前员工")).toHaveAttribute("aria-pressed", "true")
  await expect(button("总体评分 4 星")).toHaveAttribute("aria-pressed", "true")
  expect(requests()).toBe(3)
  expect(errors).toEqual([])
})

test("signing in from a different section cannot claim guest rating choices", async ({ page }) => {
  const { button, errors } = await fixture(page)
  await page.goto("/company/" + id + "/ratings")
  await button("前员工").tap()
  await button("总体评分 3 星").tap()
  await button("概览").tap()
  await page.getByRole("link", { name: "登录", exact: true }).tap()
  await page.getByRole("textbox", { name: "邮箱", exact: true }).fill("member@example.test")
  await page.getByPlaceholder("至少 8 位字符").fill("only-for-local-tests")
  await button("登录").tap()
  await button("评分").tap()
  await expect(button("前员工")).toHaveAttribute("aria-pressed", "false")
  await expect(button("总体评分 3 星")).toHaveAttribute("aria-pressed", "false")
  await expect(button("恢复草稿")).toHaveCount(0)
  expect(errors).toEqual([])
})
