import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { museumMark } from "./museum-marks";
import { SOURCES } from "./sources/source";

test("every museum has a local raster or a plain monogram", () => {
  const pngs: string[] = [];
  let total = 0;
  for (const id of Object.keys(SOURCES)) {
    const mark = museumMark(id);
    assert.ok(mark, id);
    if (!mark.iconPath) {
      assert.match(mark.monogram ?? "", /^[A-Z]{2,4}$/);
      continue;
    }
    assert.equal(mark.iconPath, `/museum-marks/${id}.png`);
    const bytes = readFileSync(`public${mark.iconPath}`);
    assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(bytes.subarray(12, 16).toString(), "IHDR");
    assert.equal(bytes.readUInt32BE(16), 72);
    assert.equal(bytes.readUInt32BE(20), 72);
    assert.ok(bytes.length < 12 * 1024, id);
    total += bytes.length;
    pngs.push(`${id}.png`);
  }
  assert.ok(total < 20 * 1024);
  assert.deepEqual(readdirSync("public/museum-marks").sort(), pngs.sort());
  assert.equal(museumMark("__proto__"), undefined);
  for (const id of ["nga", "saam", "ycba"]) assert.equal(museumMark(id)?.iconPath, undefined);
});
