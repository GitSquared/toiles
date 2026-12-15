import { test } from "node:test";
import assert from "node:assert/strict";
import { fixturePaintings } from "../data/paintings";
import { dailyPainting, isNewThisWeek } from "./home-editorial";

test("the day turns at Paris midnight and rotation ignores input order", () => {
  const before = new Date("2026-12-11T22:59:59Z");
  const after = new Date("2026-12-11T23:00:00Z");
  assert.equal(dailyPainting(fixturePaintings, before)?.id, dailyPainting([...fixturePaintings].reverse(), before)?.id);
  assert.notEqual(dailyPainting(fixturePaintings, before)?.id, dailyPainting(fixturePaintings, after)?.id);
});
test("daily selection prefers landscape-shaped work and handles empty or small catalogs", () => {
  const time = new Date("2026-12-11T12:00:00Z");
  const fallback = fixturePaintings[0]!;
  assert.equal(dailyPainting([], time), undefined);
  assert.equal(dailyPainting([fallback], time), fallback);
  const landscape = { ...fallback, id: "cma-2", width: 1000, height: 600, subject: "landscape" as const };
  assert.equal(dailyPainting([{ ...fallback, width: 500, height: 900 }, landscape], time), landscape);
});
test("only recent non-future additions are marked new this week", () => {
  const time = new Date("2026-12-12T10:00:00Z");
  assert.equal(isNewThisWeek("2026-12-06", time), true);
  assert.equal(isNewThisWeek("2026-12-05", time), false);
  assert.equal(isNewThisWeek("2026-12-13", time), false);
});
