"""Refresh a bounded shortlist from official Städel work pages; no credentials."""
from html import unescape
from pathlib import Path
import json
import re
import sys
import time
from urllib.request import build_opener, HTTPRedirectHandler, Request

BASE = "https://sammlung.staedelmuseum.de/en/work/"
CDN = r"https://cdn\.staedelmuseum\.de/images/[a-f0-9]{2}/[a-f0-9]{2}/([1-9][0-9]{0,11})/thumb-xl\.jpg"
SLUG = re.compile(r"[a-z0-9-]{1,120}\Z")
LIMIT = 2 * 1024 * 1024


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def clean(text):
    return " ".join(unescape(re.sub(r"<[^>]*>", "", text)).split())


def find(pattern, document):
    match = re.search(pattern, document, re.S)
    return clean(match.group(1)) if match else ""


def row(slug, doc):
    def meta(key):
        return find(r'<meta property="' + re.escape(key) + r'" content="([^"]+)"', doc)

    def property(caption):
        return find(r'<dt class="dsProperty__caption">' + re.escape(caption) + r'</dt>\s*<dd[^>]*>(.*?)</dd>', doc)

    # The work page must mark the picture (not the record) as public domain
    # and expose the download action for this exact work. The CDN asset is the
    # museum's own primary image, not a third-party reproduction or render.
    url = BASE + slug
    if (meta("og:url") != url or property("Picture Copyright") != "Public Domain"
            or property("Object Type") != "painting (artwork)"
            or f'data-action="download" data-target="{url}/download"' not in doc):
        return None
    image = meta("og:image")
    match = re.fullmatch(CDN, image)
    if not match:
        return None
    try:
        width, height = (int(meta("og:image:" + field)) for field in ("width", "height"))
    except ValueError:
        return None
    if not 640 <= height < width <= 1024 or width / height < 1.1:
        return None
    # Identity stays tied to the museum object's published digital permalink
    # (whose identifier matches the asset), not to translated URL slugs.
    number = match[1]
    if f'staedelmuseum.de/go/ds/{number}' not in doc:
        return None
    return {
        "museumId": number,
        "title": property("Title") or meta("og:title"),
        "artist": property("Painter"),
        "date": find(r'<span class="dsArtwork__titleYear">(.*?)</span>', doc).lstrip(", "),
        "credit": property("Creditline") or "Städel Museum, Frankfurt am Main",
        "url": url,
        "image": image,
        "width": width,
        "height": height,
        "pictureCopyright": "Public Domain",
    }


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    slugs = (root / "scripts" / "staedel-works.txt").read_text().splitlines()
    if not slugs or len(slugs) > 80 or not all(SLUG.fullmatch(slug) for slug in slugs):
        raise SystemExit("Expected up to 80 plain Städel work slugs")
    rows = {}
    errors = []
    opener = build_opener(NoRedirect())
    for slug in dict.fromkeys(slugs):
        try:
            with opener.open(Request(BASE + slug, headers={"Accept": "text/html"}), timeout=12) as res:
                page = res.read(LIMIT + 1)
            if len(page) > LIMIT:
                raise ValueError("Work page exceeded limit")
            candidate = row(slug, page.decode("utf-8"))
            if candidate:
                rows[candidate["museumId"]] = candidate
            else:
                print(f"Skipped {slug}: did not pass picture metadata criteria", file=sys.stderr)
        except Exception as error:
            errors.append(f"{slug}: {error}")
        time.sleep(0.25)
    if errors:
        raise SystemExit("\n".join(errors))
    if not rows:
        raise SystemExit("No qualifying rows")
    output = root / "data" / "staedel-open-access.json"
    lines = [json.dumps(candidate, ensure_ascii=False, separators=(",", ":")) for candidate in rows.values()]
    output.write_text("[\n  " + ",\n  ".join(lines) + "\n]\n", encoding="utf-8")
    print(f"Wrote {len(rows)} Städel artworks")
