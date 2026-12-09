import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Catalog } from "./catalog";
import type { CurationUsage } from "./curate";
import { MAX_BATCH, MAX_PAINTINGS, type Candidate, type Metadata } from "./paintings";
import { batchDecision, confirmedFailed, publicationFor, weekOf } from "./schedule";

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
  assert.deepEqual(config.crons, [
    { path: "/api/cron/paintings", schedule: "0 5 * * 0" },
  ]);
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
