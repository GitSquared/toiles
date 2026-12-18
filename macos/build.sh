#!/bin/sh
set -eu
cd "$(dirname "$0")"
swift build -c release
out="${1:-.build/bundle}"
mkdir -p "$out/Toiles.app/Contents/MacOS"
cp .build/release/Toiles "$out/Toiles.app/Contents/MacOS/Toiles"
cp Info.plist "$out/Toiles.app/Contents/Info.plist"
mkdir -p "$out/Toiles.app/Contents/Resources"
cp Resources/Trame.icns Resources/trame-template.pdf "$out/Toiles.app/Contents/Resources/"
codesign --force --sign - "$out/Toiles.app"
codesign --verify --strict "$out/Toiles.app"
printf '%s\n' "$out/Toiles.app"
