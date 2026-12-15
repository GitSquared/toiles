import assert from "node:assert/strict";
import test from "node:test";
import { fixturePaintings } from "../data/paintings";
import { publicCuratorDrop } from "./public-curator-drop";
import type { Catalog } from "./catalog";

const day = "2026-12-14";
const lastRun = { day, added: 2, model: "not public", calls: 1, images: 4, inputTokens: 10, outputTokens: 8 };

test("publishes only visible works from the leading published batch; never pending or run usage", () => {
  const [first, older] = fixturePaintings;
  const catalog: Catalog = {
    version: 1,
    lastRun,
    pending: { day, candidates: [{ ...older, upstreamImage: "https://example.com/pending" }] },
    paintings: [{ ...first, id: "cma-147016" }, { ...first, imageRevision: "a".repeat(64) }, older],
  };
  assert.deepEqual(publicCuratorDrop(catalog), {
    day,
    paintings: [{
      id: first.id,
      title: first.title,
      imageUrl: `https://toiles.gaby.dev/api/art/${first.id}/${"a".repeat(64)}`,
      href: `https://toiles.gaby.dev/paintings/${first.id}`,
    }],
  });
  assert.equal(publicCuratorDrop({ ...catalog, lastRun: null }), null);
  assert.equal(publicCuratorDrop({ ...catalog, lastRun: { ...lastRun, added: 0 } }), null);
});
