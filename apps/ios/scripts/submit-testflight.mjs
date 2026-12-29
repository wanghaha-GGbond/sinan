import { execFileSync } from "node:child_process"
import { pathToFileURL } from "node:url"
import { checkRelease, isUUID, readConfig } from "./check-release-config.mjs"
import { requireLiveService } from "./check-release-service.mjs"
import { checkedRelease, parseReceipt, verifiedBuild } from "./verify-eas-build.mjs"

const cwd = new URL("../", import.meta.url)
const cli = ["--yes", "eas-cli@22.5.0"]

export function selectedId(args) {
  if (args.length !== 1 || !isUUID(args[0])) {
    throw new Error("Specify exactly one production build UUID: npm run submit:testflight -- <build-id>")
  }
  return args[0]
}

export function submitCheckedBuild(id, release, run = execFileSync) {
  const result = run("npx", [...cli, "build:view", id, "--json"], {
    cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
  })
  verifiedBuild(parseReceipt(result), release.expo, release.sha, id)
  // Fail closed instead of prompting for a different app, archive or tester group.
  run("npx", [...cli, "submit", "--platform", "ios", "--profile", "production", "--id", id,
    "--non-interactive", "--no-auto-testflight-setup", "--wait"], { stdio: "inherit", cwd })
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const id = selectedId(process.argv.slice(2))
    const config = readConfig()
    const { errors } = checkRelease(config, process.env)
    if (errors.length) throw new Error(errors.join("\n"))
    const release = checkedRelease(config, process.env)
    await requireLiveService()
    submitCheckedBuild(id, release)
    console.log("EAS Submit completed for " + id + ". Check processing in App Store Connect.")
  } catch (error) {
    console.error(error.status != null || error.signal
      ? "Release command failed or was interrupted. Check EAS before retrying."
      : error.message)
    process.exitCode = 1
  }
}
