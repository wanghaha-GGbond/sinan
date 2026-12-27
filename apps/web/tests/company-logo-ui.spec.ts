import { fulfillCompanySearch } from "./directory-fixture"
import { expect, test } from "@playwright/test"
import sources from "../src/data/company-logo-sources.json"

const companies = sources.map(source => ({ id: source.id, name: source.name, city: "北京", industry: "科技", reviewCount: 0, directionScore: null }))
const completed = sources.filter(source => [3, 10, 13, 17, 20].includes(Number(source.id.slice(-12))))

test("completed logos survive homepage feed tab changes", async ({ page }) => {
  await page.route("**/api/companies/search**", route => route.fulfill({ json: { companies: companies.filter(company => completed.some(source => source.id === company.id)) } }))
  await page.goto("/community?view=companies")
  for (const tab of ["推荐", "最新"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click()
    for (const source of completed) {
      const logo = page.getByRole("tabpanel").getByRole("img", { name: `${source.name} Logo`, exact: true })
      await logo.scrollIntoViewIfNeeded()
      await expect(logo).toHaveAttribute("src", source.asset)
      await expect.poll(() => logo.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    }
  }
})

for (const theme of ["light", "dark"]) for (const width of [390, 1280]) {
  test(`reviewed logos render locally in ${theme} at ${width}px`, async ({ page, baseURL }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 })
    await page.addInitScript(theme => localStorage.setItem("sinan:theme", theme), theme)
    const origin = new URL(baseURL!).origin
    const externalImages: string[] = []
    page.on("request", request => {
      if (request.resourceType() === "image" && new URL(request.url()).origin !== origin) externalImages.push(request.url())
    })
    await page.route("**/api/companies/search**", route => fulfillCompanySearch(route, { json: { companies } }))
    await page.goto("/companies")
    if (theme === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/)
    else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)
    for (const source of sources) {
      const logo = page.getByRole("img", { name: `${source.name} Logo`, exact: true })
      await logo.scrollIntoViewIfNeeded()
      await expect(logo).toHaveAttribute("src", source.asset)
      await expect.poll(() => logo.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    }
    expect(externalImages).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath(`company-logos-${theme}-${width}.png`), fullPage: true })
  })
}

test("missing and unreviewed logos retain non-tracking fallback", async ({ page }) => {
  const source = sources[0]
  await page.route(`**${source.asset}`, route => route.fulfill({ status: 404, body: "missing" }))
  await page.route("**/api/companies/search**", route => fulfillCompanySearch(route, { json: { companies: [companies[0], { id: "unknown", name: "未知公司", logoUrl: "https://tracker.invalid/pixel", city: "北京", industry: "科技" }] } }))
  const requests: string[] = []
  page.on("request", request => requests.push(request.url()))
  await page.goto("/companies")
  await expect(page.getByRole("link", { name: new RegExp(`查看${source.name}`) }).getByTestId("company-logo")).toHaveText(Array.from(source.name)[0])
  await expect(page.getByRole("link", { name: /查看未知公司/ }).getByTestId("company-logo")).toHaveText("未")
  expect(requests.some(url => url.includes("tracker.invalid"))).toBe(false)
})
