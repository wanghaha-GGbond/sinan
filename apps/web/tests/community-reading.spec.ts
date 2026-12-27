import { test, expect, type Page } from "@playwright/test"

const companyId = "10000000-0000-4000-8000-000000000001"
const post = {
  id: "20000000-0000-4000-8000-000000000001",
  companyId, companyName: "测试公司", category: "experience", status: "visible",
  authorLabel: "匿名成员", createdAt: "2026-11-07T12:00:00Z",
  title: "跨团队合作如何安排？", content: "想听听大家怎么做异步沟通。",
  usefulCount: 0, replyCount: 0, isUseful: false, isMine: false,
}

async function fixture(page: Page, signedIn = false) {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.route("**/api/auth/me", r => r.fulfill({ json: { user: signedIn ? { id: "reader", role: "user" } : null } }))
  await page.route("**/api/companies/search**", r => r.fulfill({ json: { companies: [{ id: companyId, name: post.companyName }] } }))
  await page.route("**/api/forum/posts?**", r => r.fulfill({ json: { posts: [post], nextCursor: null } }))
  await page.route(`**/api/forum/posts/${post.id}`, r => r.fulfill({ json: { post, replies: [], myReplies: [], nextCursor: null } }))
}

test("find a post from the header, read it and remove individual filters on return", async ({ page }) => {
  await fixture(page)
  await page.goto("/community")
  const search = page.getByRole("button", { name: "搜索与筛选" })
  await search.press("Enter")
  const input = page.getByRole("searchbox", { name: "搜索帖子" })
  await expect(input).toBeFocused()
  await input.fill("团队")
  await page.getByRole("button", { name: "工作体验", exact: true }).click()
  await page.getByRole("button", { name: "查看帖子" }).click()
  await expect(page.getByRole("dialog")).toBeHidden()
  await expect(search).toBeFocused()
  await expect(page).toHaveURL(url => url.searchParams.get("q") === "团队" && url.searchParams.get("category") === "experience")
  const card = page.getByTestId("forum-post")
  const company = card.getByRole("link", { name: /测试公司\s*论坛/ })
  await expect(company).toHaveAttribute("href", `/company/${companyId}/community`)
  for (const link of await card.locator("a,button").all()) {
    const box = await link.boundingBox()
    expect(Math.min(box!.height, box!.width)).toBeGreaterThanOrEqual(44)
  }
  await card.getByRole("heading", { name: post.title }).click()
  const back = page.getByRole("link", { name: /返回社区/ })
  await back.click()
  await page.getByRole("button", { name: "移除筛选：工作体验" }).click()
  await expect(page).toHaveURL(url => url.searchParams.get("q") === "团队" && !url.searchParams.has("category"))
  await page.getByRole("button", { name: "移除筛选：“团队”" }).click()
  await expect(page).toHaveURL("/community")
})

test("keyboard orbit navigation keeps focus and leaves the mixed feed intact", async ({ page }) => {
  await fixture(page)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/community")
  await page.getByRole("button",{name:"星球探索"}).click()
  const planet = page.getByRole("region", { name: "星球探索" })
  const orb = planet.locator(".os-orb")
  await expect(page.getByTestId("forum-post")).toBeVisible()
  await orb.press("ArrowRight")
  await expect(orb).toBeFocused()
  await expect(orb).toHaveAttribute("href", `/community?companyId=${companyId}`)
  await expect(page).toHaveURL("/community")
  await orb.press("ArrowLeft")
  await expect(orb).toHaveAttribute("href", "/community?category=experience")
  await orb.press("Enter")
  await expect(page).toHaveURL("/community?category=experience")
  await page.getByRole("button", { name: "发帖", exact: true }).click()
  await expect(page.getByRole("combobox", { name: "话题" })).toHaveValue("experience")
  await page.getByLabel("标题", { exact: true }).fill("准备发帖的标题")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("button", { name: "发帖", exact: true })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page.getByLabel("标题", { exact: true })).toHaveValue("准备发帖的标题")
})

test("cancelled sign-in restores the reply only to its original inline discussion", async ({ page }) => {
  await fixture(page)
  await page.goto("/community")
  const reply = page.getByRole("button", { name: "0 条回复" })
  const content = "暂时先不登录，继续编辑回复"
  await reply.click()
  await page.getByLabel("写回复").fill(content)
  await page.getByRole("button", { name: "登录并保留回复" }).click()
  await page.waitForURL(/login\?next=/)
  expect(decodeURIComponent(page.url())).not.toContain(content)
  await page.goBack()
  await reply.click()
  await expect(page.getByLabel("写回复")).toHaveValue(content)
  await page.reload()
  await reply.click()
  await expect(page.getByLabel("写回复")).toHaveValue("")
})

test("client-side compose intent opens a locked company and survives cancelled sign-in", async ({ page }) => {
  await fixture(page)
  await page.goto(`/community?companyId=${companyId}`)
  const editor = page.locator("details#forum-composer")
  await expect(editor).toBeAttached()
  await page.evaluate(() => {
    const url = new URL(location.href)
    url.searchParams.set("compose", "1")
    url.hash = "forum-composer"
    history.pushState(null, "", url)
  })
  const title = page.getByLabel("标题", { exact: true })
  const content = page.getByLabel("正文", { exact: true })
  await expect(title).toBeFocused()
  await expect(editor.getByText(post.companyName, { exact: true })).toBeVisible()
  await expect(editor.getByRole("combobox", { name: "发帖公司" })).toHaveCount(0)
  await title.fill(post.title)
  await content.fill(post.content)
  await content.press("Control+Enter")
  await page.waitForURL(/login\?next=/)
  expect(decodeURIComponent(page.url())).not.toContain(post.content)
  await page.goBack()
  await expect(title).toHaveValue(post.title)
  await expect(content).toHaveValue(post.content)
  await expect(page.getByLabel("发帖公司")).toHaveValue(companyId)
})

test("no matches keep an editable query and a shorter search returns to real rows", async ({ page }) => {
  await fixture(page)
  await page.route("**/api/forum/posts?**", route => {
    const q = new URL(route.request().url()).searchParams.get("q")
    return route.fulfill({ json: { posts: q === "团队" ? [post] : [], nextCursor: null } })
  })
  await page.goto("/community?q=团队远程会议&sort=useful")
  const search = page.getByRole("searchbox", { name: "修改关键词" })
  await expect(search).toHaveValue("团队远程会议")
  await search.fill("团队")
  await page.getByRole("button", { name: "重新搜索" }).click()
  await expect(page.getByTestId("forum-post")).toContainText(post.title)
  await expect(page).toHaveURL(url => url.searchParams.get("q") === "团队" && url.searchParams.get("sort") === "useful")
})
