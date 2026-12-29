import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { checkRelease, readConfig } from "./check-release-config.mjs"
import { parseReceipt, releaseIdentity, verifiedBuild, verifiedBuildId } from "./verify-eas-build.mjs"
import { selectedId, submitCheckedBuild } from "./submit-testflight.mjs"
import { checkSigning } from "./verify-ipa.mjs"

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
    ({ eas }) => { eas.build.production.ios = { autoIncrement: "version" } },
    ({ eas }) => { eas.build.production.ios = { withoutCredentials: true } },
    ({ eas }) => { eas.build.production.ios = { buildConfiguration: "Debug" } },
    ({ eas }) => { eas.submit.production.ios.bundleIdentifier = "com.sinan.staging" },
    ({ eas }) => { eas.submit.production.ios.groups = ["unrequested group"] },
    ({ eas, expo }) => { eas.submit.production.ios.appleTeamId = "A"; expo.ios.appleTeamId = "B" },
    ({ eas }) => { eas.build.production.env.EXPO_PUBLIC_API_URL = "https://staging.sinanapp.cn" },
    ({ expo }) => { expo.version = "0.0.0" },
    ({ icon }) => { icon[25] = 6 },
    ({ expo }) => { expo.ios.privacyManifests.NSPrivacyCollectedDataTypes.pop() },
    ({ expo }) => {
      const manifest = expo.ios.privacyManifests
      manifest.NSPrivacyCollectedDataTypes = manifest.NSPrivacyCollectedDataTypes.filter(
        item => item.NSPrivacyCollectedDataType !== "NSPrivacyCollectedDataTypeOtherFinancialInfo")
    },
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

function buildReceipt() {
  const { expo } = fixture()
  const sha = "a".repeat(40)
  const build = {
    id: randomUUID(), app: { id: expo.extra.eas.projectId }, status: "FINISHED", platform: "IOS",
    appIdentifier: expo.ios.bundleIdentifier, appBuildVersion: expo.ios.buildNumber, isForIosSimulator: false,
    artifacts: { applicationArchiveUrl: "https://expo.dev/artifacts/eas/fixture.ipa" },
    buildProfile: "production", distribution: "STORE", appVersion: expo.version, gitCommitHash: sha,
  }
  return { build, expo, sha }
}

test("TestFlight requires one finished EAS device build for the requested project, version and commit", () => {
  const { build, expo, sha } = buildReceipt()
  assert.equal(verifiedBuildId(build, expo, sha), build.id)
  assert.equal(verifiedBuildId([build], expo, sha), build.id)
  assert.equal(verifiedBuild({ ...build, artifacts: { buildUrl: build.artifacts.applicationArchiveUrl } }, expo, sha).archive,
    build.artifacts.applicationArchiveUrl)
  assert.throws(() => verifiedBuild(build, expo, sha, randomUUID()))
  assert.throws(() => verifiedBuild(build, expo))
  assert.throws(() => parseReceipt("invalid SECRET_URL"), error => !error.message.includes("SECRET_URL"))
  for (const result of [null, [], [build, build], { ...build, id: "--latest" }, { ...build, status: "ERRORED" },
    { ...build, platform: "ANDROID" }, { ...build, buildProfile: "preview" }, { ...build, distribution: "INTERNAL" },
    { ...build, isForIosSimulator: true }, { ...build, appIdentifier: "com.other.app" },
    { ...build, appBuildVersion: "0" }, { ...build, expirationDate: "2000-01-01" }, { ...build, expirationDate: "invalid" },
    { ...build, artifacts: {} }, { ...build, artifacts: { buildUrl: "http://example.org/app.ipa" } },
    { ...build, app: undefined, project: build.app }, { ...build, app: { id: randomUUID() } },
    { ...build, gitCommitHash: undefined }, { ...build, appVersion: "0" }]) {
    assert.throws(() => verifiedBuildId(result, expo, sha))
  }
})

test("local EAS auto-increment is applied once, before and after the app.json rewrite", () => {
  const config = fixture()
  const source = structuredClone(config)
  const expected = String(Number(source.expo.ios.buildNumber) + 1)
  const read = () => releaseIdentity(config, source.expo, source.eas)
  assert.equal(read().ios.buildNumber, expected)
  config.expo.ios.buildNumber = expected
  assert.equal(read().ios.buildNumber, expected)
  config.expo.ios.buildNumber = String(Number(expected) + 1)
  assert.throws(read)
  config.expo.ios.buildNumber = expected
  config.eas.submit.production.ios.ascAppId = "6300010006"
  assert.throws(read)
})

test("submission waits for exactly the verified UUID and propagates failures without retrying", () => {
  const { build, expo, sha } = buildReceipt()
  const { id } = build
  const commands = []
  for (const args of [[], ["--latest"], [id, "--latest"], [id, id]]) assert.throws(() => selectedId(args))
  assert.equal(selectedId([id]), id)
  const invoke = (receipt, fail) => submitCheckedBuild(id, { expo, sha }, (command, args) => {
    assert.equal(command, "npx")
    commands.push(args)
    if (args.includes("build:view")) return JSON.stringify(receipt)
    if (fail) throw new Error("submission failed")
  })
  assert.throws(() => invoke({ ...build, id: randomUUID() }))
  assert.equal(commands.length, 1)
  assert.deepEqual(commands[0].slice(-3), ["build:view", id, "--json"])
  invoke(build)
  assert.deepEqual(commands.at(-1).slice(2), ["submit", "--platform", "ios", "--profile", "production", "--id", id,
    "--non-interactive", "--no-auto-testflight-setup", "--wait"])
  assert.throws(() => invoke(build, true), /submission failed/)
  assert.equal(commands.filter(args => args.includes("submit")).length, 2)
})

test("IPA distribution, certificate, profile and signed identifiers must all agree", () => {
  const { expo } = fixture()
  const signedId = "PREFIX." + expo.ios.bundleIdentifier
  const now = Date.now()
  const identity = {
    bundle: expo.ios.bundleIdentifier, number: expo.ios.buildNumber, version: expo.version, platforms: ["iPhoneOS"],
    profileId: signedId, signedId, team: "TEAM", profileTeams: ["TEAM"], signerTeam: "TEAM",
    signer: "Apple Distribution: Company (TEAM)", signerStart: now - 20, signerEnd: now + 20, profileEnd: now + 20,
    certMatch: true, deviceProfile: false, debug: false,
  }
  checkSigning(identity, expo, "TEAM", now)
  assert.throws(() => checkSigning(identity, expo, "OTHER", now))
  for (const [key, value] of Object.entries({
    bundle: "other", version: "0", number: "0", platforms: ["iPhoneSimulator"], signedId: "PREFIX.other",
    profileId: "PREFIX.*", team: "other", profileTeams: [], signerTeam: "OTHER", certMatch: false, deviceProfile: true,
    debug: true, signer: "Apple Development: Developer", signerStart: now + 1, signerEnd: now, profileEnd: now,
  })) assert.throws(() => checkSigning({ ...identity, [key]: value }, expo, "TEAM", now), key)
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
