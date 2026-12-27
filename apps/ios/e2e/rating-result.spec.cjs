const { test, expect } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const id = "10000000-0000-4000-8000-000000000002"
const user = { id: "test-viewer", displayName: "测试账号", role: "user" }
const company = {
  id, name: "上海示例国际工程技术咨询与研发服务有限公司", city: "上海", industry: "软件",
  registeredName: null, shortName: null, englishName: null, aliases: null, size: null, financingStage: null,
  website: null, logoUrl: null, description: null, businessStatus: null, foundedDate: null,
  legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null,
  reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
}
const answers = { role: "former_employee", stars: 4,
  dimensions: { pay_worth: 3, growth: 2, leader: 5, overtime_truth: 1, promise_delivery: 4 } }
const button = (page, name) => page.getByRole("button", { name, exact: true })

// All traffic is handled here. The only accepted write is to this in-memory fixture.
async function rating(page, summary, initial = null) {
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  const errors = [], writes = [], feeds = []
  let mine = initial
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    const { pathname } = url
    if (pathname.startsWith("/api/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
      const respond = json => route.fulfill({ headers, json })
      if (pathname === "/api/companies/" + id + "/ratings" && ["GET", "PUT"].includes(request.method())) {
        if (request.method() === "PUT") {
          mine = request.postDataJSON()
          writes.push(mine)
        }
        return respond({ mine, summary: mine ? summary(mine) : { count: 0, stars: null } })
      }
      if (request.method() === "GET") {
        if (pathname === "/api/auth/me") return respond({ user })
        if (pathname === "/api/companies/" + id) return respond({ company })
        if (pathname === "/api/forum/follows") return respond({ companyIds: [] })
        if (pathname === "/api/forum/posts") {
          feeds.push(Object.fromEntries(url.searchParams))
          return respond({ posts: [], nextCursor: null })
        }
      }
    } else if (url.origin === "https://app.example.test" && request.method() === "GET") {
      if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
      if (pathname.startsWith("/assets/") || pathname.startsWith("/_expo/")) return route.fulfill({ path: path.join(build, pathname) })
      if (pathname === "/favicon.ico") return route.abort()
    }
    errors.push(request.method() + " " + url)
    return route.abort()
  })
  await page.goto("/company/" + id + "/ratings")
  return { errors, writes, feeds }
}

async function visibleReceipt(page) {
  const heading = page.getByRole("status")
  await expect(heading).toHaveText("你的打分已计入")
  await expect(heading).toBeInViewport({ ratio: 1 })
  expect((await heading.boundingBox()).y).toBeGreaterThanOrEqual(61)
  await expect(page.getByText(company.name, { exact: true })).toBeInViewport({ ratio: 1 })
  for (const name of ["去公司社区", "修改打分"]) {
    await expect(button(page, name)).toBeInViewport({ ratio: 1 })
    expect((await button(page, name).boundingBox()).height).toBeGreaterThanOrEqual(44)
  }
}

test("the confirmed result shows actual samples and never passes private answers to the community", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 518 })
  const { errors, writes, feeds } = await rating(page, mine => ({
    count: 12, stars: 3.75, pay_worth: 4.33, growth: mine.dimensions.growth, leader: null,
    overtime_truth: 4.11, promise_delivery: 3.16, dimensionCounts: { pay_worth: 6, growth: 1, overtime_truth: 9 },
  }))
  await button(page, "前员工").click()
  const rows = [
    ["总体评分", 4, "3.8", 12], ["薪酬值得", 3, "4.3", 6], ["成长空间", 2, "暂无", 1],
    ["直属领导", 5, "暂无", null], ["加班真实度", 1, "4.1", 9], ["承诺兑现", 4, "3.2", null],
  ]
  for (const [label, score] of rows) await button(page, label + " " + score + " 星").click()
  await button(page, "提交打分").click()
  await visibleReceipt(page)
  await expect(page.getByText("满分 5 分", { exact: true })).toBeVisible()
  await expect(page.getByText("不足 2 份或缺少数据的分项暂无均分。")).toBeVisible()
  const table = page.getByRole("table")
  await expect(table.getByRole("columnheader")).toHaveText(["维度", "我的打分", "公司均分"])
  await expect(table.getByRole("rowheader")).toHaveText(rows.map(([label]) => label))
  for (const [label, score, average, count] of rows) {
    const cells = table.getByRole("row").filter({ hasText: label }).getByRole("cell")
    await expect(cells.first()).toHaveText(String(score))
    await expect(cells.last().getByText(average, { exact: true })).toBeVisible()
    if (count == null) await expect(cells.last()).not.toContainText("份")
    else await expect(cells.last()).toContainText(count + " 份")
  }
  await expect(page.getByText("前员工", { exact: true })).toHaveCount(0)
  await button(page, "修改打分").click()
  await expect(page.getByText(company.name, { exact: true })).toBeInViewport({ ratio: 1 })
  await expect(button(page, "成长空间 2 星")).toHaveAttribute("aria-pressed", "true")
  expect(writes).toEqual([answers])
  await button(page, "成长空间 5 星").click()
  await button(page, "更新打分").click()
  await visibleReceipt(page)
  await expect(table.getByRole("row").filter({ hasText: "成长空间" }).getByRole("cell").first()).toHaveText("5")
  await button(page, "去公司社区").click()
  await expect(page.getByText("公司社区", { exact: true })).toBeVisible()
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ companyId: id, name: company.name })
  expect(feeds).toEqual([{ companyId: id, sort: "latest" }])
  await button(page, "＋ 发帖").click()
  for (const label of ["帖子标题", "帖子正文"]) await expect(page.getByLabel(label, { exact: true })).toHaveValue("")
  expect(writes).toEqual([answers, { ...answers, dimensions: { ...answers.dimensions, growth: 5 } }])
  expect(errors).toEqual([])
})

test("one rating never appears as an independent company average", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem("sinan.app.appearance", "light"))
  const { writes, errors } = await rating(page, mine => ({
    count: 1, stars: mine.stars, ...mine.dimensions,
    dimensionCounts: { pay_worth: 1, growth: 1, leader: 1, overtime_truth: 1, promise_delivery: 1 },
  }), answers)
  await button(page, "总体评分 5 星").click()
  await button(page, "更新打分").click()
  await expect(page.getByText("目前只有你的打分，暂不展示均分。")).toBeVisible()
  const rows = page.getByRole("table").getByRole("row")
  await expect(rows).toHaveCount(7)
  await expect(rows.getByText("暂无", { exact: true })).toHaveCount(6)
  await expect(rows.nth(1).getByRole("cell").first()).toHaveText("5")
  await expect(page.getByRole("table")).toBeInViewport({ ratio: 1 })
  expect(writes).toEqual([{ ...answers, stars: 5 }])
  expect(errors).toEqual([])
})
