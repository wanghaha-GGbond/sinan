const { expect, test } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const company = (number, name, shortName) => ({
  id: "10000000-0000-4000-8000-" + String(number).padStart(12, "0"),
  name, shortName, city: "上海", industry: "软件", employeeStars: 4.2, ratingCount: 9,
  logoUrl: "https://untrusted.example.test/tracking.png",
})
const bilibili = company(15, "哔哩哔哩", "B站")
const xpeng = company(19, "小鹏汽车", "小鹏")
const trip = company(16, "携程集团", "携程")
const leaderboard = page => page.getByTestId("company-ranking")
const rank = (page, index) => leaderboard(page).getByRole("link", { name: new RegExp("^第 " + (index + 1) + " 名，") })
const both = (page, item, index) => [page.getByTestId("company-card-" + item.id), rank(page, index)]

// The search API puts the canonical name in name. Leaderboard rows instead
// put the display name in name, and older responses do not include fullName.
async function directory(page, companies, { fail = false } = {}) {
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  const leaders = companies.map(({ name, shortName, id, city, industry, logoUrl }) => ({
    id, city, industry, logoUrl, name: shortName, fullName: name, score: 4.2, reviewCount: 9,
  }))
  const state = { logos: new Set(), errors: [] }
  page.on("pageerror", error => state.errors.push(error.message))
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    const { pathname } = url
    const send = json => route.fulfill({ headers, json })
    if (pathname.startsWith("/api/") && request.method() === "OPTIONS") return route.fulfill({ headers, status: 204 })
    if (request.method() === "GET") {
      if (pathname === "/api/auth/me") return send({ user: null })
      if (pathname === "/api/companies/search") return send({ companies, total: companies.length, cities: ["上海"], nextPage: null })
      if (pathname === "/api/companies/leaderboard") return send({
        year: { label: "本年度", leaders },
        month: { label: "本月", leaders: leaders.map(({ fullName, ...row }) => row) },
      })
      if (url.origin === "https://app.example.test") {
        if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (pathname.includes("/company-logos/")) {
          state.logos.add(pathname)
          if (fail) return route.abort()
        }
        if (pathname.startsWith("/_expo/") || pathname.startsWith("/assets/")) return route.fulfill({ path: path.join(build, pathname) })
        if (pathname === "/favicon.ico") return route.abort()
      }
    }
    state.errors.push(request.method() + " " + url)
    return route.abort()
  })
  await page.goto("/search")
  return state
}

async function fallback(root, label) {
  await expect(root.getByText(label, { exact: true })).toBeVisible()
  await expect(root.getByText(label[0], { exact: true })).toBeVisible()
  await expect(root.locator("img")).toHaveCount(0)
}

test("directory and ranking load bundled ICO, SVG and PNG marks by full identity while displaying short names", async ({ page }) => {
  const companies = [bilibili, xpeng, trip]
  const state = await directory(page, companies)
  const assets = [/\/company-logos\/15-[\da-f]+-ico\.[\da-f]+\.png$/, /\/company-logos\/19-[\da-f]+-svg\.[\da-f]+\.png$/, /\/company-logos\/16-[\da-f]+\.[\da-f]+\.png$/]
  for (const [index, item] of companies.entries()) {
    for (const root of both(page, item, index)) {
      await expect(root.getByText(item.shortName, { exact: true })).toBeVisible()
      await expect(root.locator("img")).toHaveAttribute("src", assets[index])
      await expect(root.getByText(item.shortName[0], { exact: true })).toHaveCount(0)
    }
  }
  expect(state.logos.size).toBe(3)
  // The old response for the same ID must not reuse the previous full-name match.
  await leaderboard(page).getByRole("button", { name: "本月", exact: true }).tap()
  await expect(leaderboard(page).getByRole("heading", { name: "本月公司评分榜" })).toBeVisible()
  await fallback(rank(page, 0), "B站")
  await expect(page.getByTestId("company-card-" + bilibili.id).locator("img")).toHaveCount(1)
  expect(state.errors).toEqual([])
})

test("a matching name alone, ID alone or trusted-looking short name cannot authorize a logo", async ({ page }) => {
  const companies = [company(999, "携程集团", "携程"), company(2, "另一家公司", "腾讯")]
  const state = await directory(page, companies)
  for (const [index, item] of companies.entries()) {
    for (const root of both(page, item, index)) await fallback(root, item.shortName)
  }
  expect([...state.logos]).toEqual([])
  expect(state.errors).toEqual([])
})

test("a failed local image keeps the display initial and never retries with an external URL", async ({ page }) => {
  const state = await directory(page, [bilibili], { fail: true })
  await expect.poll(() => state.logos.size).toBe(1)
  for (const root of both(page, bilibili, 0)) {
    await fallback(root, "B站")
    await expect(root.getByText("哔", { exact: true })).toHaveCount(0)
  }
  expect(state.errors).toEqual([])
})
