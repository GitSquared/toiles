"""Generate a small SAAM painting index from the official Open Access JSONL shards."""
from pathlib import Path
import hashlib
import json
import re
import sys

SHARDS = {f"{i:x}0.txt" for i in range(16)}
ASSET = re.compile(r"SAAM-[A-Za-z0-9._-]{1,60}\Z")
OBJECT = re.compile(r"https://americanart\.si\.edu/collections/search/artwork/\?id=([1-9][0-9]{0,11})\Z")
CONTENT = "https://ids.si.edu/ids/deliveryService?id="
PEOPLE_FIRST = re.compile(
    r"\b(man|men|woman|women|child|children|portrait|christ|madonna|saint|crusaders|"
    r"justice|catlin|ojibwe|ojibwa|battle|nude|people|figure|figures|soldiers|city|street|plaza|death|theatre|spoonbill|antelope|hunting|sioux|egypt|still life)\b", re.I
)


def string(fields, label):
    return next((str(field["content"]).strip() for field in fields
                 if field.get("label") == label and field.get("content")), "")


def row(record):
    content = record.get("content", {})
    description = content.get("descriptiveNonRepeating", {})
    details = content.get("freetext", {})
    title = description.get("title", {}).get("content", "")
    if (description.get("unit_code") != "SAAM"
            or description.get("data_source") != "Smithsonian American Art Museum"
            or string(details.get("objectType", []), "Type") != "Painting"
            or "Landscapes" not in content.get("indexedStructured", {}).get("topic", [])
            or not title or PEOPLE_FIRST.search(title)):
        return None
    match = OBJECT.fullmatch(description.get("record_link", ""))
    if not match:
        return None
    for image in description.get("online_media", {}).get("media", []):
        asset = image.get("idsId", "")
        width, height = image.get("width"), image.get("height")
        if (image.get("type") != "Images" or image.get("usage", {}).get("access") != "CC0"
                or not ASSET.fullmatch(asset) or image.get("content") != CONTENT + asset
                or type(width) is not int or type(height) is not int
                or not 640 <= height < width <= 20_000 or width < 1280
                or not 1.15 <= width / height <= 3.2):
            continue
        artist = string(details.get("name", []), "Artist")
        artist = re.split(r", (?:born|died)\b", artist, maxsplit=1)[0]
        return {
            "id": int(match[1]),
            "asset": asset,
            "title": title,
            "artist": artist,
            "date": string(details.get("date", []), "Date"),
            "credit": string(details.get("creditLine", []), "Credit Line") or description["data_source"],
            "mediaAccess": "CC0",
        }
    return None


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: build-saam-index.py <directory of 16 SAAM shards>")
    source = Path(sys.argv[1])
    rows = {}
    checksums = {}
    for name in sorted(SHARDS):
        path = source / name
        raw = path.read_bytes()
        if len(raw) > 2 * 1024 * 1024:
            raise ValueError(f"Oversize source shard: {name}")
        checksums[name] = hashlib.sha256(raw).hexdigest()
        for line in raw.splitlines():
            if line and (work := row(json.loads(line))):
                rows[work["id"]] = work
    if not rows:
        raise SystemExit("No qualifying Smithsonian American Art Museum paintings")
    works = sorted(rows.values(), key=lambda work: hashlib.sha256(str(work["id"]).encode()).digest())[:192]
    lines = [json.dumps(work, ensure_ascii=False, separators=(",", ":")) for work in works]
    dest = Path(__file__).resolve().parents[1] / "data" / "saam-open-access.json"
    dest.write_text(
        '{\n  "sha256": ' + json.dumps(checksums, separators=(",", ":")) + ',\n  "artworks": [\n    '
        + ",\n    ".join(lines) + "\n  ]\n}\n", encoding="utf-8"
    )
    print(f"Wrote {len(works)} Smithsonian American Art Museum paintings")
