import { test } from "node:test";
import assert from "node:assert/strict";
import { fixturePaintings } from "../data/paintings";
import { dailyPainting } from "./home-editorial";
import { dailyWallpaper } from "./daily-wallpaper";

const originals = fixturePaintings.map(p => ({ ...p, imageRevision: "a".repeat(64), imageBytes: 1234 }));
test("manifest exactly matches the homepage picker across Paris midnight and DST", () => {
  for (const date of ["2026-12-11T22:59:59Z", "2026-12-11T23:00:00Z", "2026-03-29T22:00:00Z", "2026-10-25T23:00:00Z"]) {
    const now = new Date(date);
    const m = dailyWallpaper(originals, now)!;
    assert.equal(m.id, dailyPainting(originals, now)?.id);
    assert.equal(m.version, 1);
    assert.equal(m.imageUrl, `https://toiles.gaby.dev/api/art/${m.id}/${m.revision}`);
    assert.equal(m.detailUrl, `https://toiles.gaby.dev/paintings/${m.id}`);
    assert.match(m.attribution, /CC0|Public Domain|Copyright/);
  }
  assert.equal(dailyWallpaper(originals, new Date("2026-12-11T23:00:00Z"))!.date, "2026-12-12");
});
test("missing original, empty catalog and excluded artwork never advertise a thumbnail", () => {
  assert.equal(dailyWallpaper([]), null);
  assert.equal(dailyWallpaper([{ ...originals[0]!, id: "cma-147016" }]), null);
  assert.equal(dailyWallpaper(fixturePaintings), null);
  assert.equal(dailyWallpaper([{ ...originals[0]!, imageBytes: undefined }]), null);
});
