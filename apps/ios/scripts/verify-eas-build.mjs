import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { isUUID, readConfig } from "./check-release-config.mjs"

// `eas build --json` returns an array. `eas build:view --json` returns one build.
export function verifiedBuildId(result, expo, sha) {
  const build = Array.isArray(result) ? (result.length === 1 && result[0]) : result
  if (!isUUID(build?.id) || build.status !== "FINISHED" || build.platform !== "IOS" ||
      build.buildProfile !== "production" || build.distribution !== "STORE") {
    throw new Error("Expected one completed production iOS store build")
  }
  if (!isUUID(expo.extra?.eas?.projectId) || build.project?.id !== expo.extra.eas.projectId ||
      build.appVersion !== expo.version || (sha && build.gitCommitHash !== sha)) {
    throw new Error("EAS project, version or commit differs from the release")
  }
  return build.id
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { expo } = readConfig()
  const { RELEASE_SHA, RELEASE_VERSION } = process.env
  if (!/^[a-f0-9]{40}$/.test(RELEASE_SHA) || RELEASE_VERSION !== expo.version) {
    throw new Error("Missing or mismatched release tag metadata")
  }
  console.log(verifiedBuildId(JSON.parse(readFileSync(0, "utf8")), expo, RELEASE_SHA))
}
