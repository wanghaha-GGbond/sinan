import { fulfillCompanySearch } from "./directory-fixture"
import { expect, test, type Page } from "@playwright/test"

const company = (id: string, name: string) => ({
  id, name, shortName: name, industry: "互联网", city: "杭州",
  directionScore: 8, recommendationRate: 90, reviewCount: 12,
})
const catalog = [company("a", "测试公司甲"), company("b", "测试公司乙")]

async function isolateApis(page: Page) {
  await page.route("**/api/**", (route) => route.fulfill({ json: { user: null } }))
  await page.route("**/api/forum/posts?**", route => route.fulfill({ json: { posts: [], nextCursor: null } }))
}

test("discovery, the directory and suggestions share the first page without fetching the full catalog", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await isolateApis(page)
  const requests: URLSearchParams[] = []
  // A development StrictMode remount aborts the first fetch. Count only
  // completed downloads, including any duplicate that actually transferred.
  page.on("requestfinished", request => {
    const url = new URL(request.url())
    if (url.pathname === "/api/companies/search") requests.push(url.searchParams)
  })
  await page.route("**/api/companies/search**", route => fulfillCompanySearch(route, { json: { companies: catalog } }))
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "社区", exact: true })).toBeVisible()
  await expect(page.getByRole("region", { name: "社区星球" }).getByRole("link", { name: "进入测试公司甲公司论坛" })).toBeVisible()
  await page.getByRole("navigation", { name: "社区板块" }).getByRole("link", { name: "找公司", exact: true }).click()
  await expect(page.getByRole("heading", { name: "测试公司甲" })).toBeVisible()
  await expect.poll(() => requests.filter(p => p.get("page") === "1").map(p => p.get("sort")).sort()).toEqual(["recent", "reviews"])

  await page.getByTestId("home-recommend-feed").getByRole("link", { name: "全部公司", exact: true }).click()
  await expect(page.getByTestId("company-directory")).toBeVisible()
  await expect(page.getByRole("heading", { name: "测试公司甲" })).toBeVisible()
  expect(requests.some(p => p.has("catalog"))).toBe(false)
  expect(requests.filter(p => p.has("picker"))).toHaveLength(1)
  expect(requests).toHaveLength(3)

  await page.getByRole("link", { name: "返回在场首页" }).click()
  await page.getByRole("navigation", { name: "社区板块" }).getByRole("link", { name: "找公司", exact: true }).click()
  await page.getByRole("search").getByRole("button", { name: "搜索", exact: true }).click()
  await expect(page.getByRole("button", { name: "测试公司甲", exact: true })).toBeVisible()
  // An empty search must not show the entire catalog as search results.
  await expect(page.getByRole("heading", { name: "测试公司甲" })).toHaveCount(0)
  expect(requests).toHaveLength(3)
})

test("direct directory visit pages without a catalog and resets to page one on alias search", async ({ page }) => {
  await isolateApis(page)
  const rows = Array.from({ length: 31 }, (_, i) => ({ ...company(String(i), `公司${String(i).padStart(2, "0")}`), aliases: i === 30 ? ["品牌样例", "000002"] : [] }))
  const requests: URLSearchParams[] = []
  await page.route("**/api/companies/search**", route => {
    requests.push(new URL(route.request().url()).searchParams)
    return fulfillCompanySearch(route, { json: { companies: rows } })
  })
  await page.goto("/companies")
  await expect(page.getByTestId("company-directory-item")).toHaveCount(24)
  await page.getByRole("button", { name: "下一页" }).click()
  await expect(page.getByTestId("company-directory-item")).toHaveCount(7)
  await expect(page).toHaveURL(/page=2/)
  for (const term of ["000002", "品牌样例"]) {
    await page.getByLabel("搜索公司", { exact: true }).fill(term)
    await expect(page.getByTestId("company-directory-item")).toHaveCount(1)
    await expect(page.getByTestId("company-directory-item")).toContainText("公司30")
    await expect(page).not.toHaveURL(/page=2/)
  }
  expect(requests.every(p => p.has("page") && !p.has("catalog"))).toBe(true)
})

test("opening search directly uses bounded suggestions, not the full directory", async ({ page }) => {
  await isolateApis(page)
  const requests: string[] = []
  await page.route("**/api/companies/search**", route => {
    requests.push(new URL(route.request().url()).search)
    return route.fulfill({ json: { companies: catalog } })
  })
  await page.goto("/search")
  await expect(page.getByRole("button", { name: "测试公司甲", exact: true })).toBeVisible()
  expect(requests).toEqual([""])
})

test("slow searches keep previous cards visible and clearing removes the results", async ({ page }) => {
  await isolateApis(page)
  let finishSecond!: () => void
  const secondGate = new Promise<void>((resolve) => { finishSecond = resolve })
  await page.route("**/api/companies/search**", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q")
    if (q === "第二次") await secondGate
    await route.fulfill({ json: { companies: q === "第二次" ? [catalog[1]] : [catalog[0]] } })
  })
  try {
    await page.goto("/search")
    const input = page.getByPlaceholder("搜索公司名称")
    await input.fill("第一次")
    await input.press("Enter")
    await expect(page.getByRole("heading", { name: "测试公司甲" })).toBeVisible()
    await expect(page.getByRole("status")).toHaveCount(0)

    await input.fill("第二次")
    await input.press("Enter")
    await expect(page.getByRole("status")).toContainText("正在更新搜索结果")
    await expect(page.getByRole("heading", { name: "测试公司甲" })).toBeVisible()
    await expect(page.getByText("没有找到这家公司", { exact: true })).toHaveCount(0)
    finishSecond()
    await expect(page.getByRole("heading", { name: "测试公司乙" })).toBeVisible()

    await input.fill("")
    await input.press("Enter")
    await expect(page.getByRole("heading", { name: "测试公司乙" })).toHaveCount(0)
    await expect(page.getByRole("status")).toHaveCount(0)
  } finally {
    finishSecond()
  }
})
