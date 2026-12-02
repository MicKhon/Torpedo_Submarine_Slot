#!/bin/bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
output="${1:-$root/dist}"
mkdir -p "$output"

build="$root/DerivedData"
xcodebuild -project "$root/TorpedoBay.xcodeproj" -scheme TorpedoBay \
  -configuration Release -destination 'generic/platform=macOS' \
  -derivedDataPath "$build" ARCHS='arm64 x86_64' ONLY_ACTIVE_ARCH=NO \
  COMPILER_INDEX_STORE_ENABLE=NO build

app="$build/Build/Products/Release/TorpedoBay.app"
version=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist")
stage=$(mktemp -d "${TMPDIR:-/tmp}/torpedo-dmg.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT

ditto "$app" "$stage/Torpedo x Strike.app"
ln -s /Applications "$stage/Applications"
codesign --verify --strict "$stage/Torpedo x Strike.app"
hdiutil create -ov -format UDZO -volname "Torpedo x Strike $version" \
  -srcfolder "$stage" "$output/Torpedo-x-Strike-$version-macOS.dmg"
