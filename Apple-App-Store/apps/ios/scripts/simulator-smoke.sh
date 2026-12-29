#!/usr/bin/env bash
# Designed for a clean macOS runner. Use a fresh simulator and staging only.
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$(uname -s)" = Darwin ] || { echo 'Xcode on macOS is required.' >&2; exit 1; }
[ "${EXPO_PUBLIC_API_URL:-}" = https://staging.sinanapp.cn ] || { echo 'Set the staging origin first.' >&2; exit 1; }
work="$PWD/.build/simulator"
mkdir -p "$work"
npx expo prebuild --platform ios --no-install
(cd ios && pod install)
# Pick a device type and runtime from the same installed simulator pair.
read -r device runtime < <(xcrun simctl list devices available --json | node -e '
  const all = JSON.parse(require("node:fs").readFileSync(0, "utf8")).devices
  for (const key of Object.keys(all).reverse()) {
    const device = all[key].find(d => d.name.startsWith("iPhone") && d.deviceTypeIdentifier && d.isAvailable)
    if (key.includes(".iOS-") && device) { console.log(device.deviceTypeIdentifier, key); break }
  }')
udid=$(xcrun simctl create "Zaichang smoke $$" "$device" "$runtime")
trap 'xcrun simctl delete "$udid"' EXIT
xcodebuild -workspace ios/app.xcworkspace -scheme app -configuration Release -quiet \
  -derivedDataPath "$work/DerivedData" -destination "platform=iOS Simulator,id=$udid" \
  CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES build
binary="$work/DerivedData/Build/Products/Release-iphonesimulator/app.app"
test -s "$binary/main.jsbundle"
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$binary"
result=$(xcrun simctl launch "$udid" com.sinan.app)
pid=${result##* }
[[ "$pid" =~ ^[0-9]+$ ]]
sleep 8
kill -0 "$pid"
xcrun simctl io "$udid" screenshot "$work/launch.png"
