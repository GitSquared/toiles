import { test } from "node:test";
import assert from "node:assert/strict";
import { isNewThisWeek } from "./home-editorial";

test("only recent non-future additions are marked new this week", () => {
  const time = new Date("2026-12-12T10:00:00Z");
  assert.equal(isNewThisWeek("2026-12-06", time), true);
  assert.equal(isNewThisWeek("2026-12-05", time), false);
  assert.equal(isNewThisWeek("2026-12-13", time), false);
});
