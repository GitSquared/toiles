# Toiles for macOS

A small native AppKit menu bar app for the daily Toiles painting. Requires macOS 13 or later. This development build targets Apple Silicon; it is not installed by the build script.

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

The menu contains Refresh Now, Pause/Resume, launch at login, artwork attribution and a details link, and Quit. Images fill connected displays proportionally; macOS crops the edges when aspect ratios differ. Full attribution is also available in the credit item's tooltip and on the detail page.

## Daily contract and integration

This work is stacked on PR #39's exact homepage commit `ee9d9f015c63e9962f2de428548730e3ffe1b336`, with the PR targeting `dixie/soft-edge-homepage`. It does not merge that design preview or change deployment access settings.

`GET /api/wallpaper/v1` is a read-only, uncached versioned manifest. It uses the same visible catalog and Paris-date `dailyPainting` picker as the homepage, returning:

- `version: 1`, Paris `date`, source-qualified `id`, SHA-256 `revision`;
- absolute canonical same-origin `imageUrl` (`/api/art/<id>/<revision>`), byte count, width and height;
- title, attribution (including credit and rights), and canonical `detailUrl`.

It returns 503 when the selected work lacks a revisioned original, the catalog is unavailable, or only the credential-free sample is available. It never substitutes a different daily work or a thumbnail. No new scheduled server job is needed. The revisioned image route still checks publication and editorial visibility. Here “original” means Toiles' validated stored original JPEG, which may have been capped during ingestion (8 MiB / 8192px / 48 MP), not an uncapped museum master.

The app only contacts `https://toiles.gaby.dev/api/wallpaper/v1` and the manifest's strictly validated same-origin image route. That endpoint is **not yet deployed to production**. A protected preview is not a usable public service, and the app has no bypass credential or configurable private preview URL. Before a live trial, deploy the reviewed server change through the normal approved process and verify anonymous GETs to the canonical manifest, JPEG, and detail page. Do not remove protection or create a bypass as part of this PR.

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

A signing availability check on Neuromancer found **zero usable code-signing identities**. No identity material or credentials were exported. Xcode 27.2 and Swift 6.4.2 built the app locally. No notarization credentials were accessed or created.

Before enabling signed Sparkle updates:

1. Establish an authorized Apple Developer ID Application identity and notarization access outside this change. Do not install certificates, enroll, or incur cost automatically.
2. Choose a stable public HTTPS appcast and versioned archive hosting path. The private repo and protected Vercel previews alone do not provide anonymous downloads. Keep release hosting separate from artwork delivery; publication requires approval.
3. Pin a current supported Sparkle 2 release. Generate an Ed25519 signing key through its documented secure process only with explicit authorization; protect/back up its private key and embed only `SUPublicEDKey` in the app. Add the approved HTTPS `SUFeedURL` and updater UI/controller after those values actually exist.
4. Produce a hardened-runtime Developer ID signed app (including Sparkle's nested components), notarize and staple it, archive it, and sign the archive with Sparkle's EdDSA tools. Never put private signing keys in the repository, process arguments, appcast, logs, or app.
5. Generate and review an appcast containing increasing `CFBundleVersion`, minimum OS, archive length, and EdDSA signature. Test an actual older-to-newer signed upgrade, invalid/tampered archive rejection, offline behavior, and Gatekeeper behavior before publishing a release or appcast.

References: [Apple wallpaper API](https://developer.apple.com/documentation/appkit/nsworkspace/setdesktopimageurl(_:for:options:)), [Sparkle signing and distribution](https://sparkle-project.org/documentation/), [Sparkle security guidance](https://sparkle-project.org/documentation/security-and-reliability/).

## Validation notes

See the accompanying validation report for exact results and limitations. The test strategy uses temporary storage and injected setters; nobody's wallpaper, login items, installed apps, or desktop settings are changed by tests.
