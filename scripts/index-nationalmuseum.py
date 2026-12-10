"""Generate the bounded Nationalmuseum index from official LIDO plus Commons JSON.
Usage: python3 scripts/index-nationalmuseum.py /directory/with/archives-and-verified-json
See README for origin and exact query. This script makes no network requests.
"""
import json
from pathlib import Path
import re
import sys
import tarfile
import xml.etree.ElementTree as ET

ROOT = Path(sys.argv[1])
N = {"l": "http://www.lido-schema.org"}
LANG = "{http://www.w3.org/XML/1998/namespace}lang"
REV = "84ab04e38fb82b459134f6755fa48710c00d43df"
PDM = "http://creativecommons.org/publicdomain/mark/1.0/"
COLLAB = {"Images from the Nationalmuseum Stockholm", "CC-PD-Mark"}
ID = re.compile(r" - Nationalmuseum - ([1-9][0-9]{0,11})\.tif$", re.I)

paintings = {}
for path in sorted(ROOT.glob("valid_items_transform_*.tgz")):
    with tarfile.open(path) as archive:
        for member in archive:
            if not member.isfile() or not member.name.endswith(".xml") or member.size > 200_000:
                continue
            doc = ET.parse(archive.extractfile(member))

            def texts(path):
                return [" ".join(x.text.split()) for x in doc.findall(path, N) if x.text and x.text.strip()]

            if texts(".//l:objectWorkType/l:conceptID") != ["http://vocab.getty.edu/aat/300033618"]:
                continue
            if texts(".//l:recordRights/l:rightsType/l:term") != ["CC0"]:
                continue
            if set(texts(".//l:rightsResource/l:rightsType/l:term")) != {PDM}:
                continue
            ids = texts(".//l:recordWrap/l:recordID")
            if len(ids) != 1 or not ids[0].isdigit():
                continue
            titles = {v.get(LANG): v.text.strip() for v in doc.findall(
                ".//l:titleSet/l:appellationValue", N) if v.text and v.text.strip()}
            title = titles.get("en") or titles.get("sv")
            photographers = texts(".//l:rightsResource/l:rightsHolder//l:appellationValue")
            name = texts(".//l:eventActor//l:nameActorSet/l:appellationValue")
            dates = [v.text.strip() for v in doc.findall(".//l:eventDate/l:displayDate", N)
                     if v.get(LANG) == "en" and v.text and v.text.strip()]
            if not title:
                continue
            paintings[ids[0]] = {
                "title": title,
                "artist": name[0] if name else None,
                "date": dates[0] if dates else None,
                "photographer": photographers[0] if photographers else None,
                "imageRights": PDM,
            }

artworks = {}
for path in sorted(ROOT.glob("verified-*.json")):
    for page in json.loads(path.read_text()).get("query", {}).get("pages", []):
        name = page.get("title", "")
        match = ID.search(name)
        if not match or match[1] not in paintings or len(page.get("imageinfo", [])) != 1:
            continue
        image = page["imageinfo"][0]
        meta = {k: v.get("value") for k, v in image.get("extmetadata", {}).items()}
        if not COLLAB.issubset(meta.get("Categories", "").split("|")):
            continue
        if meta.get("License") != "pd" or meta.get("Copyrighted") != "False" or meta.get("Restrictions") != "":
            continue
        if image.get("mime") != "image/tiff" or not re.fullmatch(r"[a-f0-9]{40}", image.get("sha1", "")):
            continue
        if image.get("thumbwidth") != 1280 or not 1 <= image.get("thumbheight", 0) <= 1113:
            continue
        artworks[match[1]] = {
            "objectId": int(match[1]),
            "pageId": page["pageid"],
            "fileTitle": name,
            "sha1": image["sha1"],
            **paintings[match[1]],
        }

print(json.dumps({
    "lido": f"https://github.com/NationalmuseumSWE/WikidataCollection/tree/{REV}",
    "commons": "https://commons.wikimedia.org/wiki/Commons:Nationalmuseum_Stockholm",
    "artworks": sorted(artworks.values(), key=lambda item: item["objectId"]),
}, ensure_ascii=False, indent=2))
