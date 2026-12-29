const { test, expect } = require("@playwright/test")
const { readFileSync } = require("node:fs")
const path = require("node:path")

const build = path.resolve(__dirname, "../.build/web-test")
const id = "30000000-0000-4000-8000-000000000042"
const user = { id: "member-A", displayName: "测试同事", role: "user" }
const company = {
  id, name: "示例科技", shortName: null, city: "深圳", industry: "软件", employeeStars: null, ratingCount: 0,
  reviewStatus: "reviewable", claimedStatus: "unclaimed", source: "platform_seed", verifiedIdentityCount: 0,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
  legalRepresentative: null, registeredAddress: null, unifiedSocialCreditCode: null, registeredName: null,
  englishName: null, aliases: null, size: null, financingStage: null, website: null, logoUrl: null,
  description: null, businessStatus: null, foundedDate: null,
}
const button = (page, name) => page.getByRole("button", { name, exact: true })
const pass = { id: "test-pass", name: company.name, companyId: id, joined: false, relationship: "current", status: "verified" }
const post = { id: "reply-target", mine: false, content: "新人培训需要准备什么？", quote: null, createdAt: company.createdAt }

// No private materials or external network. Moderation is supplied by this
// fixture separately from the application, never by a client write.
async function room(page, initial = null) {
  const state = { pass: initial, writes: [], errors: [], messages: [] }
  const headers = {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST",
    "Access-Control-Allow-Headers": "authorization, content-type, x-sinan-client, x-sinan-form-owner",
  }
  page.on("pageerror", error => state.errors.push(error.message))
  await page.addInitScript(() => localStorage.setItem("sinan.auth.token", "test-local"))
  await page.route("**/*", async route => {
    const request = route.request(), method = request.method()
    const { origin, pathname } = new URL(request.url())
    const send = json => route.fulfill({ headers, json })
    if (method === "OPTIONS") return route.fulfill({ headers, status: 204 })
    if (method === "GET" && pathname === "/api/auth/me") return send({ user })
    if (method === "GET" && pathname === "/api/companies/" + id) return send({ company })
    if (pathname === "/api/workplaces/" + id) {
      if (request.headers()["x-sinan-form-owner"] !== user.id) state.errors.push("wrong owner")
      if (method === "GET") return send({ pass: state.pass, messages: state.messages, nextCursor: null })
      if (method === "POST") {
        const body = request.postDataJSON()
        state.writes.push(body)
        if (body.action === "apply") state.pass = { ...pass, status: "pending", relationship: body.relationship, position: body.position }
        if (body.action === "join" && state.pass?.status === "verified") {
          state.pass.joined = true
          state.messages = [post]
        }
        if (body.action === "write") state.messages.unshift({ ...post, id: "own", mine: true, content: body.content, quote: post.content })
        return send({ done: body.action })
      }
    }
    if (origin === "https://app.example.test" && method === "GET") {
      if (request.isNavigationRequest()) return route.fulfill({ path: path.join(build, "index.html") })
      if (/^\/(assets|_expo)\//.test(pathname)) return route.fulfill({ path: path.join(build, pathname) })
      if (pathname === "/favicon.ico") return route.abort()
    }
    state.errors.push(method + " " + pathname)
    return route.abort()
  })
  await page.goto("/company/" + id + "/colleagues")
  return state
}

async function pick(page) {
  const image = readFileSync(path.join(__dirname, "../assets/company-logos/directory-abc-ico.png"))
  const dialog = page.waitForEvent("filechooser")
  await button(page, "选择证明图片").tap()
  await (await dialog).setFiles({ name: "test-only.png", mimeType: "image/png", buffer: image })
  await expect(button(page, "放大预览")).toBeVisible()
  return "data:image/png;base64," + image.toString("base64")
}

test("former employee uploads a proof, awaits position review, explicitly joins and replies anonymously", async ({ page }) => {
  const state = await room(page)
  const submit = button(page, "提交任职认证")
  await expect(submit).toBeDisabled()
  await button(page, "曾任职").tap()
  await expect(page.getByText("离职证明", { exact: true })).toBeVisible()
  const title = page.getByLabel("申请认证的职位", { exact: true })
  await title.fill("工程师 13812345678")
  const proof = await pick(page)
  await expect(submit).toBeDisabled()
  await title.fill("产品工程师")
  await submit.tap()
  await expect(page.getByText("待核实职位 · 产品工程师")).toBeVisible()
  expect(state.writes).toEqual([{ action: "apply", relationship: "former", position: "产品工程师", proof }])
  await expect(button(page, "加入同事圈")).toHaveCount(0)
  await expect(button(page, "放大预览")).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href]))).not.toMatch(/base64|产品工程师/)
  state.pass.status = "verified"
  await button(page, "刷新同事圈").tap()
  await expect(page.getByText("已核实职位 · 产品工程师")).toBeVisible()
  await expect(page.getByText(post.content)).toHaveCount(0)
  await button(page, "加入同事圈").tap()
  await button(page, "回复").tap()
  await page.getByLabel("圈内讨论", { exact: true }).fill("带上电脑就好")
  await button(page, "匿名回复").tap()
  await expect(button(page, "删除")).toBeVisible()
  await expect(page.getByText("带上电脑就好", { exact: true })).toBeVisible()
  expect(state.writes.at(-1)).toEqual({ action: "write", parentId: post.id, content: "带上电脑就好", requestId: expect.any(String) })
  state.pass = { ...pass, joined: false, status: "revoked" }
  state.messages = []
  await button(page, "刷新同事圈").tap()
  await expect(button(page, "提交任职认证")).toBeDisabled()
  await expect(page.getByText(post.content)).toHaveCount(0)
  expect(state.errors).toEqual([])
})

test("changing relationship removes the old proof and position, employment alone can be reviewed", async ({ page }) => {
  const state = await room(page)
  const title = page.getByLabel("申请认证的职位", { exact: true })
  await button(page, "曾任职").tap()
  await title.fill("原职位")
  await pick(page)
  await button(page, "在职").tap()
  await expect(title).toHaveValue("")
  await expect(button(page, "提交任职认证")).toBeDisabled()
  const proof = await pick(page)
  await button(page, "提交任职认证").tap()
  await expect(page.getByText("在职 · 审核中", { exact: true })).toBeVisible()
  expect(state.writes).toEqual([{ action: "apply", relationship: "current", proof }])
  expect(state.errors).toEqual([])
})

test("a mismatched company membership cannot unlock another employer's room", async ({ page }) => {
  const state = await room(page, { ...pass, joined: true, companyId: "different" })
  await expect(page.getByRole("alert")).toContainText("无法确认同事圈权限")
  await expect(button(page, "匿名发布")).toHaveCount(0)
  expect(state.errors).toEqual([])
})
