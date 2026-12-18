# Toiles for macOS

A small native AppKit menu bar app for the daily Toiles painting. Requires macOS 13 or later. The development build targets the current Mac’s architecture; it is not installed by the build script. The release script packages both Apple Silicon and Intel.

## Build and safely exercise the app

From the repository root:

```sh
swift test --package-path macos
npm ci
npm test
npm run typecheck
npm run build
node_modules/.bin/tsx macos/scripts/make-fixture.ts
macos/build.sh
macos/.build/bundle/Toiles.app/Contents/MacOS/Toiles --fixture-smoke macos/.build/fixture
```

The fixture command generates synthetic pixels and a real manifest using the website's selector. The packaged app's `--fixture-smoke` entry point injects both transport and the wallpaper setter, uses temporary storage, verifies deduplication, and exits. It never creates a login item, writes real preferences, opens a UI, or calls the real wallpaper API. Normal launch is deliberately **not** part of the test procedure: it will set the connected displays' wallpapers once the public endpoint works.

`build.sh [output-directory]` produces an ad-hoc signed `Toiles.app`. No certificate installation, account enrollment, notarization, installation, or release publication occurs. For development, run the app from a stable location when ready to try it; launch at login is opt-in in its menu. An ad-hoc build is not a distributable, notarized release.

The menu contains Refresh Now, Pin current Toile / Follow Toile of the day, launch at login, artwork attribution and a details link, and Quit. Images fill connected displays proportionally; macOS crops the edges when aspect ratios differ. Full attribution is also available in the credit item's tooltip and on the detail page.

## Daily contract and integration

The macOS app uses the production read-only wallpaper feed shipped in PR #44. This native release does not change deployment access settings.

`GET /api/wallpaper/v1` is a read-only, uncached versioned manifest. It uses the same visible catalog and Paris-date `dailyPainting` picker as the homepage, returning:

- `version: 1`, Paris `date`, source-qualified `id`, SHA-256 `revision`;
- absolute canonical same-origin `imageUrl` (`/api/art/<id>/<revision>`), byte count, width and height;
- title, attribution (including credit and rights), and canonical `detailUrl`.

It returns 503 when the selected work lacks a revisioned original, the catalog is unavailable, or only the credential-free sample is available. It never substitutes a different daily work or a thumbnail. No new scheduled server job is needed. The revisioned image route still checks publication and editorial visibility. Here “original” means Toiles' validated stored original JPEG, which may have been capped during ingestion (8 MiB / 8192px / 48 MP), not an uncapped museum master.

The app only contacts `https://toiles.gaby.dev/api/wallpaper/v1` and the manifest’s strictly validated same-origin image route. It needs no credentials or preview bypass.

## Reliability and storage

- Refreshes at startup, wake, system clock change, Paris midnight (DST-aware), reconnect, and display configuration changes. There is one date timer, no minute polling, and five bounded retries (15s, 60s, 300s, 30min, 2h); afterward it waits for the next event or Paris date. Retries never postpone the next Paris midnight, which starts a fresh retry budget. Refresh Now starts a fresh attempt.
- Serial refreshes coalesce and deduplicate original downloads by SHA-256. Explicit Refresh Now reapplies; routine same-day refreshes skip already applied displays. Events during an in-flight refresh schedule another pass so docking cannot get lost.
- HTTP uses an ephemeral session, status/final-URL checks, timeouts, a 32 KiB manifest cap, and an 8 MiB streamed image cap. The app rejects stale dates, unknown versions, path/host substitutions, oversized dimensions, wrong length/hash, non-JPEG data, rotated metadata, and undecodable images.
- Only validated local files are passed to the public main-thread `NSWorkspace.setDesktopImageURL` API. Each connected display is attempted; a failure prevents committing a new last-good state. A partial application across displays cannot be rolled back atomically by this API; retries reattempt the uncommitted set.
- Atomic `last-good.json` and revisioned JPEGs live in `~/Library/Application Support/dev.gaby.Toiles/`. The previous committed original survives failed downloads. Up to two cached original JPEGs are retained (last good plus candidate); corrupt caches are redownloaded. Startup distrusts invalid persisted state. Offline wake/docking can restore a validated last-good image to newly seen displays.
- Pause persists in user preferences and cancels pending work; an in-flight fetch cannot subsequently change the wallpaper after Pause. No Dock database, automation, accessibility, private APIs, or permissions prompts are used.

The public API targets connected screens. Inactive Spaces, fullscreen Spaces, future display arrangements, real sleep/wake, and login-item approval require an explicitly authorized hands-on test. This change makes no promise that macOS will apply an image to every inactive Space. Deleting the app's cache can invalidate wallpaper URLs macOS still references.

## App updates and release prerequisites

Sparkle updates are intentionally disabled; no framework, feed URL, public key, unsigned installer, or placeholder update check is shipped. The menu identifies this as a manual-update development build.

Public distribution requires a Developer ID Application certificate and notarization access. Neither is required to build the local candidate.

Before enabling signed Sparkle updates:

1. Establish an authorized Apple Developer ID Application identity and notarization access outside this change. Do not install certificates, enroll, or incur cost automatically.
2. Choose a stable public HTTPS appcast and versioned archive hosting path. The private repo and protected Vercel previews alone do not provide anonymous downloads. Keep release hosting separate from artwork delivery; publication requires approval.
3. Pin a current supported Sparkle 2 release. Generate an Ed25519 signing key through its documented secure process only with explicit authorization; protect/back up its private key and embed only `SUPublicEDKey` in the app. Add the approved HTTPS `SUFeedURL` and updater UI/controller after those values actually exist.
4. Produce a hardened-runtime Developer ID signed app (including Sparkle's nested components), notarize and staple it, archive it, and sign the archive with Sparkle's EdDSA tools. Never put private signing keys in the repository, process arguments, appcast, logs, or app.
5. Generate and review an appcast containing increasing `CFBundleVersion`, minimum OS, archive length, and EdDSA signature. Test an actual older-to-newer signed upgrade, invalid/tampered archive rejection, offline behavior, and Gatekeeper behavior before publishing a release or appcast.

References: [Apple wallpaper API](https://developer.apple.com/documentation/appkit/nsworkspace/setdesktopimageurl(_:for:options:)), [Sparkle signing and distribution](https://sparkle-project.org/documentation/), [Sparkle security guidance](https://sparkle-project.org/documentation/security-and-reliability/).

## Validation notes

See the accompanying validation report for exact results and limitations. The test strategy uses temporary storage and injected setters; nobody's wallpaper, login items, installed apps, or desktop settings are changed by tests.

## First public release

The production daily feed is live. From an approved checkout, package both Intel and Apple Silicon in one app:

```sh
macos/release.sh --candidate /tmp/toiles-local-candidate
macos/release.sh --notarize /tmp/toiles-signed-release
```

The candidate is for local testing only. The notarized path requires an installed **Developer ID Application** identity named by `TOILES_SIGNING_IDENTITY` and an existing Keychain profile named by `TOILES_NOTARY_PROFILE`. Keep credentials in the Keychain, not in this repository. The command produces a signed app in a versioned, notarized and stapled DMG with an Applications shortcut, plus its SHA-256, but does not publish them.

Before publishing, verify that a fresh download opens through Gatekeeper, uses the live daily feed, and can launch at login. Once the release repository is public, attach the notarized DMG to the GitHub release. Use its URL and exact checksum for `Casks/toiles.rb` and only then enable the website download button. Do not publish the ad-hoc candidate or point the cask at a private asset.

## GitHub Actions release candidates

The **Toiles macOS** workflow tests and builds both architectures for native PRs without access to signing secrets. A manually requested signing run from `master`, or a `v<version>` tag on a commit contained in `master`, can produce a signed, notarized candidate. It verifies the stapled DMG and checksum on the runner. It does not upload an Actions artifact, create a GitHub Release, change repository visibility, or activate the download button.

Before adding credentials, create a `toiles-release` GitHub Actions environment restricted to branch `master` and protected `v*` tags. Limit who can create those tags and enable required reviewers when supported by the repository plan. Put these values in that environment, not under general repository secrets:

| Type | Names |
| --- | --- |
| Secrets | `TOILES_SIGNING_P12_B64`, `TOILES_SIGNING_P12_PASSWORD`, `TOILES_NOTARY_KEY_B64` |
| Variables | `TOILES_SIGNING_IDENTITY`, `TOILES_NOTARY_KEY_ID`, `TOILES_NOTARY_ISSUER` |

The signing secret is a base64-encoded password-protected Developer ID Application PKCS#12. The notarization secret is a base64-encoded App Store Connect **team** API key (.p8); restrict its role and keep it separate from the signing key. Neither file belongs in Git or logs. Run the workflow manually on `master` with **notarize** checked before cutting the first tag. Before publishing, check a release candidate downloaded on a clean Mac.
