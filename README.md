# Toiles

Toiles is an early-stage macOS wallpaper app for discovering and living with art.

The first version will explore assigning a light and a dark collection to the macOS appearance. Images and their attribution should stay together. The app should work against a small sample catalog without access to any private infrastructure.

The native daily-wallpaper menu bar app lives in [`macos/`](macos/README.md), with safe fixture testing and a local development build. Its public daily manifest must be deployed through the normal approved process before live use.

## Development

Keep credentials, personal image collections, deployment links, and machine-specific settings outside this repository. Commit only example configuration with placeholder values. Only use sample artwork with documented reuse rights, and keep source and attribution with each work.

No license has been selected yet.

### Gallery prototype

Use Node.js 26 and run:

```sh
npm ci
npm run dev
```

With no credentials the gallery uses a small open-access sample catalog. The production workflow discovers public-domain paintings from an open museum catalog. It keeps the artwork, its source link, rights, and credit together. AI helps choose paintings; museum metadata, not AI, determines eligibility and attribution.

Each painting has its own URL (`/paintings/<id>`), so a view can be linked, reloaded, and closed with the browser, while the image stays behind the deployment's existing access protection.

Production uses a private Vercel Blob store linked to this project and a server-only `CRON_SECRET` to authenticate the scheduler. AI Gateway can use the deployed project's identity; only set `AI_GATEWAY_API_KEY` for environments that require a separate key. Vercel, museum, and model credentials are not required for local browsing and must never be embedded in the frontend.

### Sources and curation

Artwork enters the catalog through a source adapter (`lib/sources/`). Each adapter owns the rights rule for one open-access program and contributes a stable, source-qualified id (`cma-<id>`, `met-<id>`, `tepapa-<id>`). Museum metadata, not the curator, decides rights eligibility and attribution.

The scheduled Sunday 05:00 UTC run automatically curates and publishes up to fifteen new works per UTC week. It uses up to two separate fifteen-image calls through the same curator and publishes only Gemini-approved works. A short or empty batch is fine. Reviewed launch IDs can be submitted separately as a one-off batch. Each explicit batch keeps images at or below 2 MiB and publishes the catalog atomically. The batch reservation is owned by its run: an overlap bails out, a retry may only replace a confirmed failed reservation, and a stale run cannot publish a batch another run replaced.

A work must be a wide, non-square wallpaper shape, but that shape is not treated as landscape evidence. People-first subjects are rejected, and unknown subjects may only be judged from a decoded image. The curator ranks each bounded shortlist of low-resolution thumbnails with AI Gateway and may return fewer than the cap. Missing credentials or a failed or invalid response stops the run, preserving the existing gallery. There is no metadata-only or alternate-model fallback. A light/dark label is derived from each image's tonal balance, never from its title, so it is stable and cannot be moved by a metadata edit. The default model is `google/gemini-2.5-flash-lite` (`TOILES_CURATOR_MODEL` overrides it), and aggregate token use is recorded with the last run. The curator is an ordering aid and never a rights decision.

### Authenticated operations

The scheduler calls `GET /api/cron/paintings` with `Authorization: Bearer $CRON_SECRET` to queue the weekly publication workflow. The same authenticated route accepts these explicit `POST` operations:

- `{ "task": "propose", "day": "2026-12-10" }` returns candidate IDs, source image links, credits, palette and usage in the Workflow result. It never writes to the catalog. The UTC day is optional.
- Publish via `{ "seed": ["<source-id>"], "approvedImages": { "<source-id>": "<exact imageUrl from the proposal>" } }`. Supply only visually approved works. Each is resolved through its museum adapter again; if the currently eligible image URL differs from the reviewed URL, the work is skipped. At most fifteen works are ranked again by the curator. Include `"retry": true` alongside the same approved IDs and URLs to retry a confirmed failed reservation.
- `{ "task": "originals", "ids": ["met-437587"] }` audits up to ten already-published IDs without writing. Add `"apply": true` only for an approved batch. It rechecks source rights and asset identity, never asks Gemini, and replaces only a verified larger scan of the same crop. The publication count and cadence are unchanged.
- `{ "task": "labels" }` backfills light/dark labels for works collected before the label existed. It reads the stored images and rewrites only the catalog; blobs, ids and order are untouched.
- `{ "task": "compare" }` ranks one fixed shortlist with the default and the previous Flash-Lite models and returns their picks and usage. It publishes nothing and needs model access.

For weekly cruise publication, send the same reviewed seed payload with `"mode": "cruise"` and the proposal's `day` (current UTC week, Sunday to Saturday). This is only allowed after 100 are visible. A committed batch closes the week, even if some or all of its reviewed images failed the final checks. Use `{"task": "propose", "mode": "cruise"}` to preview possible picks without publication; the default explicit proposal remains the launch proposal. The total stored catalog cap is 900 works and 4 MiB of metadata; the public grid loads twelve works at a time.

Editorial exclusions in `lib/editorial.ts` hide known misses from the gallery, their detail and image routes, and future collection. The underlying record and image are not deleted.

### National Gallery of Art (Washington)

The [NGA Open Access Policy](https://www.nga.gov/terms-and-notices#open-access-policy)
releases its designated images under CC0. The bounded NGA shortlist is generated
from the museum's [Open Data Collection Dataset](https://github.com/NationalGalleryOfArt/opendata).
The generator joins accessioned landscape-format paintings to **primary images
explicitly marked open access** in `published_images.csv`; the metadata license
on `objects.csv` alone does not qualify an image. The app retains the artwork
credit, links to the official object page, and uses a neutral initials badge.

To refresh, download `data/objects.csv` and `data/published_images.csv` from the
same verified upstream commit, then run:

```sh
python3 scripts/build-nga-index.py <upstream-commit-sha> <objects.csv> <published_images.csv>
```

Review the generated JSON and run the test suite. Only this small metadata
index is checked in; no image files or large exports are bundled. Discovery
rotates bounded pages from the index, and ingestion still validates the
museum JPEG and runs the normal Curator.

### Rijksmuseum

Discovery uses the museum's [keyless Linked Art Search](https://data.rijksmuseum.nl/docs/search)
and resolves at most twelve painting records per run. It accepts only an
explicit CC0 or Public Domain Mark notice on the exact image's digital
carrier, never a license on the object metadata alone. The gallery keeps the
two rights designations distinct and links to the official collection record.
The adapter accepts only the publisher's documented IIIF image host and a
fixed 1200-pixel JPEG variant; ordinary image validation still applies.

### Te Papa Tongarewa and works on paper

The Te Papa starter index in `data/tepapa-open-access.json` contains six
watercolour landscapes on paper, including [Alfred Walsh’s Kaikoura coast](https://collections.tepapa.govt.nz/object/41318).
Entries come from official museum object pages, each with the exact JPEG
representation marked downloadable and **No Known Copyright Restrictions**
under [Te Papa’s reuse guidance](https://www.tepapa.govt.nz/about-collections-online#no-known-copyright).
That statement is recorded verbatim, not treated as CC0. Keep Te Papa’s
caption and the object link next to the work. Refresh only from verified object
records: take the media identifier from the matching image representation,
confirm the public museum preview resolves to its exact public media bucket,
and verify JPEG dimensions, caption and image-specific rights. No artwork
files or API keys are committed. The initial Te Papa source is an indexed
shortlist, not a crawl of its full collection.

Cleveland also reserves eight of its existing 24 discovery slots for CC0
drawings, including watercolour, gouache and ink works on paper. The existing
image checks and visual landscape rubric still apply to every candidate.

### Städel Museum

The [museum's image policy](https://sammlung.staedelmuseum.de/en/concept)
uses the Public Domain Mark for images of public-domain works. The Städel
shortlist uses the institution's primary 1024-pixel JPEGs only when the
official artwork page explicitly labels its **Picture Copyright** public
domain and offers the work's download. The separate CC0 policy for OAI
metadata is not used as image rights evidence. The index refresh reads only
the selected ordinary public work pages listed in `scripts/staedel-works.txt`;
it never accesses the registration-only OAI interface. Run
`python3 scripts/build-staedel-index.py` to refresh it, review the data diff,
and run the tests. The app does not scrape museum pages at runtime.

### Nationalmuseum Stockholm

The Swedish Nationalmuseum [officially released paintings as public domain](https://www.nationalmuseum.se/en/nationalmuseum-releases-3-000-images-on-wikimedia-commons) in [partnership with Wikimedia Sverige](https://commons.wikimedia.org/wiki/Commons:Nationalmuseum_Stockholm). The metadata license and image rights are distinct: CC0 catalogue data, Public Domain Mark 1.0 images. Catalogue URLs link to the museum detail, and credit separately names the photographer when available.

The bounded index (`nms-<museum object id>`) joins records in the museum-linked [LIDO snapshot](https://github.com/NationalmuseumSWE/WikidataCollection/tree/84ab04e38fb82b459134f6755fa48710c00d43df) to exact TIFFs in the partner release. At collection time one public Commons query verifies up to 24 exact file identities, original hashes, rights and partner category, then checks the 1280px JPEG derivative corresponds to that original. No credential, scraping, general Commons feed, or full-resolution TIFF download is required.

To regenerate the index, place the three pinned `valid_items_transform_*.tgz` archives and `verified-*.json` Commons Action API responses in a scratch directory. Start with up to two 30-file pages in the Commons categories “Landscape paintings in the Nationalmuseum Stockholm”, “Marine paintings in the Nationalmuseum Stockholm” and “19th-century landscape paintings in the Nationalmuseum Stockholm”. Take the wide single-file candidates listed in the [partnership](https://commons.wikimedia.org/wiki/Category:Images_from_the_Nationalmuseum_Stockholm) and re-query their page IDs (up to 30 per request) with `action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url%7Csize%7Cmime%7Cextmetadata%7Csha1&iiextmetadatafilter=Categories%7CCopyrighted%7CLicense%7CRestrictions&iiurlwidth=1280`. Save those recheck responses as `verified-*.json` and run `python3 scripts/index-nationalmuseum.py /path/to/scratch > data/nationalmuseum-open-access.json`.

### Petit Palais (Paris Musées)

The shortlist contains manually verified landscape paintings from the
[Paris Musées Open Content programme](https://www.parismuseescollections.paris.fr/fr/les-images-sous-droits).
Each entry must have the official work page's CC0 image notice and matching
Petit Palais accession, plus a public-domain file from the
[Paris Musées Wikimedia partnership](https://commons.wikimedia.org/wiki/Commons:Paris_Mus%C3%A9es)
that credits and links to the same museum work. The exact Commons file page
ID and museum record are preserved in the index for rechecking (Commons
`?curid=<commonsPage>`); only its verified 1280-pixel JPEG is read by Toiles.
No token, scraping, or registered museum API is required, and no images are
bundled. Recheck both the museum work page and the file's individual credit
and rights before adding or replacing a row.

### Smithsonian American Art Museum

The SAAM-only landscape sample is built offline from the Smithsonian's
[anonymous Open Access bulk metadata](https://sidatasciencelab.github.io/siopenaccess/SI%20Open%20Access%20SAAM%20S3%20Example.html).
The generator verifies the museum unit, painting classification, landscape
topic, and the exact image's own CC0 access flag; CC0 object metadata by itself
never qualifies. The index tracks the 16 raw input SHA-256 hashes. Download
`00.txt`, `10.txt`, …, `f0.txt` from the official
`https://smithsonian-open-access.s3.us-west-2.amazonaws.com/metadata/edan/saam/`
prefix into a scratch directory, then run
`python3 scripts/build-saam-index.py <directory-of-shards>`. The bulk files and
photos are not bundled. The adapter uses the institution’s
[documented bounded IDS image delivery](https://sirismm.si.edu/siris/ImageDisplay.htm),
which needs no credentials.

### SMK – National Gallery of Denmark

The shortlist is based on the [museum’s official Wikimedia Denmark partnership](https://commons.wikimedia.org/wiki/Commons:SMK_-_Statens_Museum_for_Kunst).
Each candidate is a reviewed landscape painting and revalidates the
partnership upload's exact accession, original SHA-1, uploader record and
file-specific CC0 contribution marker before Toiles uses its 1280-pixel JPEG.
The underlying artwork's separate public-domain status is not a substitute
for the image's CC0 marker. Attribution and artwork links point to SMK itself.
No account, SMK API, or bundled images are used.

### Public painting image cache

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

### Backfill painting placeholders

New paintings get a compact BlurHash from the existing thumbnail decode. For earlier paintings, send an authenticated `POST /api/cron/paintings` with `{"task":"blurhash"}` and inspect the returned Workflow run. Expect `remaining: 0` for the first ~100 works; if `remaining` or `unreadable` is nonzero, inspect the run before retrying. Each run processes at most 120 missing visible records in small steps and conditionally updates only catalog metadata. Existing hashes, excluded works, scheduler state and original JPEGs are untouched. No Curator model calls are made.
