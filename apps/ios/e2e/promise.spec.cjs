const { test, expect } = require("@playwright/test")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const id = "10000000-0000-4000-8000-000000000012"
const company = {
  id, name: "承诺测试", shortName: "承诺测试", city: "深圳", industry: "软件", employeeStars: null, ratingCount: 0,
  reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
  legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null, registeredName: null,
  englishName: null, aliases: null, size: null, financingStage: null, website: null, logoUrl: null,
  description: null, businessStatus: null, foundedDate: null,
}
const member = { id: "test-member", displayName: "本地测试", role: "user", trustLevel: 2 }
const button = (page, name) => page.getByRole("button", { name, exact: true })
const field = (page, name) => page.getByLabel(name, { exact: true })
const radio = (page, name) => page.getByRole("radio", { name, exact: true })
const record = {
  companyId: id, promiseDate: "2024-02-29", promiseCategory: "晋升", promiseText: "一年内有两次晋升评审。",
  outcomeStatus: "partial", outcomeText: "实际只安排了一次。", evidenceReference: "员工邮件主题摘要", evidenceType: "email",
}
const peer = {
  id: "30000000-0000-4000-8000-000000000001", companyId: id, departmentId: null,
  promiseDate: record.promiseDate, promiseCategory: record.promiseCategory, promiseText: record.promiseText,
  outcomeText: record.outcomeText, outcomeStatus: record.outcomeStatus, evidenceType: "email", createdAt: company.createdAt,
}
const mine = {
  ...peer, id: "30000000-0000-4000-8000-000000000002", promiseText: "每个季度都有培训。",
  outcomeStatus: "kept", outcomeText: "已经按计划开展。",
}

// No network, real credentials, evidence or database writes.
async function setup(page, user = member, write, browse = false) {
  const state = { errors: [], writes: [], actions: [], sessions: 0, user, blocked: false }
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, PATCH",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner, x-sinan-fingerprint",
  }
  if (user) await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "local-only"))
  await page.setViewportSize({ width: 320, height: 568 })
  page.on("pageerror", e => state.errors.push(e.message))
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname
    const send = json => route.fulfill({ headers, json })
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (req.method() === "POST" && p === "/api/auth/login") {
      state.user = member
      return send({ user: member, token: "local-only" })
    }
    if (req.method() === "POST" && p === "/api/promise-records" && write) {
      state.writes.push(req.postDataJSON())
      if (req.headers()["x-sinan-form-owner"] !== member.id) state.errors.push("wrong form owner")
      return route.fulfill({ headers, ...await write(state.writes.length) })
    }
    if (req.method() === "PATCH" && p === "/api/promise-records/" + peer.id && browse) {
      if (!state.user || req.headers().authorization !== "Bearer local-only" ||
          req.headers()["x-sinan-form-owner"] !== state.user.id) {
        state.errors.push("unbound promise action")
        return route.fulfill({ status: 409, headers, json: {} })
      }
      const action = req.postDataJSON()
      state.actions.push(action)
      if (action.action === "report") return send({ id: peer.id, reported: true })
      if (action.action === "block" && typeof action.blocked === "boolean") {
        state.blocked = action.blocked
        return send({ id: peer.id, blocked: state.blocked })
      }
    }
    if (req.method() === "GET") {
      if (p === "/api/auth/me") { state.sessions++; return send({ user: state.user }) }
      if (p === "/api/companies/" + id) return send({ company })
      if (p === "/api/companies/" + id + "/reviews") return send({ reviews: [], nextCursor: null })
      if (p === "/api/forum/posts") return send({ posts: [], nextCursor: null })
      if (p === "/api/me/promise-records") {
        if (url.searchParams.get("companyId") !== id || req.headers()["x-sinan-form-owner"] !== member.id ||
          req.headers().authorization !== "Bearer local-only") state.errors.push("not an owner-bound read")
        return send({ companyId: id, records: [{ id: "one", status: "pending_review", category: "晋升",
          date: record.promiseDate, submittedAt: "2026-01-02T00:00:00Z" }] })
      }
      if (p === "/api/promise-records") {
        if (url.searchParams.get("companyId") !== id) state.errors.push("wrong promise company")
        const records = browse ? state.blocked ? [mine] : [peer, mine] : []
        const owner = req.headers()["x-sinan-form-owner"], bearer = req.headers().authorization
        if (!state.user) {
          if (owner || bearer) state.errors.push("guest sent credentials")
          return send({ records })
        }
        if (owner !== state.user.id || bearer !== "Bearer local-only") state.errors.push("unbound promise read")
        return send({ records, myIds: browse ? [mine.id] : [] })
      }
      if (url.origin === "https://app.example.test") {
        if (req.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
        if (p.startsWith("/assets/") || p.startsWith("/_expo/")) return route.fulfill({ path: path.join(build, p) })
        if (p === "/favicon.ico") return route.abort()
      }
    }
    state.errors.push(req.method() + " " + p)
    return route.abort()
  })
  await page.goto("/company/" + id)
  await expect(button(page, "承诺")).toBeVisible()
  await expect.poll(() => state.sessions).toBeGreaterThan(0)
  const reads = state.sessions
  await button(page, "承诺").tap()
  await expect(page.getByText(browse ? peer.promiseText : "暂无公开承诺记录", { exact: true })).toBeVisible()
  if (user) expect(state.sessions).toBeGreaterThan(reads)
  else expect(state.sessions).toBe(reads)
  if (browse) return state
  await button(page, "记录承诺").tap()
  return state
}

test("guest reads moderated promise records without an extra session lookup or a write", async ({ page }) => {
  const state = await setup(page, null, undefined, true)
  await expect(page.getByText(mine.promiseText, { exact: true })).toBeVisible()
  await expect(button(page, "登录后举报或屏蔽")).toHaveCount(2)
  await expect(button(page, "举报记录")).toHaveCount(0)
  await expect(button(page, "屏蔽作者")).toHaveCount(0)
  await expect(page.getByText(record.evidenceReference)).toHaveCount(0)
  expect(state.actions).toEqual([])
  expect(state.errors).toEqual([])
})

for (const [label, reason] of [["泄露隐私", "privacy"], ["垃圾广告", "spam"]]) {
  test("report another member's promise for " + reason + " without targeting my own record", async ({ page }) => {
    const state = await setup(page, member, undefined, true)
    await expect(page.getByText(mine.promiseText, { exact: true })).toBeVisible()
    await expect(page.getByText("我的记录", { exact: true })).toHaveCount(1)
    await expect(button(page, "举报记录")).toHaveCount(1)
    await button(page, "举报记录").tap()
    await expect(button(page, label)).toBeVisible()
    expect(state.actions).toEqual([])
    await button(page, label).tap()
    await expect(page.getByText("举报已提交，等待审核", { exact: true })).toBeVisible()
    expect(state.actions).toEqual([{ action: "report", reason }])
    expect(state.writes).toEqual([])
    expect(state.errors).toEqual([])
  })
}

test("promise author blocking requires confirmation, keeps my own record and can be undone", async ({ page }) => {
  const state = await setup(page, member, undefined, true)
  const theirs = page.getByText(peer.promiseText, { exact: true })
  const own = page.getByText(mine.promiseText, { exact: true })
  await expect(button(page, "屏蔽作者")).toHaveCount(1)
  await button(page, "屏蔽作者").tap()
  await expect(button(page, "确认屏蔽")).toBeVisible()
  expect(state.actions).toEqual([])
  await button(page, "确认屏蔽").tap()
  await expect(button(page, "撤销屏蔽")).toBeVisible()
  await expect(theirs).toHaveCount(0)
  await expect(own).toBeVisible()
  await expect(button(page, "屏蔽作者")).toHaveCount(0)
  await button(page, "撤销屏蔽").tap()
  await expect(page.getByText("已取消屏蔽", { exact: true })).toBeVisible()
  await expect(theirs).toBeVisible()
  await expect(own).toBeVisible()
  await expect(button(page, "屏蔽作者")).toHaveCount(1)
  expect(state.actions).toEqual([{ action: "block", blocked: true }, { action: "block", blocked: false }])
  expect(state.errors).toEqual([])
})

test("an account change before confirmation prevents acting as another member", async ({ page }) => {
  const state = await setup(page, member, undefined, true)
  await button(page, "屏蔽作者").tap()
  state.user = { ...member, id: "second" }
  await button(page, "确认屏蔽").tap()
  await expect(page.getByText(/未能确认操作结果/)).toBeVisible()
  await expect(button(page, "撤销屏蔽")).toHaveCount(0)
  expect(state.actions).toEqual([])
  expect(state.errors).toEqual([])
})

async function fill(page) {
  await radio(page, "晋升").tap()
  await field(page, "承诺日期").fill("20240229")
  await field(page, "当时的承诺").fill(record.promiseText)
  await radio(page, "部分兑现").tap()
  await field(page, "实际结果").fill(record.outcomeText)
  await radio(page, "邮件").tap()
  await field(page, "证据摘要").fill(record.evidenceReference)
}

test("guest returns from login directly to the selected company's promise editor", async ({ page }) => {
  const state = await setup(page, null)
  await expect(field(page, "证据摘要")).toHaveCount(0)
  await button(page, "登录后继续").tap()
  await page.getByRole("textbox", { name: "邮箱", exact: true }).fill("local@example.test")
  await page.getByPlaceholder("至少 8 位字符").fill("test-only-password")
  await button(page, "登录").tap()
  await expect(field(page, "承诺日期")).toBeVisible()
  expect(new URL(page.url()).pathname).toBe("/company/" + id)
  expect(state.writes).toEqual([])
  expect(state.errors).toEqual([])
})

test("below L2 the public record is readable but employment and submission remain separate", async ({ page }) => {
  const state = await setup(page, { ...member, trustLevel: 1 })
  await expect(page.getByText("提交承诺记录需要 L2")).toBeVisible()
  await expect(field(page, "当时的承诺")).toHaveCount(0)
  await expect(button(page, "提交人工审核")).toHaveCount(0)
  await button(page, "返回承诺记录").tap()
  await expect(page.getByText("暂无公开承诺记录")).toBeVisible()
  expect(state.writes).toEqual([])
  expect(state.errors).toEqual([])
})

test("L2 validates date and privacy, protects the draft, and submits exactly once for moderation", async ({ page }) => {
  let release
  const wait = new Promise(resolve => { release = resolve })
  const state = await setup(page, member, async () => {
    await wait
    return { status: 201, json: { record: { id: "pending", status: "pending_review" } } }
  })
  try {
    const submit = button(page, "提交人工审核")
    await expect(submit).toBeDisabled()
    const date = field(page, "承诺日期")
    await date.fill("20230229")
    await expect(page.getByText(/请输入有效日期/)).toBeVisible()
    await date.fill("29991231")
    await expect(page.getByText("承诺日期不能晚于今天。")).toBeVisible()
    await fill(page)
    await expect(date).toHaveValue(record.promiseDate)
    await field(page, "证据摘要").fill("test@example.test")
    await expect(submit).toBeDisabled()
    await field(page, "证据摘要").fill(record.evidenceReference)
    await button(page, "返回承诺记录").tap()
    await button(page, "继续填写").tap()
    await expect(field(page, "证据摘要")).toHaveValue(record.evidenceReference)
    await submit.tap()
    await expect.poll(() => state.writes.length).toBe(1)
    await expect(button(page, "正在提交…")).toBeDisabled()
    await button(page, "返回承诺记录").tap()
    await expect(field(page, "实际结果")).toHaveValue(record.outcomeText)
    release()
    await expect(page.getByText("承诺记录已提交，等待审核")).toBeVisible()
    await button(page, "查看我的审核进度").tap()
    await expect(page.getByText("审核中", { exact: true })).toBeVisible()
    await expect(page.getByText("晋升 · " + record.promiseDate)).toBeVisible()
    await button(page, "查看公开记录").tap()
    await expect(page.getByText("暂无公开承诺记录")).toBeVisible()
    await expect(page.getByText(record.promiseText)).toHaveCount(0)
    expect(await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage]))).not.toContain(record.evidenceReference)
    expect(state.writes).toEqual([record])
    expect(state.errors).toEqual([])
  } finally { release() }
})

test("a mismatched receipt never implies success and switching accounts removes the draft", async ({ page }) => {
  const state = await setup(page, member, () => ({ status: 201, json: { record: { id: "stale", status: "visible" } } }))
  await fill(page)
  await button(page, "提交人工审核").tap()
  await expect(page.getByText(/上次提交结果无法确认/)).toBeVisible()
  await expect(field(page, "证据摘要")).toHaveValue(record.evidenceReference)
  await expect(page.getByText("承诺记录已提交，等待审核")).toHaveCount(0)
  state.user = { ...member, id: "second" }
  await button(page, "确认重新提交").tap()
  await expect(page.getByText(/已清除本次填写内容/)).toBeVisible()
  await button(page, "重新核验账号").tap()
  await expect(field(page, "证据摘要")).toHaveValue("")
  expect(state.writes).toHaveLength(1)
  expect(state.errors).toEqual([])
})
