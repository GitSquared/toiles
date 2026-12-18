import { test } from "node:test";
import assert from "node:assert/strict";
import { fixturePaintings } from "../data/paintings";
import { displayedDailyPainting, planDailyPicks } from "./daily-selection";
import { dailyWallpaper } from "./daily-wallpaper";
import { galleryShareMetadata } from "./share-metadata";
import { artworkUrl } from "./paintings";

const originals = fixturePaintings.map(p => {
  const imageRevision = "a".repeat(64);
  return { ...p, imageRevision, imageBytes: 1234, imageUrl: artworkUrl(p.id, imageRevision) };
});
const [first, second] = [originals[0]!, originals[1]!];

test("homepage, share card and Mac manifest use the saved pick across Paris midnight", () => {
  for (const [before, after] of [
    ["2026-12-11T22:59:59Z", "2026-12-11T23:00:00Z"],
    ["2026-03-29T21:59:59Z", "2026-03-29T22:00:00Z"],
    ["2026-10-25T22:59:59Z", "2026-10-25T23:00:00Z"],
  ]) {
    const dailyPicks = planDailyPicks({ paintings: [first, second], dailyPicks: [] }, new Date(before), () => 0)!;
    for (const [time, expected] of [[before, first], [after, second]] as const) {
      const now = new Date(time);
      const featured = displayedDailyPainting({ paintings: originals, dailyPicks }, now);
      const manifest = dailyWallpaper(featured, now)!;
      assert.equal(featured?.id, expected.id);
      assert.equal(manifest.id, expected.id);
      assert.equal(manifest.version, 1);
      assert.equal(manifest.imageUrl, `https://toiles.gaby.dev/api/art/${manifest.id}/${manifest.revision}`);
      assert.equal(manifest.detailUrl, `https://toiles.gaby.dev/paintings/${manifest.id}`);
      assert.match(manifest.attribution, /CC0|Public Domain|Copyright/);
      assert.match(JSON.stringify(galleryShareMetadata(featured).openGraph?.images), new RegExp(`/daily-v2/${expected.id}/`));
    }
  }
});

test("retries and publishing more paintings cannot reroll a saved day; taste is not checked twice", () => {
  const now = new Date("2026-12-11T20:00:00Z");
  const portrait = { ...first, width: 400, height: 800, subject: "people" as const };
  const dailyPicks = planDailyPicks({ paintings: [portrait, second], dailyPicks: [] }, now, () => 0)!;
  assert.equal(dailyPicks[0]?.id, portrait.id);
  const updated = { paintings: [...originals].reverse(), dailyPicks };
  assert.deepEqual(planDailyPicks(updated, now, () => 0.99), dailyPicks);
  assert.equal(displayedDailyPainting(updated, now)?.id, portrait.id);
  assert.notEqual(dailyPicks[0]?.id, dailyPicks[1]?.id);
});

test("a missed run keeps the latest valid pick; withdrawn art and thumbnails are not served", () => {
  const now = new Date("2026-12-13T23:00:00Z");
  const dailyPicks = [{ day: "2026-12-12", id: first.id }, { day: "2026-12-13", id: second.id }];
  const featured = displayedDailyPainting({ paintings: originals, dailyPicks }, now);
  assert.equal(featured?.id, second.id);
  assert.equal(dailyWallpaper(featured, now)?.date, "2026-12-14");
  const withdrawn = { ...second, id: "cma-98000" };
  assert.equal(displayedDailyPainting({ paintings: [first, withdrawn], dailyPicks: [
    dailyPicks[0]!, { day: "2026-12-13", id: withdrawn.id },
  ] }, now)?.id, first.id);
  assert.equal(displayedDailyPainting({ paintings: originals, dailyPicks: [] }, now), undefined);
  const legacy = { paintings: [second, first] };
  assert.equal(displayedDailyPainting(legacy, now)?.id, first.id);
  assert.equal(planDailyPicks(legacy, now, () => 0)?.[0]?.id, first.id);
  assert.equal(dailyWallpaper(withdrawn, now), null);
  assert.equal(dailyWallpaper({ ...first, imageBytes: undefined }, now), null);
  assert.equal(dailyWallpaper({ ...first, id: "fng-1" }, now), null);
  assert.equal(dailyWallpaper({ ...first, width: 8200 }, now), null);
});
