import { expect, test } from "@playwright/test"

test("guest account links preserve the return path and make rating discoverable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  await page.goto("/me")
  const main = page.getByRole("main")
  await expect(main.getByRole("link", { name: "登录 / 注册" })).toHaveAttribute("href", "/login?next=%2Fme")
  await expect(main.getByRole("link", { name: "注册", exact: true })).toHaveAttribute("href", "/register?next=%2Fme")
  await expect(main.getByRole("link", { name: "给我的公司打分" })).toHaveAttribute("href", "/rate")
  await expect(page.getByRole("banner").getByRole("link", { name: /登录|注册/ })).toHaveCount(0)
  await main.getByRole("link", { name: "给我的公司打分" }).click()
  await expect(page.getByRole("banner").getByRole("link", { name: "登录" })).toHaveAttribute("href", "/login?next=%2Frate")
  await expect(page.getByRole("banner").getByRole("link", { name: "注册" })).toHaveAttribute("href", "/register?next=%2Frate")
})

test("private ratings load on demand, keep the first page on error and allow editing", async ({ page }) => {
  const user = { id: "rating-owner", displayName: "匿名成员", role: "user", trustLevel: 0 }
  await page.setViewportSize({ width: 320, height: 720 })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user } }))
  await page.route("**/api/me", route => route.fulfill({ json: {
    user, stats: { directionPoints: 0, nextLevelPoints: 100, streakDays: 0, helpedCount: 0 },
    dailyTasks: [], badges: [], myReviews: [], favoriteCompanies: [], verifications: [], invites: { total: 0, used: 0, unused: [] },
  } }))
  let requests = 0
  await page.route("**/api/me/ratings**", route => {
    requests++
    if (requests === 2) return route.fulfill({ status: 503, json: { error: "稍后再试" } })
    const more = route.request().url().includes("cursor=next")
    return route.fulfill({ json: {
      ratings: [{ companyId: more ? "b" : "a", companyName: more ? "第二家公司" : "很长很长的第一家公司名称用于模拟手机屏幕", stars: 4, updatedAt: "2026-12-16T00:00:00Z" }],
      nextCursor: more ? null : "next",
    } })
  })
  await page.goto("/me")
  const toggle = page.getByRole("button", { name: "我的打分", exact: true })
  await expect(toggle).toHaveAttribute("aria-expanded", "false")
  expect(requests).toBe(0)
  await toggle.click()
  const first = page.getByRole("link", { name: /第一家公司/ })
  await expect(first).toHaveAttribute("href", "/company/a/ratings")
  await page.getByRole("button", { name: "更多打分" }).click()
  await expect(first).toBeVisible()
  await page.getByRole("button", { name: /打分记录加载失败/ }).click()
  await expect(page.getByRole("link", { name: /第二家公司/ })).toHaveAttribute("href", "/company/b/ratings")
  await expect(first).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await toggle.click()
  await expect(first).toBeHidden()
  await toggle.click()
  expect(requests).toBe(3)
  await expect(page.getByRole("heading", { name: "我的评价", exact: true })).toHaveCount(1)
})

test("paging personal ratings under a changed account clears the previous history", async ({ page }) => {
  const user = { id: "history-owner", displayName: "测试成员", role: "user", trustLevel: 0 }
  let switched = false
  const owners: (string | undefined)[] = []
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: switched ? null : user } }))
  await page.route("**/api/me", route => route.fulfill({ json: {
    user, myReviews: [], dailyTasks: [], badges: [], favoriteCompanies: [], verifications: [],
  } }))
  await page.route("**/api/me/ratings**", route => {
    owners.push(route.request().headers()["x-sinan-form-owner"])
    if (route.request().url().includes("cursor=next")) {
      switched = true
      return route.fulfill({ status: 409, json: { error: "请核对账号" } })
    }
    return route.fulfill({ json: {
      ratings: [{ companyId: "first", companyName: "仅本人可见的公司", stars: 4, updatedAt: "2026-12-19T06:00:00Z" }],
      nextCursor: "next",
    } })
  })
  await page.goto("/me")
  await page.getByRole("button", { name: "我的打分" }).click()
  const row = page.getByRole("link", { name: /仅本人可见的公司/ })
  await expect(row).toBeVisible()
  await page.getByRole("button", { name: "更多打分" }).click()
  await expect(page.getByRole("link", { name: "登录 / 注册", exact: true })).toBeVisible()
  await expect(row).toHaveCount(0)
  expect(owners).toEqual([user.id, user.id])
})

for (const ratings of [true, false]) {
  test(`browser back rechecks the owner and restores the selected second-page ${ratings ? "rating" : "review"}`, async ({ page }) => {
    const user = { id: "return-owner", displayName: "匿名成员", role: "user", trustLevel: 0 }
    const stamp = "2026-12-17T00:00:00Z"
    const label = ratings ? "个人打分" : "个人评价"
    const owners: (string | undefined)[] = []
    const cursors: (string | null)[] = []
    let returning = false
    const nextCursor = () => returning ? "page-2" : "page-1"
    const batch = (start: number) => Array.from({ length: 10 }, (_, i) => {
      const index = start + i
      const name = label + index + (returning ? "已更新" : "")
      return ratings
        ? { companyId: index === 14 ? "northstar-tech" : "company-" + index, companyName: name, stars: 4, updatedAt: stamp }
        : { id: index === 14 ? "review-1" : "own-" + index, companyId: "northstar-tech", companyName: "测试公司",
            title: name, shortComment: "", score: 8, status: "visible", canOpenPublicDetail: true, helpful: 0, commentCount: 0, createdAt: stamp }
    })
    await page.setViewportSize({ width: 320, height: 600 })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.route("**/api/auth/me", route => route.fulfill({ json: { user } }))
    await page.route("**/api/me", route => {
      owners.push(route.request().headers()["x-sinan-form-owner"])
      return route.fulfill({ json: {
        user, myReviews: ratings ? [] : batch(0), myReviewsNextCursor: ratings ? null : nextCursor(),
        dailyTasks: [], badges: [], favoriteCompanies: [], verifications: [],
      } })
    })
    await page.route("**/api/me/ratings**", route => {
      owners.push(route.request().headers()["x-sinan-form-owner"])
      const cursor = new URL(route.request().url()).searchParams.get("cursor")
      cursors.push(cursor)
      return route.fulfill({ json: { ratings: batch(cursor ? 10 : 0), nextCursor: cursor ? null : nextCursor() } })
    })
    await page.route("**/api/me/reviews?**", route => {
      owners.push(route.request().headers()["x-sinan-form-owner"])
      cursors.push(new URL(route.request().url()).searchParams.get("cursor"))
      return route.fulfill({ json: { reviews: batch(10), nextCursor: null } })
    })
    await page.goto(ratings ? "/me" : "/me#my-reviews")
    const toggle = page.getByRole("button", { name: "我的打分", exact: true })
    if (ratings) await toggle.click()
    await page.getByRole("button", { name: ratings ? "更多打分" : "加载更早评价" }).click()
    const target = page.getByRole("link", { name: new RegExp(label + "14") })
    const top = await target.evaluate(link => {
      link.scrollIntoView({ block: "center", behavior: "instant" })
      return link.getBoundingClientRect().top
    })
    await target.click()
    await page.waitForURL("**/company/northstar-tech/**")
    await expect(toggle).toHaveCount(0)
    returning = true
    await page.goBack()
    await expect(target).toContainText("已更新")
    await expect(target).toBeFocused()
    await expect.poll(async () => Math.abs((await target.boundingBox())!.y - top)).toBeLessThan(20)
    await expect(toggle).toHaveAttribute("aria-expanded", String(ratings))
    expect(cursors).toEqual(ratings ? [null, "page-1", null, "page-2"] : ["page-1", "page-2"])
    expect(owners.every(id => id === user.id)).toBe(true)
    expect(await page.evaluate(() => JSON.stringify([history.state, sessionStorage, localStorage]))).not.toContain(label + "14")
  })
}
