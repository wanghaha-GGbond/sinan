import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, realpathSync } from "node:fs"
import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { setTimeout as delay } from "node:timers/promises"

// Build success cannot detect Next/OpenNext initialization failures. Exercise
// the real bundle in workerd, without cloud credentials, DB or mail access.
const root = fileURLToPath(new URL("../", import.meta.url))
const releaseDir = path.join(root, ".release")
const config = JSON.parse(await readFile(path.join(releaseDir, "wrangler.json"), "utf8"))
const target = config.vars.NEXT_PUBLIC_APP_ENV
assert.ok(["staging", "production"].includes(target))
const temporary = await mkdtemp(path.join(tmpdir(), "zaichang-runtime-"))
let worker
let workerClosed
let output = ""
const bundleRoot = path.join(root, ".open-next")
let relocationDirectory, relocatedBundle
try {
  // Remove the original build path while probing. Otherwise absolute imports
  // can accidentally pass on the builder and break after artifact download.
  relocationDirectory = await mkdtemp(path.join(root, ".runtime-portability-"))
  relocatedBundle = path.join(relocationDirectory, ".open-next")
  await rename(bundleRoot, relocatedBundle)
  const main = path.relative(bundleRoot, path.resolve(releaseDir, config.main))
  const assets = path.relative(bundleRoot, path.resolve(releaseDir, config.assets.directory))
  for (const relative of [main, assets]) assert.ok(relative && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative))
  const local = {
    name: "zaichang-runtime-test",
    main: path.join(relocatedBundle, main),
    compatibility_date: config.compatibility_date,
    compatibility_flags: config.compatibility_flags,
    assets: { ...config.assets, directory: path.join(relocatedBundle, assets) },
    vars: { ...config.vars, DATABASE_URL: "", AUTH_SECRET: "", CRON_SECRET: "", RESEND_API_KEY: "" },
  }
  const configPath = path.join(temporary, "wrangler.json")
  await writeFile(configPath, JSON.stringify(local))
  const socket = createServer()
  socket.listen(0, "127.0.0.1")
  await once(socket, "listening")
  const port = socket.address().port
  await new Promise((resolve, reject) => socket.close(error => error ? reject(error) : resolve()))
  // Allowlist process plumbing, not application credentials or dotenv settings.
  const env = Object.fromEntries(["PATH", "HOME", "TMPDIR", "TEMP", "SystemRoot"].filter(key => process.env[key]).map(key => [key, process.env[key]]))
  Object.assign(env, { CI: "true", NO_COLOR: "1", WRANGLER_SEND_METRICS: "false", CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false" })
  const executable = [root, path.resolve(root, "../..")]
    .map(directory => path.join(directory, "node_modules/.bin/wrangler")).find(existsSync)
  assert.ok(executable, "Missing project Wrangler; run npm ci")
  worker = spawn(process.execPath, [realpathSync(executable), "dev", "--config", configPath,
    "--local", "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", "0"], { cwd: temporary, env, stdio: ["ignore", "pipe", "pipe"] })
  workerClosed = new Promise(resolve => worker.once("close", resolve))
  let spawnError
  worker.on("error", error => { spawnError = error })
  for (const stream of [worker.stdout, worker.stderr]) stream.on("data", chunk => { output = (output + chunk).slice(-16_000) })
  const origin = `http://127.0.0.1:${port}`
  let live
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) {
    if (spawnError) throw spawnError
    if (worker.exitCode !== null) throw new Error(`Wrangler exited: ${worker.exitCode}`)
    try { live = await fetch(`${origin}/api/health/live`, { signal: AbortSignal.timeout(5_000) }); break } catch { await delay(250) }
  }
  assert.ok(live, "Local Worker did not start within 90s")
  assert.equal(live.status, 200, `live failed: ${(await live.clone().text()).slice(0, 1500)}`)
  assert.deepEqual(await live.json(), { status: "ok", service: "zaichang" })
  assert.match(live.headers.get("cache-control") ?? "", /no-store/)
  assert.equal(live.headers.get("x-frame-options"), "DENY")
  const request = pathname => fetch(`${origin}${pathname}`, { signal: AbortSignal.timeout(20_000), redirect: "manual" })
  // These run against the actual relocated worker, not next dev. Only
  // document GET/HEAD requests may return the pre-rendered shell.
  for (const path of ["/", "/community", "/cbti"]) {
    const page = await request(path + "?company=never-embed-this-query")
    assert.equal(page.status, 200)
    assert.match(page.headers.get("content-type"), /text\/html/)
    assert.equal(page.headers.get("cache-control"), "private, no-store")
    for (const header of ["content-security-policy", "permissions-policy", "x-content-type-options",
      "strict-transport-security", "x-frame-options", "referrer-policy"]) {
      assert.ok(live.headers.get(header))
      assert.equal(page.headers.get(header), live.headers.get(header))
    }
    const html = await page.text()
    assert.doesNotMatch(html, /never-embed-this-query/)
    assert.match(html, path === "/cbti" ? /开始测试/ : /社区/)
    assert.ok(Buffer.byteLength(html) < 96 * 1024, "Public shell grew beyond its HTML budget")
    const head = await fetch(origin + path, { method: "HEAD" })
    assert.equal(head.status, 200)
    assert.equal(await head.text(), "")
    const flight = await fetch(origin + path + "?_rsc=", { headers: { RSC: "1" }, redirect: "manual" })
    assert.equal(flight.status, 200, "Flight navigation failed: " + path)
    assert.match(flight.headers.get("content-type"), /text\/x-component/)
    const payload = await flight.text()
    const tree = await fetch(origin + path + "?_rsc=tree", {
      headers: { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": "/_tree", "Next-Url": "/companies" },
      redirect: "manual",
    })
    assert.equal(tree.status, 200, "Route tree prefetch failed: " + path)
    assert.match(tree.headers.get("content-type"), /text\/x-component/)
    assert.notEqual(tree.headers.get("x-nextjs-postponed"), "2")
    assert.ok((await tree.text()) === payload, "Expected the public Flight tree for " + path)
    assert.ok(/^0:\{.*"t":\{/m.test(payload), "Missing Flight tree for " + path)
  }
  const guest = await request("/api/auth/me")
  assert.equal(guest.headers.get("cache-control"), "private, no-store")
  assert.deepEqual(await guest.json(), { user: null })
  const ready = await request("/api/health/ready")
  assert.equal(ready.status, 503, "Missing secrets must fail readiness, not pass or crash")
  assert.deepEqual(await ready.json(), { status: "not_ready", configuration: "invalid", database: "not_checked" })
  const registration = await request("/api/config/register")
  assert.equal(registration.status, 200)
  assert.deepEqual(await registration.json(), { inviteRequired: target === "staging", emailVerificationRequired: true, emailDeliveryAvailable: false })
  for (const pathname of ["/login", "/register", "/forgot-password", "/legal/privacy"]) {
    const page = await request(pathname)
    assert.equal(page.status, 200, `${pathname} must render in workerd`)
    assert.match(page.headers.get("content-type") ?? "", /text\/html/)
    assert.match(await page.text(), /在场/)
  }
  const pulseEnabled = config.vars.NEXT_PUBLIC_PULSE_ENABLED === "true"
  const oldPulse = await request("/pulse")
  assert.equal(oldPulse.status, pulseEnabled ? 307 : 404)
  if (pulseEnabled) {
    const location = oldPulse.headers.get("location")
    assert.ok(location, "Legacy Pulse redirect must include Location")
    // workerd can return a relative Location, while Next's Node runtime can
    // return an absolute one. Both must resolve to the same local destination.
    const destination = new URL(location, origin)
    assert.equal(destination.origin, origin)
    assert.equal(destination.pathname + destination.search + destination.hash, "/me#work-records")
  }
  for (const path of ["/research", "/research/bytedance", "/api/research", "/api/research/bytedance"]) assert.equal((await request(path)).status, 404)
  assert.equal((await request("/api/me/pulse")).status, pulseEnabled ? 401 : 404)
  assert.equal((await request("/community")).status, 200)
  for (const path of ["/", "/community?view=companies", "/companies"]) {
    const page = await request(path)
    assert.equal(page.status, 200, `${path} must render inside the community`)
    assert.match(await page.text(), /社区/)
  }
  const community = await request("/api/community")
  assert.equal(community.status, 503, "Missing database must not return demonstration discussions")
  assert.deepEqual(await community.json(), { error: "讨论暂时无法加载，请重试" })
  const forums = await request("/api/forum/posts")
  assert.equal(forums.status, 503, "Missing database must not return demonstration forum posts")
  assert.match(forums.headers.get("cache-control") ?? "", /no-store/)
  assert.equal((await request("/api/forum/follows")).status, 401)
  assert.equal((await request("/api/moderation/forum")).status, 401)
  assert.equal((await request("/auction")).status, 404)
  console.log(`Cloudflare ${target} relocated runtime passed: live, fail-closed readiness, registration config, account pages and launch boundaries. No remote writes.`)
} catch (error) {
  console.error(output)
  throw error
} finally {
  if (worker && worker.exitCode === null) {
    worker.kill("SIGTERM")
    const force = setTimeout(() => worker.kill("SIGKILL"), 5_000)
    await workerClosed
    clearTimeout(force)
  }
  // Restore before cleanup. If restoration fails, leave the artifact in the
  // relocation directory for recovery rather than deleting its only copy.
  if (relocatedBundle && existsSync(relocatedBundle)) await rename(relocatedBundle, bundleRoot)
  if (relocationDirectory) await rm(relocationDirectory, { recursive: true, force: true })
  await rm(temporary, { recursive: true, force: true })
}
