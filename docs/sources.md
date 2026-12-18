# Artwork sources

Source adapters live in [`lib/sources/`](../lib/sources/). The notes below document selected shortlists and how to rebuild them; they are not the complete list of supported museums. Check the image-level rights and provenance, and keep metadata, credit, source link, and image together. [Museum marks](museum-marks.md) are separate from artwork rights.

## National Gallery of Art (Washington)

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

## Rijksmuseum

Discovery uses the museum's [keyless Linked Art Search](https://data.rijksmuseum.nl/docs/search)
and resolves at most twelve painting records per run. It accepts only an
explicit CC0 or Public Domain Mark notice on the exact image's digital
carrier, never a license on the object metadata alone. The gallery keeps the
two rights designations distinct and links to the official collection record.
Image variants are resolved through the source adapter and validated before use.

## Te Papa Tongarewa and works on paper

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

## Städel Museum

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

## Nationalmuseum Stockholm

The Swedish Nationalmuseum [officially released paintings as public domain](https://www.nationalmuseum.se/en/nationalmuseum-releases-3-000-images-on-wikimedia-commons) in [partnership with Wikimedia Sverige](https://commons.wikimedia.org/wiki/Commons:Nationalmuseum_Stockholm). The metadata license and image rights are distinct: CC0 catalogue data, Public Domain Mark 1.0 images. Catalogue URLs link to the museum detail, and credit separately names the photographer when available.

The bounded index (`nms-<museum object id>`) joins records in the museum-linked [LIDO snapshot](https://github.com/NationalmuseumSWE/WikidataCollection/tree/84ab04e38fb82b459134f6755fa48710c00d43df) to exact TIFFs in the partner release. At collection time one public Commons query verifies up to 24 exact file identities, original hashes, rights and partner category, then checks the 1280px JPEG derivative corresponds to that original. No credential, scraping, general Commons feed, or full-resolution TIFF download is required.

To regenerate the index, place the three pinned `valid_items_transform_*.tgz` archives and `verified-*.json` Commons Action API responses in a scratch directory. Start with up to two 30-file pages in the Commons categories “Landscape paintings in the Nationalmuseum Stockholm”, “Marine paintings in the Nationalmuseum Stockholm” and “19th-century landscape paintings in the Nationalmuseum Stockholm”. Take the wide single-file candidates listed in the [partnership](https://commons.wikimedia.org/wiki/Category:Images_from_the_Nationalmuseum_Stockholm) and re-query their page IDs (up to 30 per request) with `action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url%7Csize%7Cmime%7Cextmetadata%7Csha1&iiextmetadatafilter=Categories%7CCopyrighted%7CLicense%7CRestrictions&iiurlwidth=1280`. Save those recheck responses as `verified-*.json` and run `python3 scripts/index-nationalmuseum.py /path/to/scratch > data/nationalmuseum-open-access.json`.

## Petit Palais (Paris Musées)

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

## Smithsonian American Art Museum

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

## SMK – National Gallery of Denmark

The shortlist is based on the [museum’s official Wikimedia Denmark partnership](https://commons.wikimedia.org/wiki/Commons:SMK_-_Statens_Museum_for_Kunst).
Each candidate is a reviewed landscape painting and revalidates the
partnership upload's exact accession, original SHA-1, uploader record and
file-specific CC0 contribution marker before Toiles uses its 1280-pixel JPEG.
The underlying artwork's separate public-domain status is not a substitute
for the image's CC0 marker. Attribution and artwork links point to SMK itself.
No account, SMK API, or bundled images are used.
