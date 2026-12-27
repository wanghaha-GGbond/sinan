import { expect, test, type Page } from "@playwright/test"

const alpha = {
  id: "alpha", shortName: "青禾", name: "青禾技术", city: "上海", industry: "互联网", size: "100-499 人",
  reviewStatus: "reviewable", employeeStars: 4.4, ratingCount: 21,
  ratingBreakdown: { pay_worth: 4.2, growth: 3.92, leader: 4, promise_delivery: 4.9 },
  ratingDimensionCounts: { pay_worth: 10, growth: 16, leader: 0, promise_delivery: 22 },
}
const beta = {
  id: "beta", shortName: "山海", name: "山海科技", city: "深圳", industry: "游戏", size: null,
  reviewStatus: "reviewable", directionScore: 7, ratingSampleCount: 5, reviewCount: 238,
  ratingBreakdown: { pay_worth: 3.5, growth: 3.93, leader: 4.1, promise_delivery: 3.8 },
}
const gamma = {
  id: "gamma", shortName: "青禾", name: "青禾先进制造设备国际有限公司".repeat(3), city: "苏州", industry: "A".repeat(100),
  reviewStatus: "reviewable", directionScore: 9, ratingSampleCount: 0, reviewCount: 999,
}
const items = [alpha, beta, gamma]

async function fixture(page: Page) {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route(/\/api\/companies\/(search\?picker=1&.*|(alpha|beta|gamma)\?view=compare)$/, async route => {
    const url = new URL(route.request().url())
    expect(route.request().method()).toBe("GET")
    if (url.pathname.endsWith("/search")) {
      expect(url.searchParams.get("picker")).toBe("1")
      const term = url.searchParams.get("q") || ""
      return route.fulfill({ json: { companies: items.filter(item => item.name.includes(term)) } })
    }
    expect(url.search).toBe("?view=compare")
    const company = items.find(item => url.pathname.endsWith("/" + item.id))
    return route.fulfill({ json: { company }, status: company ? 200 : 404 })
  })
}

async function checkWidth(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}

test("company comparison works from the directory by keyboard, keeps the chosen topic and restores the pair", async ({ page }) => {
  await fixture(page)
  await page.goto("/companies")
  await expect(page.getByRole("link", { name: "公司对比", exact: true })).toHaveAttribute("href", "/compare")
  await checkWidth(page)
  await page.getByRole("link", { name: "公司对比", exact: true }).click()
  await expect(page.getByRole("heading", { name: "公司对比" })).toBeVisible()
  const field = page.getByRole("searchbox", { name: /搜索.侧公司/ })
  const entry = page.getByRole("button", { name: "添加公司，左侧" })
  await entry.click()
  await expect(field).toBeFocused()
  await field.fill("青禾技术")
  const first = page.getByRole("button", { name: /青禾技术/ })
  await expect(first).toBeVisible()
  await field.press("ArrowDown")
  await expect(first).toBeFocused()
  await first.press("Enter")
  await expect(page).toHaveURL(/compare\?left=alpha$/)
  await expect(field).toBeFocused()
  await expect(first).toBeDisabled()
  await field.fill("山海")
  const next = page.getByRole("button", { name: /山海科技/ })
  await expect(next).toBeVisible()
  await field.press("Enter")
  await expect(next).toBeFocused()
  await next.press("Enter")
  await expect(page).toHaveURL(/compare\?left=alpha&right=beta$/)
  await expect(page.getByRole("heading", { name: "公司档案" })).toBeVisible()
  await expect(page.getByText("5 份评分", { exact: true })).toBeVisible()
  await expect(page.getByLabel("公司评分 3.5 分，满分 5 分")).toBeVisible()
  await expect(page.getByText(/MBTI|238 份评分/)).toHaveCount(0)
  await expect(page.getByRole("button", { name: /薪酬与付出，薪酬与付出是否相称，青禾 4.2 分，10 份，山海 3.5 分$/ })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByText(/青禾高\s0\.7\s分/)).toBeVisible()
  await expect(page.getByRole("button", { name: /直属领导，.*青禾 暂无评分/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /承诺兑现，.*青禾 暂无评分/ })).toBeVisible()
  await checkWidth(page)
  const topic = page.getByRole("button", { name: /^成长空间/ })
  await topic.click()
  await expect(page.getByText(/两家评分相同/)).toBeVisible()
  await expect(page.getByText(/晋升的同事/)).toBeVisible()
  await expect(page.getByRole("link", { name: "问问 青禾技术" })).toHaveAttribute("href", "/company/alpha/community?compose=1&ask=growth")
  await expect(page.getByRole("link", { name: "查看山海科技详情" })).toHaveAttribute("href", "/company/beta")
  const swap = page.getByRole("button", { name: "交换两家公司" })
  await swap.click()
  await expect(page).toHaveURL(/compare\?left=beta&right=alpha&focus=growth$/)
  await expect(swap).toBeFocused()
  await expect(topic).toHaveAttribute("aria-pressed", "true")
  await expect(topic).toHaveAccessibleName(/^成长空间，.*山海/)
  const replace = page.getByRole("button", { name: /更换左侧公司/ })
  await replace.click()
  await field.press("Escape")
  await expect(replace).toBeFocused()
  await replace.click()
  await page.getByRole("button", { name: /青禾先进/ }).click()
  await expect(page).toHaveURL(/compare\?left=gamma&right=alpha&focus=growth$/)
  await expect(page.getByText("暂无评分", { exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "给" + gamma.name + "打分" })).toHaveAttribute("href", "/company/gamma/ratings")
  await expect(page.getByText(/暂无可比分数/)).toBeVisible()
  await expect(page.getByText(gamma.industry, { exact: false })).toBeVisible()
  await checkWidth(page)
  await page.goBack()
  await expect(page).toHaveURL(/compare\?left=beta&right=alpha&focus=growth$/)
  await expect(topic).toHaveAttribute("aria-pressed", "true")
  await page.reload()
  await expect(page.getByRole("button", { name: "更换左侧公司山海" })).toBeVisible()
  await expect(page.getByRole("button", { name: "更换右侧公司青禾" })).toBeVisible()
  await expect(topic).toHaveAttribute("aria-pressed", "true")
  await page.setViewportSize({ width: 1366, height: 768 })
  const notes = page.getByRole("heading", { name: "面试时可以问" })
  expect((await notes.boundingBox())!.x).toBeGreaterThan((await topic.boundingBox())!.x + (await topic.boundingBox())!.width)
  await checkWidth(page)
})

test("company comparison rejects unavailable, duplicate and mismatched companies and allows recovery", async ({ page }) => {
  await fixture(page)
  let stage = "unavailable"
  let rejected = false
  await page.route("**/api/companies/beta?view=compare", route => {
    if (stage === "unavailable") return route.fulfill({ status: 503, json: {} })
    if (stage === "mismatch") {
      rejected = true
      return route.fulfill({ json: { company: gamma } })
    }
    return route.fulfill({ json: { company: beta } })
  })
  await page.route("**/api/companies/hidden?view=compare", route => route.fulfill({ json: { company: { ...alpha, id: "hidden", reviewStatus: "pending_review" } } }))
  await page.goto("/compare?left=alpha&right=alpha")
  await expect(page.getByRole("main").getByRole("alert")).toContainText("已经选过这家公司")
  await expect(page.getByRole("button", { name: /青禾技术/ })).toBeDisabled()
  await page.goto("/compare?left=hidden&right=alpha")
  await expect(page.getByText("公司暂不可用")).toBeVisible()
  await expect(page.getByRole("heading", { name: "分项评分" })).toHaveCount(0)
  await page.getByRole("button", { name: "更换左侧公司" }).click()
  await page.getByRole("button", { name: /山海科技/ }).click()
  const retry = page.getByRole("button", { name: "重试", exact: true })
  await expect(retry).toBeVisible()
  await expect(page.getByRole("link", { name: "查看青禾技术详情" })).toBeVisible()
  stage = "mismatch"
  await retry.click()
  await expect.poll(() => rejected).toBe(true)
  await expect(retry).toBeVisible()
  await expect(page.getByText(/青禾先进/)).toHaveCount(0)
  stage = "valid"
  await retry.click()
  await expect(page.getByRole("heading", { name: "分项评分" })).toBeVisible()
  await expect(page.getByRole("button", { name: /薪酬与付出，薪酬与付出是否相称，山海 3.5 分，青禾 4.2 分，10 份/ })).toBeVisible()
})

test("company search hides stale results, handles empty data and retries broken picker responses", async ({ page }) => {
  await fixture(page)
  let pending!: () => void
  const slow = new Promise<void>(resolve => { pending = resolve })
  let started = false
  let retry = false
  await page.route("**/api/companies/search?**", async route => {
    const term = new URL(route.request().url()).searchParams.get("q")
    if (term === "旧") {
      started = true
      await slow
      return route.fulfill({ json: { companies: [alpha] } })
    }
    if (term === "山海" && !retry) {
      retry = true
      return route.fulfill({ json: { companies: [null] } })
    }
    return route.fallback()
  })
  await page.goto("/compare?left=gamma")
  const field = page.getByRole("searchbox", { name: "搜索右侧公司" })
  await expect(page.getByRole("button", { name: /山海科技/ })).toBeVisible()
  await field.fill("旧")
  await expect.poll(() => started).toBe(true)
  await field.fill("无匹配")
  await expect(page.getByText(/没有找到公司/)).toBeVisible()
  pending()
  await field.fill("山海")
  await page.getByRole("button", { name: "重试搜索" }).click()
  await expect(page.getByRole("button", { name: /山海科技/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /青禾技术/ })).toHaveCount(0)
  await expect(page).toHaveURL(/compare\?left=gamma$/)
})
