import assert from "node:assert/strict"
import test from "node:test"
import { randomUUID } from "node:crypto"
import { readConfig } from "./check-release-config.mjs"
import { diagnose } from "./release-doctor.mjs"

test("offline reports never call out, allow CI placeholders or expose settings", async () => {
  const config = readConfig()
  delete config.expo.extra?.eas?.projectId
  delete config.eas.submit.production.ios.ascAppId
  let calls = 0
  const report = await diagnose(config, {
    EXPO_PUBLIC_APP_FILING_NUMBER: "CI-PENDING", EXPO_TOKEN: "protected-example",
    EXPO_PUBLIC_SUPPORT_EMAIL: "private-address@example.test", CI: "true",
  }, { send: () => { calls++ } })
  assert.equal(calls, 0)
  assert.equal(report.checksPassed, false)
  assert.equal(report.service, null)
  for (const field of ["projectId", "ascAppId", "APP_FILING_NUMBER", "SUPPORT_EMAIL"]) {
    assert.ok(report.errors.some(error => error.includes(field)), field)
  }
  assert.doesNotMatch(JSON.stringify(report), /protected-example|private-address/)
})

test("a simulated complete configuration does not verify signing or excuse failed live checks", async () => {
  const config = readConfig()
  config.expo.extra = { eas: { projectId: randomUUID() } }
  config.eas.submit.production.ios.ascAppId = "6300010005"
  const env = { EXPO_PUBLIC_APP_FILING_NUMBER: "京ICP备2026000100号-1A" }
  const offline = await diagnose(config, env)
  assert.equal(offline.checksPassed, true)
  assert.ok(offline.unverified.some(item => item.includes("签名")))
  const online = await diagnose(config, env, { online: true, send: async () => new Response("", { status: 503 }) })
  assert.equal(online.service.length, 8)
  assert.equal(online.checksPassed, false)
  assert.ok(online.service.every(row => row.error === "HTTP 503"))
})
