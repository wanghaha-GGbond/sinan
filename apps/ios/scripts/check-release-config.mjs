// This also runs in the EAS worker *before* npm install. Use Node built-ins only.
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

const productionOrigin = "https://sinanapp.cn"
const previewOrigin = "https://staging.sinanapp.cn"
const read = path => readFileSync(new URL("../" + path, import.meta.url))
const json = path => JSON.parse(read(path))
const testValue = /pending|placeholder|your[_ -]|replace[_ -]?me|change[_ -]?me|example|demo|dummy|test|待定|待备案|示例|占位/i
export const isUUID = value => typeof value === "string" && /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value) &&
  !/^00000000-0000-.000-.000-000000000000$/.test(value)

export function readConfig() {
  const expo = json("app.json").expo
  return {
    expo, eas: json("eas.json"), version: json("package.json").version,
    icon: read("assets/icon-v2.png"),
  }
}

function checkPrivacy(expo, errors) {
  const manifest = expo.ios?.privacyManifests
  if (manifest?.NSPrivacyTracking !== false || manifest.NSPrivacyTrackingDomains?.length) {
    errors.push("app.json: tracking must be disabled, without tracking domains")
  }
  const reasons = { UserDefaults: "CA92.1", FileTimestamp: "C617.1", DiskSpace: "E174.1", SystemBootTime: "35F9.1" }
  for (const [category, code] of Object.entries(reasons)) {
    if (!manifest?.NSPrivacyAccessedAPITypes?.some(item =>
      item.NSPrivacyAccessedAPIType === "NSPrivacyAccessedAPICategory" + category &&
      item.NSPrivacyAccessedAPITypeReasons?.includes(code))) {
      errors.push("app.json: missing privacy reason " + category + " " + code)
    }
  }
  const data = manifest?.NSPrivacyCollectedDataTypes ?? []
  for (const category of ["EmailAddress", "PhoneNumber", "UserID", "DeviceID", "ProductInteraction", "PhotosorVideos", "OtherUserContent", "OtherFinancialInfo", "CoarseLocation"]) {
    if (!data.some(item => item.NSPrivacyCollectedDataType === "NSPrivacyCollectedDataType" + category &&
      item.NSPrivacyCollectedDataTypeLinked === true &&
      item.NSPrivacyCollectedDataTypePurposes?.includes("NSPrivacyCollectedDataTypePurposeAppFunctionality"))) {
      errors.push("app.json: missing linked app functionality privacy declaration for " + category)
    }
  }
  if (data.some(item => item.NSPrivacyCollectedDataTypeTracking !== false)) errors.push("app.json: tracking is disabled for every data type")
  const plugin = name => expo.plugins?.find(entry => Array.isArray(entry) && entry[0] === name)?.[1]
  const location = plugin("expo-location")
  if (!location?.locationWhenInUsePermission?.trim() || location.locationAlwaysPermission !== false ||
    location.locationAlwaysAndWhenInUsePermission !== false || location.motionUsagePermission !== false ||
    location.isIosBackgroundLocationEnabled || !expo.ios?.infoPlist?.NSLocationDefaultAccuracyReduced ||
    expo.ios.infoPlist.UIBackgroundModes?.includes("location")) {
    errors.push("app.json: allow only foreground, reduced-accuracy city suggestions")
  }
  const photos = plugin("expo-image-picker")
  if (!photos?.photosPermission?.trim() || photos.cameraPermission !== false || photos.microphonePermission !== false) {
    errors.push("app.json: provide a photo library purpose and disable camera and microphone permissions")
  }
  if (plugin("expo-secure-store")?.faceIDPermission !== false) errors.push("app.json: disable unused Face ID permission")
  for (const key of ["NSCameraUsageDescription", "NSMicrophoneUsageDescription", "NSFaceIDUsageDescription", "NSUserTrackingUsageDescription", "NSLocationAlwaysUsageDescription", "NSLocationAlwaysAndWhenInUseUsageDescription", "NSMotionUsageDescription"]) {
    if (expo.ios?.infoPlist?.[key]) errors.push("app.json: unexpected iOS permission " + key)
  }
}

export function checkRelease({ expo, eas, version, icon }, env, ci = false) {
  const errors = [], warnings = []
  const ios = expo.ios ?? {}
  const production = eas.build?.production ?? {}
  const preview = eas.build?.preview ?? {}
  const check = (ok, message) => { if (!ok) errors.push(message) }
  check(expo.name?.trim() && expo.slug?.trim(), "app.json: expo.name and expo.slug are required")
  check(/^\d+\.\d+\.\d+$/.test(expo.version) && expo.version === version, "app.json: expo.version must match the X.Y.Z version in apps/ios/package.json")
  check(typeof ios.buildNumber === "string" && /^[1-9]\d*$/.test(ios.buildNumber), "app.json: ios.buildNumber must be a positive integer string")
  check(expo.icon === "./assets/icon-v2.png" && icon.length >= 33 && icon.toString("hex", 0, 8) === "89504e470d0a1a0a" &&
    icon.readUInt32BE(16) === 1024 && icon.readUInt32BE(20) === 1024 && icon[25] === 2 && !icon.includes("tRNS"),
    "app.json: use the 1024×1024 opaque RGB icon-v2.png")
  check(ios.bundleIdentifier === "com.sinan.app", "app.json: bundleIdentifier must remain com.sinan.app")
  check(ios.supportsTablet === false, "app.json: supportsTablet must be false for this iPhone release")
  check(ios.deploymentTarget === "16.4", "app.json: deploymentTarget must remain 16.4 for Expo 57")
  check(ios.config?.usesNonExemptEncryption === false, "app.json: usesNonExemptEncryption must explicitly be false")
  check(expo.plugins?.includes("./plugins/with-ios-version"), "app.json: with-ios-version is required")
  check(!expo.experiments?.baseUrl, "app.json: remove the web preview baseUrl from the release config")
  checkPrivacy(expo, errors)

  const iosProfile = { ...production, ...production.ios }
  check(eas.cli?.appVersionSource === "local" && [true, "buildNumber"].includes(iosProfile.autoIncrement),
    "eas.json: production iOS must increment the local build number")
  check(iosProfile.environment === "production" && iosProfile.distribution === "store" &&
    !iosProfile.simulator && !iosProfile.developmentClient && !iosProfile.withoutCredentials &&
    iosProfile.buildConfiguration !== "Debug", "eas.json: production must be a signed iOS store build")
  check(preview.environment === "preview" && preview.distribution === "internal",
    "eas.json: preview must use the internal preview environment")
  for (const [profile, expected] of [[preview, previewOrigin], [production, productionOrigin]]) {
    const profileEnv = { ...profile.env, ...profile.ios?.env }
    check(profileEnv.EXPO_PUBLIC_API_URL === expected, "eas.json: incorrect API origin, expected " + expected)
    check(profileEnv.EXPO_PUBLIC_LAUNCH_SCOPE_ONLY === "true", "eas.json: EXPO_PUBLIC_LAUNCH_SCOPE_ONLY must be true")
    if (profile === production) {
      check(profileEnv.EXPO_PUBLIC_DEMO_RATINGS === "false", "eas.json: disable EXPO_PUBLIC_DEMO_RATINGS in production")
      check(profileEnv.EXPO_NO_DOTENV === "1", "eas.json: disable local .env overrides in production")
    }
  }

  const api = env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "")
  check(api === productionOrigin || (ci && api === "https://api.example.test"),
    "EXPO_PUBLIC_API_URL must be " + productionOrigin + (ci ? " or https://api.example.test in CI" : ""))
  check(env.EXPO_PUBLIC_LAUNCH_SCOPE_ONLY === "true", "EXPO_PUBLIC_LAUNCH_SCOPE_ONLY must be true")
  check(!env.EXPO_PUBLIC_DEMO_RATINGS || env.EXPO_PUBLIC_DEMO_RATINGS === "false", "EXPO_PUBLIC_DEMO_RATINGS must be false")
  check(!["1", "true"].includes(env.EXPO_NO_CLIENT_ENV_VARS), "Expo must inline public environment variables")
  const filing = env.EXPO_PUBLIC_APP_FILING_NUMBER
  if (ci && filing === "CI-PENDING") warnings.push("CI-PENDING is a test marker, not an issued APP filing")
  else check(filing && !testValue.test(filing) && /\d{4,}/.test(filing) && /-\d+A$/i.test(filing),
    "EXPO_PUBLIC_APP_FILING_NUMBER must be an issued APP filing number including its -…A suffix")
  const email = env.EXPO_PUBLIC_SUPPORT_EMAIL || "support@sinanapp.cn"
  check(/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email) && !testValue.test(email) && !/\.(invalid|localhost|example)$/i.test(email),
    "EXPO_PUBLIC_SUPPORT_EMAIL must be a public support mailbox")

  const projectId = expo.extra?.eas?.projectId
  const submission = eas.submit?.production?.ios
  const ascAppId = submission?.ascAppId
  check(submission?.bundleIdentifier === undefined || submission.bundleIdentifier === ios.bundleIdentifier,
    "eas.json: submit.production.ios.bundleIdentifier must match app.json")
  check(!submission?.appleTeamId || !ios.appleTeamId || submission.appleTeamId === ios.appleTeamId,
    "eas.json: submit.production.ios.appleTeamId conflicts with app.json")
  check(!submission?.groups?.length, "eas.json: submit.production.ios.groups would distribute this build to testers")
  if (ci && !projectId) warnings.push("production still requires expo.extra.eas.projectId")
  else check(isUUID(projectId), "app.json: link expo.extra.eas.projectId with eas init in apps/ios")
  if (ci && !ascAppId) warnings.push("production still requires submit.production.ios.ascAppId")
  else check(typeof ascAppId === "string" && /^[1-9]\d+$/.test(ascAppId) && !/^(\d)\1+$|^1234567890?$/.test(ascAppId),
    "eas.json: provide the real numeric submit.production.ios.ascAppId as a string")
  return { warnings, errors }
}

function run() {
  const profile = process.env.EAS_BUILD_PROFILE
  const arg = process.argv[2]
  if (process.argv.length > 3 || (arg && !["--ci", "--eas"].includes(arg))) throw new Error("Unknown release check options")
  if (arg === "--eas" && (profile === "simulator" || profile === "preview")) {
    console.log("Skipping store validation for EAS " + profile)
    return
  }
  if (arg === "--eas" && profile !== "production") throw new Error("Missing or unknown EAS_BUILD_PROFILE")
  // CI=true is also present on real build workers. Only the explicit CI
  // invocation can use the isolated fixture and omit external identifiers.
  const ci = arg === "--ci" && profile !== "production"
  const { warnings, errors } = checkRelease(readConfig(), process.env, ci)
  for (const warning of warnings) console.warn("warning: " + warning)
  for (const error of errors) console.error("error: " + error)
  if (errors.length) process.exitCode = 1
  else console.log(ci ? "CI config passed (not valid for submission)" : "TestFlight static config passed")
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) run()
