const { test, expect } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const id = "10000000-0000-4000-8000-000000000002"
const company = {
  id, name: "示例公司", shortName: "示例公司", city: "上海", industry: "软件", employeeStars: 4.6, ratingCount: 4,
  reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
  legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null, registeredName: null,
  englishName: null, aliases: null, size: null, financingStage: null, website: null, logoUrl: null,
  description: null, businessStatus: null, foundedDate: null,
}
const member = { id: "member", displayName: "测试成员", role: "user", trustLevel: 0 }
const empty = { posts: [], nextCursor: null }
const period = { label: "本月", leaders: [] }

test("profile haptics preference survives reload and supports a keyboard without vibrating on web", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.addInitScript(() => {
    navigator.vibrate = () => { throw new Error("unexpected browser vibration") }
  })
  const errors = await phone(page)
  await page.goto("/me")
  const toggle = page.getByRole("switch", { name: "触感反馈", exact: true })
  await expect(toggle).toBeChecked()
  await toggle.tap()
  await expect(toggle).not.toBeChecked()
  await expect.poll(() => page.evaluate(() => localStorage.getItem("sinan.app.haptics"))).toBe("false")
  await page.reload()
  await expect(toggle).toBeVisible()
  await expect(toggle).not.toBeChecked()
  await toggle.press("Space")
  await expect(toggle).toBeChecked()
  await expect.poll(() => page.evaluate(() => localStorage.getItem("sinan.app.haptics"))).toBe("true")
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  expect(errors).toEqual([])
})

// Serve the Expo export in memory and intercept every request, including writes.
// This suite never uses the configured deployment, credentials or a real mailbox.
async function phone(page, respond = () => undefined) {
  const errors = []
  page.on("pageerror", error => errors.push(error.message))
  let user = null
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT, POST, PATCH, DELETE",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-fingerprint, x-sinan-form-owner, idempotency-key",
  }
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname.startsWith("/api/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
      if (url.pathname === "/api/auth/login") {
        user = member
        return route.fulfill({ json: { user, token: "test-only" }, headers })
      }
      const custom = await respond(url, request)
      if (custom) return route.fulfill({ headers, ...custom })
      const get = {
        "/api/auth/me": { user },
        "/api/config/register": { inviteRequired: true, emailDeliveryAvailable: false },
        "/api/companies/search": { companies: [company], total: 1, cities: ["上海"], nextPage: null },
        "/api/companies/leaderboard": { year: period, month: period },
        ["/api/companies/" + id]: { company },
        "/api/forum/posts": empty,
        "/api/forum/explore": { companies: [], nextCursor: null },
        "/api/forum/follows": { companyIds: [] },
        "/api/forum/notifications": { unreadCount: 0, items: [], nextCursor: null },
      }
      if (request.method() === "GET" && Object.hasOwn(get, url.pathname)) return route.fulfill({ json: get[url.pathname], headers })
      errors.push(request.method() + " " + url.pathname)
      return route.abort()
    }
    if (url.origin !== "https://app.example.test") return route.abort()
    if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
    if (!url.pathname.startsWith("/_expo/") && !url.pathname.startsWith("/assets/")) return route.abort()
    return route.fulfill({ path: path.join(build, url.pathname) })
  })
  return errors
}

const button = (page, name) => page.getByRole("button", { name, exact: true })
const tab = (page, name) => page.getByRole("tab", { name, exact: true })
async function signIn(page) {
  await page.getByRole("textbox", { name: "邮箱", exact: true }).fill("member@example.test")
  await page.getByPlaceholder("至少 8 位字符").fill("only-for-local-tests")
  await button(page, "登录").click()
}

test("registration unavailable preserves the previous tab and appearance", async ({ page }) => {
  const errors = await phone(page)
  await page.goto("/")
  await tab(page, "我的").click()
  const appearance = page.getByLabel("深色模式", { exact: true })
  await expect(appearance).toBeChecked()
  await appearance.click({ force: true })
  await expect(appearance).not.toBeChecked()
  await page.reload()
  await expect(appearance).not.toBeChecked()
  await button(page, "注册").click()
  await expect(page.getByText(/暂时无法发送邮箱验证码/)).toBeVisible()
  await expect(button(page, "获取验证码")).toHaveCount(0)
  await button(page, "‹ 返回").click()
  await expect(page).toHaveURL(/\/me$/)
  await expect(tab(page, "我的")).toHaveAttribute("aria-selected", "true")
  expect(errors).toEqual([])
})

test("rating survives login cancellation, deliberate recovery, retry and community handoff", async ({ page }) => {
  const writes = []
  const errors = await phone(page, (url, request) => {
    if (!url.pathname.endsWith("/ratings")) return
    if (request.method() === "PUT") {
      writes.push(request.postDataJSON())
      if (writes.length === 1) return { status: 503, json: { error: "本次未保存" } }
    }
    return { json: { mine: writes.at(-1) ?? null, summary: { stars: 4.6, count: 4 } } }
  })
  await page.goto("/company/" + id + "/ratings")
  await button(page, "前员工").click()
  await button(page, "总体评分 3 星").click()
  await button(page, "薪酬值得 4 星").click()
  await button(page, "登录后打分").click()
  await button(page, "‹ 返回").click()
  await expect(page.getByText("已选 3 / 7")).toBeVisible()
  await button(page, "登录后打分").click()
  await signIn(page)
  await button(page, "恢复草稿").click()
  await expect(page.getByText("已选 3 / 7")).toBeVisible()
  await expect(button(page, "提交打分")).toBeDisabled()
  for (const label of ["成长空间", "直属领导", "加班真实度", "承诺兑现"]) await button(page, label + " 4 星").click()
  expect(writes).toHaveLength(0)
  await button(page, "提交打分").click()
  await expect(page.getByText("本次未保存")).toBeVisible()
  await button(page, "提交打分").click()
  await expect(page.getByText("你的打分已计入")).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(writes[0]).toEqual(writes[1])
  expect(writes[0]).toMatchObject({ stars: 3, role: "former_employee", dimensions: { growth: 4 } })
  await button(page, "去公司社区").click()
  await expect(page).toHaveURL(new RegExp("community\\?.*companyId=" + id))
  expect(errors).toEqual([])
})

test("the inbox distinguishes malformed data from empty results and confirms read receipts", async ({ page }) => {
  const writes = []
  const reply = {
    id: "notice", title: "第一条消息", postId: "post", replyId: "reply", feedback: null,
    status: "visible", kind: "reply", readAt: null, createdAt: "2026-01-01T00:00:00Z",
  }
  let reads = 0
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user: member } }
    if (!url.pathname.endsWith("/forum/notifications")) return
    if (request.method() === "PATCH") {
      writes.push(request.postDataJSON())
      return { json: writes.length > 1 ? { ok: true, ...writes.at(-1) } : { ok: true, id: "different" } }
    }
    if (url.searchParams.has("count")) return { json: { unreadCount: 2 } }
    if (++reads === 1) return { json: { items: [], unreadCount: -1, nextCursor: null } }
    if (url.searchParams.get("cursor") === "older") return {
      json: { items: [{ ...reply, id: "notice-2", title: "第二条消息", kind: "moderation", replyId: null, status: "rejected", feedback: "privacy" }], unreadCount: 2, nextCursor: null },
    }
    return { json: { items: [reply], unreadCount: 2, nextCursor: "older" } }
  })
  await page.goto("/me")
  await page.getByRole("link", { name: /消息与审核结果/ }).click()
  await button(page, "重新加载消息").click()
  await button(page, "更早的消息").click()
  await expect(page.getByText(/移除姓名/)).toBeVisible()
  await button(page, "标为已读，第一条消息").click()
  await button(page, "重试标为已读").click()
  await expect(page.getByRole("link", { name: /^已读，.*第一条消息/ })).toBeVisible()
  await button(page, "全部标为已读").click()
  await expect(page.getByText("全部已读", { exact: true })).toBeVisible()
  expect(writes).toEqual([{ id: "notice" }, { id: "notice" }, { all: true }])
  expect(errors).toEqual([])
})

for (const keyboard of [false, true])
test("a pending read receipt never blocks the exact reply and a failed receipt retries only on request" +
  (keyboard ? " (keyboard)" : ""), async ({ page }) => {
  const notice = {
    id: "notice", title: "跨团队如何协作？", postId: "original", replyId: "target", feedback: null,
    status: "visible", kind: "reply", readAt: null, createdAt: "2026-01-01T00:00:00Z",
  }
  const post = {
    id: notice.postId, companyId: id, companyName: company.name, category: "question", title: notice.title,
    content: "想听听大家的经验。", status: "visible", authorLabel: "匿名", isMine: true, createdAt: notice.createdAt,
    usefulCount: 0, replyCount: 1, isUseful: false,
  }
  const reply = { id: notice.replyId, content: "一起做跨团队复盘。", status: "visible", isMine: false, authorLabel: "匿名成员" }
  const writes = []
  let detailRequests = 0
  let release
  const held = new Promise(resolve => { release = resolve })
  const errors = await phone(page, async (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user: member } }
    if (url.pathname === "/api/forum/notifications") {
      if (request.method() === "PATCH") {
        writes.push(request.postDataJSON())
        if (writes.length === 1) {
          await held
          return { status: 503, json: { error: "稍后再试" } }
        }
        notice.readAt = "2026-01-02T00:00:00Z"
        return { json: { ok: true } }
      }
      return { json: { items: [notice], unreadCount: notice.readAt ? 0 : 1, nextCursor: null } }
    }
    if (request.method() === "GET" && url.pathname === "/api/forum/posts/original" && url.searchParams.get("replyId") === reply.id) {
      detailRequests++
      return { json: { post, replies: [], focusedReply: reply, myReplies: [], nextCursor: null } }
    }
  })
  await page.goto("/notifications")
  const unread = page.getByRole("link", { name: /^未读，.*跨团队如何协作/ })
  const target = page.getByText(reply.content, { exact: true })
  await expect(unread).toBeVisible()
  expect(writes).toEqual([])
  expect(detailRequests).toBe(0)
  try {
    if (keyboard) {
      // Prevent the browser's separate Ctrl+click tab from reaching any server.
      await page.context().route("**/*", route => route.abort())
      page.context().on("page", popup => { void popup.close().catch(() => {}) })
      await unread.click({ modifiers: ["Control"] })
      await unread.click({ button: "right" })
      await page.keyboard.press("Escape")
      await expect(page).toHaveURL(/\/notifications$/)
      await button(page, "全部标为已读").focus()
      await page.keyboard.press("Tab")
      await expect(unread).toBeFocused()
      expect(writes).toEqual([])
      await page.keyboard.press("Enter")
    } else await unread.click()
    await expect(target).toBeVisible()
    await expect(target).toHaveCount(1)
    expect(detailRequests).toBeGreaterThan(0)
    await expect.poll(() => writes).toEqual([{ id: notice.id }])
    // The first request must still be live. Waiting out its client-side
    // timeout before opening the post must not pass this test.
    const failed = page.waitForResponse(response => response.request().method() === "PATCH" && response.status() === 503,
      { timeout: 12_000 })
    release()
    await failed
  } finally { release() }
  await button(page, "返回").click()
  await expect(unread).toBeVisible()
  await expect(button(page, "重试标为已读")).toBeVisible()
  expect(writes).toEqual([{ id: notice.id }])
  await button(page, "重试标为已读").click()
  const read = page.getByRole("link", { name: /^已读，.*跨团队如何协作/ })
  await expect(read).toBeVisible()
  await expect(page).toHaveURL(/\/notifications$/)
  if (keyboard) await read.press("Enter")
  else await read.click()
  await expect(target).toBeVisible()
  expect(writes).toEqual([{ id: notice.id }, { id: notice.id }])
  expect(errors).toEqual([])
})

test("a second-page alert opens the exact reply once, then checks identity on return", async ({ page }) => {
  let owner = "first"
  const reads = []
  const notices = ["first", "target"].map((key, i) => ({
    id: key, title: i ? "第二页的通知" : "第一页的通知", postId: "original", replyId: "reply-" + key,
    kind: "reply", status: "visible", feedback: null, readAt: null, createdAt: "2026-01-01T00:00:00Z",
  }))
  const post = {
    id: "original", companyId: id, companyName: company.name, category: "question", title: "我的帖子",
    content: "原帖内容", status: "visible", authorLabel: "匿名", isMine: true, createdAt: notices[0].createdAt,
    usefulCount: 0, replyCount: 1, isUseful: false,
  }
  const reply = { id: "reply-target", content: "需要定位的回复", status: "visible", isMine: false, authorLabel: "匿名成员" }
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user: { ...member, id: owner } } }
    if (url.pathname.endsWith("/forum/notifications")) {
      if (request.method() === "PATCH") {
        const target = request.postDataJSON().id
        reads.push(target)
        notices.find(item => item.id === target).readAt = "2026-01-02T00:00:00Z"
        return { json: { ok: true } }
      }
      if (owner !== "first") return { json: { unreadCount: 0, items: [], nextCursor: null } }
      const later = url.searchParams.has("cursor")
      return { json: { items: [notices[later ? 1 : 0]], unreadCount: 2 - reads.length, nextCursor: later ? null : "page2" } }
    }
    if (url.pathname.endsWith("/forum/posts/original") && url.searchParams.get("replyId") === reply.id) {
      return { json: { post, replies: [reply], focusedReply: reply, myReplies: [], nextCursor: null } }
    }
  })
  await page.goto("/notifications")
  await button(page, "更早的消息").click()
  await page.getByRole("link", { name: /第二页的通知/ }).click()
  await expect(page.getByText(reply.content, { exact: true })).toHaveCount(1)
  await button(page, "返回").click()
  await expect(page.getByRole("link", { name: /^已读，.*第二页的通知/ })).toBeVisible()
  expect(reads).toEqual(["target"])
  await page.getByRole("link", { name: /第二页的通知/ }).click()
  await expect(page.getByText(reply.content, { exact: true })).toBeVisible()
  owner = "another"
  await button(page, "返回").click()
  await expect(page.getByText(/还没有.*消息/)).toBeVisible()
  await expect(page.getByText("第二页的通知")).toHaveCount(0)
  expect(reads).toEqual(["target"])
  expect(errors).toEqual([])
})

test("recovery reports an unavailable mailbox and returns to the original sign-in intent", async ({ page }) => {
  const requests = []
  const errors = await phone(page, (url, request) => {
    if (url.pathname.endsWith("/auth/forgot-password")) {
      requests.push(request.postDataJSON())
      return requests.length === 1 ? { status: 503, json: { error: "邮件找回暂不可用，请稍后再试" } }
        : { status: 202, json: { message: "如有对应账号，请查收重置链接" } }
    }
  })
  await page.goto("/login?next=%2Fnotifications")
  await page.getByRole("textbox", { name: "邮箱", exact: true }).fill("Member@example.test")
  await button(page, "忘记密码？").click()
  await button(page, "发送重置链接").click()
  await expect(page.getByText("邮件找回暂不可用，请稍后再试")).toBeVisible()
  await button(page, "发送重置链接").click()
  await expect(page.getByText("如有对应账号，请查收重置链接")).toBeVisible()
  expect(requests).toEqual([{ email: "member@example.test" }, { email: "member@example.test" }])
  await button(page, "返回登录").click()
  await expect(page.getByText("登录后查看回复和审核结果")).toBeVisible()
  await signIn(page)
  await expect(page).toHaveURL(/\/notifications$/)
  expect(errors).toEqual([])
})

test("compact company scores stay beside names and MBTI stays off both rankings and comparisons", async ({ page }) => {
  const cbti = {
    axes: { pace: "S", management: "P", growth: "G", collaboration: "C" }, code: "SPGC",
    generatedBy: "derived", updatedAt: "2026-01-01", confidence: 0.8, title: "团队风格", summary: "协作",
  }
  const entry = { ...company, cbti }
  const zero = { ...company, id: "zero", name: "零分公司", shortName: "零分公司", employeeStars: 0 }
  const empty = { ...company, id: "unrated", name: "尚未打分", shortName: "尚未打分", employeeStars: null, ratingCount: 0 }
  const leaders = [{ ...entry, score: 4.6, reviewCount: 4 }, { ...zero, score: 0, reviewCount: 4 }]
  const errors = await phone(page, url => {
    if (url.pathname === "/api/companies/leaderboard") {
      return { json: { year: { label: "年度", leaders }, month: { label: "本月", leaders } } }
    }
    if (url.pathname === "/api/companies/search") {
      return { json: { companies: [entry, zero, empty], total: 3, cities: ["上海"], nextPage: null } }
    }
  })
  await page.goto("/search")
  const board = page.getByTestId("company-ranking")
  const first = board.getByRole("link", { name: /^第 1 名/ })
  await expect(first).toBeVisible()
  const card = page.getByTestId("company-card-" + id)
  await expect(card).toContainText("MBTI SPGC")
  await expect(page.getByTestId("company-card-zero")).toContainText("0.0")
  await expect(page.getByTestId("company-card-unrated")).toContainText("暂无评分")
  await expect(board.getByRole("link", { name: /^第 2 名/ })).toContainText("0.0")
  for (const item of [first, card]) {
    const name = await item.getByText(company.name, { exact: true }).boundingBox()
    const star = await item.locator('[aria-label="4.6 分，满分 5 分"] svg').boundingBox()
    expect(star.width).toBeLessThanOrEqual(16)
    expect(star.x - name.x - name.width).toBeGreaterThanOrEqual(0)
    expect(star.x - name.x - name.width).toBeLessThanOrEqual(10)
    expect(Math.abs(star.y + star.height / 2 - name.y - name.height / 2)).toBeLessThan(3)
  }
  for (const period of ["年度", "本月"]) {
    await button(board, period).click()
    await expect(first).toContainText("4.6")
    await expect(board).not.toContainText(/MBTI|SPGC/)
    await button(board, period === "年度" ? "对照本月" : "对照年度").click()
    await expect(first).toContainText("4.6 分 · 4 份")
    await expect(board).not.toContainText(/MBTI|SPGC/)
    expect(await board.ariaSnapshot()).not.toMatch(/MBTI|SPGC/)
    await button(board, "结束对照").click()
  }
  expect(errors).toEqual([])
})

test("company lookup restores the expanded monthly leaderboard and avoids a second request", async ({ page }) => {
  let boards = 0
  const leaders = Array.from({ length: 20 }, (_, index) => ({
    ...company, id: "sample-" + index, name: "样本" + (index + 1), score: 4, reviewCount: 3,
  }))
  const errors = await phone(page, url => {
    if (url.pathname === "/api/companies/leaderboard") {
      boards++
      return { json: { year: { label: "年度", leaders: leaders.slice(0, 8) }, month: { label: "本月", leaders } } }
    }
    if (url.pathname === "/api/companies/search" && url.searchParams.get("q")) {
      return { json: { companies: [], cities: ["上海"], total: 0, nextPage: null } }
    }
  })
  await page.goto("/search")
  await button(page, "本月").click()
  await expect(page.getByRole("link", { name: /^第 [0-9]+ 名/ })).toHaveCount(5)
  await page.getByText("查看前 20 名", { exact: true }).click()
  await expect(page.getByRole("link", { name: /^第 [0-9]+ 名/ })).toHaveCount(20)
  const field = page.getByRole("textbox", { name: "搜索公司" })
  await field.fill("不存在的样本")
  await expect(page.getByText("没有匹配的公司")).toBeVisible()
  await button(page, "清空搜索").click()
  await expect(field).toHaveValue("")
  await expect(button(page, "本月")).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByRole("link", { name: /^第 [0-9]+ 名/ })).toHaveCount(20)
  expect(boards).toBe(1)
  expect(errors).toEqual([])
})

const directoryCompanies = Array.from({ length: 36 }, (_, index) => {
  const name = "样本公司" + (index + 1)
  return { ...company, id: "sample-" + (index + 1), name, shortName: name }
})

function directoryHistory(url, request) {
  if (request.method() !== "GET") return
  if (url.pathname === "/api/companies/search") {
    const second = url.searchParams.get("page") === "2"
    return { json: {
      companies: second ? directoryCompanies.slice(24) : directoryCompanies.slice(0, 24),
      cities: ["上海"], total: directoryCompanies.length, nextPage: second ? null : 2,
    } }
  }
  if (url.pathname === "/api/companies/leaderboard") {
    const leaders = directoryCompanies.slice(0, 20).map(item => ({ ...item, score: 4.6, reviewCount: 4 }))
    return { json: { year: period, month: { label: "本月", leaders } } }
  }
  const item = directoryCompanies.find(row => url.pathname === "/api/companies/" + row.id)
  if (item) return { json: { company: item } }
  if (url.pathname.endsWith("/ratings")) return { json: { mine: null, summary: { stars: 4.6, count: 4 } } }
  if (url.pathname.endsWith("/reviews")) return { json: { reviews: [] } }
}

async function openScrolledItem(item, previous) {
  if (previous) {
    await previous.focus()
    await item.page().keyboard.press("Tab")
    await expect(item).toBeFocused()
  }
  await item.scrollIntoViewIfNeeded()
  await expect(item).toBeInViewport({ ratio: 0.9 })
  const { y } = await item.boundingBox()
  if (previous) await item.page().keyboard.press("Enter")
  else await item.click()
  return y
}

async function expectRestoredPosition(item, y) {
  // Never scroll after back. An off-screen card is still "visible" to Playwright.
  await expect(item).toBeInViewport({ ratio: 0.9 })
  await expect.poll(async () => Math.abs((await item.boundingBox())?.y - y)).toBeLessThan(20)
}

test("browser back restores the ninth company on the second filtered page after opening ratings", async ({ page }) => {
  const errors = await phone(page, directoryHistory)
  await page.goto("/search")
  const field = page.getByRole("textbox", { name: "搜索公司" })
  await field.fill("样本")
  await button(page, "地区，全部地区").click()
  await button(page, "上海").click()
  await button(page, "排序，综合推荐").click()
  await button(page, "评分最高").click()
  await button(page, "下一页").click()
  await expect(page.getByText("第 2 页", { exact: true })).toBeVisible()
  const rate = button(page, "给样本公司33打分")
  const y = await openScrolledItem(rate)
  await expect(page).toHaveURL(/\/company\/sample-33\/ratings$/)
  await expect(button(page, "登录后打分")).toBeVisible()
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(page).toHaveURL(/\/search(?:\?|$)/)
  await expect(page.getByText("第 2 页", { exact: true })).toBeVisible()
  await expect(field).toHaveValue("样本")
  await expect(button(page, "地区，上海")).toBeVisible()
  await expect(button(page, "排序，评分最高")).toBeVisible()
  await expectRestoredPosition(rate, y)
  expect(errors).toEqual([])
})

for (const keyboard of [false, true])
test("browser back restores the ninth company in the expanded monthly leaderboard" +
  (keyboard ? " (keyboard)" : ""), async ({ page }) => {
  const errors = await phone(page, directoryHistory)
  await page.goto("/search")
  await button(page, "本月").click()
  await button(page, "查看前 20 名").click()
  const ninth = page.getByRole("link", { name: /^第 9 名，样本公司9，/ })
  const eighth = page.getByRole("link", { name: /^第 8 名，样本公司8，/ })
  const compareEighth = button(page, "样本公司8年度与月度评分对照")
  if (keyboard) {
    await eighth.focus()
    await page.keyboard.press("Tab")
    await expect(compareEighth).toBeFocused()
  }
  const y = await openScrolledItem(ninth, keyboard ? compareEighth : undefined)
  await expect(page).toHaveURL(/\/company\/sample-9$/)
  await expect(button(page, "公司社区")).toBeVisible()
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(page).toHaveURL(/\/search(?:\?|$)/)
  await expect(button(page, "本月")).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByRole("link", { name: /^第 [0-9]+ 名/ })).toHaveCount(20)
  await expectRestoredPosition(ninth, y)
  expect(errors).toEqual([])
})

for (const intent of ["detail", "rate", "post"]) test("company card keyboard navigation restores the picker and page two: " + intent, async ({ page }) => {
  const errors = await phone(page, directoryHistory)
  const path = intent === "detail" ? "/search" : "/search?intent=" + intent
  await page.goto(path)
  await button(page, "下一页").click()
  await expect(page.getByText("第 2 页", { exact: true })).toBeVisible()
  const card = page.getByRole("link", { name: /样本公司33/ })
  const previous = button(page, intent === "post" ? "样本公司32发帖" : "给样本公司32打分")
  const y = await openScrolledItem(card, previous)
  if (intent === "post") {
    await expect(button(page, "登录后发帖")).toBeEnabled()
    const url = new URL(page.url())
    expect(url.pathname).toBe("/community")
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ companyId: "sample-33", name: "样本公司33", compose: "1" })
  } else {
    await expect(page).toHaveURL("/company/sample-33" + (intent === "rate" ? "/ratings" : ""))
    await expect(button(page, intent === "rate" ? "登录后打分" : "公司社区")).toBeVisible()
  }
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(page).toHaveURL(path)
  await expect(page.getByText("第 2 页", { exact: true })).toBeVisible()
  await expectRestoredPosition(card, y)
  expect(errors).toEqual([])
})

async function startReview(page) {
  await page.goto("/submit?companyId=" + id)
  await expect(button(page, "下一步")).toBeDisabled()
  await button(page, "实习生").click()
  await button(page, "下一步").click()
  await expect(button(page, "下一步")).toBeDisabled()
  await button(page, "方向分 0 分").click()
  await button(page, "成长空间").click()
  await button(page, "成长空间 8 分").click()
  await button(page, "下一步").click()
  await page.getByLabel("一句话短评", { exact: true }).fill("新人有专人带教")
  await page.getByLabel("真实体验", { exact: true }).fill("刚入职时有师兄每周定期帮我整理工作计划，项目结束后也会一起复盘。")
  await button(page, "下一步").click()
  await expect(button(page, "提交评价")).toBeDisabled()
  for (let index = 0; index < 6; index++) {
    await expect(button(page, "提交评价")).toBeDisabled()
    await page.getByTestId("submit-safety-" + index).click()
  }
  await expect(button(page, "提交评价")).toBeEnabled()
}

test("long reviews publish only deliberate scores and keep the form after a rate limit", async ({ page }) => {
  const writes = []
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user: member } }
    if (url.pathname === "/api/reviews" && request.method() === "POST") {
      const payload = request.postDataJSON()
      writes.push(payload)
      if (writes.length === 1) return { status: 429, json: { error: "Daily review submission limit reached" } }
      const review = {
        ...payload, id: "review", directionScore: String(payload.directionScore), authorLabel: "匿名实习生", status: "pending_review",
        usefulCount: 0, discussionCount: 0, tags: [], publicAuthor: {
          label: "匿名实习生", role: "intern", verificationLevel: "none", verifiedForCompany: false,
        }, createdAt: "2026-01-01T00:00:00Z",
      }
      return { status: 201, json: { message: "评价已提交，等待审核", review } }
    }
  })
  await startReview(page)
  await button(page, "提交评价").click()
  await expect(page.getByText(/提交过于频繁/)).toBeVisible()
  await expect(page.getByText("新人有专人带教", { exact: true })).toBeVisible()
  await button(page, "提交评价").click()
  await expect(page.getByText("评价已提交，等待审核")).toBeVisible()
  await expect(page.getByText(/方向值|立即验证|在场徽章/)).toHaveCount(0)
  expect(writes).toHaveLength(2)
  expect(writes[1]).toEqual(writes[0])
  expect(writes[1]).toMatchObject({ companyId: id, directionScore: 0, recommendToJoin: false, authorRole: "intern" })
  expect(writes[1].ratingDimensions).toEqual({ growth: 4 })
  expect(writes[1].questionnaire).toEqual({ tags: [], salaryRange: null, growthScore: 8 })
  expect(errors).toEqual([])
})

test("long review rechecks its owner on return and never sends a draft under another account", async ({ page }) => {
  let user = member
  const errors = await phone(page, url => {
    if (url.pathname === "/api/auth/me") return { json: { user } }
  })
  await page.goto("/submit")
  const select = page.getByTestId("submit-company-option-" + id)
  await select.click()
  await page.getByLabel("岗位", { exact: true }).fill("仅原账号可见的岗位草稿")
  await tab(page, "我的").click()
  await button(page, "暂存并离开").click()
  const entry = page.getByRole("link", { name: "继续写匿名评价" })
  await entry.focus()
  await page.keyboard.press("Enter")
  await button(page, "恢复草稿").click()
  await expect(page.getByLabel("岗位", { exact: true })).toHaveValue("仅原账号可见的岗位草稿")
  await tab(page, "我的").click()
  await button(page, "暂存并离开").click()
  await expect(entry).toBeVisible()
  user = { ...member, id: "another-account", displayName: "另一位用户" }
  await entry.click()
  await select.click()
  await expect(page.getByLabel("岗位", { exact: true })).toHaveValue("")
  await startReview(page)
  user = member
  await button(page, "提交评价").click()
  await expect(button(page, "下一步")).toBeDisabled()
  await expect(page.getByText("新人有专人带教")).toHaveCount(0)
  expect(errors).toEqual([])
})

test("the home feed continues on scroll, handles a failed page and keeps prompts separate", async ({ page }) => {
  const posts = Array.from({ length: 16 }, (_, index) => ({
    id: "entry-" + index, companyId: id, companyName: company.name, category: "question",
    title: "社区讨论 " + index, content: "说说你心中理想的工作日是什么样子。", createdAt: company.createdAt,
    status: "visible", authorLabel: "匿名成员", isMine: false, usefulCount: 0, isUseful: false, replyCount: 0,
  }))
  let pages = 0
  const errors = await phone(page, url => {
    if (url.pathname === "/api/forum/posts") {
      if (!url.searchParams.has("cursor")) return { json: { posts: posts.slice(0, 8), nextCursor: "next" } }
      if (++pages === 1) return { status: 503, json: { error: "请重试" } }
      return { json: { posts: posts.slice(7), nextCursor: null } }
    }
    if (url.pathname === "/api/forum/explore") return { json: { companies: [company], nextCursor: null } }
  })
  await page.goto("/")
  await button(page, "更多讨论").scrollIntoViewIfNeeded()
  await button(page, "加载失败，重试").click()
  await expect(page.getByText("社区讨论 7", { exact: true })).toHaveCount(1)
  await expect(page.getByText("社区讨论 15", { exact: true })).toHaveCount(1)
  await expect(page.getByTestId("discovery-topic")).toHaveCount(1)
  expect(pages).toBe(2)
  await button(page, "聊这个话题").click()
  await expect(page).toHaveURL(/topic=0/)
  await button(page, "登录后发帖").click()
  await signIn(page)
  await expect(page.getByLabel("帖子标题", { exact: true })).toHaveValue("入职第一周，最希望有人提前告诉你什么？")
  expect(errors).toEqual([])
})

test("browser back restores the expanded second-page community post and its private reply draft", async ({ page }) => {
  const posts = Array.from({ length: 16 }, (_, index) => ({
    id: "post-" + index, companyId: "company-" + index, companyName: "示例企业" + index,
    category: "question", title: "第 " + index + " 篇职场讨论", content: "想知道这个团队的工作方式，欢迎补充。",
    status: "visible", authorLabel: "匿名成员", isMine: false, createdAt: "2026-01-01T00:00:00Z",
    usefulCount: 16 - index, replyCount: 1, isUseful: false,
  }))
  const errors = await phone(page, url => {
    if (url.pathname === "/api/auth/me") return { json: { user: member } }
    if (url.pathname === "/api/forum/posts" && url.searchParams.get("sort") === "useful") {
      const second = url.searchParams.has("cursor")
      return { json: { posts: second ? posts.slice(8) : posts.slice(0, 8), nextCursor: second ? null : "next" } }
    }
    if (url.pathname === "/api/forum/posts/post-10") return { json: {
      post: posts[10], myReplies: [], nextCursor: null,
      replies: [{ id: "reply", content: "团队会一起复盘。", authorLabel: "匿名", status: "visible", isMine: false, isPostAuthor: false }],
    } }
  })
  await page.goto("/")
  await tab(page, "最多赞同").click()
  await button(page, "更多讨论").scrollIntoViewIfNeeded()
  await page.getByText(posts[10].title, { exact: true }).click()
  await expect(page.getByText("团队会一起复盘。")).toBeVisible()
  const draft = page.getByLabel("回复内容", { exact: true })
  await draft.fill("这条回复还未发送")
  const companyLink = page.getByRole("link", { name: /^示例企业10\s*›/ })
  const y = await openScrolledItem(companyLink)
  await expect(page.getByText("公司社区", { exact: true })).toBeVisible()
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(tab(page, "最多赞同")).toHaveAttribute("aria-selected", "true")
  await expect(page.getByText("团队会一起复盘。")).toBeInViewport()
  await expect(draft).toHaveValue("这条回复还未发送")
  await expectRestoredPosition(companyLink, y)
  expect(errors).toEqual([])
})

test("a ratings account change clears the first page before showing the new owner", async ({ page }) => {
  let user = member
  const owners = []
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user } }
    if (url.pathname !== "/api/me/ratings") return
    owners.push(request.headers()["x-sinan-form-owner"])
    if (url.searchParams.get("cursor")) {
      user = { ...member, id: "replacement", displayName: "新登录成员" }
      return { status: 409, json: { error: "请核对账号" } }
    }
    return { json: {
      ratings: [{ companyId: id, companyName: "仅原成员可见", stars: 5, updatedAt: "2026-01-01T00:00:00Z" }],
      nextCursor: "next",
    } }
  })
  await page.goto("/me")
  await button(page, "我的打分").click()
  await expect(page.getByText("仅原成员可见")).toBeVisible()
  await button(page, "更多打分").click()
  await expect(page.getByText("新登录成员")).toBeVisible()
  await expect(page.getByText("仅原成员可见")).toHaveCount(0)
  await expect(button(page, "我的打分")).toHaveAttribute("aria-expanded", "false")
  expect(owners).toEqual([member.id, member.id])
  expect(errors).toEqual([])
})

for (const back of ["app", "browser"]) {
  test("my ratings refetches open pages on " + back + " back and discards them when accounts change", async ({ page }) => {
    let owner = member
    let stars = 3
    const cursors = []
    const owners = []
    const errors = await phone(page, (url, request) => {
      if (url.pathname === "/api/auth/me") return { json: { user: owner } }
      if (url.pathname === "/api/me/ratings") {
        const cursor = url.searchParams.get("cursor")
        cursors.push(cursor)
        owners.push(request.headers()["x-sinan-form-owner"])
        const updatedAt = "2026-01-02T00:00:00Z"
        const ratings = cursor ? [{ companyId: id, companyName: company.name, stars, updatedAt }]
          : Array.from({ length: 12 }, (_, i) => ({ companyId: "first-" + i, companyName: "首批公司" + i, stars: 5, updatedAt }))
        return { json: { ratings, nextCursor: cursor ? null : "next" } }
      }
      if (url.pathname.endsWith("/ratings")) return { json: { mine: null, summary: { stars: 4.6, count: 4 } } }
    })
    async function returnToList() {
      if (back === "browser") await page.goBack({ waitUntil: "domcontentloaded" })
      else await button(page, "返回").click()
      await expect(page).toHaveURL(/\/me$/)
    }
    await page.goto("/me")
    const list = button(page, "我的打分")
    const later = page.getByRole("link", { name: /示例公司/ })
    await list.click()
    await button(page, "更多打分").click()
    await expect(later).toContainText("3 星")
    await expect(later).toHaveAttribute("href", "/company/" + id + "/ratings")
    const previous = page.getByRole("link", { name: /首批公司11/ })
    const y = await openScrolledItem(later, back === "browser" ? previous : undefined)
    await button(page, "总体评分 3 星").waitFor()
    stars = 4
    await returnToList()
    await expect(list).toHaveAttribute("aria-expanded", "true")
    await expect(later).toContainText("4 星")
    await expectRestoredPosition(later, y)
    await later.click()
    await button(page, "总体评分 3 星").waitFor()
    owner = { ...member, id: "other", displayName: "另一位成员" }
    await returnToList()
    await expect(page.getByText(owner.displayName)).toBeVisible()
    await expect(list).toHaveAttribute("aria-expanded", "false")
    await expect(page.getByRole("link", { name: /首批公司/ })).toHaveCount(0)
    await expect(later).toHaveCount(0)
    expect(owners).toEqual(Array(4).fill(member.id))
    expect(cursors).toEqual([null, "next", null, "next"])
    expect(errors).toEqual([])
  })
}

test("browser back restores guest rating choices only for a guest on the original entry", async ({ page }) => {
  let user = null
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user } }
    if (url.pathname.endsWith("/ratings") && request.method() === "GET") {
      return { json: { mine: null, summary: { stars: 4.6, count: 4 } } }
    }
  })
  await page.goto("/company/" + id + "/ratings")
  await button(page, "前员工").click()
  await button(page, "总体评分 3 星").click()
  await button(page, "成长空间 4 星").click()
  await button(page, "登录后打分").click()
  await expect(page).toHaveURL(/\/login\?/)
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(page.getByText("已选 3 / 7")).toBeVisible()
  await expect(button(page, "总体评分 3 星")).toHaveAttribute("aria-pressed", "true")
  await expect(button(page, "成长空间 4 星")).toHaveAttribute("aria-pressed", "true")
  await button(page, "登录后打分").click()
  await expect(page).toHaveURL(/\/login\?/)
  user = member
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(page.getByText("已选 0 / 7")).toBeVisible()
  await expect(button(page, "恢复草稿")).toHaveCount(0)
  expect(errors).toEqual([])
})

test("long review draft survives a short session expiry only after the same member signs back in", async ({ page }) => {
  let expired = false
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me" && !request.headers().authorization) return { json: { user: expired ? null : member } }
  })
  await startReview(page)
  expired = true
  await button(page, "提交评价").click()
  await expect(page.getByText("登录后继续写匿名评价")).toBeVisible()
  const location = new URL(page.url())
  expect(location.searchParams.get("next")).toBe("/submit?companyId=" + id)
  expect(await page.evaluate(() => JSON.stringify([history.state, localStorage, sessionStorage]))).not.toContain("新人有专人带教")
  await signIn(page)
  await expect(page.getByText("新人有专人带教")).toBeVisible()
  await expect(button(page, "提交评价")).toBeEnabled()
  expect(errors).toEqual([])
})

test("changing review company asks before clearing, distinguishes empty search and network errors", async ({ page }) => {
  let failed = false
  const errors = await phone(page, url => {
    if (url.pathname === "/api/auth/me") return { json: { user: member } }
    if (url.pathname !== "/api/companies/search") return
    if (url.searchParams.get("q") === "没有匹配") return { json: { companies: [], cities: [], total: 0, nextPage: null } }
    if (!failed) { failed = true; return { status: 503, json: { error: "unavailable" } } }
  })
  await page.goto("/submit?companyId=" + id)
  const job = page.getByLabel("岗位", { exact: true })
  await job.fill("旧岗位")
  await button(page, "更换公司").click()
  await button(page, "保留评价").click()
  await expect(job).toHaveValue("旧岗位")
  await button(page, "更换公司").click()
  await button(page, "确认更换").click()
  await expect(page.getByText(/无法加载公司/)).toBeVisible()
  await button(page, "重新加载").click()
  await expect(page.getByTestId("submit-company-option-" + id)).toBeVisible()
  await expect(page.getByText(/没有匹配的公司/)).toHaveCount(0)
  const query = page.getByLabel("搜索公司", { exact: true })
  await query.fill("没有匹配")
  await expect(page.getByText(/没有匹配的公司/)).toBeVisible()
  await expect(button(page, "提交公司信息")).toHaveCount(0)
  await query.fill("示例")
  await page.getByTestId("submit-company-option-" + id).click()
  await expect(job).toHaveValue("")
  expect(errors).toEqual([])
})

for (const action of ["提交打分", "发布讨论", "提交回复"]) {
  test("changing accounts before " + action + " prevents sending the old draft", async ({ page }) => {
    let user = member
    const writes = []
    const post = {
      id: "local-post", companyId: id, companyName: company.name, category: "question",
      title: "新人的团队体验", content: "团队会为新人安排导师吗？", status: "visible", authorLabel: "匿名成员",
      isMine: false, createdAt: "2026-01-01T00:00:00Z", usefulCount: 1, replyCount: 0, isUseful: false,
    }
    const errors = await phone(page, (url, request) => {
      if (request.method() !== "GET") {
        writes.push(url.pathname)
        return { status: 409, json: { error: "unexpected write" } }
      }
      if (url.pathname === "/api/auth/me") return { json: { user } }
      if (url.pathname.endsWith("/ratings")) return { json: { mine: null, summary: { stars: 4, count: 3 } } }
      if (url.pathname === "/api/forum/posts") return { json: { posts: [post], nextCursor: null } }
      if (url.pathname === "/api/forum/posts/local-post") return { json: { post, replies: [], myReplies: [], nextCursor: null } }
    })
    if (action === "提交打分") {
      await page.goto("/company/" + id + "/ratings")
      await button(page, "前员工").click()
      for (const label of ["总体评分", "薪酬值得", "成长空间", "直属领导", "加班真实度", "承诺兑现"]) {
        await button(page, label + " 4 星").click()
      }
    } else if (action === "发布讨论") {
      await page.goto("/community?companyId=" + id + "&compose=1")
      await page.getByLabel("帖子标题").fill("测试讨论标题")
      await page.getByLabel("帖子正文").fill("这段测试内容只属于原来的账号。")
    } else {
      await page.goto("/")
      await page.getByText(post.title, { exact: true }).click()
      await page.getByLabel("回复内容").fill("尚未发布的回复")
    }
    user = { ...member, id: "different-account" }
    await button(page, action).click()
    await expect(page.getByRole("alert")).toContainText("本次内容未提交")
    expect(writes).toEqual([])
    expect(errors).toEqual([])
  })
}

for (const mode of ["post", "reply"]) {
  test("community " + mode + " resumes only after same-account confirmation without automatic submission", async ({ page }) => {
    let expired = false
    const writes = []
    const post = {
      id: "thread-12", companyId: id, companyName: company.name, category: "question", title: "新人的入职培训",
      content: "想了解培训期间的安排。", status: "visible", authorLabel: "匿名成员", isMine: false,
      createdAt: "2026-01-01T00:00:00Z", usefulCount: 1, replyCount: 0, isUseful: false,
    }
    const errors = await phone(page, (url, request) => {
      if (url.pathname === "/api/auth/me" && !request.headers().authorization) {
        return { json: { user: mode === "reply" && expired ? null : member } }
      }
      if (request.method() === "POST") {
        writes.push({ path: url.pathname, body: request.postDataJSON() })
        if (mode === "post" && writes.length === 1) return { status: 401, json: { error: "Authentication required" } }
        return { json: { [mode]: { id: "submitted", status: "pending_review" } } }
      }
      if (url.pathname === "/api/forum/posts") return { json: { posts: [post], nextCursor: null } }
      if (url.pathname.endsWith("/posts/" + post.id)) return { json: { post, replies: [], myReplies: [], nextCursor: null } }
    })
    const posting = mode === "post"
    const draft = page.getByLabel(posting ? "帖子正文" : "回复内容", { exact: true })
    const submit = button(page, posting ? "发布讨论" : "提交回复")
    const content = "这份临时草稿只属于原来的会员"
    await page.goto(posting ? "/community?companyId=" + id + "&compose=1" : "/")
    if (posting) {
      await page.getByLabel("帖子标题").fill("培训期间的真实体验")
      await button(page, "面试交流").click()
    } else await page.getByText(post.title, { exact: true }).click()
    await draft.fill(content)
    expired = true
    await submit.click()
    await expect(page.getByRole("alert")).toContainText("本次内容未提交")
    await expect(draft).toHaveCount(0)
    await button(page, "重新登录").click()
    await expect(page).toHaveURL(/\/login\?/)
    const next = new URL(new URL(page.url()).searchParams.get("next"), "https://app.example.test")
    expect(next.searchParams.get(posting ? "companyId" : "replyTo")).toBe(posting ? id : post.id)
    expect(await page.evaluate(() => JSON.stringify([location.href, history.state, localStorage, sessionStorage]))).not.toContain(content)
    await signIn(page)
    await expect(button(page, "恢复草稿")).toBeVisible()
    await expect(draft).toHaveCount(0)
    await button(page, "恢复草稿").click()
    await expect(draft).toHaveValue(content)
    if (posting) await expect(page.getByLabel("帖子标题")).toHaveValue("培训期间的真实体验")
    expect(writes).toHaveLength(posting ? 1 : 0)
    await submit.click()
    await expect(page.getByText(posting ? /讨论已提交/ : /回复已提交/)).toBeVisible()
    expect(writes).toHaveLength(posting ? 2 : 1)
    if (posting) {
      expect(writes[0]).toEqual(writes[1])
      expect(writes[1].body).toMatchObject({ companyId: id, content, category: "interview" })
    } else expect(writes[0].path).toBe("/api/forum/posts/" + post.id + "/replies")
    expect(errors).toEqual([])
  })
}

test("community verification outage preserves both drafts, changing accounts removes all private material", async ({ page }) => {
  const posts = ["新人培训", "团队协作"].map((title, index) => ({
    id: "thread-" + index, companyId: id, companyName: company.name, category: "experience", title,
    content: "请分享具体经历。", status: "visible", authorLabel: "匿名", isMine: false,
    createdAt: "2026-01-01T00:00:00Z", usefulCount: 0, replyCount: 0, isUseful: false,
  }))
  let user = member, offline = false
  const errors = await phone(page, (url, request) => {
    if (request.method() !== "GET") return
    if (url.pathname === "/api/auth/me") return offline ? { status: 503, json: { error: "登录状态暂不可用" } } : { json: { user } }
    if (url.pathname === "/api/forum/posts") return { json: { posts, nextCursor: null } }
    const post = posts.find(item => url.pathname.endsWith("/posts/" + item.id))
    if (post) return { json: {
      post, replies: [], nextCursor: null, myReplies: user === member ? [
        { id: "hidden", authorLabel: "我", isMine: true, status: "pending_review", content: "仅本人可见的内容" },
      ] : [],
    } }
  })
  const inputs = page.getByLabel("回复内容", { exact: true })
  await page.goto("/")
  for (const [index, post] of posts.entries()) {
    await page.getByText(post.title, { exact: true }).click()
    await inputs.nth(index).fill("第 " + index + " 条私有草稿")
  }
  offline = true
  await button(page, "提交回复").first().click()
  await expect(inputs).toHaveCount(0)
  await expect(page.getByText("仅本人可见的内容")).toHaveCount(0)
  offline = false
  await button(page, "重新核验账号").click()
  await expect(inputs.nth(0)).toHaveValue("第 0 条私有草稿")
  await expect(inputs.nth(1)).toHaveValue("第 1 条私有草稿")
  user = { ...member, id: "other" }
  await button(page, "提交回复").first().click()
  await expect(button(page, "刷新当前账号")).toBeVisible()
  await expect(inputs).toHaveCount(0)
  await expect(page.getByText("仅本人可见的内容")).toHaveCount(0)
  await button(page, "刷新当前账号").click()
  await page.getByText(posts[0].title, { exact: true }).click()
  await expect(inputs).toHaveValue("")
  expect(errors).toEqual([])
})

async function openRatingForRenewal(page, existing = false) {
  const state = { user: member, offline: false, rejectPut: false, staleReceipt: false, writes: [] }
  const mine = existing ? {
    role: "intern", stars: 2,
    dimensions: { pay_worth: 2, growth: 2, leader: 2, overtime_truth: 2, promise_delivery: 2 },
  } : null
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me") {
      return state.offline ? { status: 503, json: { error: "离线" } } : { json: { user: state.user } }
    }
    if (!url.pathname.endsWith("/ratings")) return
    if (request.method() === "PUT") {
      state.writes.push(request.postDataJSON())
      if (state.rejectPut) return { status: 401, json: { error: "请重新登录" } }
      if (!state.staleReceipt) return { json: { mine: state.writes.at(-1), summary: { stars: 4.2, count: 5 } } }
    }
    return { json: { mine: state.user?.id === member.id ? mine : null, summary: { stars: 4.6, count: 4 } } }
  })
  await page.goto("/company/" + id + "/ratings")
  await button(page, "前员工").click()
  await button(page, "总体评分 3 星").click()
  for (const label of ["薪酬值得", "成长空间", "直属领导", "加班真实度", "承诺兑现"]) {
    await button(page, label + " 4 星").click()
  }
  return { state, errors }
}

test("a rating read never displays personal answers when the local account changes in flight", async ({ page }) => {
  const credentials = []
  let release
  const waiting = new Promise(resolve => { release = resolve })
  const mine = {
    role: "intern", stars: 2,
    dimensions: { pay_worth: 2, growth: 2, leader: 2, overtime_truth: 2, promise_delivery: 2 },
  }
  let changed = false
  await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "first-fixture"))
  const errors = await phone(page, async (url, request) => {
    if (url.pathname === "/api/auth/me") {
      credentials.push(request.headers().authorization)
      return { json: { user: changed ? { ...member, id: "next" } : member } }
    }
    if (!url.pathname.endsWith("/ratings")) return
    credentials.push(request.headers().authorization)
    const saved = changed ? null : mine
    if (!changed) await waiting
    return { json: { mine: saved, summary: { stars: 4, count: 4 } } }
  })
  try {
    await page.goto("/company/" + id + "/ratings")
    await expect.poll(() => credentials.length).toBe(2)
    changed = true
    // Same-document storage updates do not emit an external "storage" event.
    await page.evaluate(() => localStorage.setItem("sinan.auth.token", "next-fixture"))
  } finally {
    release()
  }
  await expect(button(page, "查看当前账号的打分")).toBeVisible()
  await expect(button(page, "实习生")).toHaveCount(0)
  await button(page, "查看当前账号的打分").click()
  await expect(button(page, "提交打分")).toBeVisible()
  await expect(button(page, "总体评分 2 星")).toHaveAttribute("aria-pressed", "false")
  expect(credentials).toEqual(["Bearer first-fixture", "Bearer first-fixture", "Bearer next-fixture", "Bearer next-fixture"])
  expect(errors).toEqual([])
})

test("a stale rating receipt preserves all choices until the user explicitly retries", async ({ page }) => {
  const { state, errors } = await openRatingForRenewal(page, true)
  state.staleReceipt = true
  await button(page, "更新打分").click()
  await expect(page.getByRole("alert")).toContainText("未能确认打分结果")
  await expect(page.getByText("你的打分已计入")).toHaveCount(0)
  await expect(button(page, "总体评分 3 星")).toHaveAttribute("aria-pressed", "true")
  await expect(button(page, "成长空间 4 星")).toHaveAttribute("aria-pressed", "true")
  expect(state.writes).toHaveLength(1)
  state.staleReceipt = false
  await button(page, "更新打分").click()
  await expect(page.getByText("你的打分已计入")).toBeVisible()
  expect(state.writes).toHaveLength(2)
  expect(state.writes[1]).toEqual(state.writes[0])
  expect(errors).toEqual([])
})

test("expired rating verification hides choices until the same account confirms recovery", async ({ page }) => {
  const { state, errors } = await openRatingForRenewal(page)
  state.user = null
  await button(page, "提交打分").click()
  await expect(page.getByRole("alert")).toContainText("登录已过期")
  await expect(button(page, "前员工")).toHaveCount(0)
  await expect(button(page, "总体评分 3 星")).toHaveCount(0)
  await button(page, "重新登录").click()
  state.user = member
  await signIn(page)
  await expect(button(page, "恢复草稿")).toBeVisible()
  await expect(button(page, "提交打分")).toHaveCount(0)
  await button(page, "恢复草稿").click()
  await expect(page.getByText("已选 7 / 7")).toBeVisible()
  await expect(button(page, "前员工")).toHaveAttribute("aria-pressed", "true")
  await expect(button(page, "总体评分 3 星")).toHaveAttribute("aria-pressed", "true")
  await expect(button(page, "成长空间 4 星")).toHaveAttribute("aria-pressed", "true")
  expect(state.writes).toEqual([])
  await button(page, "提交打分").click()
  await expect(page.getByText("你的打分已计入")).toBeVisible()
  expect(state.writes).toHaveLength(1)
  expect(state.writes[0]).toMatchObject({ role: "former_employee", stars: 3, dimensions: { growth: 4 } })
  expect(errors).toEqual([])
})

test("an expired rating write never retries after login and discarding leaves the saved rating intact", async ({ page }) => {
  const { state, errors } = await openRatingForRenewal(page, true)
  state.rejectPut = true
  await button(page, "更新打分").click()
  await expect(page.getByRole("alert")).toContainText("登录已过期")
  await button(page, "重新登录").click()
  await signIn(page)
  await expect(button(page, "恢复草稿")).toBeVisible()
  await button(page, "放弃草稿").click()
  await expect(button(page, "实习生")).toHaveAttribute("aria-pressed", "true")
  await expect(button(page, "总体评分 2 星")).toHaveAttribute("aria-pressed", "true")
  await expect(button(page, "成长空间 2 星")).toHaveAttribute("aria-pressed", "true")
  expect(state.writes).toHaveLength(1)
  expect(errors).toEqual([])
})

test("rating verification can retry offline but a different account cannot restore any choices", async ({ page }) => {
  const { state, errors } = await openRatingForRenewal(page)
  state.offline = true
  await button(page, "提交打分").click()
  await expect(page.getByRole("alert")).toContainText("暂时无法核验账号")
  await expect(button(page, "前员工")).toHaveCount(0)
  state.offline = false
  await button(page, "重新核验账号").click()
  await expect(button(page, "恢复草稿")).toBeVisible()
  state.user = { ...member, id: "another-owner" }
  await button(page, "恢复草稿").click()
  await expect(page.getByRole("alert")).toContainText("本次内容未提交")
  await expect(button(page, "恢复草稿")).toHaveCount(0)
  await button(page, "查看当前账号的打分").click()
  await expect(page.getByText("已选 0 / 7")).toBeVisible()
  expect(state.writes).toEqual([])
  expect(errors).toEqual([])
})


test("leaving a review offers a memory-only pause and a deliberate restart of the safety check", async ({ page }) => {
  const errors = await phone(page, url => {
    if (url.pathname === "/api/auth/me") return { json: { user: member } }
  })
  await startReview(page)
  await button(page, "返回").click()
  await button(page, "继续填写").click()
  await expect(button(page, "提交评价")).toBeEnabled()
  await button(page, "返回").click()
  await button(page, "暂存并离开").click()
  await expect(page.getByRole("link", { name: "继续写匿名评价" })).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify([history.state, location.href, localStorage, sessionStorage]))).not.toContain("新人有专人带教")
  await page.getByRole("link", { name: "继续写匿名评价" }).click()
  await expect(page.getByText("新人有专人带教")).toHaveCount(0)
  await button(page, "放弃草稿").click()
  await button(page, "保留草稿").click()
  await button(page, "恢复草稿").click()
  await expect(page.getByText("新人有专人带教")).toBeVisible()
  await expect(button(page, "提交评价")).toBeDisabled()
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0)
  await button(page, "返回").click()
  await button(page, "放弃并离开").click()
  await page.getByRole("link", { name: "写匿名评价", exact: true }).click()
  await expect(page.getByText("公司与身份", { exact: true })).toBeVisible()
  await expect(button(page, "恢复草稿")).toHaveCount(0)
  expect(errors).toEqual([])
})

test("review verification failure conceals private content until a successful manual retry", async ({ page }) => {
  let offline = false
  const errors = await phone(page, url => {
    if (url.pathname === "/api/auth/me") {
      return offline ? { status: 503, json: { error: "temporarily unavailable" } } : { json: { user: member } }
    }
  })
  await startReview(page)
  offline = true
  await button(page, "提交评价").click()
  await expect(page.getByRole("alert")).toContainText("本次评价尚未提交")
  await expect(page.getByText("新人有专人带教")).toHaveCount(0)
  offline = false
  await button(page, "重新加载").click()
  await expect(page.getByText("新人有专人带教")).toBeVisible()
  await expect(button(page, "提交评价")).toBeEnabled()
  expect(errors).toEqual([])
})

test("a credential change in another window hides personal records and clears an open deletion confirmation", async ({ page }) => {
  let user = member
  let sessionCount = 0
  const errors = await phone(page, url => {
    if (url.pathname === "/api/auth/me") { sessionCount++; return { json: { user } } }
    if (url.pathname === "/api/me/ratings") return { json: {
      ratings: [{ companyId: id, companyName: "仅原账号可见", stars: 4, updatedAt: "2026-01-01T00:00:00Z" }], nextCursor: null,
    } }
  })
  await page.goto("/me")
  await button(page, "我的打分").click()
  await expect(page.getByText("仅原账号可见")).toBeVisible()
  await button(page, "账号与数据").click()
  await page.getByLabel("确认永久注销", { exact: true }).fill("DELETE")
  await expect(button(page, "永久注销账号")).toBeEnabled()
  const emitStorage = key => page.evaluate(key => window.dispatchEvent(new StorageEvent("storage", {
    key, newValue: "only-for-tests", storageArea: localStorage,
  })), key)
  await emitStorage("unrelated.setting")
  await expect(page.getByLabel("确认永久注销", { exact: true })).toHaveValue("DELETE")
  expect(sessionCount).toBe(1)
  user = { ...member, id: "another", displayName: "第二位成员" }
  await emitStorage("sinan.auth.token")
  await expect(page.getByText(user.displayName)).toBeVisible()
  await expect(page.getByText("仅原账号可见")).toHaveCount(0)
  await expect(button(page, "永久注销账号")).toHaveCount(0)
  await button(page, "账号与数据").click()
  await expect(page.getByLabel("确认永久注销", { exact: true })).toHaveValue("")
  expect(errors).toEqual([])
})

test("account deletion rechecks the original account before any destructive request", async ({ page }) => {
  let user = member
  const attempted = []
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user } }
    if (request.method() !== "GET") {
      attempted.push(request.method())
      return { status: 409, json: { error: "mock, no changes" } }
    }
  })
  await page.goto("/me")
  await button(page, "账号与数据").click()
  await page.getByLabel("确认永久注销", { exact: true }).fill("DELETE")
  user = { ...member, id: "another", displayName: "当前账号" }
  await button(page, "永久注销账号").click()
  await expect(page.getByRole("alert")).toContainText("未执行注销")
  await expect(button(page, "永久注销账号")).toHaveCount(0)
  await expect(page.getByText("当前账号", { exact: true })).toBeVisible()
  expect(attempted).toEqual([])
  expect(errors).toEqual([])
})

test("switching tabs in a company review asks before leaving and respects the requested destination", async ({ page }) => {
  const errors = await phone(page, url => {
    if (url.pathname === "/api/auth/me") return { json: { user: member } }
  })
  await startReview(page)
  await tab(page, "公司").click()
  await button(page, "继续填写").click()
  await expect(button(page, "提交评价")).toBeEnabled()
  await tab(page, "社区").click()
  await button(page, "暂存并离开").click()
  await expect(tab(page, "社区")).toHaveAttribute("aria-selected", "true")
  await tab(page, "我的").click()
  await page.getByRole("link", { name: "继续写匿名评价" }).click()
  await button(page, "恢复草稿").click()
  await expect(page.getByText("新人有专人带教")).toBeVisible()
  await expect(button(page, "提交评价")).toBeDisabled()
  await tab(page, "我的").click()
  await button(page, "放弃并离开").click()
  await expect(page.getByRole("link", { name: "写匿名评价", exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

function publicCompanyReview(number) {
  return {
    id: "entry-" + number, companyId: id, authorRole: "former_employee", authorLabel: "匿名", employmentStatus: number === 1 ? "intern" : null,
    jobTitle: number === 1 ? "工程师" : null, city: number === 21 ? "上海" : null,
    title: "工作经历第 " + number + " 条", content: "有两周入职培训。",
    directionScore: "8.2", usefulCount: 1, discussionCount: 0, tags: [],
    publicAuthor: { label: "匿名", role: "user", verificationLevel: "none", verifiedForCompany: false },
    status: "visible", createdAt: "2026-03-01T00:00:00Z",
  }
}

test("public company reviews keep the first 20 during retry and append only new reviews for this company", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const cursors = []
  const first = Array.from({ length: 20 }, (_, i) => publicCompanyReview(i + 1))
  const cursor = "after+20/cursor="
  const errors = await phone(page, (url, request) => {
    if (request.method() !== "GET") return
    if (url.pathname === "/api/companies/" + id) return { json: { company: { ...company, reviewCount: 21, ratingCount: 0 } } }
    if (url.pathname === "/api/companies/" + id + "/reviews") {
      const after = url.searchParams.get("cursor")
      cursors.push(after)
      if (!after) return { json: { reviews: first, nextCursor: cursor } }
      if (cursors.length === 2) return { status: 503, json: { error: "服务暂不可用" } }
      return { json: { nextCursor: null, reviews: [
        first[19], { ...publicCompanyReview(22), companyId: "another-company" }, publicCompanyReview(21),
      ] } }
    }
  })
  await page.goto("/company/" + id)
  await expect(page.getByText("共 21 条", { exact: true })).toBeVisible()
  await expect(page.getByText("已加载 20 条", { exact: true })).toBeVisible()
  const cards = page.getByText(/^工作经历第 [0-9]+ 条$/)
  await expect(cards).toHaveCount(20)
  await button(page, "加载更多评价").click()
  await expect(page.getByRole("alert")).toContainText("更多评价暂时无法加载")
  await expect(cards).toHaveCount(20)
  await button(page, "重试加载评价").click()
  await expect(cards).toHaveCount(21)
  await expect(cards.last()).toHaveText("工作经历第 21 条")
  await expect(page.getByText(/former_employee|intern|^·/)).toHaveCount(0)
  await expect(page.getByText(/匿名评价者.*实习生/)).toHaveCount(1)
  await expect(page.getByText(/匿名评价者.*离职员工/)).toHaveCount(20)
  await expect(page.getByText(/^工程师 · 2026/)).toBeVisible()
  await expect(page.getByText(/^上海 · 2026/)).toBeVisible()
  await expect(page.getByText("工作经历第 20 条", { exact: true })).toHaveCount(1)
  await expect(page.getByText("工作经历第 22 条", { exact: true })).toHaveCount(0)
  await expect(button(page, "加载更多评价")).toHaveCount(0)
  await expect(page.getByRole("alert")).toHaveCount(0)
  expect(cursors).toEqual([null, cursor, cursor])
  expect(errors).toEqual([])
})

test("an empty filtered review page with a cursor still allows reading the next page", async ({ page }) => {
  const cursors = []
  const errors = await phone(page, (url, request) => {
    if (request.method() !== "GET") return
    if (url.pathname === "/api/companies/" + id) return { json: { company: { ...company, reviewCount: 21, ratingCount: 0 } } }
    if (url.pathname === "/api/companies/" + id + "/reviews") {
      const after = url.searchParams.get("cursor")
      cursors.push(after)
      return { json: after ? { reviews: [publicCompanyReview(21)], nextCursor: null } : { reviews: [], nextCursor: "next" } }
    }
  })
  await page.goto("/company/" + id)
  await expect(page.getByText("这一页暂无可见评价")).toBeVisible()
  await expect(page.getByText("还没有公开的长评价")).toHaveCount(0)
  await button(page, "加载更多评价").click()
  await expect(page.getByText("工作经历第 21 条")).toBeVisible()
  await expect(page.getByText("当前可见 1 条")).toBeVisible()
  await expect(page.getByText("共 21 条", { exact: true })).toBeVisible()
  await expect(button(page, "加载更多评价")).toHaveCount(0)
  expect(cursors).toEqual([null, "next"])
  expect(errors).toEqual([])
})


for (const path of ["browser back", "rating back button", "account change", "reader took over"]) {
  test("company review reading position on " + path, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const cursors = []
    const other = path === "account change"
    const manual = path === "reader took over"
    const arrow = path === "rating back button"
    let returning = false
    const errors = await phone(page, (url, request) => {
      if (request.method() !== "GET") return
      if (url.pathname === "/api/auth/me") return { json: { user: returning && other ? { ...member, id: "other-reader" } : member } }
      if (url.pathname === "/api/companies/" + id) return { json: { company: { ...company, reviewCount: 21 } } }
      if (url.pathname === "/api/companies/" + id + "/ratings") return { json: { mine: null, summary: { stars: 4.6, count: 4 } } }
      if (url.pathname === "/api/companies/" + id + "/reviews") {
        const cursor = url.searchParams.get("cursor")
        cursors.push(cursor)
        if (!cursor) {
          if (returning && other) return { json: { reviews: [publicCompanyReview(31)], nextCursor: "different" } }
          const reviews = Array.from({ length: 20 }, (_, i) => publicCompanyReview(i + 1))
          if (returning) reviews[0].content = "上次离开之后，这条评价补充了新内容。".repeat(4)
          return { json: { reviews, nextCursor: "next" } }
        }
        return { json: { nextCursor: null, reviews: [
          publicCompanyReview(20), { ...publicCompanyReview(21), content: returning ? "更新后的最新正文" : "之前的正文" },
        ] } }
      }
    })
    const title = i => page.getByText("工作经历第 " + i + " 条", { exact: true })
    await page.goto("/company/" + id)
    await button(page, "加载更多评价").click()
    await title(21).evaluate(element => element.scrollIntoView({ block: "center" }))
    await expect(title(21)).toBeInViewport({ ratio: 0.95 })
    const y = (await title(21).boundingBox()).y
    await expect(page.getByText("之前的正文")).toHaveCount(1)
    if (arrow) {
      await button(page, "给公司打分").click()
      await expect(button(page, "总体评分 3 星")).toBeVisible()
    } else {
      await tab(page, "我的").click()
      await expect(page.getByText("我的打分", { exact: true })).toBeVisible()
    }
    returning = true
    let release
    if (manual) {
      const paused = new Promise(resolve => { release = resolve })
      await page.route("**/api/companies/*/reviews?cursor=next", async route => {
        await paused
        await route.fallback()
      })
    }
    if (arrow) await button(page, "返回").click()
    else await page.goBack()
    if (other) {
      await expect(title(31)).toBeVisible()
      await expect(button(page, "加载更多评价")).toBeVisible()
      await expect(title(21)).toHaveCount(0)
      expect(cursors).toEqual([null, "next", null])
    } else {
      if (manual) {
        // Hero, profile and discussion heights depend on the actual company.
        // Keep a real wheel gesture so the reader cancels automatic restoration.
        await expect(title(1)).toBeVisible()
        await expect(title(2)).toBeVisible()
        const destination = (await title(2).boundingBox()).y
        await page.mouse.move(150, 390)
        await page.mouse.wheel(0, destination - page.viewportSize().height / 2)
        await expect(title(2)).toBeInViewport()
        release()
      }
      await expect(page.getByText("更新后的最新正文")).toHaveCount(1)
      await expect(title(20)).toHaveCount(1)
      await expect(title(21)).toHaveCount(1)
      await expect(button(page, "加载更多评价")).toHaveCount(0)
      if (manual) {
        await expect(title(2)).toBeInViewport()
        await expect(title(21)).not.toBeInViewport()
      } else if (!arrow) {
        await expectRestoredPosition(title(21), y)
      }
      expect(cursors).toEqual([null, "next", null, "next"])
    }
    await expect(page.getByText("之前的正文")).toHaveCount(0)
    const stored = await page.evaluate(() => JSON.stringify([history.state, localStorage, sessionStorage]))
    expect(stored).not.toMatch(/之前的正文|更新后的最新正文|entry-21|other-reader/)
    expect(errors).toEqual([])
  })
}

async function expectInsideDiscussion(page, locator) {
  await expect.poll(async () => {
    const box = await locator.boundingBox()
    // The fixed top bar and the three bottom tabs also cover part of the viewport.
    return !!box && box.y >= 59 && box.y + box.height <= page.viewportSize().height - 62
  }).toBe(true)
}

test("quoted message opens the exact reply and the original-post editor remains usable on a short screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const post = {
    id: "long-thread", companyId: id, companyName: company.name, category: "question",
    title: "转岗之后如何调整工作内容？".repeat(5), content: "先参加培训，再进入项目。\n".repeat(240).slice(0, 3000),
    status: "visible", authorLabel: "匿名成员", isMine: false, createdAt: company.createdAt,
    usefulCount: 0, replyCount: 12, isUseful: false,
  }
  const target = {
    id: "focus", authorLabel: "匿名成员", isMine: false, isPostAuthor: false, status: "visible",
    content: "目标回复的第一行。\n" + "现场培训的补充说明。\n".repeat(35),
    parent: { id: "context", excerpt: "这是两行引用的上文。".repeat(4), isPostAuthor: true },
  }
  const others = Array.from({ length: 11 }, (_, i) => ({
    ...target, id: "other-" + i, content: "第 " + i + " 条。" + "先在团队中轮岗，再确认意向。".repeat(10),
  }))
  const notice = { id: "received", postId: post.id, replyId: target.id, kind: "reply", title: "转岗消息",
    status: "visible", readAt: company.createdAt, createdAt: company.createdAt, feedback: null }
  const errors = await phone(page, (url, request) => {
    if (request.method() !== "GET") return
    if (url.pathname === "/api/auth/me") return { json: { user: member } }
    if (url.pathname === "/api/forum/notifications") return { json: { items: [notice], unreadCount: 0, nextCursor: null } }
    if (url.pathname === "/api/forum/posts/" + post.id && url.searchParams.get("replyId") === target.id) {
      return { json: { post, replies: [...others, target], focusedReply: target, myReplies: [], nextCursor: null } }
    }
  })
  await page.goto("/notifications")
  await page.getByRole("link", { name: /转岗消息/ }).click()
  const text = page.getByText(/目标回复的第一行/)
  await expect(text).toHaveCount(1)
  await expectInsideDiscussion(page, text)
  const reply = button(page, "回复原帖")
  await expectInsideDiscussion(page, reply)
  await button(page, "展开这条回复").click()
  await expect(button(page, "收起这条回复")).toBeVisible()
  await reply.click()
  const body = page.getByLabel("回复内容", { exact: true })
  await expect(body).toBeFocused()
  await page.setViewportSize({ width: 320, height: 310 })
  const draft = "这是我自己的转岗体验。".repeat(64)
  await body.fill(draft)
  await body.press("Enter")
  await expect(body).toHaveValue(draft + "\n")
  await expectInsideDiscussion(page, body)
  await expectInsideDiscussion(page, button(page, "收起键盘"))
  await button(page, "收起键盘").click()
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(body).not.toBeFocused()
  await expectInsideDiscussion(page, button(page, "提交回复"))
  await tab(page, "我的").click()
  await expect(button(page, "我的打分")).toBeVisible()
  await page.goBack()
  await expect(body).toHaveValue(draft + "\n")
  await expect(body).not.toBeFocused()
  await expectInsideDiscussion(page, body)
  expect(errors).toEqual([])
})

test("company post title enters the body and tab Back restores a private draft only for its owner", async ({ page }) => {
  let user = member
  const errors = await phone(page, (url, request) => {
    if (request.method() === "GET" && url.pathname === "/api/auth/me") return { json: { user } }
  })
  await page.goto("/community?companyId=" + id + "&compose=1")
  const title = page.getByLabel("帖子标题", { exact: true })
  const body = page.getByLabel("帖子正文", { exact: true })
  const text = "仅原账号可见的培训经历。\n".repeat(180)
  await title.fill("培训期间有带教吗")
  await title.press("Enter")
  await expect(body).toBeFocused()
  await body.fill(text)
  await tab(page, "我的").click()
  await expect(button(page, "我的打分")).toBeVisible()
  await page.goBack()
  await expect(title).toHaveValue("培训期间有带教吗")
  await expect(body).toHaveValue(text)
  await expect(body).not.toBeFocused()
  await expectInsideDiscussion(page, body)
  const stored = await page.evaluate(() => JSON.stringify([history.state, localStorage, sessionStorage]))
  expect(stored).not.toMatch(/仅原账号可见的培训经历|培训期间有带教吗/)
  await tab(page, "我的").click()
  await expect(button(page, "我的打分")).toBeVisible()
  user = { ...member, id: "other" }
  await page.goBack()
  await expect(title).toHaveValue("")
  await expect(body).toHaveValue("")
  expect(errors).toEqual([])
})

test("browser Back restores the second page of messages, including late failures without a second receipt", async ({ page }) => {
  const received = "2026-01-01T00:00:00Z"
  const notice = { id: "second", title: "原来的消息", postId: "thread", replyId: "target",
    kind: "reply", status: "visible", feedback: null, readAt: null, createdAt: received }
  const reply = { id: "target", content: "目标回复内容", status: "visible", isMine: false, authorLabel: "匿名成员" }
  let owner = "first", pages = 0, writes = 0
  let release
  const pending = new Promise(resolve => { release = resolve })
  const errors = await phone(page, async (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user: { ...member, id: owner } } }
    if (url.pathname === "/api/forum/notifications") {
      if (request.method() === "PATCH") {
        writes++
        await pending
        return { status: 503, json: { error: "请稍后重试" } }
      }
      if (owner !== "first") return { json: { items: [], unreadCount: 0, nextCursor: null } }
      if (url.searchParams.has("cursor")) {
        pages++
        return { json: { items: [notice], unreadCount: 1, nextCursor: null } }
      }
      const items = Array.from({ length: 10 }, (_, i) => ({ ...notice, id: "first-" + i, title: "其他通知 " + i, readAt: received }))
      return { json: { items, unreadCount: 1, nextCursor: "page-two" } }
    }
    if (url.pathname === "/api/forum/posts/thread") return { json: {
      post: { id: notice.postId, companyId: id, companyName: company.name, category: "experience", title: notice.title,
        content: "公司帖子", status: "visible", authorLabel: "匿名", isMine: true, createdAt: received,
        usefulCount: 0, replyCount: 1, isUseful: false },
      replies: [reply], myReplies: [], focusedReply: reply, nextCursor: null,
    } }
  })
  await page.goto("/notifications")
  await button(page, "更早的消息").click()
  const link = page.getByRole("link", { name: /原来的消息/ })
  const body = page.getByText(reply.content, { exact: true })
  await link.scrollIntoViewIfNeeded()
  try {
    await link.click()
    await expect(body).toBeVisible()
    await page.goBack()
    await expect(link).toBeInViewport()
    expect(pages).toBe(2)
  } finally { release() }
  await expect(button(page, "重试标为已读")).toBeVisible()
  await link.click()
  await expect(body).toBeVisible()
  owner = "another"
  await page.goBack()
  await expect(page.getByText(/还没有.*消息/)).toBeVisible()
  await expect(link).toHaveCount(0)
  expect(pages).toBe(2)
  expect(writes).toBe(1)
  expect(errors).toEqual([])
})

test("company details use the public breakdown without fetching the viewer's private rating", async ({ page }) => {
  let reads = 0
  const errors = await phone(page, url => {
    if (url.pathname === "/api/companies/" + id) return { json: {
      company: { ...company, ratingBreakdown: { pay_worth: 4.3, growth: 3.9, leader: null } },
    } }
    if (url.pathname.endsWith("/ratings")) {
      reads++
      return { status: 503, json: { error: "不应请求" } }
    }
    if (url.pathname.endsWith("/reviews")) return { json: { reviews: [], nextCursor: null } }
  })
  await page.goto("/company/" + id)
  await expect(page.getByText("4.3", { exact: true })).toBeVisible()
  await expect(page.getByText("3.9", { exact: true })).toBeVisible()
  await expect(page.getByText("直属领导", { exact: true })).toHaveCount(0)
  await expect(page.getByText("还没有公开的长评价")).toBeVisible()
  expect(reads).toBe(0)
  expect(errors).toEqual([])
})

test("company discussion preview links only visible posts for this company and restores the tapped row", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const title = "跨城市转岗后有几周培训？".repeat(8)
  const target = { id: "training", title, category: "career" }
  const post = {
    ...target, companyId: id, companyName: company.name, status: "visible", authorLabel: "匿名成员",
    content: "不同城市的培训安排如何？", createdAt: company.createdAt, isMine: false,
    usefulCount: 1, replyCount: 0, isUseful: false,
  }
  let visits = 0
  const queries = []
  const errors = await phone(page, (url, request) => {
    if (request.method() !== "GET") return
    if (url.pathname === "/api/companies/" + id) return {
      json: { company: { ...company, ratingCount: 0, description: "公司介绍。".repeat(50) } },
    }
    if (url.pathname.endsWith("/reviews")) return { json: { reviews: [publicCompanyReview(1)], nextCursor: null } }
    if (url.pathname === "/api/forum/posts") {
      queries.push(Object.fromEntries(url.searchParams))
      return { json: { posts: [
        { id: "h", category: "question", title: "隐藏的讨论", status: "pending_review" },
        { id: "w", category: "question", title: "别家公司的讨论", companyId: "another" },
        { id: "first", category: "experience", title: "团队协作经验" },
        { id: "second", category: "interview", title: "本周面试流程" },
        { ...target, content: "不应在预览里看到的正文", authorLabel: "不应泄露的名字" },
      ] } }
    }
    if (url.pathname === "/api/forum/posts/" + target.id) return { json: {
      post: ++visits === 1 ? post : { ...post, companyId: "another", content: "不应加载的其他公司正文" },
      replies: [], myReplies: [], nextCursor: null,
    } }
  })
  await page.goto("/company/" + id)
  const row = page.getByRole("link", { name: "职业发展，" + title })
  await expect(row).toBeVisible()
  const targetUrl = new URL(await row.getAttribute("href"), page.url())
  expect(targetUrl.pathname).toBe("/community")
  expect(Object.fromEntries(targetUrl.searchParams)).toEqual({ companyId: id, replyTo: target.id })
  await expect(page.getByText(/隐藏的讨论|别家公司的讨论|不应在预览|不应泄露/)).toHaveCount(0)
  await expect(page.getByRole("link", { name: /^面试交流，/ })).toBeVisible()
  expect(queries).toEqual([{ preview: "company", companyId: id }])
  await row.evaluate(el => el.scrollIntoView({ block: "center" }))
  const box = await row.boundingBox()
  expect(box.height).toBeGreaterThanOrEqual(44)
  expect(box.x + box.width).toBeLessThanOrEqual(320)
  const y = await openScrolledItem(row)
  await expect(page.getByText(post.content)).toBeVisible()
  await expect(button(page, "登录后回复")).toBeVisible()
  await button(page, "返回").click()
  await expectRestoredPosition(row, y)
  await row.press("Enter")
  await expect(page.getByText("帖子已删除或暂不可见。")).toBeVisible()
  await expect(page.getByText("不应加载的其他公司正文")).toHaveCount(0)
  await page.goBack()
  await expectRestoredPosition(row, y)
  expect(queries).toHaveLength(3)
  expect(errors).toEqual([])
})

test("a thread opens its company community separately and one Back restores only the owner's draft", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const post = {
    id: "handoff", title: "异地办公的安排", companyId: id, companyName: company.name,
    category: "career", status: "visible", authorLabel: "匿名成员", content: "团队如何跨城市协作？",
    createdAt: company.createdAt, isMine: false, usefulCount: 1, replyCount: 0, isUseful: false,
  }
  let user = member
  const errors = await phone(page, url => {
    if (url.pathname === "/api/auth/me") return { json: { user } }
    if (url.pathname === "/api/forum/posts/handoff") return { json: { post, replies: [], myReplies: [], nextCursor: null } }
  })
  const source = "/community?companyId=" + id + "&replyTo=handoff"
  await page.goto(source)
  const link = page.getByRole("link", { name: company.name + " ›" })
  const input = page.getByLabel("回复内容", { exact: true })
  const draft = "仅本人草稿，未公开"
  await input.fill(draft)
  await link.press("Enter")
  await expect(page.getByText("公司社区", { exact: true })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe("/company/" + id + "/community")
  await button(page, "返回").click()
  await expect(page).toHaveURL(source)
  await expect(input).toHaveValue(draft)
  await link.click()
  await expect(page.getByText("公司社区", { exact: true })).toBeVisible()
  user = { ...member, id: "other" }
  await page.goBack()
  await expect(page).toHaveURL(source)
  await expect(input).toHaveValue("")
  expect(await page.evaluate(() => JSON.stringify([history.state, location.href, localStorage, sessionStorage]))).not.toContain(draft)
  expect(errors).toEqual([])
})

test("company discussion outages allow reviews and a scoped composer after login without a full feed", async ({ page }) => {
  const name = "西岸 + 研发 & 产品"
  let previews = 0, lists = 0, reviews = 0
  let releasePreview, releaseFeed
  const slowPreview = new Promise(resolve => { releasePreview = resolve })
  const slowFeed = new Promise(resolve => { releaseFeed = resolve })
  const errors = await phone(page, async (url, request) => {
    if (request.method() !== "GET") return
    if (url.pathname === "/api/companies/" + id) return {
      json: { company: { ...company, shortName: name, ratingCount: 0 } },
    }
    if (url.pathname.endsWith("/reviews")) {
      reviews++
      return { json: { reviews: [publicCompanyReview(1)], nextCursor: null } }
    }
    if (url.pathname !== "/api/forum/posts" || url.searchParams.get("companyId") !== id) return
    if (url.searchParams.has("preview")) {
      if (++previews === 1) { await slowPreview; return { status: 503, json: {} } }
      if (previews === 2) return { json: { posts: null } }
      return { json: { posts: [] } }
    }
    if (!request.headers().authorization) return { status: 503, json: {} }
    if (++lists === 1) { await slowFeed; return { status: 503, json: {} } }
    return { json: empty }
  })
  await page.goto("/company/" + id)
  await expect(page.getByText("工作经历第 1 条")).toBeVisible()
  await expect(button(page, "给公司打分")).toBeEnabled()
  await expect(button(page, "公司社区")).toBeEnabled()
  await expect(button(page, "发起讨论")).toBeEnabled()
  releasePreview()
  await button(page, "重试加载讨论").click()
  await expect.poll(() => previews).toBe(2)
  await expect(page.getByText("暂无可查看的公开讨论")).toHaveCount(0)
  await button(page, "重试加载讨论").click()
  await expect(page.getByText("暂无可查看的公开讨论")).toBeVisible()
  expect(reviews).toBe(1)
  await button(page, "发起讨论").click()
  await button(page, "登录后发帖").click()
  await expect(page.getByText("登录后继续发帖")).toBeVisible()
  await button(page, "注册").click()
  await expect(page.getByText(/暂时无法发送邮箱验证码/)).toBeVisible()
  await button(page, "登录已有账号").click()
  await expect(page.getByText("登录后继续发帖")).toBeVisible()
  await signIn(page)
  const field = page.getByLabel("帖子标题", { exact: true })
  await field.fill("原公司问答草稿")
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({ companyId: id, name, compose: "1" })
  await expect(page.getByText("匿名发帖 · 审核后公开")).toBeVisible()
  releaseFeed()
  await button(page, "重新加载社区").click()
  await expect(page.getByText("还没有公开讨论，来分享你的工作体验吧。")).toBeVisible()
  await expect(field).toHaveValue("原公司问答草稿")
  expect(lists).toBe(2)
  expect(errors).toEqual([])
})

test("login modes announce selection, clear previous secrets and move Enter to the password", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const logins = []
  page.on("request", request => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/auth/login") {
      logins.push(request.postDataJSON().email)
    }
  })
  const errors = await phone(page)
  await page.goto("/login?next=" + encodeURIComponent("/community?companyId=" + id + "&compose=1"))
  const email = page.getByRole("textbox", { name: "邮箱", exact: true })
  const password = page.getByLabel("密码", { exact: true })
  await expect(button(page, "邮箱")).toHaveAttribute("aria-pressed", "true")
  await email.fill("invalid")
  await password.fill("only-for-local-tests")
  await button(page, "登录").click()
  await expect(page.getByRole("alert")).toContainText("请输入有效邮箱")
  await expect(email).toBeFocused()
  await button(page, "手机").click()
  await expect(button(page, "手机")).toHaveAttribute("aria-pressed", "true")
  await expect(button(page, "邮箱")).toHaveAttribute("aria-pressed", "false")
  await expect(password).toHaveValue("")
  await expect(page.getByRole("alert")).toHaveCount(0)
  await page.getByLabel("手机号", { exact: true }).fill("13800138000")
  await password.fill("local-phone-test")
  await button(page, "邮箱").click()
  await expect(password).toHaveValue("")
  await email.fill("Member@example.test")
  await email.press("Enter")
  await expect(password).toBeFocused()
  expect(logins).toEqual([])
  await password.fill("only-for-local-tests")
  await password.press("Enter")
  await expect(page.getByLabel("帖子标题", { exact: true })).toBeVisible()
  expect(logins).toEqual(["member@example.test"])
  expect(errors).toEqual([])
})

for (const kind of ["post", "reply"]) {
  test("community " + kind + " retry announces the actual moderation result without duplicating the submission", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const posting = kind === "post"
    const post = { id: "parent", companyId: id, companyName: company.name, title: "入职第一周的工作内容",
      category: "question", content: "想了解团队培训和沟通方式。", status: "visible", authorLabel: "匿名成员",
      isMine: false, createdAt: company.createdAt, replyCount: 0, usefulCount: 0, isUseful: false }
    const path = posting ? "/api/forum/posts" : "/api/forum/posts/parent/replies"
    const writes = []
    const errors = await phone(page, (url, request) => {
      if (url.pathname === "/api/auth/me") return { json: { user: member } }
      if (request.method() === "POST" && url.pathname === path) {
        writes.push(request.postDataJSON())
        if (writes.length === 1) return { status: 503, json: { error: "提交结果暂时无法确认" } }
        const status = posting ? "visible" : writes.length === 2 ? "rejected" : "hidden"
        return { json: { [kind]: { id: "receipt-" + writes.length, status } } }
      }
      if (url.pathname === "/api/forum/posts/parent") return { json: { post, replies: [], myReplies: [], nextCursor: null } }
    })
    await page.goto(posting ? "/community?companyId=" + id + "&compose=1" : "/community?replyTo=parent")
    if (posting) await page.getByLabel("帖子标题").fill("部门间如何协作")
    const body = page.getByLabel(posting ? "帖子正文" : "回复内容", { exact: true })
    const content = "新人参加为期两周的团队培训。"
    await body.fill(content)
    const submit = button(page, posting ? "发布讨论" : "提交回复")
    await submit.click()
    await expect(page.getByRole("alert")).toHaveText("提交结果暂时无法确认")
    await expect(body).toHaveValue(content)
    const receipt = page.getByRole("status")
    await expect(receipt).toHaveCount(0)
    await submit.click()
    await expect(receipt).toContainText(posting ? "讨论已公开。" : "回复未通过审核，未公开。")
    await expect(receipt).toHaveAttribute("aria-live", "polite")
    await expectInsideDiscussion(page, receipt)
    expect(writes).toHaveLength(2)
    expect(writes[0].requestId).toBeTruthy()
    expect(writes[1]).toEqual(writes[0])
    if (posting) {
      await expect(page.getByText(/还没有公开讨论/)).toHaveCount(0)
    } else {
      await body.fill("另外补充一段实际经历。")
      await expect(receipt).toHaveCount(0)
      await submit.click()
      await expect(receipt).toHaveText("回复已隐藏，当前不公开。")
      expect(writes[2].requestId).not.toBe(writes[1].requestId)
    }
    expect(errors).toEqual([])
  })
}

test("a late discussion result cannot dismiss the next account's editor or describe its submission", async ({ page }) => {
  let user = member, writes = 0, release
  const waiting = new Promise(resolve => { release = resolve })
  const errors = await phone(page, async (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user } }
    if (request.method() === "POST" && url.pathname === "/api/forum/posts") {
      writes++
      await waiting
      return { json: { post: { id: "old-post", status: "visible" } } }
    }
  })
  await page.goto("/community?companyId=" + id + "&compose=1")
  const title = page.getByLabel("帖子标题", { exact: true })
  const body = page.getByLabel("帖子正文", { exact: true })
  await title.fill("怎么准备入职")
  await body.fill("希望听听大家入职培训的经验。")
  await button(page, "发布讨论").click()
  await expect.poll(() => writes).toBe(1)
  user = { ...member, id: "different-account" }
  await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", {
    key: "sinan.auth.token", newValue: "local-test-account", storageArea: localStorage,
  })))
  await expect(page.getByRole("alert")).toHaveText("登录账号已变更。")
  await button(page, "刷新当前账号").click()
  await expect(title).toHaveValue("")
  await expect(body).toHaveValue("")
  await title.fill("新账号的讨论")
  const response = page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/forum/posts")
  release()
  await (await response).finished()
  await body.fill("这次输入只属于新账号。")
  await expect(title).toHaveValue("新账号的讨论")
  await expect(page.getByRole("status")).toHaveCount(0)
  expect(writes).toBe(1)
  expect(errors).toEqual([])
})

const reportReceipt = {
  id: "72000000-0000-4000-8000-000000000001", reviewId: "entry-1", reason: "privacy",
  status: "open", createdAt: "2026-10-01T12:00:00.000Z",
}
const entryRoute = "/company/" + id + "/reviews/entry-1"

async function openReport(page, note) {
  await button(page, "举报").click()
  await page.getByTestId("report-reason-entry-1-privacy").click()
  await page.getByLabel("补充说明", { exact: true }).fill(note)
}

test("review report retries preserve text privately and require a matching acknowledgement", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const writes = []
  const note = "这段说明只有举报人才可以查看"
  await page.addInitScript(() => localStorage.setItem("sinan_review_reports", "legacy-report-private"))
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/reviews/entry-1") return { json: { review: publicCompanyReview(1) } }
    if (url.pathname === "/api/reviews/entry-1/reports") {
      writes.push(request)
      if (writes.length === 1) return { status: 503, json: { error: "离线" } }
      if (writes.length === 2) return { status: 201, json: { ...reportReceipt, reviewId: "other" } }
      return { status: 200, json: { ...reportReceipt, alreadyReported: true, reason: undefined } }
    }
  })
  await page.goto(entryRoute)
  await openReport(page, note)
  const submit = button(page, "提交举报")
  for (const i of [1, 2]) {
    await submit.click()
    await expect.poll(() => writes.length).toBe(i)
    await expect(page.getByText(/未能确认举报结果/)).toBeVisible()
    await expect(page.getByLabel("补充说明", { exact: true })).toHaveValue(note)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await submit.click()
  await expect(page.getByTestId("report-submitted-entry-1")).toHaveText("已收到举报")
  expect(writes).toHaveLength(3)
  for (const write of writes) {
    expect(write.postDataJSON()).toEqual({ reason: "privacy", note })
    expect(write.headers()["x-sinan-fingerprint"]).toBeTruthy()
    expect(write.headers().authorization).toBeUndefined()
  }
  const stored = await page.evaluate(() => JSON.stringify([history.state, location.href, localStorage, sessionStorage]))
  for (const value of [note, reportReceipt.id, "legacy-report-private"]) expect(stored).not.toContain(value)
  expect(errors).toEqual([])
})

test("review report rejects a silent account change and ignores an earlier reader's late receipt", async ({ page }) => {
  const writes = []
  let release
  const pending = new Promise(resolve => { release = resolve })
  await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "reader-a"))
  const errors = await phone(page, async (url, request) => {
    if (url.pathname === "/api/reviews/entry-1") {
      const viewer = request.headers().authorization
      return { json: { review: { ...publicCompanyReview(1), title: "可见评价 " + viewer } } }
    }
    if (url.pathname === "/api/reviews/entry-1/reports") {
      writes.push(request.headers())
      await pending
      return { status: 201, json: reportReceipt }
    }
  })
  try {
    await page.goto(entryRoute)
    await openReport(page, "上一账号的原因")
    await page.evaluate(() => localStorage.setItem("sinan.auth.token", "reader-b"))
    await button(page, "提交举报").click()
    await expect(page.getByText("可见评价 Bearer reader-b", { exact: true })).toBeVisible()
    expect(writes).toHaveLength(0)
    await openReport(page, "第二位读者的说明")
    await button(page, "提交举报").click()
    await expect.poll(() => writes.length).toBe(1)
    expect(writes[0].authorization).toBe("Bearer reader-b")
    expect(writes[0]["x-sinan-fingerprint"]).toBeUndefined()
    await page.evaluate(() => {
      localStorage.setItem("sinan.auth.token", "reader-c")
      window.dispatchEvent(new StorageEvent("storage", { key: "sinan.auth.token", newValue: "reader-c", storageArea: localStorage }))
    })
    await expect(page.getByText("可见评价 Bearer reader-c", { exact: true })).toBeVisible()
    await openReport(page, "当前账号的说明")
    const response = page.waitForResponse(r => new URL(r.url()).pathname.endsWith("/reports"))
    release()
    await (await response).finished()
    await expect(page.getByLabel("补充说明", { exact: true })).toHaveValue("当前账号的说明")
    await expect(page.getByTestId("report-submitted-entry-1")).toHaveCount(0)
    expect(errors).toEqual([])
  } finally { release() }
})

test("review author blocking asks for confirmation and validates results before leaving", async ({ page }) => {
  let blocks = 0
  await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "test-reader"))
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/reviews/entry-1") return { json: { review: publicCompanyReview(1) } }
    if (url.pathname === "/api/reviews/entry-1/useful") return { json: { usefulCount: 9, isUsefulByCurrentUser: false } }
    if (url.pathname === "/api/reviews/entry-1/block-author") {
      blocks++
      return { json: { blocked: blocks > 1 } }
    }
    if (url.pathname === "/api/companies/" + id + "/reviews") return { json: { reviews: [], nextCursor: null } }
  })
  await page.goto(entryRoute)
  await button(page, "有用 1").click()
  await expect(page.getByText("未能确认标记结果，请稍后重试。")).toBeVisible()
  await expect(button(page, "有用 1")).toBeVisible()
  await button(page, "屏蔽评价者").click()
  await button(page, "取消").click()
  expect(blocks).toBe(0)
  await button(page, "屏蔽评价者").click()
  await button(page, "确认屏蔽").click()
  await expect(page.getByText("未能确认屏蔽结果，请稍后重试。")).toBeVisible()
  await button(page, "确认屏蔽").click()
  await expect(page).toHaveURL(new RegExp("/company/" + id + "$"))
  expect(blocks).toBe(2)
  expect(errors).toEqual([])
})

test("a late account switch rejects bulk read and clears the previous inbox without retrying", async ({ page }) => {
  const item = {
    id: "original", title: "原账号的消息", postId: "post", replyId: "reply", feedback: null,
    kind: "reply", status: "visible", readAt: null, createdAt: "2026-01-01T00:00:00Z",
  }
  let account = member.id
  const writes = [], owners = []
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user: { ...member, id: account } } }
    if (url.pathname !== "/api/forum/notifications") return
    const owner = request.headers()["x-sinan-form-owner"]
    owners.push(owner)
    if (request.method() === "PATCH") {
      writes.push({ owner, data: request.postDataJSON() })
      return { status: 409, json: { error: "登录账号已切换" } }
    }
    const first = account === member.id
    return { json: { items: first ? [item] : [], nextCursor: null, unreadCount: first ? 1 : 0 } }
  })
  await page.goto("/notifications")
  await expect(page.getByText(item.title)).toBeVisible()
  account = "second"
  await button(page, "全部标为已读").click()
  await expect(page.getByText("还没有消息", { exact: true })).toBeVisible()
  await expect(page.getByText(item.title)).toHaveCount(0)
  expect(writes).toEqual([{ owner: member.id, data: { all: true } }])
  expect(owners.at(-1)).toBe(account)
  expect(errors).toEqual([])
})

test("profile shortcuts support keyboard activation and a single Back without login", async ({ page }) => {
  const errors = await phone(page)
  await page.goto("/me")
  const rate = page.getByRole("link", { name: "给我的公司打分", exact: true })
  await expect(rate).toHaveAttribute("href", /\/search\?intent=rate$/)
  await expect(page.getByRole("link", { name: "帮助与内容安全" })).toHaveAttribute("href", /\/support$/)
  for (const label of ["隐私政策", "用户协议"]) await expect(button(page, label)).toBeEnabled()
  await rate.focus()
  await expect(rate).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/search\?intent=rate$/)
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(page).toHaveURL(/\/me$/)
  await expect(rate).toBeVisible()
  expect(errors).toEqual([])
})

function privateReview(number, changes = {}) {
  return {
    id: "entry-" + number, companyId: id, companyName: company.name, title: "个人记录" + number,
    shortComment: "", status: "pending_review", canOpenPublicDetail: false, score: 8.2,
    helpful: 0, commentCount: 0, createdAt: "2026-05-12T00:00:00Z", ...changes,
  }
}

async function reviewReceiptFixture(page, signedIn = false) {
  const writes = []
  const owners = []
  const title = "新同事会分到固定导师"
  const errors = await phone(page, (url, request) => {
    if (signedIn && url.pathname === "/api/auth/me") return { json: { user: member } }
    if (url.pathname === "/api/companies/" + id + "/reviews") return { json: { reviews: [], nextCursor: null } }
    if (url.pathname === "/api/companies/" + id + "/ratings" && request.method() === "GET") {
      return { json: { mine: null, summary: { stars: company.employeeStars, count: company.ratingCount } } }
    }
    if (url.pathname === "/api/me/reviews") {
      owners.push(request.headers()["x-sinan-form-owner"])
      const reviews = writes.length ? [privateReview(1, { title, shortComment: title, score: 0 })] : []
      return { json: { reviews, nextCursor: null } }
    }
    if (url.pathname === "/api/reviews" && request.method() === "POST") {
      const input = request.postDataJSON()
      writes.push(input)
      return { status: 201, json: { message: "评价已提交，等待审核", review: {
        ...publicCompanyReview(1), ...input, directionScore: String(input.directionScore),
        status: "pending_review", authorLabel: "匿名实习生", usefulCount: 0,
        publicAuthor: { label: "匿名实习生", role: "intern", verificationLevel: "none", verifiedForCompany: false },
      } } }
    }
  })
  return { writes, owners, title, errors }
}

async function submitFromFirstStep(page, title) {
  await page.getByLabel("岗位", { exact: true }).fill("产品设计")
  await button(page, "实习生").click()
  await button(page, "下一步").click()
  await button(page, "方向分 0 分").click()
  await button(page, "下一步").click()
  await page.getByLabel("一句话短评", { exact: true }).fill(title)
  await page.getByLabel("真实体验", { exact: true }).fill("入职前两周有固定培训，导师会在每周五跟我一起整理遇到的难题。")
  await button(page, "下一步").click()
  for (let n = 0; n < 6; n++) await page.getByTestId("submit-safety-" + n).click()
  await button(page, "提交评价").click()
  await expect(button(page, "查看公司")).toBeVisible()
}

test("private long reviews survive auth switches and a submitted review opens a fresh same-company form", async ({ page }) => {
  const { writes, owners, title, errors } = await reviewReceiptFixture(page)
  await page.goto("/me/reviews")
  await button(page, "登录").click()
  await button(page, "注册").click()
  await expect(page.getByText(/暂时无法发送邮箱验证码/)).toBeVisible()
  await button(page, "登录已有账号").click()
  expect(owners).toEqual([])
  await signIn(page)
  await expect(page).toHaveURL("/me/reviews")
  await button(page, "写匿名评价").click()
  const select = page.getByTestId("submit-company-option-" + id)
  await select.click()
  await submitFromFirstStep(page, title)
  await button(page, "查看我的长评价").click()
  await expect(page.getByText("待审核", { exact: true })).toBeVisible()
  await expect(page.getByText(title, { exact: true })).toHaveCount(1)
  await expect(page.getByText("方向分 0/10")).toBeVisible()
  await expect(page.getByText("查看公开版")).toHaveCount(0)
  expect(owners).toEqual([member.id, member.id])
  await button(page, "写评价").click()
  await select.click()
  await expect(button(page, "下一步")).toBeDisabled()
  await expect(page.getByText("评价已提交，等待审核")).toHaveCount(0)
  await expect(page.getByLabel("岗位", { exact: true })).toHaveValue("")
  expect(writes).toHaveLength(1)
  expect(writes[0]).toMatchObject({ title, companyId: id, directionScore: 0 })
  expect(errors).toEqual([])
})

for (const exit of ["查看公司", "返回"]) test("a completed review form resets after " + exit + " and preserves the company route", async ({ page }) => {
  const { writes, title, errors } = await reviewReceiptFixture(page, true)
  await page.goto("/company/" + id)
  await button(page, "写匿名评价").click()
  await expect(page).toHaveURL("/submit?companyId=" + id)
  await submitFromFirstStep(page, title)
  await button(page, exit).click()
  await expect(page).toHaveURL("/company/" + id)
  await button(page, "写匿名评价").click()
  await expect(page).toHaveURL("/submit?companyId=" + id)
  await expect(button(page, "实习生")).toHaveAttribute("aria-pressed", "false")
  await expect(page.getByLabel("岗位", { exact: true })).toHaveValue("")
  await expect(button(page, "下一步")).toBeDisabled()
  await button(page, "实习生").click()
  await button(page, "下一步").click()
  await expect(button(page, "方向分 0 分")).toHaveAttribute("aria-pressed", "false")
  await expect(button(page, "下一步")).toBeDisabled()
  expect(writes).toHaveLength(1)
  expect(errors).toEqual([])
})

test("private long reviews gate public links, retry a cursor and restore a refreshed second page on Back", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 518 })
  const first = [
    privateReview(1, { status: "visible", shortComment: "仅本人可读的摘要" }),
    privateReview(2, { status: "hidden", canOpenPublicDetail: true }),
    privateReview(3, { status: "rejected", canOpenPublicDetail: true }),
    privateReview(4, { status: undefined, canOpenPublicDetail: undefined, title: "隐私".repeat(24) }),
    ...Array.from({ length: 8 }, (_, i) => privateReview(5 + i)),
  ]
  const calls = []
  let attempt = 0
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user: member } }
    if (url.pathname === "/api/reviews/entry-13") return { json: { review: publicCompanyReview(13) } }
    if (url.pathname !== "/api/me/reviews") return
    const cursor = url.searchParams.get("cursor")
    calls.push([request.headers()["x-sinan-form-owner"], cursor])
    if (!cursor) return { json: { reviews: first, nextCursor: "next_12" } }
    if (++attempt === 1) return { status: 503, json: {} }
    const target = privateReview(13, {
      status: "limited_visible", canOpenPublicDetail: true, helpful: 6, title: attempt === 2 ? "准备查看公开版" : "重读后的新标题",
    })
    return { json: { reviews: [first.at(-1), target], nextCursor: null } }
  })
  await page.goto("/me")
  await page.getByRole("link", { name: "我的长评价", exact: true }).press("Enter")
  await expect(page.getByText("公开版暂不可查看")).toBeVisible()
  await expect(page.getByText("状态未知")).toBeVisible()
  await expect(page.getByRole("link", { name: /查看公开版/ })).toHaveCount(0)
  await button(page, "加载更多评价").click()
  await expect(page.getByText("仅本人可读的摘要")).toBeVisible()
  await button(page, "重试加载更多").click()
  await expect(page.getByText("个人记录12", { exact: true })).toHaveCount(1)
  const card = page.getByRole("link", { name: /查看公开版/ })
  await expect(card).toContainText("部分公开")
  await expect(card).toContainText("有用 6")
  await card.focus()
  await expect(card).toBeInViewport({ ratio: 0.9 })
  const { y } = await card.boundingBox()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL("/company/" + id + "/reviews/entry-13")
  await expect(page.getByText("工作经历第 13 条", { exact: true }).first()).toBeVisible()
  const profile = page.getByRole("link", { name: "查看公司，" + company.shortName })
  await expect(profile).toHaveAttribute("href", "/company/" + id)
  expect((await profile.boundingBox()).height).toBeGreaterThanOrEqual(44)
  await expect(page.getByText("研报", { exact: true })).toHaveCount(0)
  await expect(button(page, "去公司社区讨论")).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL("/me/reviews")
  await expect(card).toContainText("重读后的新标题")
  await expectRestoredPosition(card, y)
  expect(calls).toEqual([null, "next_12", "next_12", null, "next_12"].map(cursor => [member.id, cursor]))
  const saved = await page.evaluate(() => JSON.stringify([history.state, localStorage, sessionStorage]))
  expect(saved).not.toContain("仅本人可读的摘要")
  expect(errors).toEqual([])
})

test("private long reviews drop a late page when the session changes and clear records on access errors", async ({ page }) => {
  let user = member
  let release
  const delayed = new Promise(resolve => { release = resolve })
  const calls = []
  const errors = await phone(page, async (url, request) => {
    if (url.pathname === "/api/auth/me") return { json: { user } }
    if (url.pathname !== "/api/me/reviews") return
    const owner = request.headers()["x-sinan-form-owner"]
    const cursor = url.searchParams.get("cursor")
    calls.push([owner, cursor])
    if (!cursor) return { json: { reviews: [privateReview(1, { title: owner + "的私有记录" })], nextCursor: "next" } }
    if (owner === member.id) {
      await delayed
      return { json: { reviews: [privateReview(2, { title: "上一账号的迟到记录" })], nextCursor: null } }
    }
    if (owner === "second") {
      user = { ...member, id: "third" }
      return { status: 409, json: {} }
    }
    user = null
    return { status: 401, json: {} }
  })
  await page.goto("/me/reviews")
  try {
    await button(page, "加载更多评价").click()
    await expect.poll(() => calls).toEqual([[member.id, null], [member.id, "next"]])
    user = { ...member, id: "second" }
    await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", {
      key: "sinan.auth.token", newValue: "second", storageArea: localStorage,
    })))
    await expect(page.getByText("second的私有记录")).toBeVisible()
    await expect(page.getByText(member.id + "的私有记录")).toHaveCount(0)
    const late = page.waitForResponse(response => response.url().endsWith("/me/reviews?cursor=next") && response.status() === 200)
    release()
    await late
  } finally { release() }
  await button(page, "加载更多评价").click()
  await expect(page.getByText("third的私有记录")).toBeVisible()
  await expect(page.getByText(/上一账号的迟到记录|second的私有记录/)).toHaveCount(0)
  await button(page, "加载更多评价").click()
  await expect(button(page, "登录")).toBeVisible()
  await expect(page.getByText(/的私有记录/)).toHaveCount(0)
  expect(errors).toEqual([])
})

test("work style survives login cancellation, deliberate recovery, retry and community handoff", async ({ page }) => {
  const writes = []
  const errors = await phone(page, (url, request) => {
    if (!url.pathname.endsWith("/ratings")) return
    if (request.method() === "PUT") {
      writes.push(request.postDataJSON())
      if (writes.length === 1) return { status: 503, json: { error: "本次未保存" } }
    }
    return { json: { mine: writes.at(-1) ?? null, summary: { stars: 4.6, count: 4 } } }
  })
  await page.goto("/company/" + id + "/ratings")
  await button(page, "前员工").click()
  await button(page, "总体评分 3 星").click()
  await button(page, "薪酬值得 4 星").click()
  await button(page, "马上调整").click()
  await button(page, "一线自己定").click()
  await button(page, "登录后打分").click()
  await button(page, "‹ 返回").click()
  await expect(page.getByText("已选 3 / 7")).toBeVisible()
  await expect(button(page, "接手新挑战")).toBeVisible()
  await button(page, "登录后打分").click()
  await signIn(page)
  await button(page, "恢复草稿").click()
  await expect(page.getByText("已选 3 / 7")).toBeVisible()
  await expect(button(page, "接手新挑战")).toBeVisible()
  await expect(button(page, "提交打分")).toBeDisabled()
  for (const label of ["成长空间", "直属领导", "加班真实度", "承诺兑现"]) await button(page, label + " 4 星").click()
  await expect(button(page, "提交打分")).toBeDisabled()
  await button(page, "接手新挑战").click()
  await button(page, "各自攻关").click()
  await expect(page.getByText("RFGI", { exact: true })).toBeVisible()
  expect(writes).toHaveLength(0)
  await button(page, "提交打分").click()
  await expect(page.getByText("本次未保存")).toBeVisible()
  await button(page, "提交打分").click()
  await expect(page.getByText("你的打分已计入")).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(writes[0]).toEqual(writes[1])
  expect(writes[0].workStyle).toEqual({ pace: "R", management: "F", growth: "G", collaboration: "I" })
  expect(writes[0]).toMatchObject({ stars: 3, role: "former_employee", dimensions: { growth: 4 } })
  await button(page, "去公司社区").click()
  await expect(page).toHaveURL(new RegExp("community\\?.*companyId=" + id))
  expect(errors).toEqual([])
})

async function completePersona(page) {
  await expect(page.getByRole("progressbar", { name: "答题进度" })).toBeVisible()
  for (let step = 1; step <= 12; step++) {
    await expect(page.getByText(String(step).padStart(2, "0") + " / 12", { exact: true })).toBeVisible()
    await page.getByTestId("cbti-option-0").click()
  }
  await expect(page.getByTestId("cbti-result")).toContainText("民间科学家")
}

test("CBTI guest revises a choice, shares only the public persona and can retake privately", async ({ page }) => {
  const errors = await phone(page)
  await page.addInitScript(() => {
    window.sharedPersonas = []
    Object.defineProperty(navigator, "share", { value: async data => { window.sharedPersonas.push(data) } })
  })
  await page.goto("/me")
  await page.getByTestId("cbti-me-link").click()
  await expect(page).toHaveURL(/\/cbti$/)
  await expect(tab(page, "我的")).toHaveAttribute("aria-selected", "true")
  await expect(page.getByTestId("cbti-library")).toContainText("16 种打工人")
  const api = []
  page.on("request", request => {
    const url = new URL(request.url())
    if (url.pathname.startsWith("/api/") && request.method() !== "OPTIONS") {
      api.push([request.method(), url.pathname, url.search, request.postData()])
    }
  })
  await button(page, "开始测试").click()
  await page.getByTestId("cbti-option-1").click()
  await button(page, "上一题").click()
  await completePersona(page)
  await button(page, "看看我的工牌").click()
  await expect(page.getByTestId("cbti-result")).toContainText("把吐槽做成原型")
  await expect(page.getByRole("textbox", { name: "搜索公司或品牌" })).toBeVisible()
  await expect(button(page, "示例公司，上海")).toBeVisible()
  await button(page, "分享人设").click()
  await expect(page.getByText(/不含答题记录/)).toBeVisible()
  expect(await page.evaluate(() => window.sharedPersonas)).toEqual([])
  await button(page, "分享文字").click()
  await expect(button(page, "分享文字")).toHaveCount(0)
  expect(await page.evaluate(() => window.sharedPersonas)).toEqual([{
    text: "在场 · 工位人设\n民间科学家 / RFGI\n公司给了我三个小时，我给公司整了个新项目。\n节奏快 · 自己定 · 学新东西 · 独立做",
  }])
  await button(page, "重测").click()
  await expect(page.getByText("01 / 12", { exact: true })).toBeVisible()
  await expect(page.getByTestId("cbti-result")).toHaveCount(0)
  await expect(page).toHaveURL(/\/cbti$/)
  expect(api).toEqual([["GET", "/api/companies/search", "", null]])
  expect(errors).toEqual([])
})

test("CBTI company entry compares only a complete derived profile and hides a tied profile", async ({ page }) => {
  const cbti = {
    axes: { pace: "S", management: "P", growth: "G", collaboration: "C" }, code: "SPGC",
    generatedBy: "derived", updatedAt: "2026-01-01", confidence: 0.8, title: "团队风格", summary: "协作",
  }
  const ready = { pace: true, management: true, growth: true, collaboration: true }
  let tied = false
  const errors = await phone(page, url => {
    if (url.pathname === "/api/companies/" + id) return { json: {
      company: { ...company, ratingBreakdown: { growth: 4.6 }, cbti, cbtiProgress: { minimum: 5, ready, tied } },
    } }
    if (url.pathname.endsWith("/reviews")) return { json: { reviews: [], nextCursor: null } }
  })
  await page.goto("/company/" + id)
  await page.getByTestId("cbti-company-link").click()
  await expect(page).toHaveURL(new RegExp("/cbti\\?company=" + id + "$"))
  await expect(tab(page, "公司")).toHaveAttribute("aria-selected", "true")
  await button(page, "开始测试").click()
  await completePersona(page)
  const comparison = page.getByRole("table", { name: "四项工作方式对比" })
  await expect(comparison).toContainText("公司 · SPGC")
  await expect(comparison).toContainText("我 · RFGI")
  await expect(page.getByText("1 / 4 项一致", { exact: true })).toBeVisible()
  tied = true
  await button(page, "换家公司").click()
  await button(page, "示例公司，上海").click()
  await expect(page.getByText("意见相持", { exact: true })).toBeVisible()
  await expect(comparison).toHaveCount(0)
  await button(page, "返回公司").click()
  await expect(page).toHaveURL(new RegExp("/company/" + id + "$"))
  expect(errors).toEqual([])
})

test("company submission resumes after login, validates its fields and requires a matching moderation receipt", async ({ page }) => {
  const writes = []
  let signedIn = false
  const errors = await phone(page, (url, request) => {
    if (url.pathname === "/api/auth/me" && request.headers().authorization) signedIn = true
    if (url.pathname !== "/api/companies/community-submissions") return
    const body = request.postDataJSON()
    writes.push({ body, method: request.method(), auth: request.headers().authorization })
    return { status: 201, json: { company: {
      id: "submitted", registeredName: writes.length === 1 ? "另一家公司" : body.registeredName, reviewStatus: "pending_review",
    } } }
  })
  await page.goto("/search")
  await page.getByRole("textbox", { name: "搜索公司" }).fill("新公司科技")
  await button(page, "添加公司").click()
  await button(page, "登录后添加公司").click()
  await expect(page.getByText("登录后继续添加公司")).toBeVisible()
  await signIn(page)
  const field = name => page.getByRole("textbox", { name, exact: true })
  await expect(field("公司全称")).toHaveValue("新公司科技")
  expect(signedIn).toBe(true)
  await button(page, "提交审核").click()
  await expect(page.getByRole("alert")).toContainText("主要城市")
  expect(writes).toHaveLength(0)
  await field("主要城市").fill("深圳")
  await field("所属行业").fill("软件")
  await button(page, "提交审核").click()
  await expect(page.getByRole("alert")).toBeVisible()
  await expect(page.getByText("已提交审核")).toHaveCount(0)
  expect(writes).toEqual([{ method: "POST", auth: "Bearer test-only",
    body: { registeredName: "新公司科技", city: "深圳", industry: "软件" } }])
  await button(page, "提交审核").click()
  await expect(page.getByText("已提交审核")).toBeVisible()
  await button(page, "返回公司库").click()
  await expect(page.getByTestId("company-card-" + id)).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(errors).toEqual([])
})

const signalDepartment = { id: "20000000-0000-4000-8000-000000000003", name: "平台研发" }
const signalBase = "/api/companies/" + id

async function openSignals(page, respond) {
  await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "signal-test-only"))
  const reads = []
  const errors = await phone(page, (url, req) => {
    if (url.pathname === "/api/auth/me") return { json: { user: member } }
    if (url.pathname === signalBase) return { json: { company: { ...company, ratingCount: 0, reviewCount: 0 } } }
    if (url.pathname === signalBase + "/reviews") return { json: { reviews: [], nextCursor: null } }
    if (url.pathname === signalBase + "/departments" || url.pathname === signalBase + "/sentiment") {
      reads.push({ suffix: url.pathname.slice(signalBase.length) + url.search, bearer: req.headers().authorization, method: req.method() })
    }
    return respond(url, req)
  })
  await page.goto("/company/" + id)
  await expect(button(page, "部门评价")).toHaveAttribute("aria-expanded", "false")
  await expect(button(page, "情绪趋势")).toHaveAttribute("aria-expanded", "false")
  expect(reads).toEqual([])
  return { errors, reads }
}

test("department scores load on demand, reject small groups and expose only the selected verified averages", async ({ page }) => {
  const ratings = { pay_worth: 3, growth: 4.2, leader: 4, overtime_truth: 2, promise_delivery: 3.5 }
  const visible = { ...signalDepartment, verifiedAuthorCount: 5, reviewCount: 6, ratings }
  let attempt = 0
  const { errors, reads } = await openSignals(page, url => {
    if (url.pathname !== signalBase + "/departments") return
    attempt++
    const insights = attempt === 1 ? [{ ...visible, name: "人数不足的部门", verifiedAuthorCount: 4, reviewCount: 30 }]
      : attempt === 2 ? [visible, { ...visible, id: "20000000-0000-4000-8000-000000000004", name: "技术支持",
        verifiedAuthorCount: 6, ratings: { ...ratings, growth: 3.1 } }] : []
    return { json: { companyId: id, insights } }
  })
  const toggle = button(page, "部门评价")
  const growth = page.getByLabel("成长空间，4.2 分，满分 5", { exact: true })
  await toggle.tap()
  await expect(page.getByText("暂时无法读取，请稍后重试。")).toBeVisible()
  await expect(page.getByText(/人数不足的部门/)).toHaveCount(0)
  await expect(growth).toHaveCount(0)
  await button(page, "重新加载").tap()
  await expect(page.getByText("平台研发 · 5 位有效作者 · 满分 5 分")).toBeVisible()
  await expect(growth).toBeVisible()
  await button(page, "技术支持").tap()
  await expect(page.getByText("技术支持 · 6 位有效作者 · 满分 5 分")).toBeVisible()
  await expect(page.getByLabel("成长空间，3.1 分，满分 5", { exact: true })).toBeVisible()
  await expect(growth).toHaveCount(0)
  await toggle.tap()
  await expect(toggle).toHaveAttribute("aria-expanded", "false")
  await toggle.tap()
  await expect(page.getByText("还在收集部门评价")).toBeVisible()
  await expect(page.getByText(/满 5 位符合条件的作者/)).toBeVisible()
  expect(reads).toEqual(Array(3).fill({ suffix: "/departments?insights=1", method: "GET", bearer: undefined }))
  expect(errors).toEqual([])
})

test("company trend retries invalid data and weights daily samples across Monday boundaries without filling missing weeks", async ({ page }) => {
  const points = [
    { date: "2026-12-14", score: 0, sampleCount: 2 },
    { date: "2026-12-13", score: 100, sampleCount: 3 },
    { date: "2026-12-07", score: 0, sampleCount: 1 },
    ...["2026-11-23", "2026-11-16", "2026-11-09", "2026-11-02"].map(date => ({ date, score: 64, sampleCount: 1 })),
  ]
  const events = [{ date: "2026-12-10", title: "年度计划更新", sourceUrl: "https://untrusted.example.test/event" }]
  let attempt = 0
  const { errors, reads } = await openSignals(page, url => {
    if (url.pathname !== signalBase + "/sentiment") return
    if (++attempt === 1) return { status: 503, json: {} }
    return { json: { companyId: id, points: attempt === 2 ? [...points, points[0]] : points, events } }
  })
  await button(page, "情绪趋势").tap()
  for (let i = 0; i < 2; i++) {
    await expect(page.getByText("暂时无法读取，请稍后重试。")).toBeVisible()
    await expect(page.getByText("每周情绪指数")).toHaveCount(0)
    await button(page, "重新加载").tap()
  }
  await expect(page.getByLabel("12/14 起，0 分，满分 100，2 条", { exact: true })).toBeVisible()
  await expect(page.getByLabel("12/07 起，75 分，满分 100，4 条", { exact: true })).toBeVisible()
  await expect(page.getByText(/年度计划更新/)).toBeVisible()
  await expect(page.locator('a[href*="untrusted.example.test"]')).toHaveCount(0)
  const oldest = page.getByText("11/02 起", { exact: true })
  await expect(oldest).toHaveCount(0)
  await button(page, "查看全部记录").tap()
  await expect(oldest).toBeVisible()
  await expect(page.getByText("11/30 起", { exact: true })).toHaveCount(0)
  await button(page, "收起记录").tap()
  await expect(oldest).toHaveCount(0)
  expect(reads).toEqual(Array(3).fill({ suffix: "/sentiment", method: "GET", bearer: undefined }))
  expect(errors).toEqual([])
})

test("an anonymous department review requires all five scores and submits only the selected ID and deliberate values", async ({ page }) => {
  const writes = []
  let attempts = 0
  const { errors, reads } = await openSignals(page, (url, req) => {
    if (url.pathname === signalBase + "/departments") {
      if (url.searchParams.get("insights") === "1") return { json: { companyId: id, insights: [] } }
      if (++attempts === 1) return { json: { companyId: "wrong-company", departments: [{ ...signalDepartment, name: "其他公司部门" }] } }
      return { json: { companyId: id, departments: [signalDepartment] } }
    }
    if (url.pathname === "/api/reviews" && req.method() === "POST") {
      const body = req.postDataJSON()
      writes.push({ body, owner: req.headers()["x-sinan-form-owner"], auth: req.headers().authorization })
      return { status: 201, json: { message: "评价已提交，等待审核", review: {
        ...publicCompanyReview(1), ...body, directionScore: String(body.directionScore), status: "pending_review", departmentId: null,
      } } }
    }
  })
  await button(page, "部门评价").tap()
  await button(page, "写匿名长评价").tap()
  await button(page, "实习生").tap()
  expect(attempts).toBe(0)
  await button(page, "选择部门（选填）").tap()
  await expect(page.getByText("暂时无法读取，请稍后重试。")).toBeVisible()
  await expect(button(page, "其他公司部门")).toHaveCount(0)
  await button(page, "重新加载").tap()
  await button(page, signalDepartment.name).tap()
  await expect(page.getByText(/部门不会显示在单条评价里/)).toBeVisible()
  const next = button(page, "下一步")
  await next.tap()
  await button(page, "方向分 7 分").tap()
  await button(page, "团队氛围").tap()
  await button(page, "团队氛围 9 分").tap()
  const scores = [["薪资兑现", 0], ["工作生活平衡", 4], ["管理水平", 5], ["成长空间", 8], ["诚信度", 9]]
  for (const [index, [label, score]] of scores.entries()) {
    await expect(page.getByText(new RegExp("已评 " + index + " / 5 个必填项"))).toBeVisible()
    await expect(next).toBeDisabled()
    await button(page, label + "，必填").tap()
    await button(page, label + " " + score + " 分").tap()
  }
  await expect(page.getByText(/已评 5 \/ 5 个必填项/)).toBeVisible()
  await next.tap()
  const title = "有专人带教", content = "入职后每周都有同事协助梳理计划，项目结束时会共同回顾目标和进度。"
  await page.getByLabel("一句话短评", { exact: true }).fill(title)
  await page.getByLabel("真实体验", { exact: true }).fill(content)
  await next.tap()
  await expect(page.getByText("仅用于汇总 · 平台研发")).toBeVisible()
  const submit = button(page, "提交评价")
  for (let i = 0; i < 6; i++) {
    await expect(submit).toBeDisabled()
    await page.getByTestId("submit-safety-" + i).tap()
  }
  expect(writes).toEqual([])
  await submit.tap()
  await expect(page.getByText("评价已提交，等待审核")).toBeVisible()
  expect(writes).toEqual([{ owner: member.id, auth: "Bearer signal-test-only", body: {
    companyId: id, departmentId: signalDepartment.id, authorRole: "intern", employmentStatus: "实习生",
    title, content, jobTitle: "", city: company.city, directionScore: 7, recommendToJoin: true,
    ratingDimensions: { pay_worth: 0.5, overtime_truth: 2, leader: 2.5, growth: 4, promise_delivery: 4.5 },
    questionnaire: { tags: [], salaryRange: null, collaborationScore: 9, salaryScore: 0,
      workLifeBalanceScore: 4, managementClarityScore: 5, growthScore: 8, integrityScore: 9 },
  } }])
  expect(reads.map(read => read.suffix)).toEqual(["/departments?insights=1", "/departments", "/departments"])
  expect(reads.every(read => !read.bearer && read.method === "GET")).toBe(true)
  expect(errors).toEqual([])
})

test("comment on a real review after sign-in, recover a draft, moderate and undo even when the author wrote the parent", async ({ page }) => {
  const review = publicCompanyReview(1)
  const route = "/company/" + id + "/reviews/" + review.id
  const path = "/api/reviews/" + review.id
  const entry = {
    id: "public-1", companyId: id, reviewId: review.id, type: "question", status: "visible", isMine: false,
    blockable: true, content: "这个培训具体会安排几天？", createdAt: "2026-10-01T00:00:00Z",
  }
  const content = "通常有五天的入职培训"
  const mine = { ...entry, id: "private-1", content, isMine: true, blockable: false, status: "pending_review", type: "supplement" }
  let blocked = false, pending = false, attempts = 0
  const actions = [], owners = []
  const errors = await phone(page, (url, req) => {
    if (url.pathname === path) return { json: { review } }
    if (url.pathname === path + "/discussions") {
      if (req.method() === "GET") return blocked ? { status: 404, json: {} } :
        { json: { publicDiscussions: [entry], myDiscussions: pending ? [mine] : [], nextCursor: null } }
      owners.push(req.headers()["x-sinan-form-owner"])
      if (++attempts === 1) return { status: 503, json: {} }
      pending = true
      actions.push(req.postDataJSON())
      return { status: 201, json: { discussion: mine } }
    }
    if (url.pathname.startsWith("/api/review-discussions/")) {
      owners.push(req.headers()["x-sinan-form-owner"])
      if (req.method() === "DELETE") {
        pending = false
        return { json: { discussion: { id: mine.id, status: "deleted_by_author" } } }
      }
      const data = req.postDataJSON()
      actions.push(data)
      if (data.action === "block") blocked = data.blocked
      return { json: { id: entry.id, reported: true, blocked } }
    }
  })
  await page.goto(route)
  await button(page, "查看评论").tap()
  await expect(page.getByText(entry.content)).toBeVisible()
  await button(page, "登录后写评论").tap()
  await signIn(page)
  await button(page, "写评论").tap()
  const draft = page.getByLabel("评论内容", { exact: true })
  await draft.fill("太短")
  await expect(button(page, "提交评论")).toBeDisabled()
  await draft.fill(content)
  await button(page, "提交评论").tap()
  await expect(page.getByText("无法确认结果，请刷新查看后再试。")).toBeVisible()
  await expect(draft).toHaveValue(content)
  await button(page, "提交评论").tap()
  await expect(page.getByText("评论已提交，等待审核")).toBeVisible()
  await button(page, "刷新评论").tap()
  await button(page, "删除评论").tap()
  await button(page, "确认删除").tap()
  await expect(page.getByText(content)).toHaveCount(0)
  await button(page, "举报评论").tap()
  await button(page, "垃圾广告").tap()
  await expect(page.getByText("举报已提交，等待审核")).toBeVisible()
  await button(page, "屏蔽作者").last().tap()
  await button(page, "确认屏蔽").tap()
  await expect(page.getByText(entry.content)).toHaveCount(0)
  await expect(page.getByText(review.title, { exact: true })).toHaveCount(0)
  await button(page, "撤销屏蔽").tap()
  await expect(page.getByText(entry.content)).toBeVisible()
  expect(actions).toEqual([{ type: "supplement", companyId: id, content }, { action: "report", reason: "spam" },
    { action: "block", blocked: true }, { action: "block", blocked: false }])
  expect(owners).toEqual(Array(6).fill(member.id))
  expect(errors).toEqual([])
})
