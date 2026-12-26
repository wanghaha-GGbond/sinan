import { expect, test, type Page } from "@playwright/test"
import { fulfillCompanySearch } from "./directory-fixture"

const longName = "上海联合创新科技服务集团股份有限公司".repeat(2)
const company = { id: "directory-company", name: longName, city: "上海", industry: "智能制造", employeeStars: 4.2, ratingCount: 5, reviewCount: 0, ratingSampleCount: 0, recommendationRate: 0 }

test("company search preserves the selected leaderboard and offers both direct actions at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.route("**/api/companies/search**", route => fulfillCompanySearch(route, { json: { companies: [company] } }))
  await page.goto("/companies")
  await page.getByRole("button", { name: "本月", exact: true }).click()
  const heading = page.getByRole("heading", { name: "本月公司评分榜" })
  await expect(heading).toBeVisible()
  const field = page.getByLabel("搜索公司", { exact: true })
  await field.fill("上海联合")
  await expect(heading).toBeHidden()
  await page.getByRole("checkbox", { name: /有评价或评分/ }).check()
  await page.getByLabel("排序").selectOption("recommendation")
  const result = page.getByTestId("company-directory-item")
  await expect(result).toContainText(longName)
  await expect(result).not.toContainText("推荐率 0%")
  await expect(page.getByRole("link", { name: `给${longName}打分` })).toHaveAttribute("href", `/company/${company.id}/ratings`)
  await expect(page.getByRole("link", { name: `进入${longName}公司社区` })).toHaveAttribute("href", `/company/${company.id}/community`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole("button", { name: "清除筛选" }).click()
  await expect(heading).toBeVisible()
  await expect(field).toBeFocused()
  await page.getByRole("button", { name: "分类", exact: true }).click()
  await page.getByRole("button", { name: "上市公司", exact: true }).click()
  await expect(field).toHaveValue("上市公司")
  await expect(page.getByRole("link", { name: "添加我的公司" })).toHaveAttribute("href", `/submit/review?mode=add-company&name=${encodeURIComponent("上市公司")}`)
  await page.getByRole("button", { name: "清空搜索" }).click()
  await expect(heading).toBeVisible()
})

async function ratingFixture(page: Page) {
  // Use a routable company from the current local catalog. All votes are intercepted.
  const directory = await page.request.get("/api/companies/search?page=1")
  const id = (await directory.json()).companies[0].id as string
  let user: string | null = null
  let fail = true
  const writes: unknown[] = []
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: user && { id: user, role: "user" } } }))
  await page.route("**/api/companies/*/ratings", route => {
    const summary = { count: 0, stars: null }
    if (route.request().method() === "GET") return route.fulfill({ json: { summary, mine: null } })
    const mine = route.request().postDataJSON()
    writes.push(mine)
    if (fail) return route.fulfill({ status: 503, json: { error: "打分暂时无法保存" } })
    return route.fulfill({ json: { summary: { count: 1, stars: mine.stars, ...mine.dimensions }, mine } })
  })
  return {
    id,
    path: `/company/${id}/ratings`,
    writes,
    login() { user = "local-test-user" },
    retry() { fail = false },
  }
}

test("rating draft survives cancelling login and requires consent on sign-in", async ({ page }) => {
  const fixture = await ratingFixture(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(fixture.path)
  const role = page.getByRole("button", { name: "在职员工" })
  const stars = page.getByRole("button", { name: "总体评分 4 星" })
  await role.click()
  await stars.click()
  const login = page.getByRole("link", { name: "登录后打分" })
  await login.click()
  await expect(page).toHaveURL(url => url.pathname === "/login" && url.searchParams.get("next") === fixture.path)
  await page.goBack()
  await expect(role).toHaveAttribute("aria-pressed", "true")
  await expect(stars).toHaveAttribute("aria-pressed", "true")
  await login.click()
  await expect(page).toHaveURL(/\/login\?/)
  fixture.login()
  await page.goto(fixture.path)
  await expect(role).toHaveAttribute("aria-pressed", "false")
  await page.getByRole("button", { name: "恢复草稿" }).click()
  await expect(stars).toHaveAttribute("aria-pressed", "true")
  await expect(role).toHaveAttribute("aria-pressed", "true")
  expect(fixture.writes).toEqual([])
})

test("missing rating fields receive focus and the submitted values survive retry", async ({ page }) => {
  const fixture = await ratingFixture(page)
  fixture.login()
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto(fixture.path)
  const submit = page.getByRole("button", { name: "提交打分" })
  await submit.click()
  await expect(page.getByRole("button", { name: "在职员工" })).toBeFocused()
  await page.getByRole("button", { name: "前员工" }).click()
  await page.getByRole("button", { name: "总体评分 3 星" }).click()
  await page.keyboard.press("ArrowRight")
  await expect(page.getByRole("button", { name: "总体评分 4 星" })).toHaveAttribute("aria-pressed", "true")
  await submit.click()
  await expect(page.getByRole("button", { name: "薪酬值得 1 星" })).toBeFocused()
  expect(fixture.writes).toEqual([])
  for (const [i, label] of ["薪酬值得", "成长空间", "直属领导", "加班真实度", "承诺兑现"].entries()) {
    await page.getByRole("button", { name: `${label} ${i + 1} 星` }).click()
  }
  await submit.click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("打分暂时无法保存")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  fixture.retry()
  await submit.click()
  await expect(page.getByRole("heading", { name: "你的打分已计入" })).toBeVisible()
  await expect(page.getByRole("link", { name: "去公司社区" })).toHaveAttribute("href", `/company/${fixture.id}/community`)
  expect(fixture.writes).toHaveLength(2)
  expect(fixture.writes[0]).toEqual({ role: "former_employee", stars: 4, dimensions: { pay_worth: 1, growth: 2, leader: 3, overtime_truth: 4, promise_delivery: 5 } })
  expect(fixture.writes[1]).toEqual(fixture.writes[0])
})

test("standalone search shows each suggestion once and carries independent stars into results", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.route("**/api/companies/search**", route => {
    const params = new URL(route.request().url()).searchParams
    return fulfillCompanySearch(route, { json: { companies: [{ ...company, name: "海上制造", employeeStars: params.has("page") ? 4.2 : undefined }] } })
  })
  await page.goto("/search?q=未知公司")
  await expect(page.getByText("没有找到这家公司")).toBeVisible()
  const suggestion = page.getByRole("button", { name: "海上制造", exact: true })
  await expect(suggestion).toHaveCount(1)
  await suggestion.click()
  await expect(page.getByTestId("company-directory-item")).toContainText("4.2")
  await expect(page.getByRole("link", { name: "给海上制造打分" })).toHaveAttribute("href", `/company/${company.id}/ratings`)
  await expect(suggestion).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test("company detail keeps both actions and the CBTI questionnaire reachable at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const directory = await page.request.get("/api/companies/search?page=1")
  const id = (await directory.json()).companies[0].id as string
  await page.route("**/api/forum/posts?preview=company**", route => route.fulfill({ json: {
    posts: [{ id: "20000000-0000-4000-8000-000000000012", category: "question", title: "工作时间和入职沟通的情况一致吗？".repeat(3) }],
  } }))
  await page.goto(`/company/${id}`)
  const header = page.getByTestId("company-page-header")
  for (const [name, route] of [["打分", "ratings"], ["公司社区", "community"]]) {
    const action = header.getByRole("link", { name, exact: true })
    await expect(action).toHaveAttribute("href", `/company/${id}/${route}`)
    await expect(action).toBeInViewport()
    expect((await action.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  }
  await header.locator('a[href="#cbti"]').click()
  await expect(page).toHaveURL(/#cbti$/)
  const panel = page.getByTestId("company-cbti-panel")
  await expect(panel.getByRole("heading", { name: "公司 MBTI" })).toBeInViewport()
  await expect(panel.getByRole("link", { name: "补充工作方式问卷" })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test("a mismatched success response keeps choices and never claims a vote was saved", async ({ page }) => {
  const fixture = await ratingFixture(page)
  fixture.login()
  const vote = { role: "intern", stars: 3, dimensions: { pay_worth: 4, growth: 4, leader: 3, overtime_truth: 2, promise_delivery: 5 } }
  let writes = 0
  await page.route("**/api/companies/*/ratings", route => {
    if (route.request().method() === "PUT") writes++
    return route.fulfill({ json: { mine: vote, summary: { count: 1, stars: 3 } } })
  })
  await page.goto(fixture.path)
  await page.getByRole("button", { name: "总体评分 4 星" }).click()
  await page.getByRole("button", { name: "更新打分" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("未能确认打分结果，请先核对我的打分。")
  await expect(page.getByRole("button", { name: "总体评分 4 星" })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByRole("heading", { name: "你的打分已计入" })).toHaveCount(0)
  expect(writes).toBe(1)
})
