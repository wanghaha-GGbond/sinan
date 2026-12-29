// Verify a locally exported IPA on macOS, or the archive returned by this
// run's "eas build --wait --json". Never print the signed URL or profile.
import { execFileSync } from "node:child_process"
import { X509Certificate } from "node:crypto"
import { createWriteStream, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { pipeline } from "node:stream/promises"
import { pathToFileURL } from "node:url"
import { readConfig } from "./check-release-config.mjs"
import { checkedRelease, parseReceipt, verifiedBuild } from "./verify-eas-build.mjs"

export function checkSigning(identity, expo, teamId, now = Date.now()) {
  const { bundle, version, number, platforms, profileId, signedId, team, profileTeams,
    signer, signerTeam, signerStart, signerEnd, profileEnd, deviceProfile, debug, certMatch } = identity
  if (bundle !== expo.ios.bundleIdentifier || version !== expo.version || number !== expo.ios.buildNumber ||
      !platforms?.includes("iPhoneOS") || platforms.includes("iPhoneSimulator")) {
    throw new Error("IPA bundle ID, version, build number or device platform differs from the release")
  }
  if (!team || !profileTeams?.includes(team) || team !== signerTeam || (teamId && teamId !== team) ||
      (expo.ios.appleTeamId && team !== expo.ios.appleTeamId) ||
      !signedId?.endsWith("." + bundle) || signedId !== profileId) {
    throw new Error("IPA entitlements, team or application identifier do not match the provisioning profile")
  }
  if (!certMatch || !/^(Apple Distribution|iPhone Distribution): /.test(signer) || deviceProfile || debug) {
    throw new Error("Expected App Store distribution signing without development or device provisioning")
  }
  if (!(signerStart <= now && now < signerEnd && now < profileEnd)) {
    throw new Error("Distribution certificate or provisioning profile is outside its validity period")
  }
}

// Xcode's system Python reads both binary and XML plists. Emit only values
// needed by the checks above, never certificates, device lists or profile data.
const summary = `
from pathlib import Path
import datetime, json, plistlib, sys
info = plistlib.loads(Path(sys.argv[1]).read_bytes())
profile = plistlib.loads(Path("profile.plist").read_bytes())
claims = plistlib.loads(Path("claims.plist").read_bytes())
grants = profile["Entitlements"]
print(json.dumps(dict(
    bundle=info["CFBundleIdentifier"], version=info["CFBundleShortVersionString"],
    number=info["CFBundleVersion"], platforms=info["CFBundleSupportedPlatforms"],
    team=claims["com.apple.developer.team-identifier"], profileTeams=profile["TeamIdentifier"],
    signedId=claims["application-identifier"], profileId=grants["application-identifier"],
    deviceProfile="ProvisionedDevices" in profile or bool(profile.get("ProvisionsAllDevices")),
    debug=bool(claims.get("get-task-allow") or grants.get("get-task-allow")),
    profileEnd=profile["ExpirationDate"].replace(tzinfo=datetime.timezone.utc).timestamp() * 1000,
    certMatch=Path("codesign0").read_bytes() in profile["DeveloperCertificates"]
)))
`

function verifyArchive(path, cwd, expo, teamId) {
  function run(tool, ...args) {
    try {
      return execFileSync("/usr/bin/" + tool, args, { cwd, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 8 * 1024 * 1024 })
    } catch {
      throw new Error("IPA verification failed at " + tool + " " + args[0] + ". Check the archive, signing and Xcode tools.")
    }
  }
  const unpacked = join(cwd, "unpacked")
  run("ditto", "-x", "-k", path, unpacked)
  const payload = join(unpacked, "Payload")
  const apps = readdirSync(payload, { withFileTypes: true }).filter(entry => entry.isDirectory() && entry.name.endsWith(".app"))
  if (apps.length !== 1) throw new Error("Expected one iOS application in Payload")
  const app = join(payload, apps[0].name)
  run("codesign", "--verify", "--strict", "--deep", "-R=anchor apple generic", app)
  run("codesign", "--display", "--extract-certificates", app)
  run("codesign", "--display", "--entitlements", "claims.plist", "--xml", app)
  run("security", "cms", "-D", "-i", join(app, "embedded.mobileprovision"), "-o", "profile.plist")
  const leaf = new X509Certificate(readFileSync(join(cwd, "codesign0")))
  const subject = leaf.toLegacyObject().subject
  checkSigning({
    ...JSON.parse(run("python3", "-I", "-c", summary, join(app, "Info.plist"))),
    signer: subject.CN, signerTeam: subject.OU,
    signerStart: Date.parse(leaf.validFrom), signerEnd: Date.parse(leaf.validTo),
  }, expo, teamId)
}

async function verify(args) {
  if (process.platform !== "darwin") throw new Error("IPA signing verification requires macOS with Xcode command line tools")
  const config = readConfig()
  const teamId = config.eas.submit?.production?.ios?.appleTeamId
  const cwd = mkdtempSync(join(tmpdir(), "sinan-ipa-"))
  try {
    let path, expected
    if (args.length === 1 && args[0] === "--eas-build") {
      const { BUILD_ID, RELEASE_SHA, RELEASE_VERSION } = process.env
      if (!BUILD_ID || !RELEASE_SHA || !RELEASE_VERSION) throw new Error("Missing EAS build or release identity")
      const release = checkedRelease(config, process.env)
      const { archive } = verifiedBuild(parseReceipt(readFileSync(0, "utf8")), release.expo, release.sha, BUILD_ID)
      expected = release.expo
      path = join(cwd, "build.ipa")
      try {
        const response = await fetch(archive, { signal: AbortSignal.timeout(300_000) })
        if (!response.ok || !response.body || !response.url.startsWith("https://")) throw new Error()
        await pipeline(response.body, createWriteStream(path, { flags: "wx", mode: 0o600 }))
      } catch {
        throw new Error("Cannot download the signed EAS IPA. Check the archive or its expiration.")
      }
    } else {
      if (!args[0] || args[0].startsWith("-") || args.length > 2 || (args[1] !== undefined && !/^[1-9]\d*$/.test(args[1]))) {
        throw new Error("Usage: npm run release:verify-ipa -- /path/to/app.ipa [expected-build-number]")
      }
      expected = config.expo
      if (args[1]) expected.ios.buildNumber = args[1]
      path = resolve(args[0])
    }
    verifyArchive(path, cwd, expected, teamId)
    console.log("Verified IPA signature, provisioning and identity: " + expected.ios.bundleIdentifier +
      " " + expected.version + " (" + expected.ios.buildNumber + ")")
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await verify(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1 })
}
