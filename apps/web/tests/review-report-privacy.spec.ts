import { expect, test, type Locator, type Page, type Request } from "@playwright/test"

const reviewId = "review-1"
const detail = "/company/northstar-tech/reviews/" + reviewId
const endpoint = "/api/reviews/" + reviewId + "/reports"
const legacyKey = "sinan_review_reports_cache"
const alice = "report-reader-a"
const bob = "report-reader-b"
const note = "仅用于本次举报的补充说明"
const report = {
  id: "72000000-0000-4000-8000-000000000001",
  status: "open",
  createdAt: "2026-06-15T08:00:00.000Z",
}
const accepted = { status: 201, json: { ...report, reason: "privacy" } }
type Reply = { status: number; json: object }

test.use({ viewport: { width: 320, height: 568 }, serviceWorkers: "block" })

// Scroll the control clear of the sticky mobile tab bar before tapping.
async function press(control: Locator) {
  await control.evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }))
  await control.click()
}

// Only the public, database-free Next.js fixture and its assets use loopback.
// Neither an account lookup nor a write may reach a running API.
async function fixture(page: Page, viewer: string | null, respond: (attempt: number) => Reply | Promise<Reply>) {
  const writes: Request[] = []
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return route.abort()
    if (request.method() === "POST" && url.pathname === endpoint) {
      writes.push(request)
      const reply = await respond(writes.length)
      // Switching accounts can abort the original fetch during the mock delay.
      if (request.failure()) return route.abort()
      return route.fulfill(reply)
    }
    if (request.method() !== "GET") return route.abort()
    if (url.pathname === "/api/auth/me") {
      return route.fulfill({ json: { user: viewer ? { id: viewer, role: "user" } : null } })
    }
    if (url.pathname === "/api/forum/notifications") {
      return route.fulfill({ json: { items: [], nextCursor: null, unreadCount: 0 } })
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: {} })
    return route.continue()
  })

  const entry = page.getByTestId("report-button-" + reviewId)
  const form = page.getByTestId("report-form-" + reviewId)
  const reason = form.getByRole("radio", { name: "泄露个人隐私或商业秘密" })
  const detailBox = form.getByRole("textbox", { name: "补充说明" })
  const submit = form.getByTestId("report-submit-" + reviewId)
  const receipt = page.getByTestId("report-submitted-" + reviewId)
  await page.goto(detail)
  await expect(entry).toBeEnabled()

  async function compose(text = note) {
    await press(entry)
    await expect(submit).toBeDisabled()
    await expect(form.getByRole("radio", { checked: true })).toHaveCount(0)
    await expect(detailBox).toHaveValue("")
    await press(reason)
    await detailBox.fill(text)
  }

  async function switchTo(account: string) {
    viewer = account
    const checked = page.waitForResponse(response => new URL(response.url()).pathname === "/api/auth/me")
    await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", {
      key: "sinan.web.session-change", newValue: "refresh", storageArea: localStorage,
    })))
    await (await checked).finished()
    await expect(entry).toBeEnabled()
    await expect(form).toHaveCount(0)
    await expect(receipt).toHaveCount(0)
  }

  return {
    writes, entry, form, reason, detailBox, submit, receipt, compose, switchTo,
    changeWithoutNotice(account: string | null) { viewer = account },
  }
}

async function expectPrivate(page: Page) {
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state, location.href]))
  expect(stored).not.toContain(legacyKey)
  expect(stored).not.toContain(note)
  expect(stored).not.toContain(report.id)
}

test("an old shared report cache and another account's unsubmitted form never identify the current reader", async ({ page }) => {
  await page.addInitScript(({ key, reviewId, old }) => {
    localStorage.setItem(key, JSON.stringify({ [reviewId]: old }))
    localStorage.setItem("unrelated-setting", "preserved")
  }, { key: legacyKey, reviewId, old: { ...report, reviewId, reason: "rumor", note } })
  const ui = await fixture(page, bob, () => accepted)
  await expect(ui.receipt).toHaveCount(0)
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), legacyKey)).toBeNull()
  expect(await page.evaluate(() => localStorage.getItem("unrelated-setting"))).toBe("preserved")
  await ui.compose()
  await expect(ui.reason).toBeChecked()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expectPrivate(page)
  await ui.switchTo(alice)
  await press(ui.entry)
  await expect(ui.detailBox).toHaveValue("")
  await expect(ui.form.getByRole("radio", { checked: true })).toHaveCount(0)
  await expect(ui.submit).toBeDisabled()
  expect(ui.writes).toHaveLength(0)
})

test("a delayed report acknowledgement cannot mark another reader's review or replace their note", async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const ui = await fixture(page, alice, async attempt => {
    if (attempt === 1) await held
    return accepted
  })
  await ui.compose()
  try {
    await ui.submit.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
    await expect.poll(() => ui.writes.length).toBe(1)
    await expect(ui.submit).toBeDisabled()
    await expect(ui.submit).toHaveText("正在提交…")
    await expect(ui.detailBox).toBeDisabled()
    await expect(ui.receipt).toHaveCount(0)
    await ui.switchTo(bob)
    await ui.compose("另一位读者的说明")
  } finally { release() }
  await (await ui.writes[0].response())?.finished()
  await expect(ui.detailBox).toHaveValue("另一位读者的说明")
  await expect(ui.receipt).toHaveCount(0)
  await press(ui.submit)
  await expect(ui.receipt).toHaveText("已举报")
  expect(ui.writes.map(request => request.headers()["x-sinan-form-owner"])).toEqual([alice, bob])
  expect(ui.writes.map(request => request.postDataJSON())).toEqual([
    { reason: "privacy", note }, { reason: "privacy", note: "另一位读者的说明" },
  ])
  await ui.switchTo(alice)
  await expectPrivate(page)
})

test("missed account and sign-out events invalidate the report instead of replaying it on refresh", async ({ page }) => {
  const ui = await fixture(page, alice, attempt => attempt < 3
    ? { status: attempt === 1 ? 409 : 401, json: { error: "session changed" } }
    : accepted)
  // The shared cookie can change even when neither tab received an event.
  for (const [index, next] of [bob, null].entries()) {
    await ui.compose(note + index)
    ui.changeWithoutNotice(next)
    const refreshed = page.waitForResponse(response => new URL(response.url()).pathname === "/api/auth/me")
    await press(ui.submit)
    await (await refreshed).finished()
    await expect(ui.entry).toBeEnabled()
    await expect(ui.form).toHaveCount(0)
    await expect(ui.receipt).toHaveCount(0)
    expect(ui.writes).toHaveLength(index + 1)
  }
  await ui.compose("访客重新填写")
  await press(ui.submit)
  await expect(ui.receipt).toHaveText("已举报")
  expect(ui.writes.map(request => request.headers()["x-sinan-form-owner"])).toEqual([alice, bob, "guest"])
  expect(ui.writes[2].postDataJSON()).toEqual({ reason: "privacy", note: "访客重新填写" })
  await expectPrivate(page)
})

test("report retries retain the original reason and note until a matching receipt is confirmed", async ({ page }) => {
  const replies = [
    { status: 503, json: { error: "service unavailable" } },
    { status: 200, json: accepted.json },
    { status: 201, json: { ...accepted.json, reviewId: "review-19" } },
    { status: 201, json: { ...accepted.json, reason: "rumor" } },
  ]
  const ui = await fixture(page, alice, attempt => replies[attempt - 1] ?? accepted)
  await ui.compose()
  for (const [index] of replies.entries()) {
    const response = page.waitForResponse(result => new URL(result.url()).pathname === endpoint)
    await press(ui.submit)
    await (await response).finished()
    await expect(ui.form.getByRole("alert")).toHaveText(index === 0 ? "举报暂时无法提交，请稍后重试。" : "未能确认举报结果，请重试。")
    await expect(ui.submit).toBeEnabled()
    await expect(ui.receipt).toHaveCount(0)
    await expect(ui.reason).toBeChecked()
    await expect(ui.detailBox).toHaveValue(note)
  }
  await press(ui.submit)
  await expect(ui.receipt).toHaveText("已举报")
  await expect(ui.form).toHaveCount(0)
  expect(ui.writes).toHaveLength(replies.length + 1)
  for (const request of ui.writes) {
    expect(request.postDataJSON()).toEqual({ reason: "privacy", note })
    expect(request.headers()["x-sinan-form-owner"]).toBe(alice)
    expect(request.headers()["x-sinan-fingerprint"]).toBeUndefined()
  }
  await expectPrivate(page)
})

for (const viewer of [alice, null]) {
  test("a duplicate report hides the original reason for " + (viewer ? "a member" : "a visitor"), async ({ page }) => {
    const ui = await fixture(page, viewer, () => ({
      status: 200,
      json: { ...report, reviewId, status: "reviewing", alreadyReported: true, ...(viewer && { reason: "rumor" }) },
    }))
    await ui.compose()
    await press(ui.submit)
    await expect(ui.receipt).toHaveText(viewer ? "已举报，无需重复提交" : "已收到举报")
    await expect(ui.receipt).toHaveAttribute("role", "status")
    await expect(ui.form).toHaveCount(0)
    expect(ui.writes).toHaveLength(1)
    const headers = ui.writes[0].headers()
    expect(headers["x-sinan-form-owner"]).toBe(viewer ?? "guest")
    if (!viewer) expect(headers["x-sinan-fingerprint"]).toBeTruthy()
    await expectPrivate(page)
  })
}

test("a helpful vote belongs to its reader and an invalid acknowledgement never changes the mark", async ({ page }) => {
  const ui = await fixture(page, alice, () => accepted)
  const mark = page.getByTestId("like-review-" + reviewId)
  const owners: (string | undefined)[] = []
  await page.route("**/api/reviews/" + reviewId + "/useful", route => {
    const request = route.request()
    owners.push(request.headers()["x-sinan-form-owner"])
    return route.fulfill({ json: { usefulCount: 11, isUsefulByCurrentUser: owners.length === 1 } })
  })
  await expect(mark).toHaveAttribute("aria-pressed", "false")
  await press(mark)
  await expect(mark).toHaveAttribute("aria-pressed", "true")
  await ui.switchTo(bob)
  await expect(mark).toHaveAttribute("aria-pressed", "false")
  await press(mark)
  await expect(page.getByText("未能确认标记结果，请刷新后重试", { exact: true })).toBeVisible()
  await expect(mark).toHaveAttribute("aria-pressed", "false")
  expect(owners).toEqual([alice, bob])
})
