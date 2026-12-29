const { test, expect } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const member = { id: "member", displayName: "测试成员", role: "user", trustLevel: 0 }
const companyId = "10000000-0000-4000-8000-000000000001"
const post = {
  id: "10000000-0000-4000-8000-000000000002", companyId, companyName: "示例公司", category: "question",
  title: "新团队怎么入职？", content: "想了解新人入职的团队培训流程。", status: "visible", isMine: false,
  authorLabel: "匿名成员", usefulCount: 0, isUseful: false, replyCount: 2, createdAt: "2026-01-01T00:00:00Z",
}
const reply = { id: "10000000-0000-4000-8000-000000000003", content: "会有一周的集中培训。",
  authorLabel: "匿名同事", isMine: false, isPostAuthor: false, status: "visible" }
const mine = { ...reply, id: "10000000-0000-4000-8000-000000000004", content: "也可以找导师答疑。", isMine: true }
const api = "/api/forum/posts/" + post.id
const headers = {
  "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE",
  "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-fingerprint, x-sinan-form-owner",
}

// Serve the Expo export and a private, in-memory thread. No moderation request
// or account data should ever leave this fixture.
async function fixture(page, handle, initial = member) {
  const errors = [], writes = []
  const state = { user: initial, replies: [reply, mine] }
  await page.setViewportSize({ width: 320, height: 568 })
  await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "test-only"))
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (request.method() === "GET") {
      if (url.pathname === "/api/auth/me") return route.fulfill({ headers, json: { user: state.user } })
      if (url.pathname === api) return route.fulfill(state.blocked
        ? { status: 404, headers, json: { error: "帖子暂不可见" } }
        : { headers, json: { post, replies: state.replies, myReplies: [], nextCursor: null } })
      if (url.origin === "https://app.example.test") {
        if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (url.pathname.startsWith("/_expo/") || url.pathname.startsWith("/assets/")) {
          return route.fulfill({ path: path.join(build, url.pathname) })
        }
        if (url.pathname === "/favicon.ico") return route.abort()
      }
    } else if (url.pathname.startsWith(api)) {
      const write = { method: request.method(), action: url.pathname.slice(api.length), body: request.postDataJSON() }
      writes.push(write)
      if (request.headers()["x-sinan-form-owner"] !== member.id) errors.push("wrong form owner")
      const result = handle?.(state, write, writes)
      if (result) return route.fulfill({ headers, ...result })
    }
    errors.push(request.method() + " " + url.pathname)
    return route.abort()
  })
  await page.goto("/community?replyTo=" + post.id)
  await expect(page.getByText(post.title, { exact: true })).toBeVisible()
  return { state, writes, errors, button: name => page.getByRole("button", { name, exact: true }) }
}

test("quoted replies retry the same parent and canceling the quote starts a new submission", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(globalThis.crypto, "randomUUID", { value: undefined }))
  const { button, writes, errors } = await fixture(page, (_, write, list) => {
    if (write.action !== "/replies" || write.method !== "POST") return
    if (list.length === 1) return { status: 503, json: { error: "提交结果暂时无法确认" } }
    return { status: 201, json: { reply: { id: "created-" + list.length, status: "pending_review" } } }
  })
  const body = page.getByLabel("回复内容", { exact: true })
  const content = "培训一般在线上还是线下？"
  const quote = page.getByTestId("quote-" + reply.id)
  await quote.tap()
  await expect(body).toBeFocused()
  await expect(page.getByText("引用「" + reply.content + "」")).toBeInViewport()
  await page.setViewportSize({ width: 320, height: 310 })
  for (const control of [body, button("收起键盘"), button("提交回复")]) {
    await expect.poll(async () => {
      const box = await control.boundingBox()
      return !!box && box.y >= 59 && box.y + box.height <= 310 - 62
    }).toBe(true)
  }
  await page.setViewportSize({ width: 320, height: 568 })
  await body.fill(content)
  await button("提交回复").tap()
  await expect(page.getByRole("alert")).toHaveText("提交结果暂时无法确认")
  await expect(body).toHaveValue(content)
  await button("提交回复").tap()
  await expect(page.getByRole("status")).toHaveText("回复已提交，审核通过后公开。")
  expect(writes[0].body).toEqual({ content, requestId: expect.stringMatching(/^[0-9a-f-]{36}$/i), parentReplyId: reply.id })
  expect(writes[1]).toEqual(writes[0])
  await quote.tap()
  await body.fill(content)
  await button("取消引用").tap()
  await expect(button("取消引用")).toHaveCount(0)
  await expect(body).toHaveValue(content)
  await button("提交回复").tap()
  await expect(page.getByRole("status")).toHaveText("回复已提交，审核通过后公开。")
  expect(writes[2].body).toEqual({ content, requestId: expect.any(String) })
  expect(writes[2].body.requestId).not.toBe(writes[0].body.requestId)
  expect(await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage]))).not.toContain(content)
  expect(errors).toEqual([])
})

test("reports require a valid receipt and blocking a reply author supports undo", async ({ page }) => {
  const { button, writes, errors } = await fixture(page, (state, write, list) => {
    if (write.action === "/report") return { json: { received: list.length > 1 } }
    if (write.action === "/block-author") {
      const blocked = write.method === "POST"
      state.replies = blocked ? [mine] : [reply, mine]
      return { json: { blocked } }
    }
  })
  const content = "关于这个安排，还想问一下。"
  const body = page.getByLabel("回复内容", { exact: true })
  await page.getByTestId("quote-" + reply.id).tap()
  await body.fill(content)
  await page.getByTestId("reply-menu-" + reply.id).tap()
  await button("举报回复").tap()
  await expect(button("提交举报")).toBeDisabled()
  await page.getByRole("radio", { name: "泄露隐私" }).tap()
  await button("提交举报").tap()
  await expect(page.getByRole("alert")).toBeVisible()
  await expect(page.getByText("已收到举报")).toHaveCount(0)
  await button("提交举报").tap()
  await expect(page.getByText("已收到举报")).toBeVisible()
  await button("屏蔽作者").tap()
  expect(writes).toHaveLength(2)
  await button("确认屏蔽").tap()
  await expect(page.getByText("已屏蔽作者")).toBeVisible()
  await expect(page.getByText(mine.content)).toBeVisible()
  await expect(page.getByText(reply.content)).toHaveCount(0)
  await expect(page.getByText(/引用的回复暂不可见/)).toBeVisible()
  await expect(body).toHaveValue(content)
  await expect(button("提交回复")).toBeDisabled()
  await button("撤销屏蔽").tap()
  await expect(page.getByText("已解除屏蔽")).toBeVisible()
  await expect(page.getByText(reply.content, { exact: true })).toBeVisible()
  await expect(page.getByText("引用「" + reply.content + "」")).toBeVisible()
  await expect(button("提交回复")).toBeEnabled()
  await expect(body).toHaveValue(content)
  expect(writes[0]).toEqual({ method: "POST", action: "/report", body: { replyId: reply.id, reason: "privacy" } })
  expect(writes[1]).toEqual(writes[0])
  expect(writes[2]).toEqual({ method: "POST", action: "/block-author", body: { replyId: reply.id } })
  expect(writes[3]).toEqual({ ...writes[2], method: "DELETE" })
  expect(errors).toEqual([])
})

test("only my reply offers delete and cancel never sends the action", async ({ page }) => {
  const { button, writes, errors } = await fixture(page, (state, write) => {
    if (write.method !== "DELETE") return
    state.replies = [reply]
    return { json: { deleted: true } }
  })
  const menu = page.getByTestId("reply-menu-" + mine.id)
  await menu.tap()
  await expect(button("屏蔽作者")).toHaveCount(0)
  await button("删除回复").tap()
  await button("取消").tap()
  expect(writes).toHaveLength(0)
  await menu.tap()
  await button("删除回复").tap()
  await button("确认删除").tap()
  await expect(page.getByText("已删除回复")).toBeVisible()
  await expect(page.getByText(reply.content)).toBeVisible()
  await expect(page.getByText(mine.content)).toHaveCount(0)
  expect(writes).toEqual([{ method: "DELETE", action: "", body: { replyId: mine.id } }])
  expect(errors).toEqual([])
})

test("a change of account during a post action cannot block on behalf of the new member", async ({ page }) => {
  const { button, state, writes, errors } = await fixture(page)
  await page.getByTestId("post-menu-" + post.id).tap()
  await button("屏蔽作者").tap()
  state.user = { ...member, id: "other" }
  await button("确认屏蔽").tap()
  await expect(button("刷新当前账号")).toBeVisible()
  expect(writes).toHaveLength(0)
  expect(errors).toEqual([])
})

test("the app confirms a vote with the server before changing the count", async ({ page }) => {
  const { button, errors, writes } = await fixture(page, (_, write, list) => {
    if (write.method !== "PUT" || write.action !== "/useful") return
    if (list.length === 1) return { json: { isUseful: false, usefulCount: 123 } }
    return { json: { isUseful: write.body.useful, usefulCount: write.body.useful ? 1 : 0 } }
  })
  const vote = button("赞同，0 人")
  await vote.tap()
  await expect(page.getByRole("alert")).toBeVisible()
  await expect(vote).toBeVisible()
  await vote.tap()
  await button("取消赞同，1 人").tap()
  await expect(vote).toBeVisible()
  expect(writes.map(row => row.body)).toEqual([{ useful: true }, { useful: true }, { useful: false }])
  expect(errors).toEqual([])
})

test("first-time visitors can read and must sign in before moderation", async ({ page }) => {
  const { button, errors, writes } = await fixture(page, undefined, null)
  await expect(page.getByText(reply.content)).toBeVisible()
  await expect(button("引用回复")).toHaveCount(0)
  await page.getByTestId("post-menu-" + post.id).tap()
  await expect(button("登录后举报或屏蔽")).toBeVisible()
  await expect(button("屏蔽作者")).toHaveCount(0)
  await expect(button("举报帖子")).toHaveCount(0)
  await button("关闭操作").tap()
  await expect(button("登录后回复")).toBeVisible()
  expect(writes).toHaveLength(0)
  expect(errors).toEqual([])
})

test("a long review never opens against a mismatched company", async ({ page }) => {
  const { button, errors } = await fixture(page)
  const company = {
    id: "10000000-0000-4000-8000-000000000005", name: "另一家公司", shortName: "另一家公司", city: "上海",
    industry: "软件", employeeStars: 4.6, ratingCount: 4, reviewStatus: "reviewable", claimedStatus: "unclaimed",
    source: "platform_seed", verifiedIdentityCount: 0, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
    legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null, registeredName: null,
    englishName: null, aliases: null, size: null, financingStage: null, website: null, logoUrl: null,
    description: null, businessStatus: null, foundedDate: null,
  }
  let retry = false
  await page.route("**/api/companies/" + companyId, route => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers }) : route.fulfill({ headers, json: { company: retry ? { ...company, id: companyId } : company } }))
  await page.goto("/submit?companyId=" + companyId)
  await expect(page.getByRole("alert")).toHaveText("无法加载公司，请重试或换个关键词。")
  await expect(page.getByText(company.name, { exact: true })).toHaveCount(0)
  await expect(button("下一步")).toBeDisabled()
  retry = true
  await button("重新加载").tap()
  await expect(page.getByText(company.name, { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test("when a blocked post becomes unavailable its direct link still permits undo", async ({ page }) => {
  const { button, writes, errors } = await fixture(page, (state, write) => {
    if (write.action !== "/block-author") return
    state.blocked = write.method === "POST"
    return { json: { blocked: state.blocked } }
  })
  await page.getByTestId("post-menu-" + post.id).tap()
  await button("屏蔽作者").tap()
  await button("确认屏蔽").tap()
  await expect(button("返回社区")).toBeVisible()
  await expect(page.getByText(post.title)).toHaveCount(0)
  await button("撤销屏蔽").tap()
  await expect(page.getByText(post.title)).toBeVisible()
  await expect(page.getByText("已解除屏蔽")).toBeVisible()
  expect(writes).toEqual([
    { action: "/block-author", method: "POST", body: {} },
    { action: "/block-author", method: "DELETE", body: {} },
  ])
  expect(errors).toEqual([])
})
