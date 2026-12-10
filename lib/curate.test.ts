import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_CURATOR_MODEL, compareCurators, curate, eligibleForModel, hasLandscapeShape,
  modelCandidates, qualifiesDeterministically, type ThumbnailLoader,
} from "./curate";
import { MAX_BATCH, type Candidate } from "./paintings";
import type { Thumbnail } from "./palette";
import { classifySubject } from "./subject";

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
    subject: "landscape",
    upstreamImage: "https://openaccess-cdn.clevelandart.org/2000.1/2000.1_web.jpg",
    ...overrides,
  };
}

function loader(
  palettes: Record<string, "light" | "dark"> = {},
  sized: Record<string, [number, number]> = {},
): ThumbnailLoader {
  return async (item): Promise<Thumbnail> => {
    const [width, height] = sized[item.id] ?? [1200, 800];
    return {
      jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
      palette: palettes[item.id] ?? "light",
      luminance: palettes[item.id] === "dark" ? 0.2 : 0.8,
      width,
      height,
    };
  };
}

test("landscape shape is a wallpaper shape, not a subject", () => {
  assert.equal(hasLandscapeShape({ width: 1200, height: 800 }), true);
  assert.equal(hasLandscapeShape({ width: 900, height: 850 }), false);
  assert.equal(hasLandscapeShape({ width: 700, height: 1000 }), false);
  assert.equal(hasLandscapeShape({ width: 800, height: 800 }), false);
  assert.equal(hasLandscapeShape({ width: null, height: null }), false);
});

test("the no-model path needs a source-confirmed landscape and may return nothing", async () => {
  const mixed = [
    candidate(ids(1)[0]),
    candidate("cma-101", { width: 700, height: 1000 }),
    candidate("cma-102", { subject: "people" }),
    candidate("cma-103", { subject: "unknown" }),
    candidate("cma-104", { width: 1600, height: 900 }),
  ];
  const { selected } = await curate(mixed, MAX_BATCH, { loadThumbnail: loader() });
  assert.deepEqual(selected.map((item) => item.id), ["cma-100", "cma-104"]);

  const none = [candidate("cma-201", { subject: "unknown" }), candidate("cma-202", { width: 800, height: 800 })];
  const empty = await curate(none, MAX_BATCH, { loadThumbnail: loader() });
  assert.deepEqual(empty.selected, []);
});

test("a wide people-first fixture is rejected by both curation paths", async () => {
  const peopleFirst = candidate("cma-147016", {
    title: "Virgin and Child in a Landscape",
    subject: classifySubject("Virgin and Child in a Landscape"),
    width: 1166,
    height: 893,
  });
  assert.equal(peopleFirst.subject, "people");
  assert.equal(hasLandscapeShape(peopleFirst), true);
  assert.equal(qualifiesDeterministically(peopleFirst), false);
  assert.equal(eligibleForModel(peopleFirst), false);

  const none = await curate([peopleFirst], MAX_BATCH, { loadThumbnail: loader() });
  assert.deepEqual(none.selected, []);

  let seen: string[] = [];
  const rank = async ({ shortlist, model }: { shortlist: Candidate[]; model: string }) => {
    seen = shortlist.map((item) => item.id);
    return { ids: [], usage: { model, calls: 1, images: 0, inputTokens: 0, outputTokens: 0 } };
  };
  await curate([peopleFirst, candidate("cma-200", { subject: "unknown" })], MAX_BATCH, {
    loadThumbnail: loader(), rank,
  });
  assert.ok(seen.includes("cma-200"));
  assert.ok(!seen.includes("cma-147016"));
});

test("the real Boudin \"Beach Scene\" is not deterministic landscape evidence", async () => {
  // Cleveland 1917.63: wide, and its title only says "beach", so it stays out
  // of the deterministic batch. The model may still judge the image itself.
  const boudin = candidate("cma-98000", {
    title: "Beach Scene",
    artist: "Eugène Boudin",
    date: "c. 1865–1867",
    creditLine: "Gift of Mrs. D. Z. Norton",
    sourceUrl: "https://clevelandart.org/art/1917.63",
    subject: classifySubject("Beach Scene"),
    width: 1263,
    height: 759,
    upstreamImage: "https://openaccess-cdn.clevelandart.org/1917.63/1917.63_web.jpg",
  });
  assert.equal(boudin.subject, "unknown");
  assert.equal(hasLandscapeShape(boudin), true);
  assert.equal(qualifiesDeterministically(boudin), false);
  assert.equal(eligibleForModel(boudin), true);

  const none = await curate([boudin], MAX_BATCH, { loadThumbnail: loader() });
  assert.deepEqual(none.selected, []);

  // The comparison fixture includes it so both curator candidates see the same
  // ambiguous work; the model pool, not the deterministic one, is what they see.
  let seen: string[] = [];
  const rank = async ({ shortlist, model }: { shortlist: Candidate[]; model: string }) => {
    seen = shortlist.map((item) => item.id);
    return { ids: [], usage: { model, calls: 1, images: 0, inputTokens: 0, outputTokens: 0 } };
  };
  await compareCurators([boudin, ...ids(3).map((id) => candidate(id))], 2, { loadThumbnail: loader(), rank });
  assert.ok(seen.includes("cma-98000"));
});

test("without model access curation is a bounded, deterministic selection", async () => {
  const candidates = ids(20).map((id) => candidate(id));
  const { selected, usage } = await curate(candidates, 4, { loadThumbnail: loader() });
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

test("a source that reports no size is gated on the decoded thumbnail", async () => {
  const met = candidate("met-200", {
    width: null,
    height: null,
    sourceName: "The Metropolitan Museum of Art",
    sourceUrl: "https://www.metmuseum.org/art/collection/search/200",
    upstreamImage: "https://images.metmuseum.org/CRDImages/ep/web-large/DP-1.jpg",
  });
  const landscape = await curate([met], MAX_BATCH, {
    loadThumbnail: loader({}, { "met-200": [1500, 700] }),
  });
  assert.deepEqual(landscape.selected.map((item) => item.id), ["met-200"]);
  const portrait = await curate([met], MAX_BATCH, {
    loadThumbnail: loader({}, { "met-200": [700, 1500] }),
  });
  assert.deepEqual(portrait.selected, []);
});

test("a model answer below the quota stays below it, including zero", async () => {
  const candidates = ids(MAX_BATCH).map((id) => candidate(id));
  const rank = async ({ shortlist, model }: { shortlist: Candidate[]; model: string }) => ({
    ids: shortlist.slice(0, 3).map((item) => item.id),
    usage: { model, calls: 1, images: shortlist.length, inputTokens: 42, outputTokens: 8 },
  });
  const three = await curate(candidates, MAX_BATCH, { loadThumbnail: loader(), rank });
  assert.equal(three.selected.length, 3);
  assert.equal(three.usage.calls, 1);
  assert.equal(three.usage.model, DEFAULT_CURATOR_MODEL);

  const none = await curate(candidates, MAX_BATCH, {
    loadThumbnail: loader(),
    rank: async ({ model }) => ({ ids: [], usage: { model, calls: 1, images: 0, inputTokens: 1, outputTokens: 0 } }),
  });
  assert.deepEqual(none.selected, []);
  assert.equal(none.usage.calls, 1);
});

test("a model rank only reorders works that passed the shape and subject gates", async () => {
  const candidates = [
    ...ids(4).map((id) => candidate(id)),
    candidate("cma-200", { width: 700, height: 1000 }),
    candidate("cma-201", { subject: "people" }),
  ];
  const rank = async ({ shortlist, model }: { shortlist: Candidate[]; model: string }) => ({
    ids: ["cma-200", "cma-201", shortlist[2].id, "not-a-painting"],
    usage: { model, calls: 1, images: shortlist.length, inputTokens: 0, outputTokens: 0 },
  });
  const { selected } = await curate(candidates, MAX_BATCH, { loadThumbnail: loader(), rank });
  assert.equal(selected.some((item) => item.id === "cma-200"), false);
  assert.equal(selected.some((item) => item.id === "cma-201"), false);
  assert.equal(selected[0].id, "cma-102");
});

test("the shortlist is bounded and keeps every source represented", () => {
  const candidates = [
    ...ids(40).map((id) => candidate(id)),
    ...Array.from({ length: 40 }, (_, index) => candidate(`met-${200 + index}`)),
  ];
  const shortlist = modelCandidates(candidates);
  assert.equal(shortlist.length, MAX_BATCH);
  assert.ok(shortlist.some((item) => item.id.startsWith("cma-")));
  assert.ok(shortlist.some((item) => item.id.startsWith("met-")));
  assert.equal(modelCandidates([]).length, 0);
});

test("the curator comparison runs both models on one fixed shortlist", async () => {
  const candidates = ids(5).map((id) => candidate(id));
  const models: string[] = [];
  const rank = async ({ shortlist, model }: { shortlist: Candidate[]; model: string }) => {
    models.push(model);
    return { ids: shortlist.map((item) => item.id), usage: { model, calls: 1, images: shortlist.length, inputTokens: 0, outputTokens: 0 } };
  };
  const results = await compareCurators(candidates, 2, { loadThumbnail: loader(), rank });
  assert.deepEqual(models, ["google/gemini-2.5-flash-lite", "google/gemini-3.1-flash-lite"]);
  assert.deepEqual(results.map((result) => result.model), models);
});

test("fallback does not promote urban waterfront titles to natural landscapes", () => {
  const title = "Copenhagen Harbor by Moonlight";
  const harbor = candidate("met-439343", { title, subject: classifySubject(title) });
  assert.equal(qualifiesDeterministically(harbor), false);
  assert.equal(eligibleForModel(harbor), true);
  assert.equal(qualifiesDeterministically(candidate("cma-194", { title: "Rocky coast at dusk" })), true);
});

test("curator never judges a candidate from the title alone", async () => {
  let ranked: string[] = [];
  const visible = candidate("cma-901");
  const unavailable = candidate("cma-902", { subject: "unknown" });
  await curate([visible, unavailable], 2, {
    loadThumbnail: async item => item.id === visible.id ? loader()(item) : null,
    rank: async ({ shortlist, model }) => {
      ranked = shortlist.map(item => item.id);
      return { ids: ranked, usage: { model, calls: 1, images: 1, inputTokens: 0, outputTokens: 0 } };
    },
  });
  assert.deepEqual(ranked, [visible.id]);
});
