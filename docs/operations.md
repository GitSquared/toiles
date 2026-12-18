# Operating Toiles

Give each deployment its own private Blob store. Keep `BLOB_READ_WRITE_TOKEN` and `CRON_SECRET` server-side; never share them with preview builds or bake them into the client. A deployed app can use its Vercel AI Gateway identity; set `AI_GATEWAY_API_KEY` only if a separate key is necessary. `TOILES_CURATOR_MODEL` is an optional model override.

The weekly schedule is defined in [`vercel.json`](../vercel.json). The official site URL is still used for features such as share links and production caching; a fork should review those origin references before deploying publicly.

## Authenticated operations

The scheduler calls `GET /api/cron/paintings` with `Authorization: Bearer $CRON_SECRET` to queue the weekly publication workflow. The same authenticated route accepts these explicit `POST` operations:

- `{ "task": "propose", "day": "2026-12-10" }` returns candidate IDs, source image links, credits, palette and usage in the Workflow result. It never writes to the catalog. The UTC day is optional.
- Publish via `{ "seed": ["<source-id>"], "approvedImages": { "<source-id>": "<exact imageUrl from the proposal>" } }`. Supply only visually approved works. Each is resolved through its museum adapter again; if the currently eligible image URL differs from the reviewed URL, the work is skipped. At most fifteen works are ranked again by the curator. Include `"retry": true` alongside the same approved IDs and URLs to retry a confirmed failed reservation.
- `{ "task": "originals", "ids": ["met-437587"] }` audits up to ten already-published IDs without writing. Add `"apply": true` only for an approved batch. It rechecks source rights and asset identity, never asks Gemini, and replaces only a verified larger scan of the same crop. The publication count and cadence are unchanged.
- `{ "task": "labels" }` backfills light/dark labels for works collected before the label existed. It reads the stored images and rewrites only the catalog; blobs, ids and order are untouched.
- `{ "task": "compare" }` ranks one fixed shortlist with the default and the previous Flash-Lite models and returns their picks and usage. It publishes nothing and needs model access.

For weekly cruise publication, send the same reviewed seed payload with `"mode": "cruise"` and the proposal's `day` (current UTC week, Sunday to Saturday). This is only allowed after 100 are visible. A committed batch closes the week, even if some or all of its reviewed images failed the final checks. Use `{"task": "propose", "mode": "cruise"}` to preview possible picks without publication; the default explicit proposal remains the launch proposal. The total stored catalog cap is 900 works and 4 MiB of metadata; the public grid loads twelve works at a time.

Editorial exclusions in `lib/editorial.ts` keep known misses out of the gallery and out of future collection. An exclusion is not a storage deletion.

## Public painting image cache

Only successful, published JPEGs at the canonical production gallery receive
a 30-day Vercel CDN TTL and a one-hour browser TTL. The backing Blob store
stays private. Preview and generated deployment URLs, query or authenticated
requests, errors and conditional 304 responses do not populate the edge
cache. No other routes use this cache policy.

To withdraw a painting, first remove it from the published catalog or add an
editorial exclusion and deploy that change. Verify the origin denies a
query-suffixed image request. Then, from the linked production Vercel project,
delete the tag for that ID, not the whole cache:

```sh
vercel cache dangerously-delete --tag painting-<source-id>
```

[Delete, rather than invalidate](https://vercel.com/docs/caching/cdn-cache/purge),
so a read cannot receive stale cached artwork while it is refreshed. Verify
that the ordinary canonical image URL now returns 404, too. The tag deletion
affects Vercel, not copies already cached by a browser for up to one hour.
For a still-published artwork, send two GETs from the same region
(`curl -sS -D - -o /dev/null URL`) and check that `x-vercel-cache`
reports a `HIT` after warming.

## Backfill painting placeholders

New paintings get a compact BlurHash from the existing thumbnail decode. For earlier paintings, send an authenticated `POST /api/cron/paintings` with `{"task":"blurhash"}` and inspect the returned Workflow run. Expect `remaining: 0` for the first ~100 works; if `remaining` or `unreadable` is nonzero, inspect the run before retrying. Each run processes at most 120 missing visible records in small steps and conditionally updates only catalog metadata. Existing hashes, excluded works, scheduler state and original JPEGs are untouched. No Curator model calls are made.
