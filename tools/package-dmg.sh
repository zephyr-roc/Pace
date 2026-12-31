#!/bin/bash
# Create and validate a read-only DMG. Sign from the inside out.
set -euo pipefail
cd "$(dirname "$0")/.."
mode="${1:-test}"
if [[ "$mode" != test && "$mode" != release ]]; then
  echo "Expected test or release" >&2
  exit 2
fi

# Never silently downgrade an incomplete Developer ID configuration.
secrets=(PACE_CERTIFICATE_BASE64 PACE_CERTIFICATE_PASSWORD PACE_APPLE_ID PACE_APP_PASSWORD PACE_TEAM_ID)
count=0
for name in "${secrets[@]}"; do
  if [[ -n "${!name:-}" ]]; then count=$((count + 1)); fi
done
signed=0
if [[ "$mode" == release && "$count" -ne 0 ]]; then
  if [[ "$count" -ne "${#secrets[@]}" ]]; then
    echo "Incomplete signing configuration. Set all five PACE signing secrets." >&2
    exit 1
  fi
  signed=1
fi

app="$PWD/build/Products/Pace.app"
plugins=("$app"/Contents/PlugIns/*.appex)
test "${#plugins[@]}" -eq 1 && test -d "${plugins[0]}" || exit 1
version="$(plutil -extract CFBundleShortVersionString raw -o - "$app/Contents/Info.plist")"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
work="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/pace.XXXXXXXX")"
keychain="$work/signing.keychain-db"
mounted=0
cleanup() {
  if [[ "$mounted" == 1 ]]; then hdiutil detach "$work/mount" -quiet || true; fi
  if [[ -f "$keychain" ]]; then security delete-keychain "$keychain" >/dev/null || true; fi
  rm -rf "$work"
}
trap cleanup EXIT
mkdir -p dist "$work/image" "$work/mount"

if [[ "$signed" == 1 ]]; then
  [[ "$PACE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]] || { echo "Invalid Team ID" >&2; exit 1; }
  umask 077
  password="$(openssl rand -hex 32)"
  security create-keychain -p "$password" "$keychain"
  security set-keychain-settings -lut 2700 "$keychain"
  security unlock-keychain -p "$password" "$keychain"
  printf '%s' "$PACE_CERTIFICATE_BASE64" | base64 -D > "$work/signing.p12"
  security import "$work/signing.p12" -k "$keychain" -P "$PACE_CERTIFICATE_PASSWORD" \
    -T /usr/bin/codesign -f pkcs12 >/dev/null
  rm -f "$work/signing.p12"
  security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
  unset PACE_CERTIFICATE_PASSWORD PACE_CERTIFICATE_BASE64 password
  identity="$(security find-identity -v -p codesigning "$keychain" |
    awk -v team="($PACE_TEAM_ID)" '/"Developer ID Application: / && index($0,team) && !id { id=$2 } END { print id }')"
  [[ "$identity" =~ ^[A-Fa-f0-9]{40}$ ]] || { echo "No matching Developer ID Application identity" >&2; exit 1; }
  signature=(--keychain "$keychain" --sign "$identity" --timestamp)
  umask 022
  name="Pace-$version-macOS-universal"
else
  echo "::notice::Ad-hoc test build. Safari requires Allow unsigned extensions after every restart."
  signature=(--sign - --timestamp=none)
  name="Pace-$version-macOS-universal-adhoc"
fi

for bundle in "${plugins[0]}" "$app"; do
  codesign --force "${signature[@]}" --options runtime --entitlements tools/sandbox.entitlements "$bundle"
  codesign --verify --strict --verbose=2 "$bundle"
  if [[ "$signed" == 1 ]]; then
    codesign -dv --verbose=4 "$bundle" 2>&1 | grep -Fx "TeamIdentifier=$PACE_TEAM_ID" >/dev/null
  fi
done
codesign --verify --deep --strict "$app"
ditto "$app" "$work/image/Pace.app"
ln -s /Applications "$work/image/Applications"
if [[ "$signed" == 0 ]]; then
  cat > "$work/image/安装说明.txt" <<'INFO'
Pace · Safari 视频倍速测试版
此版本仅有 ad-hoc 签名，没有 Developer ID 签名或 Apple 公证。
把 Pace.app 拖到「应用程序」并打开一次。在 Safari 设置的「高级」中显示网页开发者功能，
然后在「开发者」中允许未签名的扩展，在「扩展」中开启 Pace 并授权视频网站。
退出 Safari 后要重新允许未签名的扩展。请勿把 DMG 当作临时 ZIP 加载。
如果 macOS 阻止启动，请使用受信任的签名版本，或从源代码用 Xcode 在本机签名运行。
INFO
fi
dmg="$PWD/dist/$name.dmg"
for attempt in 1 2 3; do
  if hdiutil create -ov -volname "Pace $version" -srcfolder "$work/image" -fs HFS+ -format UDZO "$dmg"; then
    break
  fi
  if [[ "$attempt" == 3 ]]; then exit 1; fi
  sleep 3
done
if [[ "$signed" == 1 ]]; then
  codesign --force "${signature[@]}" "$dmg"
  codesign --verify --strict "$dmg"
  xcrun notarytool submit "$dmg" --apple-id "$PACE_APPLE_ID" --password "$PACE_APP_PASSWORD" \
    --team-id "$PACE_TEAM_ID" --wait --timeout 25m --output-format json > "$work/notary.json"
  unset PACE_APPLE_ID PACE_APP_PASSWORD
  if [[ "$(plutil -extract status raw -o - "$work/notary.json")" != Accepted ]]; then
    echo "Apple did not accept the DMG for notarization." >&2
    exit 1
  fi
  xcrun stapler staple "$dmg"
  xcrun stapler validate "$dmg"
  spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"
fi
hdiutil verify "$dmg"
hdiutil attach -nobrowse -readonly -mountpoint "$work/mount" "$dmg" >/dev/null
mounted=1
test "$(readlink "$work/mount/Applications")" = /Applications
codesign --verify --strict --deep --verbose=2 "$work/mount/Pace.app"
cmp "$work/mount/Pace.app/Contents/PlugIns/"*.appex/Contents/Resources/manifest.json Extension/manifest.json
hdiutil detach "$work/mount" -quiet
mounted=0
echo "Validated $name.dmg"
