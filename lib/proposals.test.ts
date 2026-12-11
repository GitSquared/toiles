import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogSchema, type Catalog } from "./catalog";
import type { Candidate } from "./paintings";
import { buildPaintingProposal, CruiseRankingError, curateWeekly, isUtcDay } from "./proposals";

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
  const cruise = await buildPaintingProposal(day, readers(catalog(100), 2), "auto");
  assert.equal(cruise.mode, "cruise");
  assert.equal(cruise.candidates.length, 1);
  const weeklyUsed = await buildPaintingProposal(day,
    readers({ ...catalog(100), lastCollectedWeek: "2026-12-06" }, 0), "cruise");
  assert.equal(weeklyUsed.usage, null);
  const premature = await buildPaintingProposal(day, readers(catalog(99), 0), "cruise");
  assert.equal(premature.usage, null);
});

test("cruise reviews at most 30 distinct candidates from two balanced calls", async () => {
  const available = Array.from({ length: 60 }, (_, i) => {
    const candidate = art(i + 201);
    return i % 2 ? { ...candidate, id: `met-${i + 201}` } : candidate;
  });
  const seen = new Set<string>();
  let calls = 0;
  let collections = 0;
  const result = await buildPaintingProposal(day, {
    readCatalog: async () => ({ catalog: catalog(100) }),
    collect: async () => { collections++; return [available[0], ...available]; },
    curate: async (pool, count) => {
      calls++;
      assert.equal(count, 15);
      assert.equal(pool.length, 15);
      assert.equal(new Set(pool.map(({ id }) => id.split("-")[0])).size, 2);
      for (const { id } of pool) {
        assert.equal(seen.has(id), false);
        seen.add(id);
      }
      return { selected: pool, usage: { ...usage, calls: 1, images: pool.length, inputTokens: 10 } };
    },
  }, "cruise");
  assert.equal(collections, 1);
  assert.equal(calls, 2);
  assert.equal(result.candidates.length, 30);
  assert.equal(result.usage?.images, 30);
  assert.equal(result.usage?.inputTokens, 20);
  assert.equal(result.usage?.calls, 2);
});

test("a failed cruise call discards the whole read-only proposal, with no rescue ranking", async () => {
  const snapshot = catalog(100);
  const before = JSON.stringify(snapshot);
  const error = new Error("Gateway rank failed");
  let calls = 0;
  await assert.rejects(buildPaintingProposal(day, {
    readCatalog: async () => ({ catalog: snapshot }),
    collect: async () => Array.from({ length: 30 }, (_, i) => art(i + 201)),
    curate: async (pool) => {
      if (++calls === 2) throw error;
      return { selected: pool, usage };
    },
  }, "cruise"), (failure) => failure instanceof CruiseRankingError && failure.cause === error);
  assert.equal(calls, 2);
  assert.equal(JSON.stringify(snapshot), before);
});

test("automatic weekly publishing caps two disjoint model pools at fifteen", async () => {
  const pools: string[][] = [];
  const result = await curateWeekly(Array.from({ length: 60 }, (_, i) => art(i + 100)), 100, async (pool) => {
    pools.push(pool.map(({ id }) => id));
    return { selected: pool.slice(0, 9), usage: { ...usage, calls: 1, images: pool.length } };
  });
  assert.equal(pools.length, 2);
  assert.equal(new Set(pools.flat()).size, 30);
  assert.equal(result.selected.length, 15);
  assert.deepEqual(result.selected.slice(0, 4).map(({ id }) => id),
    [pools[0][0], pools[1][0], pools[0][1], pools[1][1]]);
  assert.equal(result.usage.calls, 2);
  assert.equal(result.usage.images, 30);
  const stored = catalog(0);
  const pending = { day, candidates: result.selected, usage: result.usage };
  const lastRun = { day, added: result.selected.length, ...result.usage };
  assert.equal(catalogSchema.parse({ ...stored, pending, lastRun }).pending?.usage?.images, 30);
  assert.equal(catalogSchema.safeParse({ ...stored, lastRun: { ...lastRun, images: 31 } }).success, false);
  assert.equal(catalogSchema.safeParse({ ...stored, lastRun: { ...lastRun, added: 16 } }).success, false);
});

test("automatic weekly publishing does not pad and fails closed if either model call fails", async () => {
  const input = Array.from({ length: 30 }, (_, i) => art(i + 100));
  const short = await curateWeekly(input, 15, async (pool) => ({ selected: pool.slice(0, 1), usage }));
  assert.equal(short.selected.length, 2);
  let calls = 0;
  await assert.rejects(curateWeekly(input, 15, async (pool) => {
    if (++calls === 2) throw new Error("model down");
    return { selected: pool, usage };
  }), CruiseRankingError);
});
