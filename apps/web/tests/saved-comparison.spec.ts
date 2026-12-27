import { expect, test, type Page } from "@playwright/test"
import type { ComparisonSelection, SavedComparison } from "@sinan/shared/src/company-comparison"

const left = "10000000-0000-4000-8000-000000000021"
const right = "10000000-0000-4000-8000-000000000022"
const url = "/compare?left=" + left + "&right=" + right + "&focus=growth"
const record: SavedComparison = { left, right, focus: "growth", leftName: "青禾", rightName: "山海" }

async function fixture(page: Page, initial: SavedComparison | null = null) {
  let owner = "member-1"
  let saved = initial
  const writes: (ComparisonSelection | null)[] = []
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: { id: owner, displayName: "成员", role: "user" } } }))
  await page.route("**/api/companies/*", route => {
    const path = new URL(route.request().url())
    if (path.pathname.endsWith("/search")) return route.fulfill({ json: { companies: [] } })
    const id = path.pathname.split("/").at(-1)
    return route.fulfill({ json: { company: {
      id, name: id === left ? "青禾" : "山海", shortName: null, city: "上海", industry: "软件", reviewStatus: "reviewable",
      employeeStars: 4.2, ratingCount: 5, ratingBreakdown: { growth: 4, leader: 4 },
    } } })
  })
  await page.route("**/api/me/comparison", route => {
    const request = route.request()
    expect(request.headers()["x-sinan-form-owner"]).toBe(owner)
    if (request.method() === "PUT") {
      const body = request.postDataJSON()
      writes.push(body)
      saved = { ...record, ...body }
    } else if (request.method() === "DELETE") {
      expect(request.postData()).toBeNull()
      writes.push(null)
      saved = null
    } else expect(request.method()).toBe("GET")
    return route.fulfill({ json: { comparison: saved } })
  })
  return { writes, changeOwner: () => { owner = "member-2"; saved = null } }
}

test("saved comparison restores the chosen topic and requires deliberate changes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 })
  const { writes } = await fixture(page)
  await page.goto(url)
  const save = page.getByRole("button", { name: "保存对比", exact: true })
  const remove = page.getByRole("button", { name: "已保存，移除这组对比" })
  await save.click()
  await expect(remove).toBeVisible()
  expect(writes).toEqual([{ left, right, focus: "growth" }])
  await page.goto("/compare")
  await page.getByRole("button", { name: /继续对比.*青禾.*山海/ }).click()
  await expect(page.getByRole("button", { name: /^成长空间/ })).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("button", { name: /^直属领导/ }).click()
  await save.click()
  await page.getByRole("button", { name: "取消", exact: true }).click()
  expect(writes).toHaveLength(1)
  await save.click()
  await page.getByRole("button", { name: "确认替换" }).click()
  await remove.click()
  await page.getByRole("button", { name: "确认移除" }).click()
  await expect(save).toBeVisible()
  expect(writes).toEqual([{ left, right, focus: "growth" }, { left, right, focus: "leader" }, null])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test("saved comparison hides a previous account on an external session change", async ({ page }) => {
  const { writes, changeOwner } = await fixture(page, record)
  await page.goto("/compare")
  const resume = page.getByRole("button", { name: /继续对比.*青禾.*山海/ })
  await expect(resume).toBeVisible()
  changeOwner()
  const loaded = page.waitForResponse(response => response.url().endsWith("/api/me/comparison") &&
    response.request().headers()["x-sinan-form-owner"] === "member-2")
  await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", {
    key: "sinan.web.session-change", newValue: "refresh",
  })))
  await loaded
  await expect(resume).toHaveCount(0)
  await expect(page.getByText(/青禾|山海/)).toHaveCount(0)
  expect(writes).toEqual([])
})
