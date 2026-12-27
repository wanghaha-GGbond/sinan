import { expect, test, type Page } from "@playwright/test"
import sources from "../src/data/company-logo-sources.json"

const companies = ["腾讯", "字节跳动"].map(name => sources.find(source => source.name === name)!)
const posts = companies.map(({ id: companyId, name: companyName }, i) => ({
  id: `20000000-0000-4000-8000-00000000000${i + 1}`,
  companyId, companyName, category: "question", status: "visible",
  authorLabel: "匿名成员", createdAt: "2026-11-07T12:00:00Z",
  title: i ? "如何更好地安排团队例会？" : "跨团队合作如何安排？",
  content: "想听听大家怎么做异步沟通。",
  usefulCount: 0, replyCount: 0, isUseful: false, isMine: false,
}))

async function openFeed(page: Page) {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  await page.route("**/api/forum/posts?**", route => route.fulfill({ json: { posts, nextCursor: null } }))
  await page.route("**/api/companies/search**", route => route.fulfill({ json: { companies } }))
  await page.goto("/community", { waitUntil: "domcontentloaded" })
  await expect(page.getByTestId("forum-post")).toHaveCount(2)
  await page.getByRole("button",{name:"星球探索"}).click()
}

test("company badges show initials until the reviewed local image is ready or fails", async ({ page }, info) => {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route("**/company-logos/**", async route => {
    await held
    if (route.request().url().endsWith(companies[1].asset)) await route.fulfill({ status: 404, body: "missing" })
    else await route.continue()
  })
  await openFeed(page)
  const avatar = page.locator(".forum-avatar")
  const satellite = page.locator(".os-node .satellite")
  const before = await avatar.first().boundingBox()
  try {
    for (const collection of [avatar, satellite]) {
      await expect(collection).toHaveText(["腾", "字"])
      await expect(collection.first().locator("img")).toHaveCSS("opacity", "0")
      await expect(collection.first().getByText("腾")).toBeVisible()
    }
    await page.screenshot({ path: info.outputPath("loading.png") })
  } finally {
    release()
  }
  for (const collection of [avatar, satellite]) {
    await expect(collection.first().locator("img")).toHaveCSS("opacity", "1")
    await expect(collection.first().locator("img")).toHaveAttribute("alt", "")
    await expect(collection.first()).toHaveText("")
    await expect(collection.last().locator("img")).toHaveCount(0)
    await expect(collection.last()).toHaveText("字")
  }
  expect(await avatar.first().boundingBox()).toEqual(before)
  await page.screenshot({ path: info.outputPath("loaded.png") })
})

test("black planet stays navigable without canvas and with reduced motion", async ({ page }, info) => {
  await page.addInitScript(() => Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { value: () => null }))
  await openFeed(page)
  const planet = page.getByRole("region", { name: "星球探索" })
  const orb = planet.locator(".os-orb")
  const dial = planet.locator(".os-name")
  await expect(orb).toHaveAccessibleDescription(/左右方向键/)
  await expect(dial).toHaveAttribute("aria-atomic", "true")
  await expect(dial).toHaveAttribute("aria-live", "polite")
  await planet.locator(".os-node").first().press("ArrowRight")
  await expect(orb).toBeFocused()
  await expect(orb).toHaveAccessibleName("进入腾讯星球")
  await expect(dial).toHaveAttribute("href", `/community?companyId=${companies[0].id}`)
  await expect(dial).toContainText("腾讯")
  await expect(planet.locator(".satellite").first()).toHaveCSS("animation-name", "none")
  await expect(orb.locator("canvas")).toHaveCSS("transform", "none")
  expect(await orb.evaluate(el => getComputedStyle(el, "::after").content)).not.toBe("none")
  await page.screenshot({ path: info.outputPath("no-canvas.png") })
  await orb.press("End")
  await expect(dial).toContainText("职业发展")
  await orb.press("Home")
  await expect(dial).toContainText("工作体验")
  await expect(orb).toBeFocused()
  await expect(page).toHaveURL("/community")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
