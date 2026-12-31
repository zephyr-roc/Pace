#!/bin/bash
# Build both architectures. Signing is a separate step, with no credentials in Xcode.
set -euo pipefail
cd "$(dirname "$0")/.."
version="$(plutil -extract version raw -o - Extension/manifest.json)"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
build_number="$1"
[[ "$build_number" =~ ^[1-9][0-9]*$ ]]
PACE_NO_OPEN=1 bash Create-Xcode-Project.command macos
project="$(find build/macos -type d -name '*.xcodeproj' -prune -print | head -n 1)"
test -d "$project"
xcodebuild -quiet -project "$project" -alltargets -configuration Release -sdk macosx \
  CONFIGURATION_BUILD_DIR="$PWD/build/Products" \
  ARCHS="arm64 x86_64" ONLY_ACTIVE_ARCH=NO MACOSX_DEPLOYMENT_TARGET=13.0 \
  MARKETING_VERSION="$version" CURRENT_PROJECT_VERSION="$build_number" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build

app="$PWD/build/Products/Pace.app"
plugins=("$app"/Contents/PlugIns/*.appex)
test "${#plugins[@]}" -eq 1
plugin="${plugins[0]}"
for bundle in "$plugin" "$app"; do
  plist="$bundle/Contents/Info.plist"
  plutil -replace CFBundleShortVersionString -string "$version" "$plist"
  plutil -replace CFBundleVersion -string "$build_number" "$plist"
  executable="$(plutil -extract CFBundleExecutable raw -o - "$plist")"
  binary="$bundle/Contents/MacOS/$executable"
  lipo "$binary" -verify_arch arm64 x86_64
  lipo -info "$binary"
done
point="$(/usr/libexec/PlistBuddy -c 'Print :NSExtension:NSExtensionPointIdentifier' "$plugin/Contents/Info.plist")"
test "$point" = com.apple.Safari.web-extension
echo "Validated extension point $point"
for file in manifest.json content.js popup.html popup.js popup.css speed.js; do
  cmp "Extension/$file" "$plugin/Contents/Resources/$file"
done
