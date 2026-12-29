import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { checkRelease, readConfig } from "./check-release-config.mjs"
import { verifiedBuildId } from "./verify-eas-build.mjs"

// In-memory shape fixtures. No credentials, network requests or EAS calls.
const production = {
  EXPO_PUBLIC_API_URL: "https://sinanapp.cn",
  EXPO_PUBLIC_LAUNCH_SCOPE_ONLY: "true",
  EXPO_PUBLIC_DEMO_RATINGS: "false",
  EXPO_PUBLIC_APP_FILING_NUMBER: "京ICP备2026000100号-1A",
}
const ci = { ...production, EXPO_PUBLIC_API_URL: "https://api.example.test", EXPO_PUBLIC_APP_FILING_NUMBER: "CI-PENDING" }
function fixture() {
  const config = readConfig()
  config.expo.extra = { eas: { projectId: randomUUID() } }
  config.eas.submit.production.ios.ascAppId = "6300010005"
  return config
}

test("CI can report missing identifiers, production cannot use CI fixtures", () => {
  const config = fixture()
  assert.deepEqual(checkRelease(config, production), { warnings: [], errors: [] })
  delete config.expo.extra
  delete config.eas.submit.production.ios.ascAppId
  const result = checkRelease(config, ci, true)
  assert.deepEqual(result.errors, [])
  assert.equal(result.warnings.length, 3)
  const { errors } = checkRelease(config, ci)
  for (const key of ["projectId", "ascAppId", "API_URL", "APP_FILING_NUMBER"]) {
    assert.ok(errors.some(message => message.includes(key)), key)
  }
})

test("invalid origins, test markers, disabled scoping and invalid support are rejected", () => {
  const config = fixture()
  for (const [name, values] of Object.entries({
    EXPO_PUBLIC_API_URL: [undefined, "http://sinanapp.cn", "https://127.0.0.1", "https://staging.sinanapp.cn",
      "https://sinanapp.cn.example.test", "https://user@sinanapp.cn", "https://sinanapp.cn/?test=1"],
    EXPO_PUBLIC_APP_FILING_NUMBER: [undefined, "CI-PENDING", "0000-1", "示例00000-1A"],
    EXPO_PUBLIC_SUPPORT_EMAIL: ["support@example.com", "help@test.invalid", "not an email"],
    EXPO_PUBLIC_LAUNCH_SCOPE_ONLY: [undefined, "false"],
    EXPO_PUBLIC_DEMO_RATINGS: ["true", "1"],
    EXPO_NO_CLIENT_ENV_VARS: ["1"],
  })) {
    for (const value of values) {
      assert.ok(checkRelease(config, { ...production, [name]: value }).errors.length, name)
    }
  }
})

test("EAS profiles, project, version, icon and privacy match the app", () => {
  for (const mutate of [
    ({ expo }) => { expo.extra.eas.projectId = "00000000-0000-4000-8000-000000000000" },
    ({ eas }) => { eas.submit.production.ios.ascAppId = "1234567890" },
    ({ eas }) => { eas.build.production.env.EXPO_NO_DOTENV = "0" },
    ({ eas }) => { eas.build.production.ios = { env: { EXPO_PUBLIC_DEMO_RATINGS: "true" } } },
    ({ eas }) => { eas.build.production.ios = { distribution: "internal" } },
    ({ eas }) => { eas.build.production.env.EXPO_PUBLIC_API_URL = "https://staging.sinanapp.cn" },
    ({ expo }) => { expo.version = "0.0.0" },
    ({ icon }) => { icon[25] = 6 },
    ({ expo }) => { expo.ios.privacyManifests.NSPrivacyCollectedDataTypes.pop() },
    ({ expo }) => { expo.ios.privacyManifests.NSPrivacyAccessedAPITypes.pop() },
    ({ expo }) => { expo.ios.privacyManifests.NSPrivacyTracking = true },
    ({ expo }) => { expo.plugins.find(entry => entry[0] === "expo-image-picker")[1].cameraPermission = "unused" },
    ({ expo }) => { expo.ios.infoPlist = { NSFaceIDUsageDescription: "unused" } },
  ]) {
    const config = fixture()
    mutate(config)
    assert.ok(checkRelease(config, production).errors.length, String(mutate))
  }
})

test("EAS hook skips simulator and internal preview only, CI flags cannot relax a production worker", () => {
  const run = (profile, args) => spawnSync(process.execPath, ["scripts/check-release-config.mjs", ...args], {
    cwd: new URL("../", import.meta.url), encoding: "utf8",
    env: { CI: "true", ...ci, EAS_BUILD_PROFILE: profile },
  })
  for (const profile of ["simulator", "preview"]) assert.equal(run(profile, ["--eas"]).status, 0)
  assert.equal(run("", ["--ci"]).status, 0)
  assert.equal(run("unknown", ["--eas"]).status, 1)
  for (const args of [[], ["--ci"], ["--eas"]]) {
    const result = run("production", args)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /APP_FILING_NUMBER/)
  }
})

test("TestFlight requires one finished iOS build for the requested project, version and commit", () => {
  const { expo } = fixture()
  const sha = "a".repeat(40)
  const build = {
    id: randomUUID(), project: { id: expo.extra.eas.projectId }, status: "FINISHED", platform: "IOS",
    buildProfile: "production", distribution: "STORE", appVersion: expo.version, gitCommitHash: sha,
  }
  assert.equal(verifiedBuildId(build, expo, sha), build.id)
  assert.equal(verifiedBuildId([build], expo, sha), build.id)
  for (const result of [null, [], [build, build], { ...build, id: "--latest" }, { ...build, status: "ERRORED" },
    { ...build, platform: "ANDROID" }, { ...build, buildProfile: "preview" }, { ...build, distribution: "INTERNAL" },
    { ...build, project: { id: randomUUID() } }, { ...build, gitCommitHash: undefined }, { ...build, appVersion: "0" }]) {
    assert.throws(() => verifiedBuildId(result, expo, sha))
  }
})

test("city suggestions cannot silently enable background or precise location", () => {
  const config = fixture()
  const [, options] = config.expo.plugins.find(entry => entry[0] === "expo-location")
  for (const field of ["locationAlwaysPermission", "locationAlwaysAndWhenInUsePermission", "motionUsagePermission", "isIosBackgroundLocationEnabled"]) {
    options[field] = true
    assert.ok(checkRelease(config, production).errors.some(error => error.includes("city suggestions")))
    options[field] = false
  }
  delete config.expo.ios.infoPlist.NSLocationDefaultAccuracyReduced
  assert.ok(checkRelease(config, production).errors.some(error => error.includes("city suggestions")))
})
