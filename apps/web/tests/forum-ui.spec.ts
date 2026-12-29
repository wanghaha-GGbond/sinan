import { signInWithGuestPost } from "./forum-login-fixture"
import { expect, test, type Page } from "@playwright/test"
const companyId = "10000000-0000-4000-8000-000000000001", postId = "20000000-0000-4000-8000-000000000001"
const post = { id: postId, companyId, companyName: "测试公司", category: "question", title: "团队协作怎样进行？", content: "希望了解跨团队协作与工作节奏的真实情况。", status: "visible", authorLabel: "匿名成员", isMine: false, usefulCount: 0, replyCount: 0, isUseful: false, createdAt: "2026-11-07T12:00:00Z" }
test("search submits to API, persists across reload and company links, and clears", async ({ page }) => {
  await fixture(page, true)
  await page.goto("/community?feed=mine")
  await page.getByRole("button", { name: "社区菜单", exact: true }).click()
  await expect(page.getByTestId("community-filters")).toHaveAttribute("open", "")
  await page.getByRole("searchbox", { name: "搜索帖子" }).fill("团队")
  const response = page.waitForRequest(r => r.url().includes("/api/forum/posts?") && new URL(r.url()).searchParams.get("q") === "团队")
  await page.getByRole("button", { name: "搜索", exact: true }).click()
  await response
  await page.reload()
  await page.getByRole("button", { name: "社区菜单", exact: true }).click()
  await expect(page.getByRole("searchbox", { name: "搜索帖子" })).toHaveValue("团队")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  const link = page.getByRole("complementary", { name: "公司论坛目录" }).getByRole("link", { name: "测试公司" })
  await expect(link).toHaveAttribute("href", `/company/${companyId}/community?feed=mine&q=%E5%9B%A2%E9%98%9F`)
  await page.getByRole("button", { name: "社区菜单", exact: true }).click()
  await page.getByRole("button", { name: "清除搜索" }).click()
  await expect(page).toHaveURL(url => !url.searchParams.has("q") && url.searchParams.get("feed") === "mine")
})
test("empty forum compose button opens and focuses the real composer", async ({ page }) => {
  await fixture(page, true)
  await page.route("**/api/forum/posts?**", r => r.fulfill({ json: { posts: [], nextCursor: null } }))
  await page.goto("/community")
  await page.getByRole("button", { name: "发起讨论", exact: true }).click()
  await expect(page.locator("details#forum-composer")).toHaveAttribute("open", "")
  await expect(page.getByLabel("发帖公司")).toBeFocused()
})
test("company topic follows live filters for both empty entry points and keeps edits on reopen", async ({ page }) => {
  await fixture(page, true)
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route("**/api/forum/posts?**", r => r.fulfill({ json: { posts: [], nextCursor: null } }))
  await page.goto("/company/northstar-tech/community")
  const filters = page.getByRole("button", { name: "筛选", exact: true })
  const composer = page.locator("#forum-composer")
  const top = composer.locator("summary")
  const bottom = page.getByRole("region", { name: "话题灵感" }).getByRole("button", { name: "发起讨论", exact: true })
  const heading = composer.getByLabel("标题", { exact: true })
  const body = composer.getByLabel("正文", { exact: true })
  const topic = composer.getByLabel("话题", { exact: true })
  const focusedAndReadable = async (field: typeof heading) => {
    await expect(field).toBeFocused()
    await expect.poll(() => field.evaluate(el => {
      const box = el.getBoundingClientRect()
      return box.top >= 56 && box.bottom <= window.innerHeight - 64
    })).toBe(true)
  }
  await filters.click()
  await page.getByRole("button", { name: "面试交流", exact: true }).click()
  await filters.click()
  const clear = page.getByRole("button", { name: "移除筛选：面试交流" })
  await expect(clear).toBeVisible()
  for (const trigger of [top, bottom]) {
    await trigger.press("Enter")
    await focusedAndReadable(heading)
    await expect(topic).toHaveValue("interview")
    await heading.press("Escape")
    await expect(trigger).toBeFocused()
  }
  await clear.click()
  await top.press("Enter")
  await expect(topic).toHaveValue("question")
  await topic.selectOption("career")
  await heading.fill("职业发展和学习机会")
  await body.fill("希望了解组内的晋升机制。")
  await body.press("Escape")
  await filters.click()
  await page.getByRole("button", { name: "工作体验", exact: true }).click()
  await filters.click()
  await page.setViewportSize({ width: 568, height: 320 })
  await bottom.press("Enter")
  await focusedAndReadable(body)
  await expect(heading).toHaveValue("职业发展和学习机会")
  await expect(body).toHaveValue("希望了解组内的晋升机制。")
  await expect(topic).toHaveValue("career")
  await expect(composer.getByLabel("发帖公司")).toHaveValue("northstar-tech")
})

test("company switching preserves feed, topic and sorting", async ({ page }) => {
  await fixture(page, true)
  await page.goto("/community?feed=mine&category=interview&sort=useful")
  const directory = page.getByRole("complementary", { name: "公司论坛目录" })
  await expect(directory.getByRole("link", { name: "测试公司" })).toHaveAttribute("href", `/company/${companyId}/community?feed=mine&category=interview&sort=useful`)
  await expect(directory.getByRole("link", { name: "全部公司" })).toHaveAttribute("href", "/community?feed=mine&category=interview&sort=useful")
})
test("empty following feed provides company discovery instead of a dead end", async ({ page }) => {
  await fixture(page, true)
  await page.route("**/api/forum/posts?**", r => r.fulfill({ json: { posts: [], nextCursor: null } }))
  await page.goto("/community?feed=following")
  await expect(page.getByRole("heading", { name: "你还没有关注公司" })).toBeVisible()
  await expect(page.getByRole("link", { name: "发现公司论坛" })).toHaveAttribute("href", "/community")
})
test("clearing empty-result filters preserves my feed and sort", async ({ page }) => {
  await fixture(page, true)
  await page.route("**/api/forum/posts?**", r => r.fulfill({ json: { posts: [], nextCursor: null } }))
  await page.goto(`/community?feed=mine&category=interview&sort=useful&companyId=${companyId}`)
  await expect(page.getByRole("heading", { name: "没有符合筛选的帖子" })).toBeVisible()
  await page.getByRole("button", { name: "清除筛选" }).click()
  await expect(page).toHaveURL(url => url.searchParams.get("feed") === "mine" && url.searchParams.get("sort") === "useful" && !url.searchParams.has("category") && !url.searchParams.has("companyId"))
  await expect(page.getByRole("heading", { name: "你还没有发布帖子" })).toBeVisible()
})
async function fixture(page: Page, signedIn = false) {
  await page.route("**/api/auth/me", r => r.fulfill({ json: { user: signedIn ? { id: "forum-fixture", role: "user" } : null } }))
  await page.route("**/api/companies/search**", r => r.fulfill({ json: { companies: [{ id: companyId, name: "测试公司", industry: "软件", city: "上海", reviewCount: 0 }] } }))
  await page.route("**/api/forum/follows**", r => r.fulfill({ json: { companyIds: [] } }))
  await page.route("**/api/forum/posts?**", r => r.fulfill({ json: { posts: [post], nextCursor: null } }))
  await page.route(`**/api/forum/posts/${postId}`, r => r.fulfill({ json: { post, replies: [], myReplies: [], nextCursor: null } }))
}
for (const width of [390, 1280]) for (const theme of ["light", "dark"]) test(`forum feed and thread fit ${width}px ${theme}`, async ({ page }, info) => {
  await fixture(page); await page.setViewportSize({ width, height: 900 }); await page.addInitScript(t => localStorage.setItem("sinan:theme", t), theme)
  await page.goto("/community")
  await expect(page.getByRole("heading", { name: "社区", exact: true })).toBeVisible()
  await expect(page.getByTestId("forum-post")).toHaveCount(1)
  await expect(page.getByRole("banner").getByRole("link", { name: "登录" })).toHaveAttribute("href", "/login?next=%2Fcommunity")
  await page.getByRole("button", { name: "社区菜单", exact: true }).click()
  await page.getByTestId("community-filters").locator("summary").click()
  await page.getByRole("button", { name: "面试交流", exact: true }).click()
  await expect(page).toHaveURL(url => url.searchParams.get("category") === "interview")
  await page.reload()
  await page.getByRole("button", { name: "社区菜单", exact: true }).click()
  await expect(page.getByRole("button", { name: "面试交流", exact: true })).toHaveAttribute("aria-pressed", "true")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole("button", { name: "查看帖子" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.screenshot({ path: info.outputPath("forum-feed.png"), fullPage: true })
  await page.getByRole("heading", { name: post.title }).click()
  await expect(page.getByRole("heading", { name: post.title })).toBeVisible()
  await expect(page.getByRole("link", { name: "登录后回复" })).toHaveAttribute("href", `/login?next=${encodeURIComponent(`/community/${postId}`)}`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath("forum-thread.png"), fullPage: true })
})
test("forum API failure is not an empty success and retries", async ({ page }) => {
  await fixture(page); let fail = true
  await page.route("**/api/forum/posts?**", r => r.fulfill(fail ? { status: 503, json: { error: "offline" } } : { json: { posts: [], nextCursor: null } }))
  await page.goto("/community")
  await expect(page.getByRole("main").getByRole("alert")).toContainText("论坛暂时无法加载")
  await expect(page.getByRole("region", { name: "话题灵感" })).toHaveCount(0)
  fail = false; await page.getByRole("button", { name: "重试论坛" }).click()
  await expect(page.getByRole("region", { name: "话题灵感" })).toBeVisible()
})
test("post failures preserve fields and request id; success lands on own pending post", async ({ page }) => {
  await fixture(page, true); let fail = true
  const bodies: { requestId: string; companyId: string }[] = []
  await page.route("**/api/forum/posts", r => { bodies.push(r.request().postDataJSON()); return r.fulfill(fail ? { status: 503, json: { error: "提交暂时不可用" } } : { status: 201, json: { post: { id: postId, status: "pending_review" } } }) })
  await page.route(`**/api/forum/posts/${postId}`, r => r.fulfill({ json: { post: { ...post, status: "pending_review", isMine: true }, replies: [], myReplies: [], nextCursor: null } }))
  await page.goto(`/community?companyId=${companyId}`)
  await page.getByRole("button", { name: "发帖", exact: true }).click()
  await expect(page.getByLabel("发帖公司")).toHaveValue(companyId)
  await page.getByLabel("标题", { exact: true }).fill(post.title); await page.getByLabel("正文", { exact: true }).fill(post.content)
  await page.getByRole("button", { name: "提交帖子" }).click()
  await expect(page.locator("form").getByRole("alert")).toContainText("提交暂时不可用")
  await expect(page.getByRole("textbox", { name: "正文", exact: true })).toHaveValue(post.content)
  fail = false; await page.getByRole("button", { name: "提交帖子" }).click()
  await expect(page).toHaveURL(url => url.pathname === "/community/" + postId && url.searchParams.get("companyId") === companyId)
  await expect(page.getByRole("link", { name: /返回社区/ })).toHaveAttribute("href", "/community?companyId=" + companyId)
  await expect(page.getByText("已提交，等待审核", { exact: false })).toBeVisible()
  expect(bodies).toHaveLength(2); expect(bodies[0].requestId).toBe(bodies[1].requestId)
})
test("reply error keeps content, success waits for moderation; no fabricated public reply", async ({ page }) => {
  await fixture(page, true); let fail = true
  await page.route(`**/api/forum/posts/${postId}/replies`, r => r.fulfill(fail ? { status: 503, json: { error: "回复暂时不可用" } } : { status: 201, json: { reply: { id: "30000000-0000-4000-8000-000000000123", status: "pending_review" } } }))
  await page.goto(`/community/${postId}`); await page.getByLabel("写回复").fill("我的回复内容")
  await page.getByRole("button", { name: "提交回复" }).click(); await expect(page.locator("form").getByRole("alert")).toContainText("回复暂时不可用")
  await expect(page.getByLabel("写回复")).toHaveValue("我的回复内容")
  fail = false; await page.getByRole("button", { name: "提交回复" }).click()
  await expect(page.getByText("回复已提交", { exact: true })).toBeVisible(); await expect(page.getByText("还没有公开回复", { exact: true })).toBeVisible()
})
test("company detail keeps a reachable forum tab without replacing old rating tabs", async ({ page }) => {
  await fixture(page); await page.goto("/company/northstar-tech")
  const nav = page.getByRole("navigation", { name: "公司信息导航" })
  await expect(nav.getByRole("link")).toHaveCount(6)
  await nav.getByRole("link", { name: "社区", exact: true }).click()
  await expect(nav.getByRole("link", { name: "社区", exact: true })).toHaveAttribute("aria-current", "page")
  await expect(page.locator("h1")).toHaveCount(1)
})
test("forum pagination failure preserves cards and retry appends without duplicate rows", async ({ page }) => {
  await fixture(page); let fail = true
  await page.route("**/api/forum/posts?**", r => {
    if (!new URL(r.request().url()).searchParams.has("cursor")) return r.fulfill({ json: { posts: [post], nextCursor: "fixture-next" } })
    return r.fulfill(fail ? { status: 503, json: { error: "分页失败" } } : { json: { posts: [{ ...post, id: "20000000-0000-4000-8000-000000000002", title: "第二篇公开帖子" }], nextCursor: null } })
  })
  await page.goto("/community"); await page.getByRole("button", { name: "更多帖子" }).click()
  await expect(page.getByText("后续帖子加载失败，已加载内容保留。", { exact: true })).toBeVisible()
  await expect(page.getByTestId("forum-post")).toHaveCount(1)
  fail = false; await page.getByRole("button", { name: "重试更多帖子" }).click()
  await expect(page.getByTestId("forum-post")).toHaveCount(2)
})
test("follow and vote failures never show success; successful follow is persisted via API", async ({ page }) => {
  await fixture(page, true); let fail = true, followed = false, mismatch = true
  const owners: string[] = []
  await page.route("**/api/forum/follows", r => {
    if (r.request().method() === "GET") return r.fulfill({ json: { companyIds: followed ? [companyId] : [] } })
    owners.push(r.request().headers()["x-sinan-form-owner"])
    if (fail) return r.fulfill({ status: 503, json: { error: "关注暂时不可用" } })
    if (mismatch) return r.fulfill({ json: { companyId, following: false } })
    followed = r.request().postDataJSON().following
    return r.fulfill({ json: { companyId, following: followed } })
  })
  await page.route(`**/api/forum/posts/${postId}/useful`, r => r.fulfill({ status: 503, json: { error: "点赞暂时不可用" } }))
  await page.goto(`/community?companyId=${companyId}`)
  await page.getByRole("button", { name: "关注公司", exact: true }).click()
  await expect(page.getByText("关注暂时不可用", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "已关注", exact: true })).toHaveCount(0)
  fail = false; await page.getByRole("button", { name: "关注公司", exact: true }).click()
  await expect(page.getByText("未能确认关注结果，请重试。")).toBeVisible()
  await expect(page.getByRole("button", { name: "已关注", exact: true })).toHaveCount(0)
  mismatch = false; await page.getByRole("button", { name: "关注公司", exact: true }).click()
  await expect.poll(() => owners).toEqual(["forum-fixture", "forum-fixture", "forum-fixture"])
  await expect(page.getByRole("button", { name: "已关注", exact: true })).toBeVisible()
  const vote = page.getByRole("button", { name: "赞同 · 0", exact: true }); await vote.click()
  await expect(page.getByText("点赞暂时不可用", { exact: true })).toBeVisible(); await expect(vote).toHaveAttribute("aria-pressed", "false")
})

test("the home feed does not wait for auth or download company data to render posts", async ({ page }) => {
  const requests: string[] = []
  await fixture(page)
  let finish!: () => void
  const auth = new Promise<void>(resolve => { finish = resolve })
  await page.route("**/api/auth/me", async r => { await auth; await r.fulfill({ json: { user: null } }) })
  page.on("request", r => { if (r.url().includes("/api/companies/search")) requests.push(r.url()) })
  try {
    await page.goto("/", { waitUntil: "domcontentloaded" })
    await expect(page.getByTestId("forum-post")).toBeVisible()
    expect(requests).toEqual([])
  } finally { finish() }
  await page.getByRole("button", { name: "发帖", exact: true }).click()
  await expect(page.getByLabel("发帖公司", { exact: true })).toBeVisible()
  await page.getByRole("searchbox", { name: "按品牌、公司或证券代码查找" }).fill("000002")
  await expect.poll(() => requests.some(url => new URL(url).searchParams.get("q") === "000002")).toBe(true)
  expect(requests.every(url => new URL(url).searchParams.get("picker") === "1")).toBe(true)
})

test("guest composer passes a single draft through sign-in, scoped to the company, with no auto-post", async ({ page }) => {
  await fixture(page)
  const title = "请问周末调休方便吗？", content = "想知道团队是怎么安排加班和调休的。"
  let posts = 0
  await page.route("**/api/forum/posts", route => { posts++; return route.abort() })
  await page.goto(`/community?companyId=${companyId}`)
  await page.getByRole("button", { name: "发帖", exact: true }).click()
  await page.getByLabel("标题", { exact: true }).fill(title)
  await page.getByLabel("正文", { exact: true }).fill(content)
  await page.getByRole("button", { name: "登录并保留草稿" }).click()
  await page.waitForURL(/\/login\?next=/)
  const next = new URL(page.url()).searchParams.get("next")!
  expect(next).toContain(companyId)
  expect(decodeURIComponent(next)).not.toContain(title)
  expect(decodeURIComponent(next)).not.toContain(content)
  await signInWithGuestPost(page, content)
  await expect(page.getByLabel("标题", { exact: true })).toHaveValue(title)
  await expect(page.getByRole("textbox", { name: "正文", exact: true })).toHaveValue(content)
  await expect(page.getByLabel("发帖公司", { exact: true })).toHaveValue(companyId)
  expect(posts).toBe(0)
  await page.reload()
  await page.getByRole("button", { name: "发帖", exact: true }).click()
  await expect(page.getByRole("textbox", { name: "正文", exact: true })).toHaveValue("")
})

test("withdrawn posts do not generate a card from stale feed data", async ({ page }) => {
  await fixture(page)
  await page.route(`**/api/forum/posts/${postId}/share`, r => r.fulfill({ status: 404, json: { error: "帖子暂不可分享" } }))
  await page.goto("/community")
  await page.getByRole("button", { name: "分享", exact: true }).click()
  await expect(page.getByRole("dialog")).toContainText("帖子暂不可分享")
  await expect(page.getByRole("dialog").locator("canvas")).toHaveCount(0)
})

test("sharing uses the published title and company only, and exports a PNG", async ({ page }, info) => {
  await fixture(page)
  await page.setViewportSize({ width: 390, height: 845 })
  const title = "周末临时加班，调休一般要提前多久申请？"
  await page.route(`**/api/forum/posts/${postId}/share`, r => r.fulfill({ json: { title, company: "测试公司" } }))
  await page.goto("/community?sort=useful")
  await page.getByRole("button", { name: "分享", exact: true }).click()
  const card = page.getByRole("dialog").getByRole("img", { name: "测试公司 · " + title })
  await expect(card).toBeVisible()
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "保存图片" }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.png$/)
  await file.saveAs(info.outputPath("share.png"))
})

test("signed-in compact header keeps messages reachable and drafts intact on collapse", async ({ page }) => {
  await fixture(page, true)
  await page.setViewportSize({ width: 320, height: 700 })
  await page.route("**/api/forum/notifications?count=1", r => r.fulfill({ json: { unreadCount: 2 } }))
  await page.goto("/")
  const header = page.getByRole("banner")
  await expect(header.getByRole("link", { name: "消息，2 条未读" })).toHaveAttribute("href", "/me/notifications")
  const card = page.getByTestId("forum-post").first()
  await expect(card).toBeVisible()
  const orbit = await page.getByRole("region", { name: "星球探索" }).boundingBox()
  expect(orbit!.height).toBeLessThan(200)
  const boards = await page.getByRole("region", { name: "社区星球" }).boundingBox()
  expect(boards!.height).toBeLessThanOrEqual(54)
  expect((await card.boundingBox())!.y - orbit!.height - boards!.height).toBeLessThanOrEqual(60)
  await expect(card.getByRole("heading")).toBeInViewport()
  await expect(page.getByText("全部动态")).toHaveCount(0)
  const compose = header.getByRole("button", { name: "发帖", exact: true })
  await compose.click()
  await page.getByLabel("标题", { exact: true }).fill(post.title)
  await page.getByText("收起编辑器", { exact: true }).click()
  await expect(page.getByLabel("标题", { exact: true })).toBeHidden()
  await compose.click()
  await expect(page.getByLabel("标题", { exact: true })).toHaveValue(post.title)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test("mobile notification preview stays on the feed, restores focus and opens a reply", async ({ page }) => {
  await fixture(page, true)
  await page.setViewportSize({ width: 320, height: 640 })
  const items = Array.from({ length: 4 }, (_, id) => ({
    id: String(id), kind: "reply", postId, title: "新回复 " + id, replyId: "reply-" + id, status: "visible", feedback: null,
    createdAt: post.createdAt, readAt: null,
  }))
  let reads = 0
  const marked: string[] = []
  await page.route("**/api/forum/notifications?count=1", r => r.fulfill({ json: { unreadCount: 4 } }))
  await page.route("**/api/forum/notifications", r => {
    if (r.request().method() === "PATCH") {
      marked.push(r.request().postDataJSON().id)
      return r.fulfill({ json: { ok: true } })
    }
    reads++
    return r.fulfill({ json: { items, unreadCount: 4, nextCursor: null } })
  })
  await page.goto("/")
  const bell = page.getByRole("link", { name: "消息，4 条未读" })
  await expect(bell).toBeVisible()
  expect(reads).toBe(0)
  await bell.click()
  const preview = page.getByRole("dialog", { name: "消息", exact: true })
  await expect(preview.getByRole("listitem")).toHaveCount(3)
  await expect(preview.getByRole("link", { name: "查看全部消息" })).toHaveAttribute("href", "/me/notifications")
  await expect(preview).toBeInViewport({ ratio: .99 })
  await preview.evaluate(async el => {
    await Promise.allSettled(el.getAnimations({ subtree: true }).map(animation => animation.finished))
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await expect(page.getByRole("navigation", { name: "快捷导航" })).toBeInViewport()
  await page.keyboard.press("Escape")
  await expect(preview).toBeHidden()
  await expect(bell).toBeFocused()
  expect(marked).toEqual([])
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bell.press("Enter")
  await expect(preview.getByText("新回复 1")).toBeVisible()
  expect(await preview.evaluate(panel => panel.getAnimations({ subtree: true }).length)).toBe(0)
  await preview.getByText("新回复 1").click()
  await expect(page).toHaveURL("/community/" + postId + "?replyId=reply-1")
  await expect(preview).toBeHidden()
  expect(marked).toEqual(["1"])
})

test("reply receipts keep an unconfirmed draft, and announce actual moderation results on retry", async ({ page }) => {
  await fixture(page, true)
  const writes: { requestId: string; content: string }[] = []
  const results = ["unverified", "rejected", "hidden", "visible"]
  await page.route(`**/api/forum/posts/${postId}/replies`, route => {
    const status = results[writes.length]
    writes.push(route.request().postDataJSON())
    return route.fulfill({ json: { reply: { id: "30000000-0000-4000-8000-000000000123", status } } })
  })
  await page.goto("/community/" + postId)
  const form = page.locator("form.flow-reply")
  const input = form.getByLabel("写回复")
  const send = form.getByRole("button", { name: "提交回复" })
  await input.fill("这条回复仍未确认")
  await send.click()
  await expect(form.getByRole("alert")).toHaveText("未能确认回复结果，请重试")
  await expect(input).toHaveValue("这条回复仍未确认")
  for (const [index, result] of ["回复未通过审核", "回复暂不公开", "回复已公开"].entries()) {
    if (index) await input.fill("另一个讨论内容 " + index)
    await send.click()
    await expect(form.getByRole("status")).toHaveText(result)
    await expect(input).toHaveValue("")
  }
  expect(writes).toHaveLength(4)
  expect(writes[0]).toEqual(writes[1])
  expect(new Set(writes.map(write => write.requestId)).size).toBe(3)
})

test("a late post receipt cannot navigate a different account away from its draft", async ({ page }) => {
  await fixture(page, true)
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  let writes = 0
  await page.route("**/api/forum/posts", async route => {
    writes++
    await wait
    return route.fulfill({ json: { post: { id: postId, status: "pending_review" } } })
  })
  await page.goto("/community?companyId=" + companyId)
  const open = page.getByRole("button", { name: "发帖", exact: true })
  const title = page.getByLabel("标题", { exact: true })
  await open.click()
  await title.fill(post.title)
  await page.getByLabel("正文", { exact: true }).fill(post.content)
  const started = page.waitForRequest(request => request.method() === "POST" && request.url().endsWith("/api/forum/posts"))
  await page.getByRole("button", { name: "提交帖子" }).click()
  await started
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: { id: "new-viewer", role: "user" } } }))
  const verified = page.waitForResponse(res => res.url().endsWith("/api/auth/me"))
  await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "sinan.web.session-change", newValue: "refresh" })))
  await verified
  await open.click()
  await expect(title).toHaveValue("")
  await title.fill("当前账号的草稿")
  const received = page.waitForResponse(response => response.request().method() === "POST" && response.url().endsWith("/api/forum/posts"))
  release()
  await received
  const content = page.getByLabel("正文", { exact: true })
  await content.fill("切换账号后继续写")
  await expect(content).toHaveValue("切换账号后继续写")
  await expect(title).toHaveValue("当前账号的草稿")
  await expect(page).toHaveURL(url => url.pathname === "/community" && url.searchParams.get("companyId") === companyId)
  expect(writes).toBe(1)
})

const follows = Array.from({ length: 12 }, (_, i) => ({
  id: "10000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
  name: i < 2 ? `初晴科技（${i ? "上海" : "深圳"}）有限公司` : i === 11 ? "西岸研发与服务有限公司" : `研发公司${i + 1}`,
  shortName: i < 2 ? "初晴" : i === 11 ? "小行星" : null,
}))
const membership = (companies = follows) => ({ companies, companyIds: companies.map(c => c.id) })

test("following shortcuts use membership, not posts, and search locally without changing feed filters", async ({ page }, info) => {
  await fixture(page, true)
  await page.setViewportSize({ width: 320, height: 518 })
  const requests: string[] = []
  page.on("request", r => {
    if (r.url().includes("/api/companies/search") || (r.url().includes("/api/") && r.method() !== "GET")) requests.push(r.method() + r.url())
  })
  await page.route("**/api/forum/follows**", route => {
    const req = route.request()
    requests.push(req.headers()["x-sinan-form-owner"] + " " + new URL(req.url()).search)
    return route.fulfill({ json: membership() })
  })
  await page.route("**/api/forum/posts?**", route => {
    requests.push(route.request().headers()["x-sinan-form-owner"] + " posts")
    return route.fulfill({ json: { posts: [], nextCursor: null } })
  })
  const path = "/community?feed=following&sort=useful&category=interview&q=team"
  await page.goto(path)
  const panel = page.getByRole("region", { name: "已关注公司" })
  await expect(panel.getByRole("heading")).toHaveText("已关注 12 家")
  await expect(page.getByRole("heading", { name: "没有符合筛选的帖子" })).toBeVisible()
  const links = panel.getByRole("link")
  await expect(links).toHaveCount(3)
  for (const link of await links.all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await page.screenshot({ path: info.outputPath("following-320.png") })
  const toggle = panel.getByRole("button", { name: "查看全部" })
  await toggle.press("Enter")
  await expect(links).toHaveCount(12)
  const search = panel.getByRole("searchbox", { name: "查找已关注公司" })
  await search.fill("初晴")
  await expect(links).toHaveCount(2)
  for (const company of follows.slice(0, 2)) await expect(links.getByText(company.name, { exact: true })).toBeVisible()
  await search.fill("暂未关注")
  await expect(panel.getByRole("status")).toHaveText("没有匹配的已关注公司")
  await panel.getByRole("button", { name: "清除公司搜索" }).click()
  await expect(search).toBeFocused()
  await search.fill("西岸")
  await expect(links.getByText(follows[11].name, { exact: true })).toBeVisible()
  await search.fill("小行星")
  await expect(links).toHaveAttribute("href", `/company/${follows[11].id}/community`)
  await expect(page).toHaveURL(path)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath("following-filtered-320.png") })
  await links.press("Escape")
  await expect(toggle).toBeFocused()
  await expect(links).toHaveCount(3)
  expect(requests.sort()).toEqual(["forum-fixture ?include=companies", "forum-fixture posts"])
})

test("a missing or malformed follow list is retryable independently of post errors", async ({ page }) => {
  await fixture(page, true)
  let attempts = 0
  let failPosts = false
  await page.route("**/api/forum/follows**", route => {
    attempts++
    if (attempts === 1) return route.fulfill({ status: 503, json: { error: "暂时无法读取" } })
    if (attempts === 2) return route.fulfill({ json: { companyIds: [companyId], companies: [follows[1]] } })
    if (attempts === 3) return route.fulfill({ json: { companyIds: [companyId] } })
    return route.fulfill({ json: membership(follows.slice(0, 2)) })
  })
  await page.route("**/api/forum/posts?**", route => failPosts
    ? route.fulfill({ status: 503, json: { error: "加载失败" } })
    : route.fulfill({ json: { posts: [post], nextCursor: null } }))
  await page.goto("/community?feed=following")
  const retry = page.getByRole("button", { name: "重试关注列表" })
  await expect(retry).toBeVisible()
  await expect(page.getByTestId("forum-post")).toBeVisible()
  await retry.click()
  await expect.poll(() => attempts).toBe(2)
  await expect(retry).toBeEnabled()
  await retry.click()
  await expect(page.getByText("已关注 1 家，暂时无法显示公司名称。")).toBeVisible()
  await expect(page.getByText("你还没有关注公司")).toHaveCount(0)
  await retry.click()
  const panel = page.getByRole("region", { name: "已关注公司" })
  await panel.getByRole("button", { name: "查看全名" }).click()
  for (const company of follows.slice(0, 2)) await expect(panel.getByRole("link").getByText(company.name, { exact: true })).toBeVisible()
  failPosts = true
  await page.reload()
  await expect(page.getByRole("button", { name: "重试论坛" })).toBeVisible()
  await expect(panel.getByRole("link")).toHaveCount(2)
  failPosts = false
  await page.getByRole("button", { name: "重试论坛" }).click()
  await expect(page.getByTestId("forum-post")).toBeVisible()
})

test("private feed or membership session errors hide both sides until account verification", async ({ page }) => {
  await fixture(page, true)
  let owner = "first"
  let release!: () => void
  const hold = new Promise<void>(resolve => { release = resolve })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: { id: owner, role: "user" } } }))
  await page.route("**/api/forum/follows**", route => {
    const viewer = route.request().headers()["x-sinan-form-owner"]
    if (viewer === "second") return route.fulfill({ status: 401, json: { error: "会话到期" } })
    return route.fulfill({ json: membership([follows[viewer === "first" ? 0 : 11]]) })
  })
  await page.route("**/api/forum/posts?**", async route => {
    if (route.request().headers()["x-sinan-form-owner"] === "first") {
      await hold
      return route.fulfill({ status: 409, json: { error: "账号已切换" } })
    }
    return route.fulfill({ json: { posts: [post], nextCursor: null } })
  })
  await page.goto("/community?feed=following")
  const panel = page.getByRole("region", { name: "已关注公司" })
  const verify = page.getByRole("button", { name: "重新核验账号" })
  try {
    await expect(panel.getByRole("link", { name: /初晴/ })).toBeVisible()
  } finally { release() }
  await expect(verify).toBeVisible()
  await expect(panel).toHaveCount(0)
  owner = "second"
  const secondRead = page.waitForResponse(r => r.url().includes("/api/forum/follows") && r.status() === 401)
  await verify.click()
  await secondRead
  await expect(verify).toBeVisible()
  await expect(panel).toHaveCount(0)
  await expect(page.getByTestId("forum-post")).toHaveCount(0)
  owner = "third"
  await verify.click()
  await expect(panel.getByRole("link", { name: /西岸/ })).toBeVisible()
  await expect(panel.getByRole("link", { name: /初晴/ })).toHaveCount(0)
  await expect(page.getByTestId("forum-post")).toBeVisible()
})

test("home autoload keeps posts unique, offers clearly separate prompts and refreshes only on request", async ({ page }) => {
  await fixture(page)
  await page.clock.install()
  const rows = Array.from({ length: 18 }, (_, n) => ({ ...post, id: "20000000-0000-4000-8000-" + String(n + 1).padStart(12, "0"), title: "浏览中的讨论 " + n }))
  let arrived = false
  let next = 0
  await page.route("**/api/forum/posts?**", r => {
    const params = new URL(r.request().url()).searchParams
    if (params.has("preview")) return r.fulfill({ json: { id: rows[17].id } })
    if (params.has("cursor")) {
      next++
      return r.fulfill({ json: { posts: rows.slice(7, 17), nextCursor: null } })
    }
    return r.fulfill({ json: { posts: arrived ? [rows[17]] : rows.slice(0, 8), nextCursor: "second" } })
  })
  await page.route("**/api/forum/explore*", r => r.fulfill({ json: { companies: [{ id: companyId, name: post.companyName, industry: "软件", city: "深圳" }], nextCursor: null } }))
  await page.goto("/community")
  await page.getByRole("button", { name: "更多帖子" }).scrollIntoViewIfNeeded()
  await expect(page.getByTestId("forum-post")).toHaveCount(17)
  await expect(page.getByTestId("discovery-topic")).toHaveCount(1)
  expect(next).toBe(1)
  arrived = true
  await page.clock.fastForward(46000)
  await expect(page.getByRole("button", { name: "有新讨论" })).toBeVisible()
  await expect(page.getByText(rows[17].title, { exact: true })).toHaveCount(0)
  await page.getByRole("button", { name: "有新讨论" }).click()
  await expect(page.getByRole("heading", { name: rows[17].title, exact: true })).toBeVisible()
})

test("mobile CBTI topic arrives as a company draft without publishing or leaking answers", async ({ page }) => {
  await fixture(page)
  await page.setViewportSize({ width: 375, height: 812 })
  const writes: string[] = []
  page.on("request", r=>{if(r.method()==="POST" && r.url().includes("/api/forum/")) writes.push(r.url())})
  await page.goto("/company/northstar-tech/community?compose=1&cbtiTopic=collaboration#forum-composer")
  const title = page.getByLabel("标题", {exact:true})
  await expect(title).toBeInViewport()
  await expect(title).toHaveValue("一句话能讲清楚的事，为什么还要开会？")
  await title.fill("周会能不能改成周报？")
  await expect(page.getByLabel("正文", {exact:true})).toHaveValue("")
  await expect(page.getByRole("button",{name:"登录并保留草稿"})).toBeVisible()
  await page.goto("/community?compose=1&cbtiTopic=pace")
  await expect(title).toHaveValue("下班前十分钟来了个新活，你会现在做还是明早做？")
  await page.goto("/community?compose=1&cbtiTopic=pace&cbtiTopic=unexpected")
  await expect(title).toHaveValue("")
  await page.goto("/company/northstar-tech/community?compose=1&cbtiTopic=pace&ask=growth")
  await expect(title).toHaveValue("")
  await expect(page.getByLabel("正文", { exact: true })).toHaveValue("")
  expect(writes).toEqual([])
})
