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
  codesign --verify --deep --strict "$app"
  submission="$out/notary-submission.zip"
  ditto -c -k --sequesterRsrc --keepParent "$app" "$submission"
  if [ -n "${TOILES_NOTARY_KEYCHAIN:-}" ]; then
    set -- --keychain "$TOILES_NOTARY_KEYCHAIN"
  else
    set --
  fi
  xcrun notarytool submit "$submission" --keychain-profile "$TOILES_NOTARY_PROFILE" "$@" --wait
  xcrun stapler staple "$app"
  xcrun stapler validate "$app"
  spctl --assess --type execute "$app"
  name="Toiles-$version-macOS-universal.zip"
else
  codesign --force --sign - "$app"
  name="Toiles-$version-local-test-only.zip"
fi
codesign --verify --deep --strict "$app"
ditto -c -k --sequesterRsrc --keepParent "$app" "$out/$name"
(cd "$out" && shasum -a 256 "$name" > "$name.sha256")
printf '%s\n' "$out/$name"
