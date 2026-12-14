import assert from "node:assert/strict";
import { test } from "node:test";
import { candidateSchema } from "./paintings";
import { fng } from "./sources/fng";
import { fetchCandidate, sourceImageAllowed } from "./sources";

test("Finnish National Gallery serves only its pinned CC0 paintings", async () => {
  const discoveries = await fng.collect("2026-12-14");
  assert.deepEqual(discoveries.map(({ id }) => id), ["fng-500716", "fng-394177"]);
  const match = await fetchCandidate("fng-500716");
  assert.equal(match?.sourceName, "Finnish National Gallery");
  assert.equal(match?.sourceUrl, "https://www.kansallisgalleria.fi/en/object/500716");
  assert.deepEqual([match?.width, match?.height, match?.license], [4000, 2540, "CC0"]);
  assert.equal(match?.originalImage, match?.upstreamImage);
  assert.equal(await fetchCandidate("fng-000500716"), null);
  assert.equal(await fetchCandidate("fng-123456"), null);
  assert.equal(sourceImageAllowed("https://upload.wikimedia.org/wikipedia/commons/e/ef/other.jpg"), false);
  assert.equal(candidateSchema.safeParse({ ...match, license: "Public Domain Mark 1.0" }).success, false);
  assert.equal(candidateSchema.safeParse({ ...match, upstreamImage: match?.upstreamImage + "?unknown=1" }).success, false);
});
