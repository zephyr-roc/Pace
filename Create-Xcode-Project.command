#!/bin/bash
# macOS, with full Xcode installed. Run from Finder or Terminal.
set -eu
root="$(cd "$(dirname "$0")" && pwd)"
mode="${1:-macos}"
case "$mode" in
  macos) set -- --macos-only ;;
  ios)   set -- --ios-only ;;
  both)  set -- ;;
  *) echo "用法：bash Create-Xcode-Project.command [macos|ios|both]" >&2; exit 2 ;;
esac
if ! command -v xcrun >/dev/null; then
  echo "请在已安装完整 Xcode 的 Mac 上运行。" >&2
  exit 1
fi
packager=safari-web-extension-packager
if ! xcrun --find "$packager" >/dev/null 2>&1; then
  packager=safari-web-extension-converter
  if ! xcrun --find "$packager" >/dev/null 2>&1; then
    echo "请安装并启动完整 Xcode，在 Xcode 的设置中选择对应的命令行工具。" >&2
    exit 1
  fi
fi
out="$root/build/$mode"
if [ -e "$out" ]; then
  echo "为保留原工程，不会覆盖 $out 。请打开该工程，或先移走该目录再试。" >&2
  exit 1
fi
mkdir -p "$out"
xcrun "$packager" "$root/Extension" \
  --project-location "$out" \
  --app-name Pace \
  --bundle-identifier "${PACE_BUNDLE_ID:-local.zephyr.PaceVideo}" \
  --swift "$@" --copy-resources --no-open --no-prompt
project="$(find "$out" -type d -name '*.xcodeproj' -prune -print | head -n 1)"
if [ -z "$project" ]; then
  echo "没有找到 Xcode 工程，请检查上方打包输出和 $out 。" >&2
  exit 1
fi
echo "已生成 $project"
echo "请在 Signing & Capabilities 为应用与扩展选择签名团队，然后运行应用。"
if [ "${PACE_NO_OPEN:-0}" != 1 ]; then open "$project"; fi
