#!/bin/bash
# Build Dawaa+ for the App Store and (with --upload) send it to App Store Connect.
# It never submits for App Review: see scripts/asc.mjs submit.
#
#   scripts/ios-release.sh            build + signed .ipa only
#   scripts/ios-release.sh --upload   build + upload to TestFlight
#
# Needs ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_PATH (an Admin API key: cloud
# signing is refused for App Manager keys). On the owner's Mac they come from
# ~/Keys/muslim-routine/asc.env; in GitHub Actions from the repo secrets.
set -euo pipefail
cd "$(dirname "$0")/.."

TEAM_ID=K7UAMH6CN6
ENV_FILE="${ASC_ENV_FILE:-$HOME/Keys/muslim-routine/asc.env}"
if [ -z "${ASC_KEY_ID:-}" ] && [ -f "$ENV_FILE" ]; then set -a; . "$ENV_FILE"; set +a; fi
: "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}" "${ASC_KEY_PATH:?}"

DESTINATION=export
[ "${1:-}" = "--upload" ] && DESTINATION=upload

PBX=ios/App/App.xcodeproj/project.pbxproj
VERSION=$(sed -n 's/.*MARKETING_VERSION = \(.*\);/\1/p' "$PBX" | head -1)
BUILD=$(sed -n 's/.*CURRENT_PROJECT_VERSION = \(.*\);/\1/p' "$PBX" | head -1)
OUT="${OUT_DIR:-$HOME/Dawaa-plus-builds}/$VERSION-$BUILD"
echo "Dawaa+ $VERSION ($BUILD) -> $OUT ($DESTINATION)"

# HealthKit must never ship in this app (App Review rejects it).
if grep -rqE 'NSHealth|HealthKit|capacitor-health|CODE_SIGN_ENTITLEMENTS' ios/App --include='*.plist' --include='*.swift' --include='*.pbxproj' --include='*.entitlements' || grep -q capacitor-health package.json; then
  echo "HealthKit reference found; refusing to build." >&2; exit 1
fi

npm ci
npm run build
npx cap sync ios

rm -rf "$OUT"; mkdir -p "$OUT"
AUTH=(-allowProvisioningUpdates -authenticationKeyPath "$ASC_KEY_PATH" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")

xcodebuild archive -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$OUT/App.xcarchive" \
  "${AUTH[@]}" DEVELOPMENT_TEAM=$TEAM_ID > "$OUT/archive.log" 2>&1 \
  || { grep -E 'error:|FAILED' "$OUT/archive.log" | sort -u | head -30; exit 1; }
echo "Archived."

cat > "$OUT/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>$DESTINATION</string>
<key>teamID</key><string>$TEAM_ID</string>
<key>signingStyle</key><string>automatic</string>
<key>manageAppVersionAndBuildNumber</key><false/>
<key>uploadSymbols</key><true/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$OUT/App.xcarchive" -exportPath "$OUT/export" \
  -exportOptionsPlist "$OUT/ExportOptions.plist" "${AUTH[@]}" > "$OUT/export.log" 2>&1 \
  || { grep -E 'error|FAILED' "$OUT/export.log" | sort -u | head -30; exit 1; }
echo "Done: $DESTINATION of $VERSION ($BUILD) succeeded."
