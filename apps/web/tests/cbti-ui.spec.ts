import { expect, test } from "@playwright/test"

const id = "10000000-0000-4000-8000-000000000001"
const other = "10000000-0000-4000-8000-000000000002"
const profile = {
  code: "SPGI", generatedBy: "derived", title: "稳定节奏", summary: "独立探索", confidence: 0.7, updatedAt: "2026-12-01",
  axes: { pace: "S", management: "P", growth: "G", collaboration: "I" },
}

test("mobile CBTI keeps private answers out of invites and only scores a verified profile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  const writes: string[] = []
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/") && request.method() !== "GET") writes.push(request.method())
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async () => { throw new DOMException("denied", "NotAllowedError") },
    } })
  })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  await page.route("**/api/companies/search**", route => route.fulfill({ json: { companies: [{ id: other, name: "测试乙" }] } }))
  await page.route("**/api/companies/" + id, route => route.fulfill({ json: {
    company: { id, name: "测试甲", cbti: profile,
      cbtiProgress: { minimum: 5, ready: { pace: false, management: true, growth: true, collaboration: true }, tied: false } },
  } }))
  await page.route("**/api/companies/" + other, route => route.fulfill({ json: {
    company: { id: other, name: "测试乙", cbti: profile,
      cbtiProgress: { minimum: 5, ready: { pace: true, management: true, growth: true, collaboration: true }, tied: false } },
  } }))

  await page.goto("/cbti?company=" + id + "&extra=private")
  await expect(page.getByRole("link", { name: "返回公司" })).toHaveAttribute("href", "/company/" + id + "#cbti")
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  await button("开始测试").click()
  for (let i = 0; i < 12; i++) {
    await expect(page.getByRole("progressbar")).toHaveAttribute("value", String(i + 1))
    await page.locator(".orb-option").nth(i % 2).click()
  }
  const match = page.locator(".orb-match")
  await expect(match.getByText("测试甲 · 样本征集中")).toBeVisible()
  await expect(match.getByRole("table")).toHaveCount(0)
  await button("复制链接，问问同事").click()
  await expect(match.getByLabel("长按复制邀请链接")).toHaveValue(new URL("/company/" + id + "#cbti", page.url()).href)
  await match.getByText("怎么写？看示例").click()
  await expect(match.getByText(/虚构示例，不是该公司的评价/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await button("分享卡片").click()
  await button("复制对比链接").click()
  await expect(page.getByRole("dialog").getByLabel("长按复制")).toHaveValue(new URL("/cbti#friend=RPGC", page.url()).href)
  await expect(page.getByRole("link", { name: "保存图片" })).toHaveAttribute("download", "CBTI-RPGC.png")
  await button("关闭").click()
  await button("换家公司").click()
  await button("测试乙").click()
  await expect(match.getByText("2 / 4 项一致")).toBeVisible()
  await expect(match.locator("tbody tr")).toHaveCount(4)
  await expect(match.getByText("怎么写？看示例")).toHaveCount(0)
  expect(writes).toEqual([])
})

test("guests can explore the atlas, revise an answer and restart without saving their result", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 630 })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  await page.route("**/api/companies/search**", route => route.fulfill({ json: { companies: [] } }))
  await page.goto("/me")
  await page.getByRole("link", { name: "测测我的工位人设" }).click()
  await expect(page.locator(".orb-grid button")).toHaveCount(16)
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  await button("下一个人格").click()
  await expect(page.locator(".orb-copy h1")).toHaveText("呆呆摆烂大学生")
  await button("开始测试").click()
  const options = page.locator(".orb-option")
  await options.last().click()
  await button("上一题").click()
  await expect(options.last()).toHaveAttribute("aria-pressed", "true")
  for (let index = 0; index < 12; index++) await options.nth(index % 2).click()
  await expect(page.locator(".orb-copy h1")).toHaveText("野生项目经理")
  await page.getByText("看看我的工牌").click()
  await expect(page.locator(".orb-breakdown dt")).toHaveCount(5)
  await expect(page.locator(".orb-scores > div")).toHaveCount(4)
  await page.locator(".orb-grid button").last().click()
  await button("查看我的结果").click()
  await expect(page.locator(".orb-copy h1")).toHaveText("野生项目经理")
  await button("重测").click()
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1")
  await expect(page.locator('.orb-option[aria-pressed="true"]')).toHaveCount(0)
  await button("退出测试").click()
  await expect(button("开始测试")).toBeVisible()
  await expect(page).toHaveURL(/\/cbti$/)
})

test("mobile quiz keeps the first answer when company context arrives after starting", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 630 })
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user: null } }))
  await page.goto("/me")
  await page.getByRole("link", { name: "测测我的工位人设" }).click()
  await page.getByRole("button", { name: "开始测试" }).click()
  await page.locator(".orb-option").last().click()
  const progress = page.getByRole("progressbar")
  await expect(progress).toHaveAttribute("value", "2")

  // Deliver a late query update through the App Router without a timed sleep.
  await page.evaluate(company => history.replaceState(null, "", "?company=" + company), id)
  await expect(page.getByRole("link", { name: "返回公司" })).toHaveAttribute("href", "/company/" + id + "#cbti")
  await expect(progress).toHaveAttribute("value", "2")
  await page.getByRole("button", { name: "上一题" }).click()
  await expect(page.locator(".orb-option").last()).toHaveAttribute("aria-pressed", "true")

  await page.evaluate(company => history.replaceState(null, "", "?company=" + company + "&company=" + company), id)
  await expect(page.getByRole("link", { name: "返回我的" })).toBeVisible()
  await expect(page.locator(".orb-option").last()).toHaveAttribute("aria-pressed", "true")
})

test("company round trip restores the work style panel with a single fragment", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  const response = await page.request.get("/api/companies/search?page=1")
  expect(response.ok()).toBe(true)
  const entries: { id: string }[] = (await response.json()).companies
  const selected = entries.find(row => /^[0-9a-f-]{36}$/i.test(row.id))
  test.skip(!selected, "The offline catalog only has legacy slugs. The public quiz accepts company UUIDs.")
  const address = "/company/" + selected!.id + "#cbti"
  await page.goto(address)
  const panel = page.getByTestId("company-cbti-panel")
  await panel.getByRole("link", { name: "测测我的工位人设与匹配度" }).click()
  await page.getByRole("link", { name: "返回公司" }).click()
  await expect(page).toHaveURL(address)
  await expect(panel.getByRole("heading", { name: "公司 MBTI" })).toBeInViewport()
})

test("a private invitation compares all four axes and opens an editable, scoped forum draft", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.addInitScript(() => Object.defineProperty(navigator,"clipboard",{ value: {
    writeText: async (value: string) => document.body.dataset.copied = value,
  } }))
  await page.route("**/api/auth/me", r=>r.fulfill({json:{ user:null }}))
  await page.route("**/api/companies/search**", r=>r.fulfill({json:{ companies:[{id,name:"测试甲"}] }}))
  await page.route("**/api/forum/posts**", r=>r.fulfill({json:{posts:[],nextCursor:null}}))
  await page.route("**/api/companies/"+id,r=>r.fulfill({json:{company:{id,name:"测试甲",
    cbtiProgress:{minimum:5,ready:{pace:true,management:true,growth:false,collaboration:false},tied:false}}}}))
  await page.goto("/cbti?company="+id+"&secret=ignored#friend=SPGI")
  await page.getByRole("button",{name:"测一测，看看多合拍"}).click()
  for (let i=0;i<12;i++) await page.locator(".orb-option").nth(i%2).click()
  const pair = page.getByRole("region",{name:"好友对比"})
  await expect(pair.getByText("2 / 4 项一致")).toBeInViewport()
  await expect(pair.locator("dt")).toHaveCount(4)
  await pair.getByRole("button", { name: "换个搭子" }).click()
  await pair.getByRole("combobox", { name: "朋友的人格" }).selectOption("RPGC")
  await expect(pair.getByText("4 / 4 项一致")).toBeVisible()
  await pair.getByRole("button",{name:"发回我的工牌"}).click()
  await page.getByRole("button",{name:"复制对比链接"}).click()
  await expect(page.locator("body")).toHaveAttribute("data-copied",new URL("/cbti#friend=RPGC",page.url()).href)
  await page.getByRole("button",{name:"关闭",exact:true}).click()
  await page.getByRole("button",{name:"公司匹配",exact:true}).click()
  await expect(page.getByText("2 / 4 项达标")).toBeVisible()
  await page.getByRole("button",{name:"聊聊这里的工作方式"}).click()
  await page.getByRole("button",{name:"协作",exact:true}).click()
  const talk = page.getByRole("link",{name:"聊这个"})
  await expect(talk).toHaveAttribute("href","/company/"+id+"/community?compose=1&cbtiTopic=collaboration#forum-composer")
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.evaluate(() => history.replaceState(null, "", "/cbti" + location.hash))
  await expect(page.getByRole("link", { name: "返回我的" })).toBeVisible()
  await expect(talk).toHaveAttribute("href", "/community?compose=1&cbtiTopic=collaboration#forum-composer")
})

test("malformed or ambiguous invitation cannot inject a friend",async ({page})=>{
  await page.goto("/cbti#friend=SPGI&friend=RPGC")
  await expect(page.getByRole("button",{name:"开始测试"})).toBeVisible()
  await expect(page.getByText("朋友发来了一张工牌",{exact:false})).toHaveCount(0)
})
