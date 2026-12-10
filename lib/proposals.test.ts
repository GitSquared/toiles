import assert from "node:assert/strict";
import { test } from "node:test";
import type { Catalog } from "./catalog";
import type { Candidate } from "./paintings";
import { buildPaintingProposal, isUtcDay } from "./proposals";

const day = "2026-12-10";
const usage = { model: null, calls: 0, images: 0, inputTokens: 0, outputTokens: 0 };
function art(n: number): Candidate {
  return {
    id: `cma-${n}`, sourceName: "The Cleveland Museum of Art",
    sourceUrl: "https://clevelandart.org/art/2014.12",
    upstreamImage: "https://openaccess-cdn.clevelandart.org/2014.12/2014.12_web.jpg",
    title: `Landscape ${n}`, width: 1000, height: 500,
    artist: null, date: null, creditLine: null, license: "CC0", subject: "landscape",
  };
}
function catalog(n: number): Catalog {
  return { version: 1, paintings: Array.from({ length: n }, (_, i) => art(i + 1)), pending: null };
}

test("UTC proposal dates reject invalid calendar dates", () => {
  assert.equal(isUtcDay(day), true);
  assert.equal(isUtcDay("2024-02-29"), true);
  for (const invalid of ["2026-2-2", "2026-02-29", "2026-01-00", "2026-13-01", "2026-12-10T00:00:00Z"]) {
    assert.equal(isUtcDay(invalid), false, invalid);
  }
});

test("100 visible works avoids discovery and the model entirely", async () => {
  const result = await buildPaintingProposal(day, {
    readCatalog: async () => ({ catalog: catalog(100) }),
    collect: async () => { throw new Error("discovery must not run"); },
    curate: async () => { throw new Error("model must not run"); },
  });
  assert.deepEqual(result, { day, visibleCount: 100, atTarget: true, candidates: [], usage: null });
});

test("proposals exclude hidden and published work and never use curator URLs", async () => {
  const taken = catalog(99);
  taken.paintings.push(art(147016)); // Editorially hidden, not visible.
  const snapshot = JSON.stringify(taken);
  const a = art(101), b = art(102);
  const result = await buildPaintingProposal(day, {
    readCatalog: async () => ({ catalog: taken }),
    collect: async (target) => {
      assert.equal(target, day);
      return [art(1), art(147016), a, a, b];
    },
    curate: async (candidates, count) => {
      assert.equal(count, 1);
      assert.deepEqual(candidates.map(({ id }) => id), [a.id, b.id]);
      return {
        selected: [
          art(500),
          { ...b, palette: "dark", upstreamImage: "https://example.test/not-approved.jpg" },
          a,
        ],
        usage,
      };
    },
  });
  assert.equal(result.visibleCount, 99);
  assert.equal(result.atTarget, false);
  assert.deepEqual(result.candidates.map(({ id, imageUrl, palette }) => ({ id, imageUrl, palette })), [
    { id: b.id, imageUrl: b.upstreamImage, palette: "dark" },
  ]);
  assert.equal(JSON.stringify(taken), snapshot);
});

test("the proposal returns the full rank up to fifteen without padding sparse batches", async () => {
  const available = Array.from({ length: 19 }, (_, i) => art(201 + i));
  const options = {
    readCatalog: async () => ({ catalog: catalog(40) }),
    collect: async () => available,
    curate: async (_pool: Candidate[], count: number) => {
      assert.equal(count, 15);
      return { selected: available.slice().reverse(), usage };
    },
  };
  const full = await buildPaintingProposal(day, options);
  assert.deepEqual(full.candidates.map(({ id }) => id), available.slice().reverse().slice(0, 15).map(({ id }) => id));
  const sparse = await buildPaintingProposal(day, {
    ...options,
    curate: async () => ({ selected: available.slice(0, 4), usage }),
  });
  assert.equal(sparse.candidates.length, 4);
});

test("a failed curator never becomes a proposed fallback batch", async () => {
  const existing = catalog(3);
  const snapshot = JSON.stringify(existing);
  const error = new Error("Gateway rank failed");
  await assert.rejects(buildPaintingProposal(day, {
    readCatalog: async () => ({ catalog: existing }),
    collect: async () => [art(100)],
    curate: async () => { throw error; },
  }), (reason) => reason === error);
  assert.equal(JSON.stringify(existing), snapshot);
});

test("scheduled discovery switches from launch to cruise at exactly 100 visible", async () => {
  const available = [art(200), art(201)];
  const readers = (existing: Catalog, expectedCount: number) => ({
    readCatalog: async () => ({ catalog: existing }),
    collect: async () => available,
    curate: async (_pool: Candidate[], count: number) => {
      assert.equal(count, expectedCount);
      return { selected: [available[0]], usage };
    },
  });
  const launch = await buildPaintingProposal(day, readers(catalog(99), 1), "auto");
  assert.equal(launch.candidates.length, 1);
  assert.equal("mode" in launch, false);
  const cruise = await buildPaintingProposal(day, readers(catalog(100), 15), "auto");
  assert.equal(cruise.mode, "cruise");
  assert.equal(cruise.candidates.length, 1);
  const weeklyUsed = await buildPaintingProposal(day,
    readers({ ...catalog(100), lastCollectedWeek: "2026-12-06" }, 0), "cruise");
  assert.equal(weeklyUsed.usage, null);
  const premature = await buildPaintingProposal(day, readers(catalog(99), 0), "cruise");
  assert.equal(premature.usage, null);
});
