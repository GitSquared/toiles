"""Generate Toiles' bounded NGA catalog from two official, revision-pinned CSVs."""
import csv
import hashlib
import json
import re
import sys
from pathlib import Path

CAP = 384
UUID = re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\Z")
OBJECT_ID = re.compile(r"[1-9][0-9]{0,11}\Z")
LANDSCAPE = re.compile(
    r"\b(landscapes?|seascapes?|seashore|coast\w*|shore\w*|harbou?r|bay|"
    r"mountains?|valley|vale|glen|rivers?|stream|lakes?|waterfall|"
    r"forest|wood\w*|grove|meadow|fields?|countryside|gardens?|sky|skies|"
    r"sunset|sunrise|twilight|dawn|dusk|cliffs?|islands?|winter|"
    r"moonlight|ruin\w*|pasture|fjord|water\w*|snow)\b", re.I
)
PEOPLE = re.compile(r"\b(portraits?|virgin|madonna|saint|christ|child|battle|nude)\b", re.I)
REFERENCE = "82649"


def rows(path):
    with open(path, newline="", encoding="utf-8-sig") as file:
        yield from csv.DictReader(file)


def generate(objects, images):
    objects_by_id = {}
    for work in rows(objects):
        ident, title = work["objectid"], work["title"].strip()
        if (OBJECT_ID.fullmatch(ident) and work["classification"] == "Painting"
                and work["accessioned"] == "1" and work["isvirtual"] == "0"
                and LANDSCAPE.search(title) and not PEOPLE.search(title)):
            objects_by_id[ident] = work
    best = {}
    for image in rows(images):
        ident, uuid = image["depictstmsobjectid"], image["uuid"]
        if (ident not in objects_by_id or image["openaccess"] != "1"
                or image["viewtype"] != "primary" or image["maxpixels"]
                or not UUID.fullmatch(uuid)
                or image["iiifurl"] != f"https://api.nga.gov/iiif/{uuid}"):
            continue
        try:
            width, height = int(image["width"]), int(image["height"])
        except ValueError:
            continue
        if width < 1200 or height < 600 or not 1.2 <= width / height <= 3:
            continue
        rank = (-(width * height), uuid)
        if ident not in best or rank < best[ident][0]:
            best[ident] = (rank, uuid, width, height)

    if REFERENCE not in best:
        raise ValueError("Reference painting did not pass the artwork and image rights checks")
    ids = sorted(best, key=lambda value: hashlib.sha256(value.encode()).digest())[:CAP - 1]
    ids = list(dict.fromkeys([REFERENCE, *ids]))
    result = []
    for ident in ids:
        work = objects_by_id[ident]
        _, uuid, _, _ = best[ident]
        result.append({
            "objectId": int(ident),
            "imageId": uuid,
            "title": work["title"].strip(),
            "artist": work["attribution"].strip(),
            "date": work["displaydate"].strip(),
            "creditLine": work["creditline"].strip(),
            "openAccess": True,
        })
    return result


if __name__ == "__main__":
    if len(sys.argv) != 4 or not re.fullmatch(r"[a-f0-9]{40}", sys.argv[1]):
        raise SystemExit("usage: build-nga-index.py <upstream sha> <objects.csv> <published_images.csv>")
    result = generate(sys.argv[2], sys.argv[3])
    output = Path(__file__).resolve().parents[1] / "data" / "nga-open-access.json"
    lines = [json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in result]
    output.write_text(
        '{\n  "revision": "' + sys.argv[1] + '",\n  "artworks": [\n    '
        + ",\n    ".join(lines) + "\n  ]\n}\n", encoding="utf-8"
    )
    print(f"Wrote {len(result)} NGA artworks")
