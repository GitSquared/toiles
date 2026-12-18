#!/usr/bin/env bash
# Runs only on a fresh macOS GitHub-hosted release runner.
set -euo pipefail
umask 077
: "${RUNNER_TEMP:?}" "${TOILES_SIGNING_IDENTITY:?}"
: "${TOILES_SIGNING_P12_B64:?}" "${TOILES_SIGNING_P12_PASSWORD:?}"
: "${TOILES_NOTARY_KEY_B64:?}" "${TOILES_NOTARY_KEY_ID:?}" "${TOILES_NOTARY_ISSUER:?}"
dir=$(mktemp -d "$RUNNER_TEMP/toiles-credentials.XXXXXX")
keychain="$dir/toiles.keychain-db"
old_keychains=()
while IFS= read -r line; do
  line=${line#*\"}
  old_keychains+=("${line%\"*}")
done < <(security list-keychains -d user)
cleanup() {
  security list-keychains -d user -s "${old_keychains[@]}" >/dev/null 2>&1 || true
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  rm -rf -- "$dir"
}
trap cleanup EXIT
password=$(openssl rand -hex 32)
printf '%s' "$TOILES_SIGNING_P12_B64" | base64 -D > "$dir/signing.p12"
printf '%s' "$TOILES_NOTARY_KEY_B64" | base64 -D > "$dir/notary.p8"
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 3600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$dir/signing.p12" -k "$keychain" -P "$TOILES_SIGNING_P12_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" "${old_keychains[@]}"
export TOILES_NOTARY_PROFILE=toiles-ci
xcrun notarytool store-credentials "$TOILES_NOTARY_PROFILE" --key "$dir/notary.p8" \
  --key-id "$TOILES_NOTARY_KEY_ID" --issuer "$TOILES_NOTARY_ISSUER" --keychain "$keychain"
rm -f -- "$dir/signing.p12" "$dir/notary.p8"
unset TOILES_SIGNING_P12_B64 TOILES_SIGNING_P12_PASSWORD TOILES_NOTARY_KEY_B64 TOILES_NOTARY_KEY_ID TOILES_NOTARY_ISSUER password
export TOILES_NOTARY_KEYCHAIN="$keychain"
macos/release.sh --notarize "$RUNNER_TEMP/toiles-signed"
