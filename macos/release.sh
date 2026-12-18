#!/bin/sh
set -eu

usage() { echo "Usage: $0 (--candidate | --notarize) NEW_OUTPUT_DIRECTORY" >&2; exit 64; }
[ "$#" -eq 2 ] || usage
mode="$1"
case "$mode" in
  --candidate) ;;
  --notarize)
    : "${TOILES_SIGNING_IDENTITY:?Set this to the installed Developer ID Application signing identity}"
    : "${TOILES_NOTARY_PROFILE:?Set this to a configured notarytool Keychain profile}"
    case "$TOILES_SIGNING_IDENTITY" in 'Developer ID Application: '*) ;; *) echo 'A Developer ID Application identity is required' >&2; exit 64;; esac
    ;;
  *) usage ;;
esac
mkdir "$2"
out=$(cd "$2" && pwd)
cd "$(dirname "$0")"

swift test
swift build -c release --arch arm64 --arch x86_64
bin=$(swift build -c release --arch arm64 --arch x86_64 --show-bin-path)/Toiles
architectures=$(lipo -archs "$bin")
for arch in arm64 x86_64; do
  case " $architectures " in *" $arch "*) ;; *) echo "Missing $arch architecture" >&2; exit 1;; esac
done
app="$out/Toiles.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$bin" "$app/Contents/MacOS/Toiles"
cp Info.plist "$app/Contents/"
cp Resources/Trame.icns Resources/trame-template.pdf "$app/Contents/Resources/"
version=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Contents/Info.plist")

if [ "$mode" = --notarize ]; then
  codesign --force --options runtime --timestamp --sign "$TOILES_SIGNING_IDENTITY" "$app"
  name="Toiles-$version-macOS-universal.dmg"
else
  codesign --force --sign - "$app"
  name="Toiles-$version-local-test-only.dmg"
fi
codesign --verify --deep --strict "$app"

stage=$(mktemp -d "$out/.dmg-stage.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
ditto "$app" "$stage/Toiles.app"
ln -s /Applications "$stage/Applications"
dmg="$out/$name"
hdiutil create -quiet -volname Toiles -srcfolder "$stage" -fs HFS+ -format UDZO "$dmg"
rm -rf -- "$stage"
hdiutil verify -quiet "$dmg"

if [ "$mode" = --notarize ]; then
  codesign --force --timestamp --sign "$TOILES_SIGNING_IDENTITY" "$dmg"
  codesign --verify --strict "$dmg"
  if [ -n "${TOILES_NOTARY_KEYCHAIN:-}" ]; then
    set -- --keychain "$TOILES_NOTARY_KEYCHAIN"
  else
    set --
  fi
  xcrun notarytool submit "$dmg" --keychain-profile "$TOILES_NOTARY_PROFILE" "$@" --wait
  xcrun stapler staple "$dmg"
  xcrun stapler validate "$dmg"
  codesign --verify --strict "$dmg"
  spctl --assess --type open --context context:primary-signature "$dmg"
fi
(cd "$out" && shasum -a 256 "$name" > "$name.sha256")
printf '%s\n' "$dmg"
