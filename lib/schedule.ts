import type { Catalog } from "./catalog";
import type { CurationUsage } from "./curate";
import { isEditoriallyExcluded, visiblePaintings } from "./editorial";
import { MAX_BATCH, MAX_PAINTINGS, type Metadata } from "./paintings";

export const CATCH_UP_TARGET = 100;
export const MAX_CATCH_UP_EMPTY_BATCHES = 4;
type BatchOptions = { automatic?: boolean; retry?: boolean; oneOff?: boolean; catchUp?: boolean; cruise?: boolean };

// Scheduled collection is idempotent for a UTC week. The week key is the Sunday
// (00:00 UTC) that opens the week containing a day.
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
  | { action: "skip"; reason: "week" | "full" | "day" | "stalled" | "launch" }
  | { action: "claim"; week: string; remaining: number };

export function batchRemaining(catalog: Catalog, catchUp?: boolean): number {
  return Math.max(0, Math.min(
    MAX_BATCH,
    MAX_PAINTINGS - catalog.paintings.length,
    catchUp ? CATCH_UP_TARGET - visiblePaintings(catalog.paintings).length : MAX_PAINTINGS,
  ));
}

export function catchUpStopReason(catalog: Catalog, day: string): "full" | "stalled" | "day" | null {
  if (batchRemaining(catalog, true) < 1) return "full";
  if (catalog.catchUp && catalog.catchUp.emptyStreak >= MAX_CATCH_UP_EMPTY_BATCHES) return "stalled";
  if (catalog.catchUp && catalog.catchUp.day >= day) return "day";
  return null;
}

export function lastPublicationWeek(catalog: Catalog): string | null {
  return catalog.lastCollectedWeek === undefined
    ? (catalog.lastCollectedDay ? weekOf(catalog.lastCollectedDay) : null)
    : catalog.lastCollectedWeek;
}

// Check budget and cadence before sources or the model are touched. All modes
// share one pending slot. A different day is not permission to steal from a
// still-running workflow; a later run may reclaim a confirmed failed owner.
export function batchDecision(
  catalog: Catalog,
  day: string,
  runId: string,
  options: BatchOptions = {},
): BatchDecision {
  const week = weekOf(day);
  const lastWeek = lastPublicationWeek(catalog);
  if (options.cruise && visiblePaintings(catalog.paintings).length < CATCH_UP_TARGET) return { action: "skip", reason: "launch" };
  if (!options.oneOff && !options.catchUp && lastWeek && lastWeek >= week) {
    return { action: "skip", reason: "week" };
  }
  if (options.catchUp) {
    const reason = catchUpStopReason(catalog, day);
    if (reason) return { action: "skip", reason };
  }
  const remaining = batchRemaining(catalog, options.catchUp);
  if (remaining < 1) return { action: "skip", reason: "full" };

  const pending = catalog.pending;
  if (pending) {
    if (pending.runId === runId) return { action: "resume", pending };
    if (options.retry || options.oneOff || pending.day < day || (options.automatic && pending.week === week)) {
      // Only a legacy unowned marker from an earlier week can be superseded
      // without querying a workflow; no older workflow can own that marker.
      if (pending.runId || weekOf(pending.day) >= week) {
        return { action: "inspect", pending, week, remaining };
      }
    } else {
      return { action: "bail", reason: "owned" };
    }
  }
  return { action: "claim", week, remaining };
}

export interface PublicationInput {
  day: string;
  runId: string;
  assets: Metadata[];
  usage: CurationUsage;
}

// A run that lost its reservation must never publish the batch it still has
// in memory. Apply exclusions again here in case a batch was already planned.
export function publicationFor(
  catalog: Catalog,
  { day, runId, assets, usage }: PublicationInput,
): { catalog: Catalog; added: number } | null {
  const pending = catalog.pending;
  if (!pending || pending.day !== day || pending.runId !== runId) return null;
  const plan = new Set(pending.candidates.map((item) => item.id));
  const existing = new Set(catalog.paintings.map((item) => item.id));
  const additions = assets
    .filter((item) => plan.has(item.id) && !existing.has(item.id) && !isEditoriallyExcluded(item.id))
    .slice(0, batchRemaining(catalog, pending.catchUp));
  return {
    catalog: {
      ...catalog,
      paintings: [...additions, ...catalog.paintings],
      // An explicit seed or catch-up is not a weekly collection.
      ...(pending.week ? { lastCollectedDay: day, lastCollectedWeek: pending.week } : {}),
      ...(pending.catchUp
        ? { catchUp: { day, emptyStreak: additions.length ? 0 : (catalog.catchUp?.emptyStreak ?? 0) + 1 } }
        : {}),
      pending: null,
      lastRun: { day, added: additions.length, ...usage },
    },
    added: additions.length,
  };
}
