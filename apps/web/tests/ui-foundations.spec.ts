import { fulfillCompanySearch } from "./directory-fixture"
import { expect, test } from "@playwright/test"

const widths = [1440, 1280, 768, 390, 375]
const pages = [
  { path: "/community?view=companies", heading: "找公司", name: "home" },
  { path: "/companies", heading: "公司库", name: "companies" },
  { path: "/company/northstar-tech", heading: "北辰智造科技", name: "detail" },
]

for (const width of widths) {
  for (const entry of pages) {
    test(`${entry.name} fits ${width}px`, async ({ page }, testInfo) => {
      test.setTimeout(60_000)
      await page.setViewportSize({ width, height: 900 })
      await page.addInitScript(() => localStorage.setItem("sinan:theme", "light"))
      // This layout fixture has no database and uses a non-UUID company ID.
      // API error/retry behavior is exercised separately in company-ux.spec.ts.
      await page.route("**/api/promise-records?**", route => route.fulfill({ json: { records: [] } }))
      await page.route("**/api/forum/posts?preview=company&companyId=northstar-tech", route => route.fulfill({
        json: { posts: [{ id: "20000000-0000-4000-8000-000000000011", title: "团队平时如何协作？", category: "question" }] },
      }))
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text())
      })
      await page.goto(entry.path)
      await expect(page.getByRole("heading", { name: entry.heading, exact: true }).first()).toBeVisible()
      if (entry.name !== "detail") {
        await expect(page.getByRole("link", { name: /查看北辰/ })).toBeVisible()
      } else {
        await expect(page.getByRole("navigation", { name: "公司信息导航" }).getByRole("link", { name: "概览" })).toHaveAttribute("aria-current", "page")
        await expect(page.getByText("★★★★☆")).toHaveCount(0)
        await expect(page.getByRole("link", { name: /团队平时如何协作/ })).toHaveAttribute("href", "/community/20000000-0000-4000-8000-000000000011?forum=northstar-tech&from=company")
        await expect(page.getByRole("heading", { name: "评价概览" })).toBeVisible()
        await expect(page.getByRole("complementary", { name: "公司证据摘要" })).toBeVisible()
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)")
      if (width < 1024) {
        const nav = page.getByRole("navigation", { name: "快捷导航" })
        await expect(nav.getByRole("link")).toHaveCount(3)
        await expect(nav.getByRole("link", { name: "社区" })).toBeVisible()
      } else {
        await expect(page.getByRole("navigation", { name: "主导航" })).toBeVisible()
      }
      await page.screenshot({ path: testInfo.outputPath(`${entry.name}-${width}.jpg`), fullPage: true, quality: 80 })
      expect(errors).toEqual([])
    })
  }
}

test("directory filters and handles missing scores without inventing stars", async ({ page }) => {
  await page.route("**/api/companies/search**", (route) => fulfillCompanySearch(route, { json: { companies: [
    { id: "empty", name: "暂无样本科技", city: "杭州", industry: "科技", reviewCount: 0, directionScore: 0 },
    { id: "rated", name: "已评价科技", city: "北京", industry: "科技", reviewCount: 10, directionScore: 8 },
  ] } }))
  await page.goto("/companies")
  const empty = page.getByRole("link", { name: /查看暂无样本科技/ })
  await expect(empty).toContainText("暂无评分")
  await expect(empty.locator("svg.lucide-star")).toHaveCount(0)
  await expect(page.getByRole("link", { name: /查看已评价科技/ })).toContainText("4.0")
  await page.getByLabel("城市", { exact: false }).selectOption("杭州")
  await expect(page.getByRole("link", { name: /查看已评价科技/ })).toHaveCount(0)
  await page.getByRole("textbox", { name: "搜索公司", exact: true }).fill("不存在")
  await expect(page.getByText("没有匹配的公司")).toBeVisible()
  await page.getByRole("textbox", { name: "搜索公司", exact: true }).fill("")
  await page.getByLabel("城市", { exact: false }).selectOption("全部")
  await page.getByLabel("排序", { exact: false }).selectOption("score")
  await expect(page.getByTestId("company-directory-item").first()).toContainText("已评价科技")
})

test("recommendation timeline switches order and opens a company", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  // Dates are explicit: current sorting no longer invents recency from IDs.
  await page.route("**/api/companies/search**", route => route.fulfill({ json: { companies: [
    { id: "northstar-tech", name: "北辰智造科技", shortName: "北辰智造", city: "上海", industry: "软件", reviewCount: 20, directionScore: 8, createdAt: "2026-01-01" },
    { id: "jiangliu-tech", name: "江流数科", city: "北京", industry: "软件", reviewCount: 1, directionScore: 7, createdAt: "2026-11-01" },
    { id: "other-fixture", name: "测试公司", city: "深圳", industry: "软件", reviewCount: 2, directionScore: 6, createdAt: "2026-02-01" },
  ] } }))
  await page.goto("/community?view=companies")
  const feed = page.getByTestId("home-recommend-feed")
  await expect(feed.getByTestId("company-feed-item")).toHaveCount(3)
  await expect(feed.getByTestId("company-feed-item").first()).toContainText("北辰智造")
  await feed.getByRole("tab", { name: "最新" }).click()
  await expect(feed.getByRole("tab", { name: "最新" })).toHaveAttribute("aria-selected", "true")
  await expect(feed.getByTestId("company-feed-item").first()).toContainText("江流数科")
  await feed.getByRole("tab", { name: "推荐" }).click()
  await feed.getByRole("link", { name: /查看北辰/ }).click()
  await expect(page).toHaveURL(/\/company\/northstar-tech$/)
  await expect(page.getByRole("heading", { name: "北辰智造科技" })).toBeVisible()
  await expect(page.getByRole("link", { name: "写评价" }).last()).toBeVisible()
})
