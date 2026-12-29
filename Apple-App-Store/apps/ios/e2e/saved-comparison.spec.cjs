const { test, expect } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const left = "10000000-0000-4000-8000-000000000021"
const right = "10000000-0000-4000-8000-000000000022"
const record = { left, right, focus: "growth", leftName: "青禾", rightName: "山海" }
const compare = "/compare?left=" + left + "&right=" + right + "&focus=growth"

async function fixture(page, initial = null) {
  let owner = "member-1"
  let saved = initial
  const writes = [], errors = []
  page.on("pageerror", error => errors.push(error.message))
  await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "local-test-only"))
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT, DELETE",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  await page.route("**/*", route => {
    const request = route.request(), url = new URL(request.url())
    const send = json => route.fulfill({ headers, json })
    if (request.method() === "OPTIONS") return route.fulfill({ headers, status: 204 })
    if (url.pathname === "/api/auth/me") return send({ user: { id: owner, displayName: "成员", role: "user" } })
    if (url.pathname === "/api/me/comparison") {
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
      return send({ comparison: saved })
    }
    if (url.pathname === "/api/companies/search") return send({ companies: [] })
    const id = url.pathname.split("/").at(-1)
    if ([left, right].includes(id)) return send({ company: {
      id, name: id === left ? "青禾" : "山海", shortName: null, city: "上海", industry: "软件", size: null,
      reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
      createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
      legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null, registeredName: null,
      englishName: null, aliases: null, financingStage: null, website: null, logoUrl: null, description: null,
      businessStatus: null, foundedDate: null, employeeStars: 4.2, ratingCount: 5, ratingBreakdown: { growth: 4, leader: 4 },
    } })
    if (url.origin === "https://app.example.test") {
      if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
      if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/_expo/")) return route.fulfill({ path: path.join(build, url.pathname) })
      if (url.pathname === "/favicon.ico") return route.abort()
    }
    errors.push(request.method() + " " + url.pathname)
    return route.abort()
  })
  return { writes, errors, changeOwner: () => { owner = "member-2"; saved = null } }
}

test("saved comparison restores both companies and the selected question without automatic writes", async ({ page }) => {
  const { writes, errors } = await fixture(page)
  await page.goto(compare)
  const save = page.getByRole("button", { name: "保存对比", exact: true })
  const remove = page.getByRole("button", { name: "已保存，移除这组对比" })
  await save.click()
  await expect(remove).toBeVisible()
  expect(writes).toEqual([{ left, right, focus: "growth" }])
  await page.goto("/compare")
  await page.getByRole("button", { name: /继续对比.*青禾.*山海/ }).click()
  await expect(page.getByTestId("compare-growth")).toHaveAttribute("aria-pressed", "true")
  await page.getByTestId("compare-leader").click()
  await save.click()
  await page.getByRole("button", { name: "取消", exact: true }).click()
  expect(writes).toHaveLength(1)
  await save.click()
  await page.getByRole("button", { name: "确认替换" }).click()
  await remove.click()
  await page.getByRole("button", { name: "确认移除" }).click()
  await expect(save).toBeVisible()
  expect(writes).toEqual([{ left, right, focus: "growth" }, { left, right, focus: "leader" }, null])
  expect(errors).toEqual([])
})

test("saved comparison drops the former account's private pair immediately on session change", async ({ page }) => {
  const { writes, errors, changeOwner } = await fixture(page, record)
  await page.goto("/compare")
  const resume = page.getByRole("button", { name: /继续对比.*青禾.*山海/ })
  await expect(resume).toBeVisible()
  changeOwner()
  const loaded = page.waitForResponse(response => response.url().endsWith("/api/me/comparison") &&
    response.request().headers()["x-sinan-form-owner"] === "member-2")
  await page.evaluate(() => {
    localStorage.setItem("sinan.auth.token", "another-test-only")
    window.dispatchEvent(new StorageEvent("storage", { key: "sinan.auth.token", newValue: "another-test-only" }))
  })
  await loaded
  await expect(resume).toHaveCount(0)
  await expect(page.getByText(/青禾|山海/)).toHaveCount(0)
  expect(writes).toEqual([])
  expect(errors).toEqual([])
})
