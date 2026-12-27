import { expect, test, type Page } from "@playwright/test"

const companyId = "northstar-tech"
const posts = Array.from({ length: 16 }, (_, n) => ({
  id: "20000000-0000-4000-8000-" + String(n + 1).padStart(12, "0"),
  companyId, companyName: "北辰智造科技", category: "experience", status: "visible",
  authorLabel: "匿名成员", createdAt: "2026-11-07T12:00:00Z",
  title: `【示例】第 ${n + 1} 篇团队讨论，转岗前应该了解哪些问题？`,
  content: "希望了解跨团队协作和成长路径，欢迎分享具体经历。",
  usefulCount: 13, replyCount: 1, isUseful: false, isMine: false,
}))
const target = posts[10]
const reply = {
  id: "30000000-0000-4000-8000-000000000001", isMine: false, status: "visible",
  authorLabel: "匿名成员", createdAt: target.createdAt, content: "第十一篇的回复",
  parent: { id: "30000000-0000-4000-8000-000000000002", excerpt: "同事建议", isPostAuthor: true },
}

async function openDiscussion(page: Page, embedded = false) {
  await page.setViewportSize(embedded ? { width: 320, height: 568 } : { width: 390, height: 844 })
  await page.addInitScript(light => localStorage.setItem("sinan:theme", light ? "light" : "dark"), embedded)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.route("**/api/auth/me", r => r.fulfill({ json: { user: null } }))
  await page.route("**/api/forum/posts?**", r => {
    const more = new URL(r.request().url()).searchParams.has("cursor")
    return r.fulfill({ json: { posts: more ? posts.slice(8) : posts.slice(0, 8), nextCursor: more ? null : "second" } })
  })
  await page.route(`**/api/forum/posts/${target.id}**`, r => {
    const quoted = new URL(r.request().url()).searchParams.get("replyId") === reply.parent.id
    const focusedReply = quoted ? { ...reply, id: reply.parent.id, content: "同事建议原文", parent: null } : null
    return r.fulfill({ json: { post: target, replies: [reply], myReplies: [], nextCursor: null, focusedReply } })
  })
  const feed = embedded ? `/company/${companyId}/community` : "/community"
  await page.goto(feed + "?sort=useful&category=experience")
  await page.getByRole("button", { name: "更多帖子" }).scrollIntoViewIfNeeded()
  const card = page.getByTestId("forum-post").filter({ hasText: target.title })
  const title = card.getByRole("link", { name: /第 11 篇团队讨论/ })
  await expect(card.locator(".forum-author")).toHaveCount(embedded ? 0 : 1)
  await card.getByRole("button", { name: "1 条回复" }).click()
  await expect(card.getByText(reply.content)).toBeVisible()
  await title.evaluate(link => window.scrollBy({ top: link.getBoundingClientRect().top - 108, behavior: "instant" }))
  const top = await title.evaluate(link => link.getBoundingClientRect().top)
  if (embedded) await card.getByRole("link", { name: /同事建议/ }).click()
  else await title.press("Enter")
  await expect(page.getByRole("heading", { level: 1, name: target.title })).toBeVisible()
  return { feed, card, title, top }
}

for (const embedded of [false, true]) {
  test(embedded ? "a quoted reply returns to the original company discussion" : "browser Back restores a paged discussion after keyboard navigation", async ({ page }) => {
    const { feed, card, title, top } = await openDiscussion(page, embedded)
    if (embedded) {
      await expect(page.locator("#reply-" + reply.parent.id)).toBeFocused()
      await page.getByRole("link", { name: /返回公司论坛/ }).click()
    } else await page.goBack()
    await expect(page).toHaveURL(url => url.pathname === feed && url.searchParams.get("sort") === "useful" && url.searchParams.get("category") === "experience")
    await expect(title).toBeFocused()
    await expect(card.getByText(reply.content)).toBeVisible()
    await expect(card.getByRole("button", { name: "收起回复" })).toHaveAttribute("aria-expanded", "true")
    await expect.poll(async () => Math.abs((await title.evaluate(link => link.getBoundingClientRect().top)) - top)).toBeLessThan(16)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

test("a slow second page does not override a new reading position", async ({ page }) => {
  const { card } = await openDiscussion(page)
  let release!: () => void
  const waiting = new Promise<void>(resolve => { release = resolve })
  await page.route("**/api/forum/posts?*cursor=second*", async route => {
    await waiting
    await route.fallback()
  })
  const pending = page.waitForRequest(request => new URL(request.url()).searchParams.get("cursor") === "second")
  await page.goBack()
  await pending
  const first = page.getByTestId("forum-post").first().getByRole("link", { name: /第 1 篇团队讨论/ })
  try {
    await first.focus()
    await first.press("ArrowUp")
  } finally { release() }
  await expect(card).toBeAttached()
  await expect(first).toBeFocused()
  await expect(first).toBeInViewport()
  await expect(card.getByRole("button", { name: "1 条回复" })).toHaveAttribute("aria-expanded", "false")
})

test("opening an unread notice never waits for marking it read and a failed attempt can be retried", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const post = { ...target, title: "跨团队如何协作？", content: "想听听大家的经验。", isMine: true }
  const notice = { id: "40000000-0000-4000-8000-000000000001", kind: "reply", postId: target.id,
    replyId: reply.id, title: post.title, createdAt: target.createdAt, status: "visible", feedback: null }
  let read = false, release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  const attempts: string[] = []
  await page.route("**/api/auth/me", r => r.fulfill({ json: { user: { id: "reader", role: "user" } } }))
  await page.route("**/api/forum/notifications**", async route => {
    if (route.request().method() === "PATCH") {
      attempts.push(route.request().postDataJSON().id)
      if (attempts.length === 1) {
        await pending
        return route.fulfill({ status: 503, json: { error: "offline" } })
      }
      read = true
      return route.fulfill({ json: { ok: true } })
    }
    return route.fulfill({ json: {
      items: [{ ...notice, readAt: read ? notice.createdAt : null }], unreadCount: read ? 0 : 1, nextCursor: null,
    } })
  })
  await page.route(`**/api/forum/posts/${target.id}**`, r => r.fulfill({
    json: { post, replies: [], myReplies: [], focusedReply: { ...reply, parent: null }, nextCursor: null },
  }))
  await page.goto("/me/notifications")
  const link = page.getByRole("link", { name: /有人回复了你/ })
  const focused = page.locator("#reply-" + reply.id)
  await expect(link).toHaveAccessibleName(/未读/)
  expect(attempts).toEqual([])
  try {
    await link.evaluate((node: HTMLAnchorElement) => { node.click(); node.click() })
    await expect(focused).toBeFocused()
    const text = await focused.getByText(reply.content).boundingBox()
    const tabs = await page.getByRole("navigation", { name: "快捷导航" }).boundingBox()
    expect(text!.y).toBeGreaterThanOrEqual(68)
    expect(text!.y + text!.height).toBeLessThanOrEqual(tabs!.y)
    expect(attempts).toEqual([notice.id])
  } finally { release() }
  await page.goBack()
  await expect(link).toHaveAccessibleName(/未读/)
  await page.getByRole("button", { name: "重试标为已读" }).click()
  await expect(link).not.toHaveAccessibleName(/未读/)
  await link.press("Enter")
  await expect(focused).toBeFocused()
  expect(attempts).toEqual([notice.id, notice.id])
})

for (const viaLink of [false, true]) {
  test(`second-page message is refetched and focused on ${viaLink ? "inbox link" : "browser Back"}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.route("**/api/auth/me", r => r.fulfill({ json: { user: { id: "reader", role: "user" } } }))
    let loads = 0
    const items = posts.map((row, i) => ({
      id: "notice-" + i, kind: "reply", postId: row.id, replyId: reply.id,
      title: "工作体验消息 " + (i + 1), readAt: row.createdAt, createdAt: row.createdAt, status: "visible", feedback: null,
    }))
    await page.route("**/api/forum/notifications**", route => {
      const more = new URL(route.request().url()).searchParams.has("cursor")
      if (more) loads++
      return route.fulfill({ json: {
        items: more ? items.slice(8) : items.slice(0, 8), nextCursor: more ? null : "more", unreadCount: 0,
      } })
    })
    await page.route(`**/api/forum/posts/${target.id}**`, r => r.fulfill({
      json: { post: target, replies: [reply], myReplies: [], focusedReply: reply, nextCursor: null },
    }))
    await page.goto("/me/notifications")
    await page.getByRole("button", { name: "更早的消息" }).click()
    const message = page.getByRole("link", { name: /工作体验消息 11/ })
    await message.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }))
    const y = await message.evaluate(el => el.getBoundingClientRect().top)
    await message.press("Enter")
    await expect(page.locator("#reply-" + reply.id)).toBeFocused()
    const back = page.getByRole("link", { name: /返回消息/ })
    await expect(back).toHaveAttribute("href", "/me/notifications")
    if (viaLink) await back.click()
    else await page.goBack()
    await expect(message).toBeFocused()
    await expect.poll(async () => Math.abs((await message.evaluate(el => el.getBoundingClientRect().top)) - y)).toBeLessThan(12)
    expect(loads).toBe(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

for (const browserBack of [false, true]) {
  test("a discussion preview returns to the company overview by " + (browserBack ? "browser Back" : "the thread link"), async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.route("**/api/auth/me", r => r.fulfill({ json: { user: null } }))
    let calls = 0
    await page.route("**/api/forum/posts?preview=company**", route => route.fulfill({ json: {
      posts: ++calls === 1 ? [{ id: target.id, title: "未知分类", category: "invalid" }] : [target],
    } }))
    await page.route(`**/api/forum/posts/${target.id}**`, r => r.fulfill({
      json: { post: target, replies: [], myReplies: [], nextCursor: null },
    }))
    await page.goto("/company/" + companyId)
    const block = page.getByRole("region", { name: "公司讨论" })
    await expect(block.getByText("讨论暂时无法加载。")).toBeVisible()
    await block.getByRole("button", { name: "重试" }).click()
    const link = block.getByRole("link", { name: /第 11 篇团队讨论/ })
    await expect(link).toHaveAttribute("href", `/community/${target.id}?forum=${companyId}&from=company`)
    await link.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }))
    const before = await link.evaluate(el => el.getBoundingClientRect().top)
    await link.press("Enter")
    await expect(page.getByRole("heading", { level: 1, name: target.title })).toBeVisible()
    const back = page.getByRole("link", { name: /返回公司概览/ })
    await expect(back).toHaveAttribute("href", "/company/" + companyId)
    if (browserBack) await page.goBack()
    else await back.click()
    await expect(link).toBeFocused()
    await expect.poll(async () => Math.abs((await link.evaluate(el => el.getBoundingClientRect().top)) - before)).toBeLessThan(16)
    await expect(block.getByRole("link", { name: "发起讨论" })).toHaveAttribute("href", `/company/${companyId}/community?compose=1#forum-composer`)
    expect(calls).toBeGreaterThan(2)
  })
}

test("messages reject invalid pages, support a single quick read and keep the reader on the inbox", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 518 })
  const notice = {
    id: "40000000-0000-4000-8000-000000000001", kind: "reply", postId: target.id, replyId: reply.id,
    title: "跨团队一起复盘吗？", createdAt: target.createdAt, status: "visible", feedback: null,
  }
  let invalid = true, read = false
  const owners: (string | undefined)[] = [], writes: unknown[] = []
  await page.route("**/api/auth/me", r => r.fulfill({ json: { user: { id: "reader", role: "user" } } }))
  await page.route("**/api/forum/notifications**", route => {
    const req = route.request()
    owners.push(req.headers()["x-sinan-form-owner"])
    if (req.method() === "PATCH") {
      writes.push(req.postDataJSON())
      if (writes.length === 1) return route.fulfill({ json: { ok: true, all: true } })
      read = true
      return route.fulfill({ json: { ok: true, id: notice.id } })
    }
    if (req.url().includes("count=1")) return route.fulfill({ json: { unreadCount: read ? 0 : 1 } })
    if (invalid) return route.fulfill({ json: { items: [], unreadCount: -1, nextCursor: null } })
    return route.fulfill({ json: {
      items: [{ ...notice, readAt: read ? notice.createdAt : null }], unreadCount: read ? 0 : 1, nextCursor: null,
    } })
  })
  await page.goto("/me/notifications")
  const retry = page.getByRole("button", { name: "消息加载失败，重试" })
  await expect(retry).toBeVisible()
  await expect(page.getByText("还没有新消息")).toHaveCount(0)
  invalid = false
  await retry.click()
  const quick = page.getByRole("button", { name: "标为已读，" + notice.title })
  const link = page.getByRole("link", { name: /有人回复了你/ })
  await expect(quick).toBeInViewport({ ratio: 0.99 })
  const bounds = await quick.boundingBox()
  expect(Math.min(bounds!.width, bounds!.height)).toBeGreaterThanOrEqual(44)
  await quick.press("Enter")
  await expect(page.getByText("未能标为已读", { exact: true })).toBeVisible()
  await expect(link).toHaveAccessibleName(/未读/)
  await expect(link).toBeFocused()
  await page.getByRole("button", { name: "重试标为已读" }).click()
  await expect(page.getByText("全部已读", { exact: true })).toBeVisible()
  await expect(link).not.toHaveAccessibleName(/未读/)
  await expect(quick).toHaveCount(0)
  await expect(page).toHaveURL(/\/me\/notifications$/)
  expect(writes).toEqual([{ id: notice.id }, { id: notice.id }])
  expect(new Set(owners)).toEqual(new Set(["reader"]))
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
