import { expect, test } from "@playwright/test"

const id = "10000000-0000-4000-8000-000000000001"
const other = "10000000-0000-4000-8000-000000000002"

test("mobile CBTI keeps private answers out of invites and only scores a verified profile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  const writes: string[] = []
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/") && request.method() !== "GET") writes.push(request.method())
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async () => { throw new DOMException("denied", "NotAllowedError") },
    } })
  })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  await page.route("**/api/companies/search**", route => route.fulfill({ json: { companies: [{ id: other, name: "测试乙" }] } }))
  await page.route("**/api/companies/" + id, route => route.fulfill({ json: {
    company: { id, name: "测试甲", cbti: { code: "SPGI", generatedBy: "derived" },
      cbtiProgress: { minimum: 5, ready: { pace: false, management: true, growth: true, collaboration: true }, tied: false } },
  } }))
  await page.route("**/api/companies/" + other, route => route.fulfill({ json: {
    company: { id: other, name: "测试乙", cbti: { code: "SPGI", generatedBy: "derived" },
      cbtiProgress: { minimum: 5, ready: { pace: true, management: true, growth: true, collaboration: true }, tied: false } },
  } }))

  await page.goto("/cbti?company=" + id + "&extra=private")
  await expect(page.getByRole("link", { name: "返回公司" })).toHaveAttribute("href", "/company/" + id + "#cbti")
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  await button("开始测试").click()
  for (let i = 0; i < 12; i++) {
    await expect(page.getByRole("progressbar")).toHaveAttribute("value", String(i + 1))
    await page.locator(".orb-option").nth(i % 2).click()
  }
  const match = page.locator(".orb-match")
  await expect(match.getByText("测试甲 · 样本征集中")).toBeVisible()
  await expect(match.getByRole("table")).toHaveCount(0)
  await button("复制链接，问问同事").click()
  await expect(match.getByLabel("长按复制邀请链接")).toHaveValue(new URL("/company/" + id + "#cbti", page.url()).href)
  await match.getByText("怎么写？看示例").click()
  await expect(match.getByText(/虚构示例，不是该公司的评价/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await button("分享卡片").click()
  await expect(page.getByRole("link", { name: "保存图片" })).toHaveAttribute("download", "CBTI-RPGC.png")
  await button("关闭").click()
  await button("换家公司").click()
  await button("测试乙").click()
  await expect(match.getByText("2 / 4 项一致")).toBeVisible()
  await expect(match.locator("tbody tr")).toHaveCount(4)
  await expect(match.getByText("怎么写？看示例")).toHaveCount(0)
  expect(writes).toEqual([])
})
