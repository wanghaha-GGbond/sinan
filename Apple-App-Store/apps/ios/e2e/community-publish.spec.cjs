const { test, expect } = require("@playwright/test")
const path = require("node:path")
const build = path.resolve(__dirname, "../.build/web-test")
const author = { id: "community-test", role: "user", trustLevel: 0, displayName: "本地测试" }
const post = {
  id: "10000000-0000-4000-8000-000000000015", companyId: "10000000-0000-4000-8000-000000000020",
  companyName: "本地测试公司", category: "experience", authorLabel: "匿名成员", createdAt: "2026-01-01T00:00:00Z",
  title: "如何参加入职培训？", content: "欢迎大家交流一下经历和想法。", status: "visible",
  isMine: false, isUseful: false, replyCount: 1, usefulCount: 0,
}
const reply = {
  id: "10000000-0000-4000-8000-000000000022", authorLabel: "匿名成员", content: "可以咨询自己的导师。",
  status: "visible", isPostAuthor: false, isMine: false,
}
const api = "/api/forum/posts/" + post.id
const thread = "/community?replyTo=" + post.id
const button = (page, name) => page.getByRole("button", { name, exact: true })

// Every API and attachment is local, including the disposable photo sample.
async function fixture(page, { guest = false, detail, postResult, photo, comments, viewer } = {}) {
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-fingerprint, x-sinan-form-owner, idempotency-key",
  }
  const errors = [], writes = [], reads = []
  if (!guest) await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "local-only"))
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname
    const send = json => route.fulfill({ headers, json })
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (req.method() === "POST" && p === "/api/auth/login") {
      guest = false
      return send({ user: author, token: "local-test" })
    }
    if (req.method() === "POST" && (p === api + "/replies" || p === "/api/forum/posts")) {
      if (req.headers()["x-sinan-form-owner"] !== author.id) errors.push("wrong owner")
      writes.push({ path: p + url.search, data: req.postDataJSON() })
      return route.fulfill({ headers, ...(postResult?.(writes.length) ?? { status: 201, json: { reply: { id: "submitted", status: "pending_review" } } }) })
    }
    if (comments && p === "/api/reviews/" + review.id + "/discussions") {
      if (req.headers()["x-sinan-form-owner"] !== (viewer?.() ?? author).id) errors.push("wrong comment owner")
      return route.fulfill({ headers, ...await comments(req) })
    }
    if (req.method() === "GET") {
      if (comments && p === "/api/reviews/" + review.id) return send({ review })
      if (comments && p === "/api/companies/" + post.companyId) return send({ company })
      if (p === "/api/auth/me") return send({ user: guest ? null : viewer?.() ?? author })
      if (p === "/api/forum/follows") return send({ companyIds: [] })
      if (p === "/api/forum/posts") return send({ posts: [], nextCursor: null })
      if (p === api) {
        reads.push({ cursor: url.searchParams.get("cursor"), target: url.searchParams.get("replyId") })
        return route.fulfill({ headers, ...(detail?.(reads.length) ?? {
          json: { post, replies: [reply], myReplies: [], nextCursor: null },
        }) })
      }
      if (p === api + "/photo" && photo) return send({ image: photo() })
      if (url.origin === "https://app.example.test") {
        if (req.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (p.startsWith("/assets/") || p.startsWith("/_expo/")) return route.fulfill({ path: path.join(build, p) })
        if (p === "/favicon.ico") return route.abort()
      }
    }
    errors.push(req.method() + " " + p)
    return route.abort()
  })
  return { errors, writes, reads }
}

for (const withdrawn of [false, true]) test("guest quote survives login when the target is " + (withdrawn ? "withdrawn" : "visible"), async ({ page }) => {
  const { writes, errors, reads } = await fixture(page, {
    guest: true,
    detail: n => ({ json: {
      post, myReplies: [], replies: n === 1 ? [reply] : [],
      focusedReply: n === 1 || withdrawn ? null : reply, nextCursor: null,
    } }),
  })
  await page.goto(thread)
  await button(page, "登录后引用回复").tap()
  await page.getByRole("textbox", { name: "邮箱", exact: true }).fill("local@example.test")
  await page.getByPlaceholder("至少 8 位字符").fill("local-test-only")
  await button(page, "登录").tap()
  const body = page.getByLabel("回复内容", { exact: true })
  await body.fill("需要提前打招呼吗？")
  expect(reads.at(-1).target).toBe(reply.id)
  expect(decodeURIComponent(page.url())).not.toContain(reply.content)
  if (withdrawn) {
    await expect(page.getByText(/引用的回复暂不可见/)).toBeVisible()
    await expect(button(page, "提交回复")).toBeDisabled()
    expect(writes).toHaveLength(0)
    await button(page, "取消引用").tap()
    await expect(body).toHaveValue("需要提前打招呼吗？")
  } else await expect(page.getByText("引用「" + reply.content + "」")).toBeVisible()
  await button(page, "提交回复").tap()
  await expect(page.getByRole("status")).toContainText("审核通过后公开")
  expect(writes).toHaveLength(1)
  expect(writes[0].data.parentReplyId).toBe(withdrawn ? undefined : reply.id)
  expect(errors).toEqual([])
})

test("retry after a failed thread refresh re-reads page one and updates the collapsed preview", async ({ page }) => {
  const latestReply = "先预约，再参加培训。"
  const { writes, reads, errors } = await fixture(page, {
    detail: n => n === 2 ? { status: 503, json: { error: "稍后再试" } } : { json: {
      post: n === 1 ? post : { ...post, latestReply, replyCount: 2 },
      replies: [reply], myReplies: [], nextCursor: n === 1 ? "older-page" : null,
    } },
  })
  await page.goto(thread)
  await page.getByLabel("回复内容", { exact: true }).fill("我的回复仍需审核。")
  await button(page, "提交回复").tap()
  await button(page, "重新加载回复").tap()
  await expect(button(page, "重新加载回复")).toHaveCount(0)
  await expect.poll(() => reads.length).toBe(3)
  expect(reads[2].cursor).toBe(null)
  await button(page, "收起讨论").tap()
  await expect(button(page, "2 条回复")).toBeVisible()
  await expect(page.getByText(new RegExp("最新回复.*" + latestReply))).toBeVisible()
  expect(writes).toHaveLength(1)
  expect(errors).toEqual([])
})

test("a contradictory photo post receipt keeps the whole draft, and whitespace-only retries reuse the original request", async ({ page }) => {
  const { writes, errors } = await fixture(page, {
    postResult: n => ({ status: 201, json: {
      post: { id: "created", status: "pending_review" }, ...(n === 1 && { error: "invalid receipt" }),
    } }),
  })
  await page.goto("/community?companyId=" + post.companyId + "&compose=1")
  await page.getByLabel("帖子标题", { exact: true }).fill(post.title)
  const body = page.getByLabel("帖子正文", { exact: true })
  await body.fill(post.content)
  const sample = await page.evaluate(() => document.createElement("canvas").toDataURL("image/png"))
  const chooser = page.waitForEvent("filechooser")
  await button(page, "添加图片").tap()
  const picker = await chooser
  await expect(button(page, "发布讨论")).toBeDisabled()
  await picker.setFiles({ name: "sample.png", mimeType: "image/png", buffer: Buffer.from(sample.split(",")[1], "base64") })
  await expect(button(page, "移除图片")).toBeVisible()
  await button(page, "发布讨论").tap()
  await expect(page.getByRole("alert")).toContainText("未能确认")
  await expect(body).toHaveValue(post.content)
  await expect(button(page, "移除图片")).toBeVisible()
  await body.fill(post.content + " ")
  await button(page, "发布讨论").tap()
  await expect(page.getByRole("status")).toContainText("审核通过后公开")
  await expect(button(page, "查看我的帖子")).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(writes[0].path).toBe("/api/forum/posts?photo=1")
  expect(writes[0].data.photo).toMatch(/^data:image\/(png|jpeg);base64,/)
  expect(writes[1]).toEqual(writes[0])
  expect(await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage]))).not.toContain("base64")
  expect(errors).toEqual([])
})

test("the reader rejects a remote photo URL and can retry a clean inline JPEG", async ({ page }) => {
  const image = await page.evaluate(() => document.createElement("canvas").toDataURL("image/jpeg"))
  let served = 0
  const { errors } = await fixture(page, {
    detail: () => ({ json: { post: { ...post, hasPhoto: true }, myReplies: [], replies: [], nextCursor: null } }),
    photo: () => served++ ? image : "https://tracking.example.test/pixel.png",
  })
  await page.goto(thread)
  await button(page, "图片暂不可用，重试").tap()
  await button(page, "展开配图").tap()
  await expect(button(page, "收起配图")).toBeVisible()
  expect(served).toBe(2)
  expect(errors).toEqual([])
})

const company = {
  id: post.companyId, name: post.companyName, shortName: post.companyName, city: "上海", industry: "软件",
  employeeStars: 4.6, ratingCount: 4, reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed",
  verifiedIdentityCount: 0, createdAt: post.createdAt, updatedAt: post.createdAt,
  legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null, registeredName: null,
  englishName: null, aliases: null, size: null, financingStage: null, website: null, logoUrl: null,
  description: null, businessStatus: null, foundedDate: null,
}
const review = {
  id: "10000000-0000-4000-8000-000000000042", companyId: company.id,
  authorRole: "former_employee", authorLabel: "匿名", employmentStatus: "intern", jobTitle: "工程师", city: null,
  title: "一段工作经历", content: "有两周入职培训。", directionScore: "8.2", usefulCount: 1, discussionCount: 0, tags: [],
  publicAuthor: { label: "匿名", role: "user", verificationLevel: "none", verifiedForCompany: false },
  status: "visible", createdAt: post.createdAt,
}
const reviewUrl = "/company/" + company.id + "/reviews/" + review.id + "?focus=discussion"
const privateText = "这是我尚未发出的培训问题"
const mine = {
  id: "review-comment", companyId: company.id, reviewId: review.id, type: "supplement",
  content: privateText, status: "pending_review", isMine: true, blockable: false, createdAt: post.createdAt,
}
const list = (myDiscussions = []) => ({ json: { publicDiscussions: [], myDiscussions, nextCursor: null } })

test("a lost review comment receipt reuses one operation across taps, refreshes and whitespace edits", async ({ page }) => {
  const writes = []
  const { errors } = await fixture(page, { comments: req => {
    if (req.method() === "GET") return writes.length ? list([{ ...mine, id: "unrelated" }]) : list()
    writes.push({ key: req.headers()["idempotency-key"], data: req.postDataJSON() })
    if (writes.length === 1) return { status: 503, json: {} }
    return { status: 200, json: { replayed: true, discussion: mine } }
  } })
  await page.goto(reviewUrl)
  await button(page, "写评论").tap()
  const body = page.getByLabel("评论内容", { exact: true })
  await body.fill(privateText)
  const submit = button(page, "提交评论")
  await submit.evaluate(node => { node.click(); node.click() })
  await expect(page.getByText("无法确认结果，请刷新查看后再试。")).toBeVisible()
  await button(page, "刷新评论").tap()
  await expect(page.getByText(privateText, { exact: true }).last()).toBeVisible()
  await expect(body).toHaveValue(privateText)
  await body.fill(privateText + " ")
  await submit.tap()
  await expect(page.getByText("评论已提交，等待审核")).toBeVisible()
  await expect(body).toHaveCount(0)
  expect(writes).toHaveLength(2)
  expect(writes[0].key).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i)
  expect(writes[0].data).toEqual({ companyId: company.id, type: "supplement", content: privateText })
  expect(writes[1]).toEqual(writes[0])
  expect(errors).toEqual([])
})

test("a changed comment gets a fresh key and a restricted replay keeps only the masked text", async ({ page }) => {
  const keys = []
  const { errors } = await fixture(page, { comments: req => {
    if (req.method() === "GET") return list()
    keys.push(req.headers()["idempotency-key"])
    if (keys.length === 1) return { status: 422, json: { error: "原提交已变化" } }
    if (keys.length === 2) return { status: 200, json: { replayed: true, discussion: { ...mine, isMine: false } } }
    return { status: 200, json: { replayed: true, discussion: { ...mine, status: "limited_visible", content: "脱敏后的评论" } } }
  } })
  await page.goto(reviewUrl)
  await button(page, "写评论").tap()
  const body = page.getByLabel("评论内容", { exact: true })
  const submit = button(page, "提交评论")
  await body.fill(privateText)
  await submit.tap()
  await expect(page.getByText(/原提交已变化/)).toBeVisible()
  await expect(body).toHaveValue(privateText)
  await body.fill(privateText + "已更新")
  await submit.tap()
  await expect(page.getByText("无法确认结果，请刷新查看后再试。")).toBeVisible()
  await expect(body).toHaveValue(privateText + "已更新")
  await submit.tap()
  await expect(page.getByText("脱敏后的评论")).toBeVisible()
  await expect(page.getByText("我的提交 · 仅自己可见")).toHaveCount(0)
  await expect(body).toHaveCount(0)
  expect(keys).toHaveLength(3)
  expect(keys[0]).not.toBe(keys[1])
  expect(keys[1]).toBe(keys[2])
  expect(errors).toEqual([])
})

test("comment text returns only to the verified author, never through storage or history", async ({ page }) => {
  let viewer = author
  const { errors } = await fixture(page, { comments: () => list(), viewer: () => viewer })
  await page.goto(reviewUrl)
  await button(page, "写评论").tap()
  await button(page, "提问").tap()
  const body = page.getByLabel("评论内容", { exact: true })
  await body.fill(privateText)
  await expect(body).toBeFocused()
  await button(page, "收起").tap()
  await expect(body).toHaveCount(0)
  await expect(button(page, "继续写评论")).toBeVisible()
  const leave = async () => {
    await button(page, "去公司社区讨论").tap()
    await expect(page).toHaveURL(/community\?companyId=/)
    expect(await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage, history.state]))).not.toContain(privateText)
  }
  await leave()
  await page.goBack()
  await button(page, "继续写评论").tap()
  await expect(body).toHaveValue(privateText)
  await expect(body).toHaveAttribute("placeholder", "有什么想进一步了解？")
  await leave()
  viewer = { ...author, id: "another-account" }
  await page.goBack()
  await expect(button(page, "写评论")).toBeVisible()
  await button(page, "写评论").tap()
  await expect(body).toHaveValue("")
  expect(errors).toEqual([])
})

test("folded community editors advertise a draft and keep the intended quote", async ({ page }) => {
  const { errors, writes } = await fixture(page)
  await page.goto(thread)
  await page.getByTestId("quote-" + reply.id).tap()
  const body = page.getByLabel("回复内容", { exact: true })
  await body.fill(privateText)
  await button(page, "收起讨论").tap()
  await button(page, "继续写回复").tap()
  await expect(body).toHaveValue(privateText)
  await button(page, "提交回复").tap()
  await expect(page.getByText(/回复已提交，审核通过后公开/)).toBeVisible()
  expect(writes).toHaveLength(1)
  expect(writes[0].data.parentReplyId).toBe(reply.id)
  expect(errors).toEqual([])
})
