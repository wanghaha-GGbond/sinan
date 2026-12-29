import { signInWithGuestPost } from "./forum-login-fixture"
import { fulfillCompanySearch } from "./directory-fixture"
import { expect, test, type Page } from "@playwright/test"

const companyId = "10000000-0000-4000-8000-000000000001"
const postId = "20000000-0000-4000-8000-000000000001"
const companies = ["字节跳动", "腾讯", "美团", "小红书"].map((name, index) => ({ id: index ? `10000000-0000-4000-8000-00000000000${index + 1}` : companyId, name, shortName: name, city: "上海", industry: "互联网", reviewCount: 0 }))
const posts = [
  { title: "你们团队下班以后，还会回消息吗？", content: "最近想把工作和生活分开一点。想听听大家平时是怎么和同事约定沟通时间的。", category: "question" },
  { title: "面试时聊的工作，入职后有变化吗？", content: "比起岗位名称，我现在更关心每天具体做什么，以及团队如何分配任务。你们会在面试时确认哪些细节？", category: "interview" },
  { title: "分享一个最近觉得协作很舒服的瞬间", content: "把任务背景写清楚，遇到问题先对齐信息，再讨论怎么办。其实都是小事，但工作起来真的轻松了不少。", category: "experience" },
].map((entry, index) => ({ ...entry, id: index ? `20000000-0000-4000-8000-00000000000${index + 1}` : postId, companyId: companies[index].id, companyName: companies[index].name, status: "visible", authorLabel: "匿名成员", isMine: false, usefulCount: 0, replyCount: 0, isUseful: false, createdAt: "2026-11-21T03:00:00Z" }))

async function fixture(page: Page) {
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  await page.route("**/api/companies/search**", route => fulfillCompanySearch(route, { json: { companies } }))
  await page.route("**/api/forum/posts?**", route => route.fulfill({ json: { posts, nextCursor: null } }))
  await page.route(`**/api/forum/posts/${postId}`, route => route.fulfill({ json: { post: posts[0], replies: [], myReplies: [], nextCursor: null } }))
  await page.route("**/api/reviews?**", route => route.fulfill({ json: { reviews: [], nextCursor: null } }))
  await page.route("**/api/community?**", route => route.fulfill({ json: { discussions: [] } }))
}

for (const width of [320, 390, 1280]) for (const theme of ["light", "dark"]) {
  test(`lightweight discussion and SVGs ${width}px ${theme}`, async ({ page }, info) => {
    await fixture(page)
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(theme => localStorage.setItem("sinan:theme", theme), theme)
    const errors: string[] = []
    page.on("pageerror", error => errors.push(error.message))
    await page.goto("/community")
    await expect(page.getByTestId("forum-post")).toHaveCount(3)
    const top = page.getByRole("banner")
    await expect(top).toHaveCount(1)
    const bar = await top.boundingBox()
    const first = await page.getByTestId("forum-post").first().boundingBox()
    expect(bar!.height).toBeLessThanOrEqual(66)
    const orbit = await page.getByRole("region", { name: "星球探索" }).boundingBox()
    expect(orbit!.height).toBeLessThanOrEqual(width < 1024 ? 240 : 520)
    const boards = await page.getByRole("region", { name: "社区星球" }).boundingBox()
    expect(boards!.height).toBeLessThanOrEqual(54)
    expect(first!.y - bar!.y - bar!.height).toBeLessThanOrEqual(20 + boards!.height + (width < 1024 ? orbit!.height : 0))
    await expect(page.getByRole("button", { name: "戳一下水泡" })).toHaveCount(0)
    await expect(page.getByRole("link", { name: "登录后发帖" })).toHaveCount(0)
    await expect(page.getByRole("complementary", { name: "社区快捷入口" })).toHaveCount(0)
    if (width < 1024) {
      await expect(page.getByRole("heading", { name: posts[0].title })).toBeInViewport()
      await expect(page.getByRole("navigation", { name: "社区板块" })).toHaveCount(0)
      await page.getByRole("button", { name: "社区菜单", exact: true }).click()
      await expect(page.getByRole("dialog")).toBeVisible()
      await expect(page.getByTestId("community-filters")).not.toHaveAttribute("open", "")
      await expect(page.getByRole("link", { name: "写评价" })).toBeVisible()
      await expect(page.getByRole("dialog").locator('svg[data-brand-icon="conversation"]').first()).toBeVisible()
      await expect(page.getByLabel("查找公司论坛", { exact: true })).toBeHidden()
      await expect(page.getByRole("button", { name: "找公司", exact: true })).toHaveCount(0)
      await expect(page.getByRole("link", { name: "找公司", exact: true })).toHaveCount(1)
    } else await expect(page.getByLabel("查找公司论坛", { exact: true })).toBeVisible()
    await expect(page.getByRole("navigation", { name: "社区板块" }).getByRole("link", { name: "聊工作" })).toHaveAttribute("aria-current", "page")
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (width < 1024) {
      await page.screenshot({ path: info.outputPath("drawer.png"), animations: "disabled" })
      await page.keyboard.press("Escape")
      await expect(page.getByRole("dialog")).toHaveCount(0)
      await expect(page.getByRole("button", { name: "社区菜单" })).toBeFocused()
    }
    await page.screenshot({ path: info.outputPath("community.png"), fullPage: true })
    await page.getByRole("heading", { name: posts[0].title }).click()
    await expect(page.getByRole("heading", { name: posts[0].title })).toBeVisible()
    await expect(page.getByRole("link", { name: "登录后回复" })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath("thread.png"), fullPage: true })
    expect(errors).toEqual([])
  })
}

test("reviews use the existing real API, preserve zero, and keep masked content private", async ({ page }) => {
  await fixture(page)
  const review = { id: "review-real-contract", companyId, title: "这份工作的真实体验", content: null, summary: "不得作为遮罩内容的回退", directionScore: "0", authorLabel: "匿名同事", usefulCount: 0, status: "limited_visible" }
  const requests: URL[] = []
  let discussionRequests = 0
  await page.route("**/api/community?**", route => { discussionRequests++; return route.fulfill({ json: { discussions: [] } }) })
  await page.route("**/api/reviews?**", route => { requests.push(new URL(route.request().url())); return route.fulfill({ json: { reviews: [review], nextCursor: null } }) })
  await page.goto(`/community?companyId=${companyId}`)
  await expect(page.getByRole("link", { name: "评价这家公司" })).toHaveAttribute("href", `/submit/review?companyId=${companyId}`)
  await page.getByRole("navigation", { name: "社区板块" }).getByRole("link", { name: "公司评价" }).click()
  const card = page.getByTestId("community-company-review")
  await expect(card).toContainText("0.0/ 10")
  await expect(card).toContainText("内容暂不可见")
  await expect(page.getByText(review.summary)).toHaveCount(0)
  await expect(card.getByRole("link", { name: "查看评价与讨论" })).toHaveAttribute("href", `/company/${companyId}/reviews/${review.id}`)
  expect(requests[0].searchParams.get("companyId")).toBe(companyId)
  await expect(page.getByTestId("legacy-review-discussions")).not.toHaveAttribute("open", "")
  expect(discussionRequests).toBe(0)
  await page.getByTestId("legacy-review-discussions").locator("summary").focus()
  await page.keyboard.press("Enter")
  await expect.poll(() => discussionRequests).toBe(1)
  await page.getByRole("navigation", { name: "社区板块" }).getByRole("link", { name: "聊工作" }).click()
  await expect(page.getByTestId("forum-post")).toHaveCount(3)
  await expect(page).toHaveURL(url => url.searchParams.get("companyId") === companyId && !url.searchParams.has("view"))
  await page.goBack()
  await expect(card).toBeVisible()
  await page.reload()
  await expect(card).toBeVisible()
})

test("review failure is not an empty success, retries and pagination keep prior rows", async ({ page }) => {
  await fixture(page)
  let fail = true
  await page.route("**/api/reviews?**", route => {
    if (fail) return route.fulfill({ status: 503, json: { error: "unavailable" } })
    const next = new URL(route.request().url()).searchParams.has("cursor")
    return route.fulfill({ json: { reviews: [{ id: next ? "second" : "first", companyId, title: next ? "第二条真实评价" : "第一条真实评价", content: "已审核的评价内容", directionScore: "8", authorLabel: "匿名同事", usefulCount: 0 }], nextCursor: next ? null : "next-fixture" } })
  })
  await page.goto("/community?view=reviews")
  await expect(page.getByRole("region", { name: "公司评价信息流" }).getByRole("alert")).toContainText("公司评价暂时无法加载")
  await expect(page.getByText("还没有公开的公司评价")).toHaveCount(0)
  fail = false
  await page.getByRole("button", { name: "重试公司评价" }).click()
  await expect(page.getByTestId("community-company-review")).toHaveCount(1)
  fail = true
  await page.getByRole("button", { name: "更多公司评价" }).click()
  await expect(page.getByText("后续评价加载失败，已加载内容保留。")).toBeVisible()
  await expect(page.getByTestId("community-company-review")).toHaveCount(1)
  fail = false
  await page.getByRole("button", { name: "重试更多评价" }).click()
  await expect(page.getByTestId("community-company-review")).toHaveCount(2)
})

async function emptyHome(page: Page) {
  await fixture(page)
  await page.route("**/api/forum/posts?**", route => route.fulfill({ json: { posts: [], nextCursor: null } }))
}

for (const width of [320, 375, 390, 1280]) for (const theme of ["light", "dark"]) {
  test(`empty home offers company questions without fabricated activity ${width}px ${theme}`, async ({ page }, info) => {
    await emptyHome(page)
    await page.setViewportSize({ width, height: width === 320 ? 568 : width === 375 ? 812 : 844 })
    await page.addInitScript(theme => localStorage.setItem("sinan:theme", theme), theme)
    await page.goto("/")
    const ideas = page.getByRole("region", { name: "话题灵感" })
    const prompts = ideas.getByRole("button", { name: /^聊聊/ })
    await expect(prompts).toHaveCount(4)
    await expect(prompts.nth(1)).toBeInViewport()
    await expect(page.getByTestId("forum-post")).toHaveCount(0)
    await expect(page.getByText(/条回复/)).toHaveCount(0)
    await expect(ideas.getByRole("link", { name: "评价字节跳动" })).toHaveAttribute("href", `/company/${companyId}/ratings`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const item of await ideas.locator("a, button").all()) {
      // Measure layout pixels, not subpixel transforms during the entry transition.
      const size = await item.evaluate(el => el instanceof HTMLElement ? Math.min(el.offsetWidth, el.offsetHeight) : 0)
      expect(size).toBeGreaterThanOrEqual(44)
    }
    await page.screenshot({ path: info.outputPath(`starters-${width}-${theme}.png`), animations: "disabled" })
    if (width === 375 || width === 390) {
      const cta = await ideas.getByRole("button", { name: "发起讨论" }).boundingBox()
      const nav = await page.getByRole("navigation", { name: "快捷导航" }).boundingBox()
      expect(cta!.y + cta!.height).toBeLessThanOrEqual(nav!.y)
    }
    const initial = await prompts.allTextContents()
    await ideas.getByRole("button", { name: "换一批" }).click()
    await expect(prompts.first()).not.toHaveText(initial[0])
  })
}

for (const width of [390, 1280]) for (const theme of ["light", "dark"]) {
  test(`companies are part of the community journey ${width}px ${theme}`, async ({ page }, info) => {
    await fixture(page)
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(theme => localStorage.setItem("sinan:theme", theme), theme)
    const requests: URL[] = []
    await page.route("**/api/forum/posts?**", route => {
      requests.push(new URL(route.request().url()))
      return route.fulfill({ json: { posts, nextCursor: null } })
    })
    await page.goto("/")
    await expect(page.getByRole("heading", { name: "社区", exact: true })).toBeVisible()
    await expect(page.getByTestId("forum-post")).toHaveCount(3)
    const nav = page.getByRole("navigation", { name: width < 1024 ? "快捷导航" : "主导航" })
    await expect(nav.getByRole("link")).toHaveCount(3)
    await expect(nav.getByRole("link", { name: "社区", exact: true })).toHaveAttribute("aria-current", "page")
    await expect(nav.getByRole("link", { name: "公司", exact: true })).toBeVisible()
    const boards = page.getByRole("navigation", { name: "社区板块" })
    const beforeDiscovery = requests.length
    if (width < 1024) await page.getByRole("button", { name: "社区菜单", exact: true }).click()
    await boards.getByRole("link", { name: "找公司", exact: true }).click()
    await expect(page.getByTestId("home-recommend-feed")).toBeVisible()
    await expect(page.getByTestId("company-feed-item")).toHaveCount(4)
    if (width < 1024) await page.getByRole("button", { name: "社区菜单", exact: true }).click()
    await expect(boards.getByRole("link", { name: "找公司", exact: true })).toHaveAttribute("aria-current", "page")
    if (width < 1024) {
      await page.keyboard.press("Escape")
      await expect(page.getByRole("dialog")).toHaveCount(0)
    }
    expect(requests.length).toBe(beforeDiscovery)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath("community-company-discovery.png"), fullPage: true })
    await page.getByTestId("home-recommend-feed").getByRole("link", { name: "全部公司", exact: true }).click()
    await expect(page.getByTestId("company-directory")).toBeVisible()
    await expect(nav.getByRole("link", { name: "公司", exact: true })).toHaveAttribute("aria-current", "page")
    await page.getByLabel("城市", { exact: false }).selectOption("上海")
    await page.getByLabel("排序", { exact: false }).selectOption("score")
    await expect(page).toHaveURL(url => url.pathname === "/companies" && url.searchParams.get("sort") === "score")
    await page.reload()
    await expect(page.getByLabel("排序", { exact: false })).toHaveValue("score")
    await nav.getByRole("link", { name: "社区", exact: true }).click()
    await expect(page.getByTestId("forum-post")).toHaveCount(3)
    await expect(page).toHaveURL(/\/community$/)
    expect(requests.at(-1)?.searchParams.get("sort")).toBe("latest")
    expect(requests.at(-1)?.searchParams.has("city")).toBe(false)
    await page.goBack()
    await expect(page.getByTestId("company-directory")).toBeVisible()
    await expect(page.getByLabel("排序", { exact: false })).toHaveValue("score")
    await nav.getByRole("link", { name: "社区", exact: true }).click()
    if (width < 1024) await page.getByRole("button", { name: "社区菜单", exact: true }).click()
    await boards.getByRole("link", { name: "公司评价", exact: true }).click()
    await expect(page.getByRole("region", { name: "公司评价信息流" })).toBeVisible()
    await expect(page).toHaveURL(/\/community\?view=reviews$/)
  })
}

test("company details highlight the company tab and link back to community", async ({ page }) => {
  await fixture(page)
  await page.route("**/api/promise-records?**", route => route.fulfill({ json: { records: [] } }))
  await page.goto("/company/northstar-tech")
  const compact = await page.evaluate(() => matchMedia("(width < 64rem)").matches)
  const main = page.getByRole("navigation", { name: compact ? "快捷导航" : "主导航" })
  await expect(main.getByRole("link", { name: "公司", exact: true })).toHaveAttribute("aria-current", "page")
  const back = compact ? main : page.getByRole("navigation", { name: "面包屑" })
  await expect(back.getByRole("link", { name: "社区", exact: true })).toHaveAttribute("href", "/community")
  const sections = page.getByRole("navigation", { name: "公司信息导航" })
  await expect(sections.getByRole("link", { name: "评分", exact: true })).toHaveAttribute("href", "/company/northstar-tech/ratings")
  await expect(sections.getByRole("link", { name: "评价", exact: true })).toHaveAttribute("href", "/company/northstar-tech/reviews")
  await sections.getByRole("link", { name: "社区", exact: true }).click()
  await expect(page.getByTestId("forum-hub")).toBeVisible()
  await expect(page.getByRole("navigation", { name: "社区板块" })).toHaveCount(0)
  await expect(sections.getByRole("link", { name: "社区", exact: true })).toHaveAttribute("aria-current", "page")
})

test("malformed discussion responses have retry feedback, not a blank homepage", async ({ page }) => {
  await fixture(page)
  let invalid = true
  await page.route("**/api/forum/posts?**", route => route.fulfill({ json: invalid ? { unexpected: [] } : { posts, nextCursor: null } }))
  await page.goto("/")
  await expect(page.getByRole("main").getByRole("alert")).toContainText("论坛暂时无法加载")
  await expect(page.getByRole("region", { name: "话题灵感" })).toHaveCount(0)
  invalid = false
  await page.getByRole("button", { name: "重试论坛" }).click()
  await expect(page.getByTestId("forum-post")).toHaveCount(3)
})

test("water feedback is transient, keyboard friendly and respects reduced motion", async ({ page }) => {
  await fixture(page)
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.goto("/community")
  await expect(page.getByTestId("forum-post")).toHaveCount(3)
  await page.goto("/login")
  const bubble = page.getByRole("button", { name: "戳一下水泡" })
  const waves = page.locator(".water-layer > div")
  await bubble.press("Enter")
  await expect(waves).toHaveCount(1)
  await expect(bubble).toBeFocused()
  await expect(waves).toHaveCount(0)
  await bubble.evaluate(el => {
    for (let i = 0; i < 10; i++) (el as HTMLButtonElement).click()
  })
  await expect(waves).toHaveCount(3)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await expect(waves).toHaveCount(0)
  await bubble.click()
  await page.goto("/community")
  const reviews = page.getByRole("navigation", { name: "社区板块" }).getByText("公司评价")
  const menu = page.getByRole("button", { name: "社区菜单", exact: true })
  const compact = await page.evaluate(() => matchMedia("(width < 64rem)").matches)
  if (compact) await menu.click()
  await reviews.click()
  if (compact) {
    await expect(page.getByRole("dialog")).not.toBeVisible()
    await menu.click()
  }
  await expect(reviews).toHaveAttribute("aria-current", "page")
  if (compact) await page.getByRole("button", { name: "关闭菜单" }).click()
  await expect(waves).toHaveCount(0)
  await expect(page.getByRole("banner").getByRole("link", { name: "登录", exact: true })).toHaveAttribute("href", "/login?next=%2Fcommunity%3Fview%3Dreviews")
})

test("mobile starters carry the right company across sign-in without publishing a guest post", async ({ page }, info) => {
  await emptyHome(page)
  await page.setViewportSize({ width: 390, height: 730 })
  let sent = 0
  await page.route("**/api/forum/posts", r => { sent++; return r.abort() })
  await page.goto("/")
  const ideas = page.getByRole("region", { name: "话题灵感" })
  await expect(ideas.getByRole("heading", { name: "在场发起" })).toBeVisible()
  await expect(ideas.getByRole("link", { name: "腾讯公司 MBTI" })).toHaveAttribute("href", `/company/${companies[1].id}#cbti`)
  const question = "连休五天，真能不看微信吗？"
  await ideas.getByRole("button", { name: `聊聊腾讯：${question}` }).click()
  const body = page.getByRole("textbox", { name: "正文", exact: true })
  await expect(body).toBeFocused()
  await expect(body).toBeInViewport()
  await expect(page.getByRole("button", { name: /腾讯.*工作体验.*更改/ })).toBeVisible()
  await expect(page.getByLabel("发帖公司")).toBeHidden()
  await expect(page.getByLabel("标题", { exact: true })).toHaveValue(question)
  await page.screenshot({ path: info.outputPath("starter-compose.png"), animations: "disabled" })
  const content = "我准备回老家办事，需要提前多久申请？"
  await body.fill(content)
  await page.getByText("收起编辑器", { exact: true }).click()
  await ideas.getByRole("button", { name: /^聊聊美团/ }).click()
  await expect(page.locator("#forum-composer").getByRole("alert")).toContainText("未发出的内容")
  await page.getByRole("button", { name: "继续原草稿" }).click()
  await expect(body).toHaveValue(content)
  await page.getByRole("button", { name: "登录并保留草稿" }).click()
  await page.waitForURL(/\/login\?next=/)
  const next = new URL(page.url()).searchParams.get("next")!
  expect(decodeURIComponent(next)).not.toContain(content)
  await signInWithGuestPost(page, content)
  await expect(page.getByLabel("发帖公司")).toHaveValue(companies[1].id)
  await expect(page.getByLabel("标题", { exact: true })).toHaveValue(question)
  await expect(body).toHaveValue(content)
  expect(sent).toBe(0)
})

test("swapping planets changes suggestions and edited drafts need explicit replacement", async ({ page }) => {
  await emptyHome(page)
  await page.route("**/api/auth/me", r => r.fulfill({ json: { user: { id: "signed-in", role: "user" } } }))
  await page.setViewportSize({ width: 320, height: 620 })
  await page.goto("/community")
  const next = page.getByRole("button", { name: "下一颗星球" })
  const ideas = page.getByRole("region", { name: "话题灵感" })
  await expect(ideas).toBeVisible()
  await next.click()
  await expect(ideas.getByRole("heading")).toHaveText("聊聊字节跳动")
  await ideas.getByRole("button", { name: /^聊聊字节跳动/ }).first().click()
  const body = page.getByRole("textbox", { name: "正文", exact: true })
  await body.fill("这是尚未发出的草稿")
  await page.getByText("收起编辑器", { exact: true }).click()
  await next.click()
  const title = "从第一轮到拿到结果，等了多久？"
  await ideas.getByRole("button", { name: `聊聊腾讯：${title}` }).click()
  await page.getByRole("button", { name: "丢弃并切换" }).click()
  await expect(body).toHaveValue("")
  await page.getByRole("button", { name: /腾讯.*面试交流.*更改/ }).click()
  await expect(page.getByLabel("发帖公司")).toHaveValue(companies[1].id)
  await expect(page.locator("#forum-composer").getByRole("combobox", { name: "话题" })).toHaveValue("interview")
  const content = "面试刚满一周，还没有消息，多久可以问进度？"
  await body.fill(content)
  await page.route("**/api/forum/posts", r => r.fulfill({ status: 503, json: { error: "模拟网络中断" } }))
  const submitted = page.waitForRequest(r => r.method() === "POST" && r.url().endsWith("/api/forum/posts"))
  await page.getByRole("button", { name: "提交帖子" }).click()
  expect((await submitted).postDataJSON()).toMatchObject({ title, content, companyId: companies[1].id, category: "interview" })
  await expect(page.getByText("模拟网络中断")).toBeVisible()
  await expect(body).toHaveValue(content)
})

test("mobile company satellites are tappable and a late catalog preserves the return trip", async ({ page }) => {
  await fixture(page)
  await page.setViewportSize({ width: 390, height: 844 })
  let release!: () => void
  const delayed = new Promise<void>(resolve => { release = resolve })
  const fallback = { ...companies[1], name: "无图示例", shortName: "无图示例", id: "10000000-0000-4000-8000-000000009999" }
  await page.route("**/api/forum/posts?**", route => route.fulfill({ json: { posts: [], nextCursor: null } }))
  await page.route("**/api/companies/search**", async route => {
    await delayed
    await fulfillCompanySearch(route, { json: { companies: [companies[0], fallback] } })
  })
  const planet = page.getByRole("region", { name: "星球探索" })
  const dial = planet.locator(".os-name")
  await page.goto("/community")
  await expect(page.getByText("正在加载公司话题…")).toBeVisible()
  const start = await dial.getAttribute("href")
  const boards = page.getByRole("region", { name: "社区星球" })
  try {
    await boards.getByRole("button", { name: "展开星球目录" }).click()
    const directory = page.getByLabel("查找公司论坛", { exact: true })
    await expect(directory).toBeInViewport()
    await expect(directory).toBeFocused()
    await directory.press("Escape")
    await expect(boards.getByRole("button", { name: "展开星球目录" })).toBeFocused()
    await planet.getByRole("button", { name: "下一颗星球" }).click()
    await expect(dial).not.toHaveAttribute("href", start!)
  } finally {
    release()
  }
  const links = planet.getByRole("link", { name: /公司论坛$/ })
  await expect(links).toHaveCount(2)
  await expect(boards.getByRole("link", { name: /公司论坛$/ })).toHaveCount(2)
  await planet.getByRole("button", { name: "上一颗星球" }).click()
  await expect(dial).toHaveAttribute("href", start!)
  for (const link of await links.all()) {
    await expect(link.getByTestId("company-logo")).toBeVisible()
    const box = await link.boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(44)
    expect(box?.height).toBeGreaterThanOrEqual(44)
  }
  await expect(planet.getByText("无", { exact: true })).toBeVisible()
  await planet.getByRole("link", { name: "进入字节跳动公司论坛" }).click()
  await expect(page).toHaveURL(url => url.searchParams.get("companyId") === companyId)
})

test("planet browsing and inline conversation preserve the mixed feed", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sinan:theme", "light"))
  await fixture(page)
  await page.goto("/")
  const planet = page.getByRole("region", { name: "星球探索" })
  await expect(planet.locator("canvas")).toBeVisible()
  await expect(page.getByRole("region", { name: "社区星球" }).getByRole("link", { name: /公司论坛$/ })).toHaveCount(3)
  await expect(planet.getByText(posts[2].title)).toBeVisible()
  await planet.getByRole("button", { name: "下一颗星球" }).click()
  await expect(planet.locator(".os-name")).toContainText(companies[0].shortName)
  await expect(page.getByTestId("forum-post")).toHaveCount(3)
  const card = page.getByTestId("forum-post").first()
  await card.getByRole("button", { name: "0 条回复" }).click()
  await expect(card.getByRole("link", { name: "登录后回复" })).toBeVisible()
  await card.getByRole("button", { name: "收起回复" }).click()
  await page.getByRole("button", { name: "社区菜单", exact: true }).click()
  await page.getByTestId("theme-toggle").click()
  await page.getByRole("button", { name: "关闭菜单" }).click()
  await expect(page.locator("html")).toHaveClass(/dark/)
  await planet.locator(".os-orb").click()
  await expect(page).toHaveURL(url => url.searchParams.get("companyId") === companyId)
  await expect(page.locator("html")).toHaveClass(/dark/)
})

test("private and unreviewed text never appears as an orbit excerpt", async ({ page }) => {
  await fixture(page)
  await page.route("**/api/forum/posts?**", route => route.fulfill({
    json: { posts: [{...posts[2], status:"pending_review", isMine:true}], nextCursor:null },
  }))
  await page.goto("/community")
  await expect(page.getByTestId("forum-post")).toContainText("等待审核")
  await expect(page.getByRole("region",{name:"星球探索"})).not.toContainText(posts[2].title)
  await expect(page.locator("#board-directory")).not.toContainText(posts[2].title)
})

test("each open conversation focuses its own reply and keeps drafts on collapse", async ({ page }) => {
  await fixture(page)
  await page.route("**/api/forum/posts/" + posts[1].id, route => route.fulfill({ json: {
    post: posts[1], myReplies: [], nextCursor: null, replies: [{
      id: "30000000-0000-4000-8000-000000000001", content: "想聊一下", authorLabel: "匿名成员", createdAt: posts[1].createdAt,
    }],
  } }))
  await page.goto("/community")
  const first = page.getByTestId("forum-post").first()
  const second = page.getByTestId("forum-post").nth(1)
  await first.getByRole("button", { name: "0 条回复" }).click()
  await first.getByLabel("写回复").fill("第一篇的草稿")
  await second.getByRole("button", { name: "0 条回复" }).click()
  await second.getByRole("button", { name: "回复", exact: true }).click()
  await expect(second.getByLabel("写回复")).toBeFocused()
  await first.getByRole("button", { name: "收起回复" }).click()
  await expect(first.getByLabel("写回复")).toBeHidden()
  await first.getByRole("button", { name: "0 条回复" }).click()
  await expect(first.getByLabel("写回复")).toHaveValue("第一篇的草稿")
})

test("planet drag follows a finger, releases on cancel and keeps the canvas through a swipe", async ({ page }) => {
  await emptyHome(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  const stage = page.locator(".os-stage")
  const canvas = stage.locator("canvas")
  await expect(canvas).toHaveAttribute("data-surface", "0")
  const initial = await canvas.elementHandle()
  const drag = async () => {
    await stage.dispatchEvent("touchstart", { touches: [{ identifier: 0, clientX: 160, clientY: 133 }] })
    await stage.dispatchEvent("touchmove", { touches: [{ identifier: 0, clientX: 70, clientY: 136 }] })
  }
  await drag()
  expect(await canvas.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m41)).toBeLessThan(-10)
  await stage.dispatchEvent("touchcancel")
  await expect(stage).not.toHaveAttribute("data-dragging")
  await expect(canvas).toHaveAttribute("data-surface", "0")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await drag()
  expect(await canvas.evaluate(el => getComputedStyle(el).transform)).toBe("none")
  await stage.dispatchEvent("touchend", { changedTouches: [{ identifier: 0, clientX: 70, clientY: 136 }] })
  await expect(canvas).toHaveAttribute("data-surface", "1")
  expect(await initial!.evaluate(el => el.isConnected)).toBe(true)
})

test("narrow screens switch company boards without losing or moving an unfinished draft", async ({ page }) => {
  await emptyHome(page)
  await page.setViewportSize({ width: 320, height: 680 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/")
  const boards = page.getByRole("region", { name: "社区星球" })
  await page.getByRole("button", { name: /^聊聊字节跳动/ }).first().click()
  const body = page.getByRole("textbox", { name: "正文", exact: true })
  await body.fill("这份草稿不应该被移动到另一个论坛")
  await page.getByText("收起编辑器", { exact: true }).click()
  await boards.getByRole("link", { name: "进入腾讯公司论坛" }).click()
  await expect(page.getByRole("heading", { name: "腾讯论坛" })).toBeVisible()
  await page.getByRole("banner").getByRole("button", { name: "发帖" }).click()
  await expect(body).toHaveValue("")
  await page.getByText("收起编辑器", { exact: true }).click()
  await boards.getByRole("link", { name: "全部", exact: true }).click()
  await page.getByRole("banner").getByRole("button", { name: "发帖" }).click()
  await expect(body).toHaveValue("这份草稿不应该被移动到另一个论坛")
  await expect(page.getByLabel("发帖公司")).toHaveValue(companyId)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test("mobile MBTI entry scrolls to the actual panel, not just the company URL", async ({ page }) => {
  const communityPrefetches: string[] = []
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/community" && request.headers()["next-router-prefetch"]) {
      communityPrefetches.push(request.url())
    }
  })
  await emptyHome(page)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.route("**/api/companies/search**", r => r.fulfill({
    json: { companies: [{ ...companies[0], id: "northstar-tech" }] },
  }))
  await page.goto("/")
  await page.getByRole("link", { name: "字节跳动公司 MBTI" }).click()
  await expect(page).toHaveURL("/company/northstar-tech#cbti")
  const panel = page.getByTestId("company-cbti-panel")
  await expect(panel.getByRole("heading", { name: "公司 MBTI" })).toBeInViewport()
  await expect(panel.getByRole("link", { name: "补充工作方式问卷" })).toBeInViewport()
  await expect(panel.locator("dt")).toHaveCount(4)
  expect(communityPrefetches).toEqual([])
  await page.getByRole("navigation", { name: "面包屑" }).getByRole("link", { name: "社区" }).click()
  await expect(page).toHaveURL("/community")
  await expect(page.getByRole("region", { name: "社区星球" })).toBeVisible()
})

test("company board search uses the bounded picker and topic links clear the company", async ({ page }) => {
  await fixture(page)
  await page.setViewportSize({ width: 320, height: 620 })
  await page.route("**/api/companies/search**", async route => {
    const params = new URL(route.request().url()).searchParams
    expect(params.get("picker")).toBe("1")
    if (params.has("q")) expect(params.get("q")).toBe("腾讯")
    await route.fulfill({ json: { companies: [companies[1]] } })
  })
  await page.goto("/community")
  const directory = page.getByRole("complementary", { name: "公司论坛目录" })
  const toggle = page.getByRole("button", { name: "展开星球目录" })
  await toggle.click()
  await directory.getByRole("searchbox").fill("腾讯")
  await expect(directory.getByRole("link", { name: "字节跳动", exact: true })).toHaveCount(0)
  await directory.getByRole("link", { name: "腾讯", exact: true }).click()
  await expect(directory).toBeHidden()
  await expect(page.getByRole("heading", { name: "腾讯论坛" })).toBeVisible()
  await expect(page).toHaveURL(url => url.searchParams.get("companyId") === companies[1].id && !url.searchParams.has("q"))
  await toggle.click()
  await expect(directory.getByRole("searchbox")).toHaveValue("")
  await directory.getByRole("link", { name: "# 面试交流" }).click()
  await expect(page).toHaveURL(url => url.searchParams.get("category") === "interview" && !url.searchParams.has("companyId"))
  await expect(directory).toBeHidden()
})
