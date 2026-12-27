import { expect, test, type Page } from "@playwright/test"
import { fulfillCompanySearch } from "./directory-fixture"

const id = (index: number) => "10000000-0000-4000-8000-" + String(index).padStart(12, "0")
const list = [
  { id: id(1), shortName: "青禾", name: "上海青禾技术有限公司" },
  { id: id(2), shortName: "青禾", name: "深圳青禾制造有限公司" },
  { id: id(3), shortName: "山海", name: "山海教育" },
]
const other = { id: id(4), shortName: "方舟", name: "方舟物流" }
const details = [...list, other].map(item => ({ ...item, city: "苏州", industry: "服务业", size: null,
  reviewStatus: "reviewable", employeeStars: 4.3, ratingCount: 12, ratingBreakdown: { growth: 4.1 } }))

async function fixture(page: Page) {
  const s = { owner: "first", companies: [...list], result: "ok", searches: [] as string[], reads: 0, writes: 0, posts: 0 }
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route("**/api/**", route => {
    const req = route.request()
    const url = new URL(req.url())
    const api = url.pathname
    const send = (json: unknown, status = 200) => route.fulfill({ status, json })
    const user = s.owner ? { id: s.owner, displayName: "测试访客", role: "user" } : null
    if (api === "/api/auth/me") return send({ user })
    if (api === "/api/me/comparison") return send({ comparison: null })
    if (api === "/api/me") return send({ user, badges: [], myReviews: [], dailyTasks: [], verifications: [],
      favoriteCompanies: [{ companyId: "leaked", companyName: "旧收藏公司" }] })
    if (api === "/api/forum/notifications") return send({ unreadCount: 0, items: [], nextCursor: null })
    if (api === "/api/forum/posts") {
      if (req.method() !== "GET") s.posts++
      return send({ posts: [], nextCursor: null })
    }
    if (api === "/api/companies/search") {
      s.searches.push(url.searchParams.get("q") ?? "")
      return fulfillCompanySearch(route, { json: { companies: details } })
    }
    if (api.startsWith("/api/companies/") && url.search === "?view=compare") {
      return send({ company: details.find(item => api.endsWith("/" + item.id)) })
    }
    if (api === "/api/forum/follows") {
      expect(req.headers()["x-sinan-form-owner"]).toBe(s.owner)
      if (req.method() === "PUT") {
        s.writes++
        const { companyId, following } = req.postDataJSON()
        if (s.result === "mismatch") return send({ companyId, following: !following })
        if (s.result === "switch") { s.owner = "second"; return send({ error: "changed" }, 409) }
        s.companies = following ? [...s.companies, list[0]] : s.companies.filter(item => item.id !== companyId)
        return send({ companyId, following })
      }
      s.reads++
      if (s.result === "error") return send({}, 503)
      const current = s.owner === "first" ? s.companies : [other]
      return send({ companyIds: current.map(item => item.id),
        companies: s.result !== "legacy" && url.searchParams.get("include") === "companies" ? current : undefined })
    }
    return route.abort()
  })
  return s
}

test("my companies replaces stale bookmarks, compares only selected follows and clears them on account change", async ({ page }, info) => {
  const s = await fixture(page)
  await page.addInitScript(() => localStorage.setItem("sinan_favorite_companies", JSON.stringify(["旧版私有编号"])))
  await page.goto("/me")
  const link = page.getByRole("link", { name: "我关注的公司", exact: true })
  await expect(link).toBeVisible()
  await expect(page.getByText(/我的收藏|旧版私有编号|旧收藏公司/)).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem("sinan_favorite_companies"))).toBeNull()
  expect(s.reads).toBe(0)
  await link.click()
  await expect(page).toHaveURL(/\/me\/following$/)
  await expect(page.getByText("已关注 3 家")).toBeVisible()
  const choose = page.getByRole("button", { name: /^选择.*对比$/ })
  await choose.first().click()
  const filter = page.getByRole("searchbox", { name: "查找已关注公司" })
  await filter.fill("深圳")
  await expect(choose).toHaveCount(1)
  await choose.click()
  await filter.clear()
  await expect(choose.last()).toBeDisabled()
  await page.screenshot({ path: info.outputPath("following.png") })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole("link", { name: "对比公司 2/2" }).click()
  await expect(page).toHaveURL(`/compare?left=${id(1)}&right=${id(2)}`)
  await expect(page.getByRole("heading", { name: "分项评分" })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole("link", { name: "对比公司 2/2" })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("button", { name: "对比公司 0/2" })).toBeDisabled()
  await choose.first().click()
  await filter.fill("青禾")
  s.owner = "second"
  await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "sinan.web.session-change", newValue: "refresh" })))
  await expect(page.getByText("方舟物流", { exact: true })).toBeVisible()
  await expect(filter).toHaveValue("")
  await expect(page.getByText(/青禾/)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "对比公司 0/2" })).toBeDisabled()
  expect(s.writes).toBe(0)
})

test("a card bookmark validates its receipt, reflects a confirmed follow and rechecks identity on 409", async ({ page }) => {
  const s = await fixture(page)
  s.companies = []
  s.result = "error"
  await page.goto("/companies?q=上海青禾")
  const retry = page.getByRole("button", { name: /重试加载关注列表/ }).first()
  await expect(retry).toBeVisible()
  s.result = "mismatch"
  await retry.click()
  const bookmark = page.getByRole("button", { name: "关注青禾", exact: true }).first()
  await bookmark.click()
  await expect(page.getByText("关注未保存，请重试", { exact: true })).toBeVisible()
  await expect(bookmark).toHaveAttribute("aria-pressed", "false")
  s.result = "ok"
  await bookmark.click()
  await expect(page.getByRole("button", { name: "取消关注青禾" })).toHaveAttribute("aria-pressed", "true")
  await page.goto("/me/following")
  await expect(page.getByText("已关注 1 家")).toBeVisible()
  s.result = "switch"
  await page.getByRole("button", { name: /取消关注上海青禾/ }).click()
  await expect(page.getByText("方舟物流", { exact: true })).toBeVisible()
  await expect(page.getByText(/青禾/)).toHaveCount(0)
  expect(s.writes).toBe(3)
})

test("using followed companies in comparison is optional and never sends the private filter to public search", async ({ page }) => {
  const s = await fixture(page)
  await page.goto("/compare")
  const followed = page.getByRole("button", { name: "我关注的公司" })
  await expect(followed).toBeVisible()
  expect(s.reads).toBe(0)
  s.result = "legacy"
  await followed.click()
  const retry = page.getByRole("button", { name: "重试搜索" })
  await expect(retry).toBeVisible()
  s.result = "ok"
  await retry.click()
  const field = page.getByRole("searchbox", { name: "搜索左侧公司" })
  await expect(page.getByRole("button", { name: /青禾制造/ })).toBeVisible()
  await field.fill("私下筛选")
  await expect(page.getByText(/没有找到公司/)).toBeVisible()
  await page.getByRole("button", { name: "全部公司", exact: true }).click()
  await expect(field).toHaveValue("")
  await followed.click()
  await field.fill("深圳")
  await page.getByRole("button", { name: /青禾制造/ }).click()
  await expect(page).toHaveURL("/compare?left=" + id(2))
  await expect(page.getByRole("link", { name: /查看深圳/ })).toBeVisible()
  expect(s.searches.every(term => !term)).toBe(true)
})

test("comparison prompts are editable, respect guest drafts and do not publish", async ({ page }) => {
  const s = await fixture(page)
  s.owner = ""
  const path = `/community?companyId=${id(1)}&compose=1&ask=growth`
  const editor = page.locator("#forum-composer")
  const title = editor.getByLabel("标题", { exact: true })
  const body = editor.getByLabel("正文", { exact: true })
  await page.goto(path)
  await expect(title).toHaveValue("新人能得到哪些成长机会？")
  await expect(body).toHaveValue(/晋升的同事/)
  await expect(editor.getByLabel("话题", { exact: true })).toHaveValue("question")
  await title.fill("这是自己的草稿")
  await body.clear()
  await editor.getByRole("button", { name: "登录并保留草稿" }).click()
  await expect(page).toHaveURL(/\/login\?next=/)
  expect(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage, history.state, decodeURIComponent(location.href)]))).not.toContain("自己的草稿")
  await page.goBack()
  await expect(title).toHaveValue("这是自己的草稿")
  await expect(body).toHaveValue("")
  await page.goto(path + "&ask=leader")
  await expect(title).toHaveValue("")
  await expect(body).toHaveValue("")
  expect(s.posts).toBe(0)
})
