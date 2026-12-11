import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Catalog } from "./catalog";
import type { CurationUsage } from "./curate";
import { MAX_BATCH, MAX_PAINTINGS, type Candidate, type Metadata } from "./paintings";
import { CATCH_UP_TARGET, MAX_CATCH_UP_EMPTY_BATCHES, batchDecision, confirmedFailed, publicationFor, weekOf } from "./schedule";

function makeCatalog(overrides: Partial<Catalog> = {}): Catalog {
  return {
    version: 1,
    paintings: [],
    lastCollectedDay: null,
    lastCollectedWeek: null,
    pending: null,
    ...overrides,
  };
}

const metadata: Metadata = {
  id: "cma-171296",
  title: "Vale of Kashmir",
  artist: "Robert S. Duncanson",
  date: "1867",
  sourceName: "The Cleveland Museum of Art",
  sourceUrl: "https://clevelandart.org/art/2014.12",
  creditLine: "Sundry Purchase Fund",
  license: "CC0",
  width: 900,
  height: 492,
};
const candidate: Candidate = {
  ...metadata,
  upstreamImage: "https://openaccess-cdn.clevelandart.org/2014.12/2014.12_web.jpg",
};
const usage: CurationUsage = { model: null, calls: 0, images: 0, inputTokens: 0, outputTokens: 0 };

const fullCeiling = Array.from(
  { length: MAX_PAINTINGS },
  (_, index) => ({ id: `cma-${index + 1}` }),
) as unknown as Catalog["paintings"];

test("a UTC week runs from Sunday to Sunday regardless of the day asked about", () => {
  assert.equal(weekOf("2026-12-13"), "2026-12-13"); // a Sunday
  assert.equal(weekOf("2026-12-16"), "2026-12-13"); // the Wednesday after
  assert.equal(weekOf("2026-12-19"), "2026-12-13"); // the Saturday before the next
  assert.equal(weekOf("2027-01-01"), "2026-12-27"); // crosses month and year
  assert.throws(() => weekOf("not-a-day"), /Invalid collection day/);
});

test("the scheduler runs weekly on Sunday at 05:00 UTC", () => {
  const config = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf8"));
  assert.equal(config.crons, undefined);
  assert.deepEqual(config.schedules["weekly-curator"],
    { path: "/api/cron/paintings", schedule: "0 5 * * 0", requestMethod: "GET" });
  assert.equal(Object.values(config.schedules).filter((entry) =>
    (entry as { path: string }).path === "/api/cron/paintings").length, 1);
});

test("a successful week is terminal, and a retry does not bypass it", () => {
  const catalog = makeCatalog({ lastCollectedWeek: "2026-12-13" });
  assert.deepEqual(batchDecision(catalog, "2026-12-13", "run-a"), { action: "skip", reason: "week" });
  assert.deepEqual(batchDecision(catalog, "2026-12-13", "run-a", { retry: true }), { action: "skip", reason: "week" });
  // A later week is a new run, so it proceeds.
  assert.equal(batchDecision(catalog, "2026-12-20", "run-a").action, "claim");
  // A failed run never set the week, so the scheduled retry already proceeds.
  assert.equal(batchDecision(makeCatalog({ lastCollectedWeek: "2026-12-06" }), "2026-12-13", "run-a").action, "claim");
});

test("a reservation is resumed only by the run that owns it", () => {
  const pending = { day: "2026-12-13", candidates: [], runId: "run-a" };
  assert.deepEqual(batchDecision(makeCatalog({ pending }), "2026-12-13", "run-a"), { action: "resume", pending });
  // The same week asked from another day still resumes for the owner.
  assert.deepEqual(batchDecision(makeCatalog({ pending }), "2026-12-15", "run-a"), { action: "resume", pending });
});

test("an overlapping run bails out instead of adopting the winner's plan", () => {
  const pending = { day: "2026-12-13", candidates: [candidate], runId: "run-a" };
  assert.deepEqual(batchDecision(makeCatalog({ pending }), "2026-12-13", "run-b"), { action: "bail", reason: "owned" });
  // A retry does not bail, but it still must inspect the owner's run first.
  assert.deepEqual(batchDecision(makeCatalog({ pending }), "2026-12-13", "run-b", { retry: true }), {
    action: "inspect", pending, week: "2026-12-13", remaining: MAX_BATCH,
  });
});

test("automatic retries must inspect a same-week owner before reclaiming, and only confirmed failures qualify", () => {
  const day = "2026-12-13";
  const pending = { day, week: day, candidates: [], runId: "run-a", filled: false };
  assert.deepEqual(batchDecision(makeCatalog({ pending }), day, "run-b", { automatic: true }), {
    action: "inspect", pending, week: day, remaining: MAX_BATCH,
  });
  assert.equal(confirmedFailed("failed"), true);
  assert.equal(confirmedFailed("running"), false);
  assert.equal(confirmedFailed(null), false);
  assert.deepEqual(batchDecision(makeCatalog({ pending: { ...pending, week: undefined } }), day, "run-b", { automatic: true }),
    { action: "bail", reason: "owned" });
  assert.deepEqual(batchDecision(makeCatalog({ pending, lastCollectedWeek: day }), day, "run-b", { automatic: true }),
    { action: "skip", reason: "week" });
});

test("failure to retry and success to skip", () => {
  const failed = makeCatalog({ pending: { day: "2026-12-13", candidates: [], runId: "run-a" } });
  const decision = batchDecision(failed, "2026-12-13", "run-b", { retry: true });
  assert.equal(decision.action, "inspect");
  assert.equal(confirmedFailed("failed"), true);

  assert.equal(confirmedFailed("running"), false);
  assert.equal(confirmedFailed("pending"), false);
  assert.equal(confirmedFailed("completed"), false);
  assert.equal(confirmedFailed(null), false);
});

test("a stale run cannot publish a batch that was replaced on the same day", () => {
  const replaced = makeCatalog({
    paintings: [],
    pending: { day: "2026-12-13", candidates: [candidate], runId: "run-b", week: "2026-12-13", filled: true },
  });
  // The late run still holds the old plan, but the reservation now names run-b.
  assert.equal(publicationFor(replaced, { day: "2026-12-13", runId: "run-a", assets: [metadata], usage }), null);
  // The owner publishes normally, and the week is marked.
  const published = publicationFor(replaced, { day: "2026-12-13", runId: "run-b", assets: [metadata], usage });
  assert.equal(published?.added, 1);
  assert.equal(published?.catalog.paintings[0].id, "cma-171296");
  assert.equal(published?.catalog.pending, null);
  assert.equal(published?.catalog.lastCollectedWeek, "2026-12-13");
});

test("publication refuses the wrong day or a missing reservation", () => {
  const catalog = makeCatalog({ pending: { day: "2026-12-13", candidates: [candidate], runId: "run-b" } });
  assert.equal(publicationFor(catalog, { day: "2026-12-14", runId: "run-b", assets: [metadata], usage }), null);
  assert.equal(publicationFor(makeCatalog(), { day: "2026-12-13", runId: "run-b", assets: [metadata], usage }), null);
});

test("the shared cap is fifteen even with room for more, and the ceiling stops the run", () => {
  const decision = batchDecision(makeCatalog({ paintings: fullCeiling.slice(0, 2) }), "2026-12-13", "run-a");
  assert.deepEqual(decision, { action: "claim", week: "2026-12-13", remaining: MAX_BATCH });
  assert.deepEqual(batchDecision(makeCatalog({ paintings: fullCeiling }), "2026-12-13", "run-a"), { action: "skip", reason: "full" });
  const nearlyFull = batchDecision(makeCatalog({ paintings: fullCeiling.slice(0, MAX_PAINTINGS - 3) }), "2026-12-13", "run-a");
  assert.deepEqual(nearlyFull, { action: "claim", week: "2026-12-13", remaining: 3 });
});

test("catch-up counts visible works, tops out at 100 and keeps the separate weekly job", () => {
  const day = "2026-12-13";
  const catchUp = { catchUp: true };
  const lastCollectedWeek = day;
  const paintings = [...fullCeiling.slice(0, CATCH_UP_TARGET - 1), { ...metadata, id: "cma-147016" }];
  const catalog = makeCatalog({ paintings, lastCollectedWeek });
  assert.deepEqual(batchDecision(catalog, day, "run-a", catchUp), { action: "claim", week: day, remaining: 1 });
  assert.deepEqual(batchDecision(
    { ...catalog, paintings: [...paintings, metadata] }, day, "run-a", catchUp,
  ), { action: "skip", reason: "full" });
  assert.equal(batchDecision({ ...catalog, paintings: [...paintings, metadata] }, "2026-12-20", "run-b").action, "claim");
});

test("the 100 ceiling is checked again at publication; old plans cannot re-add a declined work", () => {
  const day = "2026-12-13";
  const runId = "run-a";
  const rejected = { ...candidate, id: "met-439343" };
  const other = { ...candidate, id: "cma-171297" };
  const catalog = makeCatalog({
    paintings: fullCeiling.slice(0, CATCH_UP_TARGET - 1),
    pending: { day, runId, catchUp: true, candidates: [rejected, candidate, other] },
  });
  const outcome = publicationFor(catalog, { day, runId, assets: [rejected, metadata, other], usage });
  assert.equal(outcome?.added, 1);
  assert.equal(outcome?.catalog.paintings[0].id, metadata.id);
  assert.equal(outcome?.catalog.lastCollectedWeek, null);
  assert.equal(outcome?.catalog.lastCollectedDay, null);
  assert.deepEqual(outcome?.catalog.catchUp, { day, emptyStreak: 0 });
  assert.deepEqual(batchDecision(outcome!.catalog, day, "same-day", { catchUp: true }), { action: "skip", reason: "full" });
  assert.deepEqual(batchDecision({
    ...outcome!.catalog, paintings: catalog.paintings,
  }, day, "same-day", { catchUp: true }), { action: "skip", reason: "day" });
});

test("empty catch-up attempts stop after four days without suppressing the ordinary weekly run", () => {
  const day = "2026-12-13";
  const runId = "run-a";
  const catalog = makeCatalog({
    catchUp: { day: "2026-12-12", emptyStreak: MAX_CATCH_UP_EMPTY_BATCHES - 1 },
    pending: { day, runId, catchUp: true, candidates: [] },
  });
  const outcome = publicationFor(catalog, { day, runId, assets: [], usage })!;
  assert.deepEqual(outcome.catalog.catchUp, { day, emptyStreak: MAX_CATCH_UP_EMPTY_BATCHES });
  assert.deepEqual(batchDecision(outcome.catalog, "2026-12-14", "run-b", { catchUp: true }), { action: "skip", reason: "stalled" });
  assert.equal(batchDecision(outcome.catalog, day, "run-b").action, "claim");
});

test("weekly, seed and catch-up runs cannot steal another day's in-flight reservation", () => {
  const pending = { day: "2026-12-12", runId: "run-a", candidates: [] };
  const catalog = makeCatalog({ pending });
  for (const options of [{}, { oneOff: true }, { catchUp: true }]) {
    const decision = batchDecision(catalog, "2026-12-13", "run-b", options);
    assert.equal(decision.action, "inspect");
    assert.equal(confirmedFailed("running"), false);
  }
  assert.deepEqual(batchDecision(catalog, pending.day, "run-b", { catchUp: true }), { action: "bail", reason: "owned" });
});

test("legacy weekly dedup uses the last day only when the explicit week is absent", () => {
  const day = "2026-12-13";
  assert.deepEqual(batchDecision(makeCatalog({ lastCollectedDay: day, lastCollectedWeek: undefined }), day, "run-a"),
    { action: "skip", reason: "week" });
  assert.equal(batchDecision(makeCatalog({ lastCollectedDay: day, lastCollectedWeek: null }), day, "run-a").action, "claim");
});

test("reviewed cruise cannot start before launch or publish twice in one UTC week", () => {
  const day = "2026-12-13";
  const runId = "reviewed-cruise";
  const paintings = fullCeiling.slice(0, CATCH_UP_TARGET);
  assert.deepEqual(batchDecision(makeCatalog({ paintings: paintings.slice(1) }), day, runId,
    { cruise: true }), { action: "skip", reason: "launch" });
  const launched = makeCatalog({ paintings });
  assert.deepEqual(batchDecision(launched, day, runId, { cruise: true }),
    { action: "claim", week: day, remaining: 15 });
  const reserved = { ...launched, pending: { day, runId, week: day, candidates: [candidate], filled: true } };
  assert.equal(batchDecision(reserved, day, "parallel", { cruise: true }).action, "bail");
  const publication = publicationFor(reserved, { day, runId, assets: [metadata], usage });
  assert.ok(publication);
  assert.equal(publication.added, 1);
  assert.deepEqual(batchDecision(publication.catalog, "2026-12-14", "retry", { cruise: true, retry: true }),
    { action: "skip", reason: "week" });
  assert.equal(batchDecision(publication.catalog, "2026-12-20", "next-week", { cruise: true }).action, "claim");
});
