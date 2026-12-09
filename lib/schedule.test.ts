import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Catalog } from "./catalog";
import { MAX_BATCH, MAX_PAINTINGS } from "./paintings";
import { batchDecision, confirmedFailed, weekOf } from "./schedule";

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
  assert.deepEqual(batchDecision(catalog, "2026-12-13"), { action: "skip", reason: "week" });
  assert.deepEqual(batchDecision(catalog, "2026-12-13", { retry: true }), { action: "skip", reason: "week" });
  // A later week is a new run, so it proceeds.
  assert.equal(batchDecision(catalog, "2026-12-20").action, "collect");
  // A failed run never set the week, so the scheduled retry already proceeds.
  assert.equal(batchDecision(makeCatalog({ lastCollectedWeek: "2026-12-06" }), "2026-12-13").action, "collect");
});

test("a catalog that only knows the old day field is treated as that week", () => {
  const catalog = makeCatalog({ lastCollectedDay: "2026-12-13" });
  assert.deepEqual(batchDecision(catalog, "2026-12-13"), { action: "skip", reason: "week" });
});

test("a batch reserved this week is reused, so overlapping scheduled runs are idempotent", () => {
  const pending = { day: "2026-12-13", candidates: [] };
  assert.deepEqual(batchDecision(makeCatalog({ pending }), "2026-12-13"), { action: "reuse", pending });
  assert.deepEqual(batchDecision(makeCatalog({ pending }), "2026-12-15"), { action: "reuse", pending });
});

test("an explicit retry inspects the reservation instead of reusing it", () => {
  const pending = { day: "2026-12-13", candidates: [], runId: "run-1" };
  assert.deepEqual(batchDecision(makeCatalog({ pending }), "2026-12-13", { retry: true }), {
    action: "inspect", pending, week: "2026-12-13", remaining: MAX_BATCH,
  });
});

test("failure to retry and success to skip", () => {
  // A reservation whose run ended badly is the one thing a retry may release.
  const failed = makeCatalog({ pending: { day: "2026-12-13", candidates: [], runId: "run-1" } });
  const decision = batchDecision(failed, "2026-12-13", { retry: true });
  assert.equal(decision.action, "inspect");
  assert.equal(confirmedFailed("failed"), true);

  // A still-running reservation is never rerun, by a retry or a scheduled run.
  assert.equal(confirmedFailed("running"), false);
  assert.equal(confirmedFailed("pending"), false);
  assert.equal(confirmedFailed("completed"), false);
  assert.equal(confirmedFailed(null), false);
});

test("the shared cap is fifteen even with room for more, and the ceiling stops the run", () => {
  const decision = batchDecision(makeCatalog({ paintings: fullCeiling.slice(0, 2) }), "2026-12-13");
  assert.deepEqual(decision, { action: "collect", week: "2026-12-13", remaining: MAX_BATCH });
  assert.deepEqual(batchDecision(makeCatalog({ paintings: fullCeiling }), "2026-12-13"), { action: "skip", reason: "full" });
  const nearlyFull = batchDecision(makeCatalog({ paintings: fullCeiling.slice(0, MAX_PAINTINGS - 3) }), "2026-12-13");
  assert.deepEqual(nearlyFull, { action: "collect", week: "2026-12-13", remaining: 3 });
});
