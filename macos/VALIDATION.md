# Development validation — 11 December 2026

Built on Neuromancer using Xcode 27.2 (27B52), Swift 6.4.2, and Node 26.14.0. Base: homepage PR #39, `dixie/soft-edge-homepage`, exact commit `ee9d9f015c63e9962f2de428548730e3ffe1b336`.

## Passed

- 10 native XCTest cases with synthetic JPEGs, injected wallpaper setters, and temporary directories: manifest origin/path/version/date validation, image integrity, corruption recovery, original download dedupe, forced refresh, startup persistence, pause, concurrent refresh coalescing, docking/offline restoration, setter failure, Paris midnight/DST, a download crossing midnight, and transport response/stream limits.
- 138 web tests, including the shared homepage-to-manifest picker, Paris midnight/DST, missing originals, and editorial exclusions.
- TypeScript check and Next production build; `/api/wallpaper/v1` appears as a dynamic route.
- Local production-server HTTP check without private credentials: GET `/api/wallpaper/v1` returns 503 JSON, `Cache-Control: no-store`, `Vercel-CDN-Cache-Control: no-store`, and `X-Content-Type-Options: nosniff`; POST returns 405. A sample thumbnail is not advertised as an original. Local test server was stopped afterward.
- Website-generated synthetic manifest/JPEG consumed by the packaged release executable's `--fixture-smoke` mode. Exactly one injected setter call across two refreshes; no real desktop API or persistent preferences used.
- Optimized Apple Silicon `.app` build; ad-hoc code signature verified with `codesign --verify --strict`.

## Dependency installation limitation

A clean `npm ci --ignore-scripts` failed with registry HTTP 403 for locked `react-remove-scroll-bar@2.3.9`; offline install confirmed that tarball was absent from the local cache. Validation used a copied dependency tree from the existing local homepage build (`/private/tmp/toiles-wall.7MSC3m`), whose package-lock hash matches this checkout. Every installed package version matches the lock except `react-remove-scroll-bar`, installed at 2.3.8 rather than locked 2.3.9. All non-optional locked packages are present; missing packages are optional platform packages. The lockfile was not changed. The new manifest/native code does not use this popover dependency, but a fully reproducible clean web build remains unverified until the locked package can be obtained.

## Explicitly unverified / deferred

- Real wallpaper application, live menu interaction, physical docking, actual sleep/wake, inactive/fullscreen Spaces, login-item registration/approval, and Gatekeeper installation. No wallpaper, login item, app installation, or Mac settings were changed during this task.
- Production manifest/image connectivity: the new manifest endpoint is not deployed. A protected preview is not public; no bypass was created or exported and no deployment permissions were changed.
- Notarization, signed distribution, and Sparkle upgrades: zero usable code-signing identities were visible. The app is a local ad-hoc development build; automatic application updates are disabled. The release prerequisites are in `README.md`. No certificate/key generation, account enrollment, release, or appcast publication occurred.
- macOS 13 runtime and Intel hardware were not available; the delivered executable is arm64 with a macOS 13 minimum target.

No production merge or deployment was performed. The source change is isolated from Gaby's existing checkout.
