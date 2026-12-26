import { expect, test } from "@playwright/test"
import { fulfillCompanySearch } from "./directory-fixture"

test.use({ viewport: { width: 320, height: 700 } })

test("directory ignores uncommitted input and removes only the selected restriction", async ({ page }) => {
  const terms: string[] = []
  await page.route("**/api/companies/search**", route => {
    terms.push(new URL(route.request().url()).searchParams.get("q") ?? "")
    return fulfillCompanySearch(route, { json: { companies: [
      { id: "east", name: "东舟", city: "上海", industry: "软件", employeeStars: 4, ratingCount: 3 },
      { id: "north", name: "北舟", city: "北京", industry: "教育" },
    ] } })
  })
  await page.goto("/companies?city=北京&rated=1&sort=recommendation")
  const input = page.getByRole("textbox", { name: "搜索公司", exact: true })
  await expect(page.getByText("没有匹配的公司")).toBeVisible()
  await input.dispatchEvent("compositionstart")
  await input.fill("dongzhou")
  await input.press("Enter")
  await expect(input).toBeFocused()
  await expect(page).toHaveURL(url => !url.searchParams.has("q"))
  await input.fill("东舟")
  await input.dispatchEvent("compositionend")
  await expect(page).toHaveURL(url => url.searchParams.get("q") === "东舟")
  await expect(page.getByText("没有匹配的公司")).toBeVisible()
  await page.getByRole("button", { name: "取消地区筛选 北京" }).click()
  await expect(page.getByTestId("company-directory-item")).toContainText("东舟")
  await expect(input).toHaveValue("东舟")
  await expect(page.getByRole("checkbox", { name: "只看有评价或评分" })).toBeChecked()
  await page.getByRole("button", { name: "取消评价和评分限制", exact: false }).click()
  await expect(page).toHaveURL(url => url.searchParams.get("q") === "东舟" && url.searchParams.get("sort") === "recommendation"
    && !url.searchParams.has("city") && !url.searchParams.has("rated"))
  expect(terms).not.toContain("dongzhou")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test("rating picker navigates matching legal names and expands cached results without another fetch", async ({ page }) => {
  const terms: string[] = []
  const companies = Array.from({ length: 12 }, (_, index) => ({
    id: "sample-" + index, name: "东舟科技", shortName: "东舟", city: "上海", industry: "软件",
    registeredName: "东舟科技（上海）有限公司第" + (index + 1) + "分公司",
  }))
  await page.route("**/api/companies/search**", route => {
    terms.push(new URL(route.request().url()).searchParams.get("q") ?? "")
    return route.fulfill({ json: { companies } })
  })
  await page.goto("/rate")
  const input = page.getByRole("searchbox", { name: "搜索我的公司" })
  await input.dispatchEvent("compositionstart")
  await input.fill("dongzhou")
  await input.press("Enter")
  await expect(input).toBeFocused()
  await expect(page.getByRole("group", { name: "匹配的公司" })).toHaveCount(0)
  await input.fill("东舟")
  await input.dispatchEvent("compositionend")
  const options = page.getByRole("button", { name: /东舟科技（上海）有限公司/ })
  await expect(options).toHaveCount(10)
  await input.press("ArrowDown")
  await expect(options.first()).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(options.nth(1)).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(input).toBeFocused()
  await page.getByRole("button", { name: "显示更多公司" }).click()
  await expect(options).toHaveCount(12)
  await expect(options.nth(10)).toBeFocused()
  await expect(page.getByRole("link", { name: "在公司库查看全部结果" })).toHaveAttribute("href", "/companies?q=" + encodeURIComponent("东舟"))
  await page.getByRole("button", { name: "清空搜索" }).click()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue("")
  await expect(options).toHaveCount(0)
  expect(terms).toEqual(["东舟"])
})

test("each rating group has one keyboard stop and accepts number keys, arrows, Home and End", async ({ page }) => {
  const response = await page.request.get("/api/companies/search?page=1")
  const id = (await response.json()).companies[0].id
  await page.route("**/api/companies/*/ratings", route => route.fulfill({ json: { mine: null, summary: { stars: null, count: 0 } } }))
  await page.goto("/company/" + id + "/ratings")
  const star = (name: string) => page.getByRole("button", { name, exact: true })
  const companyLink = page.getByTestId("company-page-header").getByRole("link").filter({ has: page.getByTestId("company-logo") })
  await expect(companyLink).toHaveAttribute("href", "/company/" + id)
  expect((await companyLink.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await star("总体评分 3 星").click()
  await page.keyboard.press("ArrowRight")
  await expect(star("总体评分 4 星")).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(star("薪酬值得 1 星")).toBeFocused()
  await page.keyboard.press("End")
  await expect(star("薪酬值得 5 星")).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("Home")
  await expect(star("薪酬值得 1 星")).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("3")
  await expect(star("薪酬值得 3 星")).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(star("成长空间 1 星")).toBeFocused()
  await page.keyboard.press("Shift+Tab")
  await expect(star("薪酬值得 3 星")).toBeFocused()
  await expect(star("薪酬值得 3 星")).toHaveAttribute("aria-pressed", "true")
  const size = await star("薪酬值得 3 星").boundingBox()
  expect(size?.width).toBeGreaterThanOrEqual(44)
  expect(size?.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.goto("/company/" + id + "/community")
  await expect(companyLink).toHaveAttribute("href", "/company/" + id)
  expect((await companyLink.boundingBox())?.height).toBeGreaterThanOrEqual(44)
})

for (const viaLink of [false, true]) {
  test(`review list retains the chosen filter and reading position via ${viaLink ? "detail link" : "browser Back"}`, async ({ page }) => {
    const path = "/company/northstar-tech/reviews"
    await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
    await page.goto(path)
    await expect(page.getByRole("link", { name: "登录", exact: true }).first()).toBeVisible()
    const select = page.getByRole("combobox", { name: "评价分类" })
    await select.selectOption("高赞")
    const link = page.locator("a[id^=review-title-]").nth(4)
    await link.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }))
    const before = await link.evaluate(el => el.getBoundingClientRect().top)
    await link.press("Enter")
    const back = page.getByRole("link", { name: /返回.*评价/ })
    await expect(back).toHaveAttribute("href", path)
    await expect(page.locator('a[href$="#correction"]')).toHaveCount(0)
    await expect(page.getByRole("link", { name: "在本公司论坛发起讨论" })).toHaveAttribute("href", "/company/northstar-tech/community?compose=1#forum-composer")
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (viaLink) await back.click()
    else await page.goBack()
    await expect(page).toHaveURL(url => url.pathname === path)
    await expect(select).toHaveValue("高赞")
    await expect(link).toBeFocused()
    await expect.poll(async () => Math.abs(await link.evaluate(el => el.getBoundingClientRect().top) - before)).toBeLessThan(15)
  })
}
