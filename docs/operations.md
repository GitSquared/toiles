# Operating Toiles

Give each deployment its own private Blob store. Keep `BLOB_READ_WRITE_TOKEN` and `CRON_SECRET` server-side; never share them with preview builds or bake them into the client. A deployed app can use its Vercel AI Gateway identity; set `AI_GATEWAY_API_KEY` only if a separate key is necessary. The curator defaults to `zai/glm-5.3-flash`; `TOILES_CURATOR_MODEL` may select either that model or `moonshotai/kimi-k3.1-pro`. Both support image input and structured output. An existing Gemini override must be removed or updated before rollout. Requests are restricted to the `token-pass` provider and fail closed rather than using regular Gateway credit if the allowance is exhausted. An active Vercel Token Pass subscription on the credential’s team is required. The daily painting schedule and other operations that do not call the curator are unaffected.

The weekly schedule is defined in [`vercel.json`](../vercel.json). The official site URL is still used for features such as share links and production caching; a fork should review those origin references before deploying publicly.

## Toile of the Day

The `daily-wallpaper` Vercel Schedule calls `GET /api/cron/daily-wallpaper` at 21:00 Europe/Paris using the same `CRON_SECRET` as the weekly Curator. It saves tomorrow’s painting ID in the existing catalog. The homepage, its share card and the Mac manifest all read the saved pick. Paris midnight activates the prepared pick, independent of scheduler jitter. Running the schedule again does not replace a valid pick; if a run is missed, the last still-published pick stays up. No model or image download is involved.

On first rollout, use **Run Now** on the production `daily-wallpaper` schedule to seed today and tomorrow, then verify the homepage’s artwork link matches `/api/wallpaper/v1`. Until seeded, the legacy catalog shows its oldest compatible original, which becomes the first saved pick; preview still uses a sample and cannot run the writer. If a scheduled painting is withdrawn, a manual run can replace it.

## Authenticated operations

The scheduler calls `GET /api/cron/paintings` with `Authorization: Bearer $CRON_SECRET` to queue the weekly publication workflow. The same authenticated route accepts these explicit `POST` operations:

- `{ "task": "propose", "day": "2026-12-10" }` returns candidate IDs, source image links, credits, palette and usage in the Workflow result. It never writes to the catalog. The UTC day is optional.
- Publish via `{ "seed": ["<source-id>"], "approvedImages": { "<source-id>": "<exact imageUrl from the proposal>" } }`. Supply only visually approved works. Each is resolved through its museum adapter again; if the currently eligible image URL differs from the reviewed URL, the work is skipped. At most fifteen works are ranked again by the curator. Include `"retry": true` alongside the same approved IDs and URLs to retry a confirmed failed reservation.
- `{ "task": "originals", "ids": ["met-437587"] }` audits up to ten already-published IDs without writing. Add `"apply": true` only for an approved batch. It rechecks source rights and asset identity, never asks the curator model, and replaces only a verified larger scan of the same crop. The publication count and cadence are unchanged.
- `{ "task": "labels" }` backfills light/dark labels for works collected before the label existed. It reads the stored images and rewrites only the catalog; blobs, ids and order are untouched.
- `{ "task": "compare" }` ranks one fixed shortlist with GLM 5.3 Flash and Kimi K3.1 Pro and returns their picks and usage. It publishes nothing and needs model access.

For weekly cruise publication, send the same reviewed seed payload with `"mode": "cruise"` and the proposal's `day` (current UTC week, Sunday to Saturday). This is only allowed after 100 are visible. A committed batch closes the week, even if some or all of its reviewed images failed the final checks. Use `{"task": "propose", "mode": "cruise"}` to preview possible picks without publication; the default explicit proposal remains the launch proposal. The total stored catalog cap is 900 works and 4 MiB of metadata; the public grid loads twelve works at a time.

Editorial exclusions in `lib/editorial.ts` keep known misses out of the gallery and out of future collection. An exclusion is not a storage deletion.

## Public painting image cache

Only successful published JPEGs on the canonical production origin get a
long edge TTL: one year for revisioned originals, 30 days for legacy
unversioned originals. The original's browser TTL remains one hour. Preview,
generated deployment URLs, query or authenticated requests, errors and
conditional 304 responses do not populate this cache. The Blob store is private.
Next.js responsive variants use a seven-day minimum TTL, four gallery widths plus larger hero-only widths (1600, 2048, 2560 and 3840 px), and WebP
where supported. No derivative copies are stored in Blob.

Public gallery pages and the daily manifest use the catalog's private Blob CDN
cache (60 seconds). The manifest itself stays uncached so the daily pick can
change at Paris midnight. Image and share-card membership, editorial
exclusions, and Curator mutations still use the authoritative catalog rather than
relying on a cached publication snapshot.

To withdraw a painting, record the affected revision paths before changing the
catalog, then remove it from the published catalog or deploy an editorial
exclusion. Verify that a query-suffixed origin request returns 404. From the
linked production project, hard-delete the per-painting tag **and** the optimizer
cache for every previously published source path (including the legacy alias if
ever used):

```sh
vercel cache dangerously-delete --tag painting-<source-id>
vercel cache dangerously-delete --srcimg /api/art/<source-id>/<revision>
# Only if the old unversioned path was used as an optimizer source:
vercel cache dangerously-delete --srcimg /api/art/<source-id>
```

[Delete, rather than invalidate](https://vercel.com/docs/cli/cache), so an edge
cannot serve stale artwork while it refreshes. Verify the canonical original,
share card and a previously warm optimizer URL no longer return the painting.
Deletion does not recall copies already cached in a visitor's browser or share
app. Avoid purging the whole project's cache.

## Backfill painting placeholders

New paintings get a compact BlurHash from the existing thumbnail decode. For earlier paintings, send an authenticated `POST /api/cron/paintings` with `{"task":"blurhash"}` and inspect the returned Workflow run. Expect `remaining: 0` for the first ~100 works; if `remaining` or `unreadable` is nonzero, inspect the run before retrying. Each run processes at most 120 missing visible records in small steps and conditionally updates only catalog metadata. Existing hashes, excluded works, scheduler state and original JPEGs are untouched. No Curator model calls are made.
