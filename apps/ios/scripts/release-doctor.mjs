// Read-only local checklist. Deliberately independent of Git, Expo auth and
// node_modules so an unpacked project can be inspected before installing it.
import { pathToFileURL } from "node:url"
import { readConfig, checkRelease } from "./check-release-config.mjs"
import { inspectService } from "./check-release-service.mjs"

export async function diagnose(config, env, { online = false, send } = {}) {
  const profile = config.eas.build?.production
  const settings = { ...profile?.env, ...profile?.ios?.env, ...env }
  const { errors } = checkRelease(config, settings)
  const service = online ? await inspectService(send, settings.EXPO_PUBLIC_SUPPORT_EMAIL) : null
  // No tokens, IDs, mailboxes, URLs with credentials, or contents of .env.
  return {
    version: config.version, sourceBuild: config.expo.ios?.buildNumber,
    errors, service, checksPassed: !errors.length && !service?.some(row => row.error),
    unverified: ["Apple 开发者团队与 EAS 权限", "签名、描述文件与 App Store Connect 记录", "真机交互与正式邮件收发", "审核账号及上架资料"],
  }
}

function print(result) {
  console.log("在场 iPhone " + result.version + " · 本地构建号 " + result.sourceBuild)
  console.log("生产配置" + (result.errors.length ? "仍有 " + result.errors.length + " 项待补" : "检查通过"))
  for (const error of result.errors) console.log("  - " + error)
  if (result.service) {
    for (const row of result.service) console.log(row.path, row.error || (row.inviteRequired ? "通过，注册需要邀请码" : "通过"))
  } else console.log("未联网。附加 --online 可匿名核对正式服务。")
  console.log("另需核实 " + result.unverified.join("、"))
  console.log("未构建、签名或上传。详见 RELEASE.md 和 store/README.md。")
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2)
  if (args.some(arg => !["--online", "--json"].includes(arg))) {
    console.error("Usage: node scripts/release-doctor.mjs [--online] [--json]")
    process.exitCode = 2
  } else {
    const report = await diagnose(readConfig(), process.env, { online: args.includes("--online") })
    if (args.includes("--json")) console.log(JSON.stringify(report, null, 2))
    else print(report)
    if (!report.checksPassed) process.exitCode = 1
  }
}
