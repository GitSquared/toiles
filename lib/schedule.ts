import type { Catalog } from "./catalog";
import type { CurationUsage } from "./curate";
import { MAX_BATCH, MAX_PAINTINGS, type Metadata } from "./paintings";

// Scheduled collection is idempotent for a UTC week. The week key is the Sunday
// (00:00 UTC) that opens the week containing a day, so any retry or overlapping
// call in the same week resolves to the same key.
export function weekOf(day: string): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Invalid collection day");
  date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  return date.toISOString().slice(0, 10);
}

export type RunStatus = "pending" | "running" | "completed" | "failed" | "cancelled";

/** A reservation is only releasable once its run is known to be over badly. */
export function confirmedFailed(status: RunStatus | null | undefined): boolean {
  return status === "failed" || status === "cancelled";
}

export type BatchDecision =
  | { action: "resume"; pending: NonNullable<Catalog["pending"]> }
  | { action: "inspect"; pending: NonNullable<Catalog["pending"]>; week: string; remaining: number }
  | { action: "bail"; reason: "owned" }
  | { action: "skip"; reason: "week" | "full" }
  | { action: "claim"; week: string; remaining: number };

// Decide what a run should do before it touches a source or a model, using the
// run id as the ownership fence.
//
// A successful week is terminal: once a batch has published, neither a
// scheduled run nor a retry runs again for that week. A reservation this run
// already made is resumed, so a step retry does not repeat discovery. A
// reservation another run owns is never adopted: a scheduled run bails out
// rather than repeating the winner's image work, and a retry only inspects it
// so it can replace a run that is confirmed failed.
export function batchDecision(
  catalog: Catalog,
  day: string,
  runId: string,
  options: { retry?: boolean; oneOff?: boolean } = {},
): BatchDecision {
  const week = weekOf(day);
  const lastWeek = catalog.lastCollectedWeek
    ?? (catalog.lastCollectedDay ? weekOf(catalog.lastCollectedDay) : null);
  if (!options.oneOff && lastWeek && lastWeek >= week) return { action: "skip", reason: "week" };

  const pending = catalog.pending;
  if (pending && weekOf(pending.day) === week) {
    if (pending.runId === runId) return { action: "resume", pending };
    const remaining = Math.min(MAX_BATCH, MAX_PAINTINGS - catalog.paintings.length);
    if (options.retry || options.oneOff) {
      if (remaining < 1) return { action: "skip", reason: "full" };
      return { action: "inspect", pending, week, remaining };
    }
    return { action: "bail", reason: "owned" };
  }

  const remaining = Math.min(MAX_BATCH, MAX_PAINTINGS - catalog.paintings.length);
  if (remaining < 1) return { action: "skip", reason: "full" };
  return { action: "claim", week, remaining };
}

export interface PublicationInput {
  day: string;
  runId: string;
  assets: Metadata[];
  usage: CurationUsage;
}

// Fold a finished batch into the catalog. The reservation identity is checked
// exactly: a run that lost its reservation to a replacement on the same day
// must not publish the batch it still holds in memory.
export function publicationFor(
  catalog: Catalog,
  { day, runId, assets, usage }: PublicationInput,
): { catalog: Catalog; added: number } | null {
  const pending = catalog.pending;
  if (!pending || pending.day !== day || pending.runId !== runId) return null;
  const plan = new Set(pending.candidates.map((item) => item.id));
  const existing = new Set(catalog.paintings.map((item) => item.id));
  const additions = assets
    .filter((item) => plan.has(item.id) && !existing.has(item.id))
    .slice(0, MAX_PAINTINGS - catalog.paintings.length);
  // A one-off batch carries no week, so it leaves the week mark as it was.
  const week = pending.week ?? catalog.lastCollectedWeek ?? null;
  return {
    catalog: {
      ...catalog,
      paintings: [...additions, ...catalog.paintings],
      lastCollectedDay: day,
      lastCollectedWeek: week,
      pending: null,
      lastRun: { day, added: additions.length, ...usage },
    },
    added: additions.length,
  };
}
