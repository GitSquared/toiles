import assert from "node:assert/strict";
import { test } from "node:test";
import index from "../data/nationalmuseum-open-access.json";
import { candidateSchema } from "./paintings";
import { nationalmuseum, asNationalmuseumCandidate } from "./sources/nationalmuseum";

const item = index.artworks.find(({ objectId }) => objectId === 17668)!;
const file = "At_the_Edge_of_the_Forest_%28Lodewyk_de_Vadder%29_-_Nationalmuseum_-_17668.tif";
const original = `https://upload.wikimedia.org/wikipedia/commons/6/63/${file}`;
const thumbnail = `https://thumb.wikimedia.org/wikipedia/commons/thumb/6/63/${file}/lossy-page1-1280px-${file}.jpg`;
function verifiedPage() {
  return {
    ns: 6, pageid: item.pageId, title: item.fileTitle,
    imageinfo: [{
      sha1: item.sha1, mime: "image/tiff", url: original, thumburl: thumbnail + "?utm_source=commons.wikimedia.org",
      thumbwidth: 1280, thumbheight: 950,
      extmetadata: {
        Categories: { value: "Landscape paintings|CC-PD-Mark|Images from the Nationalmuseum Stockholm" },
        License: { value: "pd" }, Copyrighted: { value: "False" }, Restrictions: { value: "" },
      },
    }],
  };
}

test("Nationalmuseum uses the exact official LIDO/Commons match and preserves reproduction credit", () => {
  const match = asNationalmuseumCandidate(item, verifiedPage())!;
  assert.equal(match.id, "nms-17668");
  assert.equal(match.title, "At the Edge of the Forest");
  assert.equal(match.upstreamImage, thumbnail);
  assert.match(match.creditLine!, /Bodil Karlsson/);
  assert.equal(match.license, "Public Domain Mark 1.0");
  assert.match(match.sourceUrl, /objectId=17668/);
  assert.equal(candidateSchema.safeParse({ ...match, license: "CC0" }).success, false);
});

test("Nationalmuseum rejects replaced files, different derivatives, and weakened or missing rights", () => {
  for (const edit of [
    (page: ReturnType<typeof verifiedPage>) => { page.imageinfo[0].sha1 = "0".repeat(40); },
    (page: ReturnType<typeof verifiedPage>) => { page.imageinfo[0].thumburl = thumbnail.replace("/6/63/", "/3/33/"); },
    (page: ReturnType<typeof verifiedPage>) => { page.imageinfo[0].thumburl = thumbnail.replace("thumb.wikimedia.org", "example.com"); },
    (page: ReturnType<typeof verifiedPage>) => { page.imageinfo[0].extmetadata.Restrictions.value = "non-commercial"; },
    (page: ReturnType<typeof verifiedPage>) => { page.imageinfo[0].extmetadata.Categories.value = "CC-PD-Mark"; },
    (page: ReturnType<typeof verifiedPage>) => { page.imageinfo[0].extmetadata.License.value = "cc-by-sa"; },
    (page: ReturnType<typeof verifiedPage>) => { page.ns = 0; },
  ]) {
    const page = verifiedPage();
    edit(page);
    assert.equal(asNationalmuseumCandidate(item, page), null);
  }
  assert.equal(asNationalmuseumCandidate({ ...item, imageRights: "CC0" }, verifiedPage()), null);
});

test("Nationalmuseum checks only a rotating bounded page and a known seed can be loaded explicitly", async (t) => {
  const groups: string[][] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://commons.wikimedia.org");
    const pageIds = url.searchParams.get("pageids")!.split("|");
    groups.push(pageIds);
    assert.ok(pageIds.length <= 24);
    return Response.json({ query: { pages: pageIds.includes(String(item.pageId)) ? [verifiedPage()] : [] } });
  });
  assert.equal(await nationalmuseum.fetchById("999999"), null);
  await nationalmuseum.collect("2026-12-10");
  await nationalmuseum.collect("2026-12-11");
  assert.notDeepEqual(groups[0], groups[1]);
  assert.equal((await nationalmuseum.fetchById("17668"))?.id, "nms-17668");
  assert.deepEqual(groups.at(-1), [String(item.pageId)]);
});
