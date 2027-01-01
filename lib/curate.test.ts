import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALTERNATE_CURATOR_MODEL, DEFAULT_CURATOR_MODEL, compareCurators, curate, eligibleForModel, hasLandscapeShape,
  modelCandidates, type ThumbnailLoader, type VisualRanker,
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
      blurHash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
      palette: palettes[item.id] ?? "light",
      luminance: palettes[item.id] === "dark" ? 0.2 : 0.8,
      hasColor: true,
      width,
      height,
    };
  };
}

test("landscape shape is a wallpaper shape, not a subject", () => {
  assert.equal(hasLandscapeShape({ width: 1200, height: 800 }), true);
  assert.equal(hasLandscapeShape({ width: 2520, height: 1080 }), true);
  assert.equal(hasLandscapeShape({ width: 4000, height: 900 }), false);
  assert.equal(hasLandscapeShape({ width: 900, height: 850 }), false);
  assert.equal(hasLandscapeShape({ width: 700, height: 1000 }), false);
  assert.equal(hasLandscapeShape({ width: 800, height: 800 }), false);
  assert.equal(hasLandscapeShape({ width: null, height: null }), false);
});

const visualRank: VisualRanker = async ({ shortlist, count, model }) => ({
  ids: shortlist.slice(0, count).map(({ id }) => id),
  usage: { model, calls: 1, images: shortlist.length, inputTokens: 42, outputTokens: 8 },
});

test("curation fails without Gateway credentials before loading images", async (t) => {
  for (const key of ["AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN"]) {
    const original = process.env[key];
    t.after(() => { if (original !== undefined) process.env[key] = original; });
    delete process.env[key];
  }
  const original = process.env.VERCEL;
  t.after(() => {
    if (original === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = original;
  });
  delete process.env.VERCEL;
  await assert.rejects(curate([candidate("cma-100")], 1, {
    loadThumbnail: async () => { throw new Error("must not load"); },
  }), /Gateway credentials/);
});

test("configured Gateway and zero eligible images is a valid no-call result", async (t) => {
  const key = "AI_GATEWAY_API_KEY";
  const original = process.env[key];
  t.after(() => {
    if (original === undefined) delete process.env[key];
    else process.env[key] = original;
  });
  // This is a dummy, not a network credential. The all-ineligible gate must
  // return before the real ranker can attempt to use it.
  process.env[key] = "local-test-unused";
  const result = await curate([candidate("cma-100", { subject: "people" })], 1, {
    loadThumbnail: loader(),
  });
  assert.deepEqual(result.selected, []);
  assert.equal(result.usage.calls, 0);
});

test("a Gateway rank failure propagates, with no rescue picks or alternate ranker", async () => {
  let calls = 0;
  const failure = new Error("Gateway unavailable");
  await assert.rejects(curate([candidate("cma-100")], 1, {
    loadThumbnail: loader(),
    rank: async () => { calls++; throw failure; },
  }), (error) => error === failure);
  assert.equal(calls, 1);
});

test("a wide people-first fixture is rejected before ranking", async () => {
  const peopleFirst = candidate("cma-147016", {
    title: "Virgin and Child in a Landscape",
    subject: classifySubject("Virgin and Child in a Landscape"),
    width: 1166,
    height: 893,
  });
  assert.equal(peopleFirst.subject, "people");
  assert.equal(hasLandscapeShape(peopleFirst), true);
  assert.equal(eligibleForModel(peopleFirst), false);

  const none = await curate([peopleFirst], MAX_BATCH, {
    loadThumbnail: loader(), rank: async () => { throw new Error("must not call the model"); },
  });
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

test("the real Boudin \"Beach Scene\" is unknown subject evidence", async () => {
  // Cleveland 1917.63: wide, but only a visual ranker may judge its unknown subject.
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
  assert.equal(eligibleForModel(boudin), true);

  // The comparison fixture includes it so both curator candidates see the same
  // ambiguous work from its image.
  let seen: string[] = [];
  const rank = async ({ shortlist, model }: { shortlist: Candidate[]; model: string }) => {
    seen = shortlist.map((item) => item.id);
    return { ids: [], usage: { model, calls: 1, images: 0, inputTokens: 0, outputTokens: 0 } };
  };
  await compareCurators([boudin, ...ids(3).map((id) => candidate(id))], 2, { loadThumbnail: loader(), rank });
  assert.ok(seen.includes("cma-98000"));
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
    loadThumbnail: loader({}, { "met-200": [1500, 700] }), rank: visualRank,
  });
  assert.deepEqual(landscape.selected.map((item) => item.id), ["met-200"]);
  const portrait = await curate([met], MAX_BATCH, {
    loadThumbnail: loader({}, { "met-200": [700, 1500] }), rank: visualRank,
  });
  assert.deepEqual(portrait.selected, []);
});

test("a decoded scroll cannot enter ranking even if reported dimensions look normal", async () => {
  const result = await curate([candidate("cma-136296"), candidate("tepapa-41318")], 2, {
    loadThumbnail: loader({}, { "cma-136296": [4000, 800], "tepapa-41318": [1500, 1000] }),
    rank: visualRank,
  });
  assert.deepEqual(result.selected.map(({ id }) => id), ["tepapa-41318"]);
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

test("invalid model picks fail instead of choosing any replacement", async () => {
  const eligible = candidate("cma-100");
  const excluded = candidate("cma-201", { subject: "people" });
  for (const ids of [["cma-201"], ["not-a-painting"], [eligible.id, eligible.id], ["cma-200", eligible.id]]) {
    await assert.rejects(curate([eligible, excluded], 1, {
      loadThumbnail: loader(),
      rank: async ({ model }) => ({ ids, usage: { model, calls: 1, images: 1, inputTokens: 0, outputTokens: 0 } }),
    }), /invalid painting selection/);
  }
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
  assert.deepEqual(models, ["zai/glm-5.3-flash", "moonshotai/kimi-k3.1-pro"]);
  assert.deepEqual(results.map((result) => result.model), models);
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


test("Gemini and text-only overrides are rejected before image loading or ranking", async (t) => {
  const key = "TOILES_CURATOR_MODEL";
  const original = process.env[key];
  t.after(() => {
    if (original === undefined) delete process.env[key];
    else process.env[key] = original;
  });
  process.env[key] = "google/gemini-2.5-flash-lite";
  const options = {
    loadThumbnail: async () => { throw new Error("must not load"); },
    rank: async () => { throw new Error("must not rank"); },
  };
  await assert.rejects(curate([candidate("cma-100")], 1, options), /Token Pass vision model/);
  await assert.rejects(curate([candidate("cma-100")], 1, {
    ...options, model: "deepseek/deepseek-v4.1-flash",
  }), /Token Pass vision model/);
});

test("the real Gateway ranker sends only Token Pass requests with JPEGs and a JSON schema", async (t) => {
  for (const [key, value] of Object.entries({ AI_GATEWAY_API_KEY: "local-test-unused", TOILES_CURATOR_MODEL: DEFAULT_CURATOR_MODEL })) {
    const original = process.env[key];
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
    process.env[key] = value;
  }
  const models: string[] = [];
  let allowanceExhausted = false;
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    assert.match(request.url, /\/language-model$/);
    const model = request.headers.get("ai-language-model-id");
    assert.ok(model);
    models.push(model);
    const body = await request.json();
    assert.deepEqual(body.providerOptions.gateway.only, ["token-pass"]);
    assert.equal(body.reasoning, "low");
    assert.equal(body.maxOutputTokens, 1024);
    assert.equal(body.responseFormat.type, "json");
    assert.ok(body.responseFormat.schema.properties.picks);
    const user = body.prompt.find((message: { role: string }) => message.role === "user");
    const files = user.content.filter((part: { type: string }) => part.type === "file");
    assert.equal(files.length, 2);
    for (const file of files) {
      assert.equal(file.mediaType, "image/jpeg");
      assert.equal(file.data.type, "data");
      assert.equal(file.data.data, "/9j/2Q==");
    }
    if (allowanceExhausted) return Response.json({ error: { message: "Token Pass allowance exhausted" } }, { status: 403 });
    return Response.json({
      content: [{ type: "text", text: JSON.stringify({ picks: ["cma-100"] }) }],
      finishReason: { unified: "stop", raw: "stop" },
      usage: { inputTokens: { total: 42, noCache: 42 }, outputTokens: { total: 8, text: 8 } },
      warnings: [],
    });
  });
  const candidates = [candidate("cma-100"), candidate("cma-101")];
  const result = await curate(candidates, 1, { loadThumbnail: loader() });
  assert.deepEqual(result.selected.map(({ id }) => id), ["cma-100"]);
  await compareCurators(candidates, 1, { loadThumbnail: loader() });
  assert.deepEqual(models, [DEFAULT_CURATOR_MODEL, DEFAULT_CURATOR_MODEL, ALTERNATE_CURATOR_MODEL]);
  allowanceExhausted = true;
  await assert.rejects(curate(candidates, 1, { loadThumbnail: loader() }));
  assert.deepEqual(models, [DEFAULT_CURATOR_MODEL, DEFAULT_CURATOR_MODEL, ALTERNATE_CURATOR_MODEL, DEFAULT_CURATOR_MODEL]);
});


test("monochrome thumbnails cannot be ranked, even with an enthusiastic model", async () => {
  const gray = candidate("cma-900"), color = candidate("cma-901");
  const loadThumbnail: ThumbnailLoader = async (item) => ({
    ...(await loader()(item))!, hasColor: item.id !== gray.id,
  });
  const result = await curate([gray, color], 2, { loadThumbnail, rank: visualRank });
  assert.deepEqual(result.selected.map(({ id }) => id), [color.id]);
  assert.deepEqual((await curate([gray], 1, { loadThumbnail, rank: async () => {
    throw new Error("must not spend model calls on monochrome scans");
  }})).selected, []);
});
