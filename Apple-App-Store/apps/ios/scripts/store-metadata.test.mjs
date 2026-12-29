import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8").replaceAll("\r\n", "\n")
const { expo } = JSON.parse(read("app.json"))
const { build } = JSON.parse(read("eas.json"))

// Check the exact plain-text blocks copied into App Store Connect.
test("简体中文商店字段长度与关键词 UTF-8 字节数", t => {
  const limits = {
    名称: 30, 副标题: 30, 关键词: 100, 宣传文本: 170,
    描述: 4000, 此版本的新内容: 4000, 审核备注: 4000,
  }
  const sections = read("store/zh-Hans.md").split(/^## /m).slice(1)
  const fields = new Map()
  for (const section of sections) {
    const name = section.split("\n", 1)[0]
    const blocks = [...section.matchAll(/^```text\n([\s\S]*?)\n```$/gm)]
    assert.equal(blocks.length, 1, name)
    assert.ok(!fields.has(name), "重复字段 " + name)
    const value = blocks[0][1]
    fields.set(name, value)
    const chars = Array.from(value).length
    const bytes = Buffer.byteLength(value, "utf8")
    const limit = limits[name]
    t.diagnostic(name + " " + chars + " 字符，" + bytes + " 字节")
    assert.ok(chars > 0 && chars <= limit, name + " 字符超限或为空")
    assert.equal(value, value.trim(), name)
    if (limit <= 170) assert.doesNotMatch(value, /[\r\n]/, name)
    if (name === "关键词") assert.ok(bytes <= limit, "关键词 UTF-8 超过 100 字节")
  }
  assert.deepEqual([...fields.keys()].sort(), Object.keys(limits).sort())
  assert.equal(fields.get("名称"), expo.name)
  assert.ok(Array.from(expo.name).length >= 2, "名称至少 2 字符")
  const keywords = fields.get("关键词")
  assert.doesNotMatch(keywords, /[，、\s]/, "关键词请用半角逗号分隔")
  const terms = keywords.split(",")
  assert.ok(terms.every(Boolean) && new Set(terms).size === terms.length, "存在空关键词或重复关键词")
})

test("上架清单的应用标识和候选网址与正式配置一致", () => {
  const checklist = read("store/README.md")
  for (const value of [expo.version, expo.ios.bundleIdentifier, expo.ios.deploymentTarget]) {
    assert.ok(checklist.includes("`" + value + "`"), "请核对上架清单中的 " + value)
  }
  const origin = build.production.env.EXPO_PUBLIC_API_URL
  const urls = [...checklist.matchAll(/\| (https?:\/\/\S+) \|/g)].map(match => match[1])
  assert.deepEqual(urls.sort(), ["/support", "/legal/privacy", "/legal/terms"].map(path => origin + path).sort())
})

test("隐私表涵盖当前清单中的所有数据类型与声明", () => {
  const manifest = expo.ios.privacyManifests
  const types = manifest.NSPrivacyCollectedDataTypes
  const listed = [...read("store/privacy.md").matchAll(/\| `([A-Za-z]+)` \|/g)]
    .map(match => "NSPrivacyCollectedDataType" + match[1])
  assert.deepEqual(listed.sort(), types.map(item => item.NSPrivacyCollectedDataType).sort())
  assert.equal(manifest.NSPrivacyTracking, false)
  for (const item of types) {
    const name = item.NSPrivacyCollectedDataType
    assert.equal(item.NSPrivacyCollectedDataTypeLinked, true, name)
    assert.equal(item.NSPrivacyCollectedDataTypeTracking, false, name)
    assert.deepEqual(item.NSPrivacyCollectedDataTypePurposes, ["NSPrivacyCollectedDataTypePurposeAppFunctionality"], name)
  }
})
