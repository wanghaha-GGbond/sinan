import { execFileSync } from "node:child_process"
import { checkRelease, isUUID, readConfig } from "./check-release-config.mjs"
import { requireLiveService } from "./check-release-service.mjs"
import { verifiedBuildId } from "./verify-eas-build.mjs"

const [id, ...extra] = process.argv.slice(2)
if (!isUUID(id) || extra.length) {
  console.error("Specify exactly one completed production build UUID: npm run submit:testflight -- <build-id>")
  process.exit(1)
}
const config = readConfig()
const { errors } = checkRelease(config, process.env)
if (errors.length) {
  for (const error of errors) console.error("error: " + error)
  process.exit(1)
}
await requireLiveService()
const cwd = new URL("../", import.meta.url)
const cli = ["--yes", "eas-cli@22.5.0"]
const result = execFileSync("npx", [...cli, "build:view", id, "--json"], { cwd, encoding: "utf8" })
const sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" }).trim()
if (verifiedBuildId(JSON.parse(result), config.expo, sha) !== id) throw new Error("Unexpected build ID")
execFileSync("npx", [...cli, "submit", "--platform", "ios", "--profile", "production", "--id", id],
  { stdio: "inherit", cwd })
