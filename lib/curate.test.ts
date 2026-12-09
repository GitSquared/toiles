import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_CURATOR_MODEL, compareCurators, curate, modelCandidates, type ThumbnailLoader,
} from "./curate";
import type { Candidate } from "./paintings";
import type { Thumbnail } from "./palette";

const ids = (count: number) => Array.from({ length: count }, (_, index) => `cma-${100 + index}`);

function candidate(id: string, overrides: Partial<Candidate> = {}): Candidate {
  return {
    id,
    title: `Painting ${id}`,
    artist: "An Artist",
    date: "1900",
    sourceName: "The Cleveland Museum of Art",
    sourceUrl: "https://clevelandart.org/art/2000.1",
    creditLine: null,
    license: "CC0",
    width: 1200,
    height: 800,
    upstreamImage: "https://openaccess-cdn.clevelandart.org/2000.1/2000.1_web.jpg",
    ...overrides,
  };
}

function loader(palettes: Record<string, "light" | "dark">): ThumbnailLoader {
  return async (item): Promise<Thumbnail> => ({
    jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    palette: palettes[item.id] ?? "light",
    luminance: palettes[item.id] === "dark" ? 0.2 : 0.8,
    width: 1200,
    height: 800,
  });
}

test("without model access curation is a bounded, deterministic selection", async () => {
  const candidates = ids(12).map((id) => candidate(id));
  const { selected, usage } = await curate(candidates, 4, { loadThumbnail: loader({}) });
  assert.equal(selected.length, 4);
  assert.equal(usage.calls, 0);
  assert.equal(usage.model, null);
  assert.deepEqual(selected.map((item) => item.id), ids(4));
  assert.ok(selected.every((item) => item.palette === "light"));
});

test("a batch aims for both palettes rather than a single tone", async () => {
  const candidates = ids(4).map((id) => candidate(id));
  const { selected } = await curate(candidates, 2, {
    loadThumbnail: loader({ "cma-102": "dark" }),
  });
  assert.equal(selected.length, 2);
  assert.deepEqual(new Set(selected.map((item) => item.palette)), new Set(["light", "dark"]));
});

test("a model rank is an ordering on top of the same eligibility and caps", async () => {
  const candidates = ids(12).map((id) => candidate(id));
  const calls: string[] = [];
  const rank = async ({ shortlist, model }: { shortlist: Candidate[]; model: string }) => {
    calls.push(model);
    return {
      ids: [shortlist[5].id, shortlist[4].id],
      usage: { model, calls: 1, images: shortlist.length, inputTokens: 42, outputTokens: 8 },
    };
  };
  const { selected, usage } = await curate(candidates, 3, { loadThumbnail: loader({}), rank });
  assert.deepEqual(calls, [DEFAULT_CURATOR_MODEL]);
  assert.deepEqual(selected.slice(0, 2).map((item) => item.id), [ids(12)[5], ids(12)[4]]);
  assert.equal(selected.length, 3);
  assert.equal(usage.calls, 1);
  assert.equal(usage.inputTokens, 42);
  assert.equal(usage.outputTokens, 8);
  assert.equal(usage.model, DEFAULT_CURATOR_MODEL);
});

test("the shortlist itself is bounded regardless of how many candidates arrive", () => {
  const candidates = ids(40).map((id) => candidate(id));
  assert.equal(modelCandidates(candidates).length, 8);
  assert.equal(modelCandidates([]).length, 0);
});

test("the shortlist keeps every source represented", () => {
  const candidates = [
    ...ids(20).map((id) => candidate(id)),
    ...Array.from({ length: 20 }, (_, index) => candidate(`met-${200 + index}`)),
  ];
  const shortlist = modelCandidates(candidates);
  assert.equal(shortlist.length, 8);
  assert.ok(shortlist.some((item) => item.id.startsWith("cma-")));
  assert.ok(shortlist.some((item) => item.id.startsWith("met-")));
});

test("the curator comparison runs both models on one fixed shortlist", async () => {
  const candidates = ids(5).map((id) => candidate(id));
  const models: string[] = [];
  const rank = async ({ shortlist, model }: { shortlist: Candidate[]; model: string }) => {
    models.push(model);
    return { ids: shortlist.map((item) => item.id), usage: { model, calls: 1, images: shortlist.length, inputTokens: 0, outputTokens: 0 } };
  };
  const results = await compareCurators(candidates, 2, { loadThumbnail: loader({}), rank });
  assert.deepEqual(models, ["google/gemini-3.1-flash-lite", "google/gemini-2.5-flash-lite"]);
  assert.deepEqual(results.map((result) => result.model), models);
});
