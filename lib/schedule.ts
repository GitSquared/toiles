import type { Catalog } from "./catalog";
import { MAX_BATCH, MAX_PAINTINGS } from "./paintings";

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
  | { action: "reuse"; pending: NonNullable<Catalog["pending"]> }
  | { action: "inspect"; pending: NonNullable<Catalog["pending"]>; week: string; remaining: number }
  | { action: "skip"; reason: "week" | "full" }
  | { action: "collect"; week: string; remaining: number };

// Decide what a run should do before it touches a source or a model.
//
// A successful week is terminal: once a batch has published, neither a
// scheduled run nor a retry runs again for that week. A reservation already in
// place makes overlapping scheduled calls idempotent by reusing it. An explicit
// retry (or a one-off batch) does not blindly reuse a reservation; it asks the
// caller to inspect the reserving run and only replaces a reservation whose run
// is confirmed failed.
export function batchDecision(
  catalog: Catalog,
  day: string,
  options: { retry?: boolean; oneOff?: boolean } = {},
): BatchDecision {
  const week = weekOf(day);
  const lastWeek = catalog.lastCollectedWeek
    ?? (catalog.lastCollectedDay ? weekOf(catalog.lastCollectedDay) : null);
  if (!options.oneOff && lastWeek && lastWeek >= week) return { action: "skip", reason: "week" };

  const pending = catalog.pending;
  if (pending && weekOf(pending.day) === week) {
    if (!options.retry && !options.oneOff) return { action: "reuse", pending };
    const remaining = Math.min(MAX_BATCH, MAX_PAINTINGS - catalog.paintings.length);
    if (remaining < 1) return { action: "skip", reason: "full" };
    return { action: "inspect", pending, week, remaining };
  }

  const remaining = Math.min(MAX_BATCH, MAX_PAINTINGS - catalog.paintings.length);
  if (remaining < 1) return { action: "skip", reason: "full" };
  return { action: "collect", week, remaining };
}
