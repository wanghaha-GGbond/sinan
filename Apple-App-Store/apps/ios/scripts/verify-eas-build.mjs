import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { isUUID, readConfig } from "./check-release-config.mjs"

const validSha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value)
const cwd = new URL("../", import.meta.url)
const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim()

// With appVersionSource=local the CLI increments app.json before packing it.
// A clean checkout still has the base number, the build runner has base + 1.
export function releaseIdentity(config, sourceExpo, sourceEas) {
  const { expo, eas } = config
  const base = sourceExpo.ios?.buildNumber
  if (!/^[1-9]\d*$/.test(base) || !Number.isSafeInteger(Number(base) + 1)) {
    throw new Error("Invalid source iOS build number")
  }
  const number = String(Number(base) + 1)
  const target = sourceEas.submit?.production?.ios
  if (sourceExpo.version !== expo.version || sourceExpo.extra?.eas?.projectId !== expo.extra?.eas?.projectId ||
      sourceExpo.ios.bundleIdentifier !== expo.ios.bundleIdentifier ||
      ![base, number].includes(expo.ios.buildNumber) ||
      target?.ascAppId !== eas.submit?.production?.ios?.ascAppId ||
      target?.appleTeamId !== eas.submit?.production?.ios?.appleTeamId) {
    throw new Error("Local release identity differs from the Git commit")
  }
  return { ...expo, ios: { ...expo.ios, buildNumber: number } }
}

export function checkedRelease(config, env) {
  const sha = git("rev-parse", "HEAD")
  if (!validSha(sha) || (env.RELEASE_SHA !== undefined && env.RELEASE_SHA !== sha) ||
      (env.RELEASE_VERSION !== undefined && env.RELEASE_VERSION !== config.expo.version)) {
    throw new Error("Missing or mismatched release commit or version")
  }
  const source = file => JSON.parse(git("show", sha + ":apps/ios/" + file))
  return { sha, expo: releaseIdentity(config, source("app.json").expo, source("eas.json")) }
}

// eas-cli 22.5.0 BuildFragment uses app.id, not project.id. Build returns
// a one-element array and build:view returns a single object.
export function verifiedBuild(result, expo, sha, expectedId) {
  const build = Array.isArray(result) ? (result.length === 1 && result[0]) : result
  if (!isUUID(build?.id) || (expectedId !== undefined && build.id !== expectedId) ||
      build.status !== "FINISHED" || build.platform !== "IOS" || build.isForIosSimulator === true ||
      build.buildProfile !== "production" || build.distribution !== "STORE") {
    throw new Error("Expected one completed production iOS device store build with the requested ID")
  }
  if (!validSha(sha) || !isUUID(expo.extra?.eas?.projectId) || build.app?.id !== expo.extra.eas.projectId ||
      build.appIdentifier !== expo.ios.bundleIdentifier || build.appVersion !== expo.version ||
      build.appBuildVersion !== expo.ios.buildNumber || build.gitCommitHash !== sha) {
    throw new Error("EAS project, bundle ID, version, build number or commit differs from the release")
  }
  if (build.expirationDate != null && !(Date.parse(build.expirationDate) > Date.now())) {
    throw new Error("EAS build has expired or has an invalid expiration date")
  }
  const archive = build.artifacts?.applicationArchiveUrl || build.artifacts?.buildUrl
  if (typeof archive !== "string" || !URL.canParse(archive) || new URL(archive).protocol !== "https:") {
    throw new Error("Missing HTTPS application archive on EAS")
  }
  return { id: build.id, archive }
}

export function verifiedBuildId(result, expo, sha) {
  return verifiedBuild(result, expo, sha).id
}

export function parseReceipt(text) {
  // A bad CLI response can contain signed artifact URLs. Never echo it into logs.
  try { return JSON.parse(text) } catch { throw new Error("Invalid EAS build receipt") }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.env.RELEASE_SHA || !process.env.RELEASE_VERSION) throw new Error("Missing release tag metadata")
  const { expo, sha } = checkedRelease(readConfig(), process.env)
  console.log(verifiedBuildId(parseReceipt(readFileSync(0, "utf8")), expo, sha))
}
