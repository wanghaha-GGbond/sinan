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
  await expect(page).toHaveURL(url => url.searchParams.get("board") === "month")
  await page.reload()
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

test("compact scores follow the company name and only directory cards show MBTI", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const cbti = {
    axes: { pace: "S", management: "P", growth: "G", collaboration: "C" }, code: "SPGC",
    generatedBy: "derived", updatedAt: "2026-01-01", confidence: 0.8, title: "团队风格", summary: "协作",
  }
  await page.route("**/api/companies/search**", route => fulfillCompanySearch(route, {
    json: { companies: [{ ...company, name: "海上制造", cbti }] },
  }))
  await page.goto("/companies")
  const card = page.getByTestId("company-directory-item")
  await expect(card).toContainText("SPGC")
  const name = card.getByRole("heading", { name: "海上制造" })
  const star = card.locator('[aria-label="公司评分 4.2 分，满分 5 分"] svg')
  const title = (await name.boundingBox())!
  const icon = (await star.boundingBox())!
  expect(icon.width).toBeLessThanOrEqual(16)
  expect(icon.x - title.x - title.width).toBeGreaterThanOrEqual(0)
  expect(icon.x - title.x - title.width).toBeLessThanOrEqual(10)
  expect(Math.abs(icon.y + icon.height / 2 - title.y - title.height / 2)).toBeLessThan(3)
  expect((await card.getByText("MBTI", { exact: true }).boundingBox())!.y).toBeGreaterThanOrEqual(title.y + title.height)
  for (const period of ["年度", "本月"]) {
    await page.getByRole("button", { name: period, exact: true }).click()
    const board = page.getByRole("region", { name: period + "公司评分榜" })
    await expect(board).toBeVisible()
    // In offline mode no companies meet the ranking threshold.
    const compare = board.getByRole("button", { name: /年度与月度评分对照/ }).first()
    if (await compare.isVisible()) {
      await compare.click()
      await expect(compare).toHaveAttribute("aria-expanded", "true")
    }
    await expect(board).not.toContainText(/MBTI|[RS][PF][GB][CI]/)
    expect(await board.ariaSnapshot()).not.toMatch(/MBTI|[RS][PF][GB][CI]/)
  }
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
    login(id = "local-test-user") { user = id },
    async signIn(id = "local-test-user") {
      await page.route("**/api/auth/login", route => {
        user = id
        return route.fulfill({ json: { user: { id: user, role: "user" } } })
      })
      await page.locator("#login-email").fill("reader@example.test")
      await page.locator("#login-password").fill("only-for-local-tests")
      await page.locator('form button[type="submit"]').click()
      await expect(page).toHaveURL(url => url.pathname === this.path)
    },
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
  await expect(page).toHaveURL(url => url.pathname === "/login" && !!url.searchParams.get("next")?.startsWith(fixture.path + "?draft="))
  expect(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage, history.state]))).not.toContain("current_employee")
  await page.goBack()
  await expect(role).toHaveAttribute("aria-pressed", "true")
  await expect(stars).toHaveAttribute("aria-pressed", "true")
  await login.click()
  await expect(page).toHaveURL(/\/login\?/)
  await fixture.signIn()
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
  const choice = page.getByRole("button", { name: "总体评分 3 星" })
  expect((await choice.boundingBox())!.width).toBeGreaterThanOrEqual(44)
  expect((await choice.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect((await choice.locator("svg").boundingBox())!.width).toBeLessThanOrEqual(30)
  await choice.click()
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
  const table = page.getByRole("table", { name: "我的打分与公司均分" })
  await expect(table.getByText("暂无", { exact: true })).toHaveCount(6)
  await expect(table.locator("tbody tr td:first-of-type")).toHaveText(["4", "1", "2", "3", "4", "5"])
  await expect(page.getByText("评分不足 2 份，暂不显示均分。")).toBeVisible()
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
  await expect(page.getByRole("table", { name: "我的打分与公司均分" })).toHaveCount(0)
  expect(writes).toBe(1)
})

for (const same of [true, false]) test(`expired rating requires confirmation and cannot resume under ${same ? "the same account without consent" : "another account"}`, async ({ page }) => {
  const fixture = await ratingFixture(page)
  fixture.login()
  await page.setViewportSize({ width: 320, height: 650 })
  const previous = { role: "former_employee", stars: 3, dimensions: { pay_worth: 4, growth: 4, leader: 3, overtime_truth: 2, promise_delivery: 5 } }
  const writes: unknown[] = []
  await page.route("**/api/companies/*/ratings", route => {
    if (route.request().method() === "PUT") {
      const mine = route.request().postDataJSON()
      writes.push(mine)
      if (writes.length === 1) return route.fulfill({ status: 401, json: { error: "请重新登录" } })
      return route.fulfill({ json: { mine, summary: { count: 1, stars: mine.stars } } })
    }
    const mine = writes.length ? null : previous
    return route.fulfill({ json: { mine, summary: { count: 1, stars: 3 } } })
  })
  await page.goto(fixture.path)
  const star = page.getByRole("button", { name: "总体评分 4 星" })
  await star.click()
  await page.getByRole("button", { name: "更新打分" }).click()
  await expect(page.getByText("登录后继续给公司打分", { exact: true })).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage, history.state, location.href]))).not.toContain("former_employee")
  await fixture.signIn(same ? undefined : "replacement")
  await expect(star).toHaveAttribute("aria-pressed", "false")
  const restore = page.getByRole("button", { name: "恢复草稿" })
  expect(writes).toHaveLength(1)
  if (!same) {
    await expect(restore).toHaveCount(0)
    await expect(page.getByRole("button", { name: "前员工" })).toHaveAttribute("aria-pressed", "false")
    return
  }
  await restore.click()
  await expect(star).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByRole("button", { name: "前员工" })).toHaveAttribute("aria-pressed", "true")
  expect(writes).toHaveLength(1)
  await page.getByRole("button", { name: "提交打分" }).click()
  await expect(page.getByRole("heading", { name: "你的打分已计入" })).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(writes[0]).toEqual(writes[1])
})

test("a late 401 from a previous account cannot interrupt the new session", async ({ page }) => {
  const fixture = await ratingFixture(page)
  fixture.login()
  const mine = { role: "intern", stars: 3, dimensions: { pay_worth: 4, growth: 4, leader: 3, overtime_truth: 2, promise_delivery: 5 } }
  let release!: () => void
  const hold = new Promise<void>(resolve => { release = resolve })
  let switched = false
  await page.route("**/api/companies/*/ratings", async route => {
    if (route.request().method() === "PUT") {
      await hold
      return route.fulfill({ status: 401, json: { error: "请重新登录" } })
    }
    return route.fulfill({ json: { mine: switched ? null : mine, summary: { count: 1, stars: 3 } } })
  })
  await page.goto(fixture.path)
  const started = page.waitForRequest(r => r.method() === "PUT")
  await page.getByRole("button", { name: "更新打分" }).click()
  await started
  switched = true
  fixture.login("replacement")
  await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "sinan.web.session-change", newValue: "refresh" })))
  await expect(page.getByRole("button", { name: "提交打分" })).toBeVisible()
  const done = page.waitForResponse(r => r.status() === 401 && r.request().method() === "PUT")
  release()
  await done
  await page.getByRole("button", { name: "在职员工" }).click()
  await expect(page.getByRole("button", { name: "在职员工" })).toHaveAttribute("aria-pressed", "true")
  await expect(page).toHaveURL(url => url.pathname === fixture.path)
  await expect(page.getByRole("button", { name: "恢复草稿" })).toHaveCount(0)
})

test("confirmed rating compares actual samples and keeps community navigation private at 320px", async ({ page }, info) => {
  const fixture = await ratingFixture(page)
  fixture.login()
  await page.setViewportSize({ width: 320, height: 518 })
  let mine = { role: "former_employee", stars: 3, dimensions: { pay_worth: 1, growth: 2, leader: 3, overtime_truth: 4, promise_delivery: 5 } }
  const summary = {
    count: 9, stars: 3.8, pay_worth: 3.4, growth: 4, leader: 3, overtime_truth: 3.3, promise_delivery: 2.7,
    dimensionCounts: { pay_worth: 8, leader: 1, overtime_truth: 6, promise_delivery: 3 },
  }
  let writes = 0
  await page.route("**/api/companies/*/ratings", route => {
    if (route.request().method() === "PUT") {
      writes++
      mine = route.request().postDataJSON()
    }
    return route.fulfill({ json: { mine, summary } })
  })
  await page.route("**/api/forum/posts?**", route => route.fulfill({ json: { posts: [], nextCursor: null } }))
  await page.goto(fixture.path)
  const table = page.getByRole("table", { name: "我的打分与公司均分" })
  const update = page.getByRole("button", { name: "更新打分" })
  await page.getByRole("button", { name: "总体评分 4 星" }).click()
  await expect(table).toHaveCount(0)
  await update.click()
  const confirmed = page.getByRole("heading", { name: "你的打分已计入" })
  await expect(confirmed).toBeFocused()
  await expect(confirmed).toHaveAccessibleDescription(/\S+/)
  await expect(page.getByText(/共 9 份评分（含你的 1 份）/)).toBeVisible()
  await expect(page.getByText("前员工", { exact: true })).toHaveCount(0)
  await expect(table.getByRole("columnheader")).toHaveText(["满分 5 分", "我的打分", "公司均分"])
  await expect(table.getByRole("rowheader")).toHaveText(["总体评分", "薪酬值得", "成长空间", "直属领导", "加班真实度", "承诺兑现"])
  await expect(table.locator("tbody tr td:first-of-type")).toHaveText(["4", "1", "2", "3", "4", "5"])
  const averages = table.locator("tbody tr td:last-of-type")
  await expect(averages).toHaveText([/3\.8\s*9 份/, /3\.4\s*8 份/, "4.0", /暂无\s*1 份/, /3\.3\s*6 份/, /2\.7\s*3 份/])
  const edit = page.getByRole("button", { name: "修改打分" })
  const community = page.getByRole("link", { name: "去公司社区" })
  for (const target of [community, edit]) {
    const box = await target.boundingBox()
    expect(box!.height).toBeGreaterThanOrEqual(44)
    expect(box!.y).toBeGreaterThanOrEqual(56)
    expect(box!.y + box!.height).toBeLessThanOrEqual(518 - 64)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath("comparison-320.png") })
  await edit.click()
  await expect(page.getByRole("heading", { name: "修改我的打分" })).toBeFocused()
  await expect(table).toHaveCount(0)
  await expect(page.getByRole("button", { name: "总体评分 4 星" })).toHaveAttribute("aria-pressed", "true")
  expect(writes).toBe(1)
  await page.getByRole("button", { name: "薪酬值得 2 星" }).click()
  await update.click()
  await expect(table.locator("tbody tr td:first-of-type")).toHaveText(["4", "2", "2", "3", "4", "5"])
  await expect(community).toHaveAttribute("href", `/company/${fixture.id}/community`)
  await community.click()
  await expect(page).toHaveURL(`/company/${fixture.id}/community`)
  expect(writes).toBe(2)
})

test("legacy averages have no invented counts and the receipt clears on account change", async ({ page }, info) => {
  const fixture = await ratingFixture(page)
  fixture.login()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem("sinan:theme", "light"))
  const mine = { role: "intern", stars: 4, dimensions: { pay_worth: 3, growth: 2, leader: 3, overtime_truth: 4, promise_delivery: 5 } }
  const summary = { stars: 4, count: 10, pay_worth: 3.4, growth: 2.6, leader: 3, overtime_truth: 4.5, promise_delivery: 3.8 }
  let changed = false
  let writes = 0
  await page.route("**/api/companies/*/ratings", route => {
    if (route.request().method() === "PUT") writes++
    return route.fulfill({ json: { mine: changed ? null : mine, summary } })
  })
  await page.goto(fixture.path)
  await page.getByRole("button", { name: "更新打分" }).click()
  const table = page.getByRole("table", { name: "我的打分与公司均分" })
  await expect(table.locator("tbody tr td:last-of-type")).toHaveText(["4.0", "3.4", "2.6", "3.0", "4.5", "3.8"])
  await page.screenshot({ path: info.outputPath("legacy-390.png") })
  changed = true
  fixture.login("replacement")
  await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "sinan.web.session-change", newValue: "refresh" })))
  await expect(table).toHaveCount(0)
  await expect(page.getByRole("button", { name: "提交打分" })).toBeVisible()
  await expect(page.getByRole("button", { name: "实习生" })).toHaveAttribute("aria-pressed", "false")
  await expect(page.getByRole("button", { name: "总体评分 4 星" })).toHaveAttribute("aria-pressed", "false")
  expect(writes).toBe(1)
})

test("personal rating lookup checks the viewer and an account change requires a fresh form", async ({ page }) => {
  const fixture = await ratingFixture(page)
  fixture.login("initial-owner")
  const owners: (string | undefined)[] = []
  await page.route("**/api/companies/*/ratings", route => {
    const owner = route.request().headers()["x-sinan-form-owner"]
    owners.push(owner)
    if (owner !== "replacement") return route.fulfill({ status: 409, json: { error: "请重新核验" } })
    return route.fulfill({ json: { summary: { stars: 4, count: 2 }, mine: null } })
  })
  await page.goto(fixture.path)
  const recheck = page.getByRole("button", { name: "重新核验账号" })
  await expect(recheck).toBeVisible()
  await expect(page.getByRole("button", { name: "前员工", exact: true })).toHaveCount(0)
  fixture.login("replacement")
  await recheck.click()
  await expect(page.getByRole("button", { name: "提交打分" })).toBeVisible()
  expect(owners[0]).toBe("initial-owner")
  expect(owners.at(-1)).toBe("replacement")
})

test("a guest rating screen never renders a personal response", async ({ page }) => {
  const fixture = await ratingFixture(page)
  const mine = { role: "intern", stars: 4, dimensions: { pay_worth: 3, growth: 2, leader: 3, overtime_truth: 4, promise_delivery: 5 } }
  await page.route("**/api/companies/*/ratings", route => route.fulfill({ json: { mine, summary: { count: 2, stars: 4 } } }))
  await page.goto(fixture.path)
  await expect(page.getByRole("button", { name: "重新核验账号" })).toBeVisible()
  await expect(page.getByRole("button", { name: "实习生" })).toHaveCount(0)
  await expect(page.getByText("修改我的打分")).toHaveCount(0)
})

test("workplace rating preserves the optional answers across sign-in and confirms the employee's own style", async ({ page }) => {
  const fixture = await ratingFixture(page)
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto(fixture.path + "?from=workplace&role=former_employee")
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" })
  await expect(page.getByRole("link", { name: "返回同事圈" })).toHaveAttribute("href", `/company/${fixture.id}/colleagues`)
  await expect(button("前员工")).toHaveAttribute("aria-pressed", "true")
  for (const name of ["总体评分", "薪酬值得", "成长空间", "直属领导", "加班真实度", "承诺兑现"]) {
    await button(name + " 4 星").click()
  }
  await button(/马上调整/).click()
  await page.getByRole("link", { name: "登录后打分" }).click()
  await expect(page).toHaveURL(url => url.pathname === "/login" && !!url.searchParams.get("next")?.includes("from=workplace&role=former_employee&draft="))
  await fixture.signIn()
  await button("恢复草稿").click()
  await expect(button("前员工")).toHaveAttribute("aria-pressed", "true")
  await button("提交打分").click()
  await expect(page.getByText("请答完四题，或选择跳过这组问题。")).toBeVisible()
  expect(fixture.writes).toHaveLength(0)
  for (const choice of [/一线自己定/, /接手新挑战/, /各自攻关/]) await button(choice).click()
  const preview = page.getByTestId("personal-work-style")
  await expect(preview).toContainText("RFGI")
  await button("提交打分").click()
  await expect(page.getByText("打分暂时无法保存")).toBeVisible()
  await expect(preview).toContainText("RFGI")
  fixture.retry()
  await button("提交打分").click()
  await expect(page.getByRole("heading", { name: "你的打分已计入" })).toBeVisible()
  await expect(preview).toContainText("RFGI")
  expect(fixture.writes).toHaveLength(2)
  expect(fixture.writes[1]).toEqual(fixture.writes[0])
  expect(fixture.writes[0]).toMatchObject({
    role: "former_employee", stars: 4,
    workStyle: { pace: "R", management: "F", growth: "G", collaboration: "I" },
  })
  expect(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage, history.state]))).not.toContain("workStyle")
})

test("skipping the four style questions keeps a submitted questionnaire distinct from explicit removal", async ({ page }) => {
  const fixture = await ratingFixture(page)
  fixture.login()
  const writes: Record<string, unknown>[] = []
  const workStyle = { pace: "S", management: "P", growth: "B", collaboration: "I" }
  const dimensions = { pay_worth: 4, growth: 3, leader: 4, overtime_truth: 4, promise_delivery: 4 }
  const mine = { stars: 4, role: "current_employee", dimensions, workStyle }
  await page.route("**/api/companies/*/ratings", route => {
    const request = route.request()
    if (request.method() === "PUT") {
      const vote = request.postDataJSON()
      writes.push(vote)
      Object.assign(mine, vote)
    }
    return route.fulfill({ json: { mine, summary: { count: 3, stars: 4, ...dimensions } } })
  })
  await page.goto(fixture.path)
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  await button("跳过这 4 题").click()
  await button("更新打分").click()
  await expect(page.getByTestId("personal-work-style")).toContainText("SPBI")
  expect(writes[0]).not.toHaveProperty("workStyle")
  await button("修改打分").click()
  await button("移除旧回答").click()
  await button("确认移除").click()
  await button("更新打分").click()
  await expect(page.getByRole("heading", { name: "你的打分已计入" })).toBeVisible()
  expect(writes[1]).toHaveProperty("workStyle", null)
  await expect(page.getByTestId("personal-work-style")).toHaveCount(0)
})

test("half stars remain editable by touch and keyboard after the web receipt", async ({ page }) => {
  const fixture = await ratingFixture(page)
  fixture.login()
  fixture.retry()
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto(fixture.path)
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  await button("实习生").click()
  await button("总体评分 5 星").click({ position: { x: 10, y: 22 } })
  await expect(button("总体评分 4.5 星")).toHaveAttribute("aria-pressed", "true")
  for (const [index, name] of ["薪酬值得", "成长空间", "直属领导", "加班真实度", "承诺兑现"].entries()) {
    const whole = button(name + " " + (index + 1) + " 星")
    await whole.click({ position: { x: 33, y: 22 } })
    await expect(whole).toHaveAttribute("aria-pressed", "true")
    await whole.press("ArrowDown")
    await expect(button(name + " " + (index + 0.5) + " 星")).toBeFocused()
  }
  await button("提交打分").click()
  const table = page.getByRole("table", { name: "我的打分与公司均分" })
  await expect(table.locator("tbody tr td:first-of-type")).toHaveText(["4.5", "0.5", "1.5", "2.5", "3.5", "4.5"])
  expect(fixture.writes).toEqual([{
    role: "intern", stars: 4.5,
    dimensions: { pay_worth: 0.5, growth: 1.5, leader: 2.5, overtime_truth: 3.5, promise_delivery: 4.5 },
  }])
  await button("修改打分").click()
  await button("总体评分 4.5 星").press("ArrowUp")
  await expect(button("总体评分 5 星")).toHaveAttribute("aria-pressed", "true")
  await expect(button("薪酬值得 0.5 星")).toHaveAttribute("aria-pressed", "true")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
