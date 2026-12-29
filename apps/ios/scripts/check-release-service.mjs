// No user data, credentials or writes. Validate the public endpoints that the
// store client expects, separately from the offline config and build checks.
import { pathToFileURL } from "node:url"

export async function inspectService(send = fetch, support = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || "support@sinanapp.cn") {
  const results = []
  async function check(path, accept, html = false) {
    try {
      const res = await send("https://sinanapp.cn" + path, {
        method: "GET", redirect: "error", cache: "no-store", credentials: "omit",
        signal: AbortSignal.timeout(12000), headers: { Accept: html ? "text/html" : "application/json", "X-Sinan-Client": "ios" },
      })
      if (res.status !== 200) return results.push({ path, error: "HTTP " + res.status })
      const type = res.headers.get("content-type")?.split(";")[0]?.trim()
      if (type !== (html ? "text/html" : "application/json")) return results.push({ path, error: "unexpected content type" })
      const value = html ? await res.text() : await res.json()
      if (!accept(value)) return results.push({ path, error: "missing or incompatible release content" })
      results.push({ path, ...(path === "/api/config/register" ? { inviteRequired: value.inviteRequired } : {}) })
    } catch {
      results.push({ path, error: "unreachable, redirected or invalid response" })
    }
  }
  const contact = page => page.includes("mailto:" + support)
  await Promise.all([
    check("/api/health/ready", r => r?.status === "ready" && r.configuration === "valid" && r.database === "reachable"
      && r.schema === "compatible" && r.authContract >= 2 && r.features?.forumAuthorBlocks === true
      && r.features.workplacePosition === true && r.features.companyInsights === true && r.features.reviewComments === true
      && r.features.reviewCommentIdempotency === true && r.features.privateSalaryRange === true
      && r.features.workplaceAuthorBlocks === true && r.features.halfStarRatings === true && typeof r.release === "string" && r.release.trim().length > 0),
    check("/api/config/register", r => r?.emailDeliveryAvailable === true && r.emailVerificationRequired === true
      && typeof r.inviteRequired === "boolean"),
    check("/api/auth/me", r => r?.user === null && !("token" in r)),
    check("/api/forum/posts", r => Array.isArray(r?.posts) && r.posts.every(p => p.status === "visible" && !p.isMine)),
    check("/api/companies/search?page=1", r => Array.isArray(r?.companies) && r.companies.length > 0),
    check("/legal/privacy", page => page.includes("在场隐私政策") && page.includes("薪资区间") && contact(page), true),
    check("/legal/terms", page => page.includes("在场用户协议"), true),
    check("/support", page => page.includes("帮助与内容安全") && contact(page), true),
  ])
  return results.sort((a, b) => a.path.localeCompare(b.path))
}

export async function requireLiveService() {
  const results = await inspectService()
  for (const r of results) console.log(r.path, r.error || (r.inviteRequired ? "OK (invite required)" : "OK"))
  if (results.some(r => r.error)) throw new Error("Release service verification failed")
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await requireLiveService().catch(error => { console.error(error.message); process.exitCode = 1 })
}
