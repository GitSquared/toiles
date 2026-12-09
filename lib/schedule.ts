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

export type BatchDecision =
  | { action: "reuse"; pending: NonNullable<Catalog["pending"]> }
  | { action: "skip"; reason: "week" | "full" }
  | { action: "collect"; week: string; remaining: number };

// Decide what a run should do before it touches a source or a model. A batch
// already reserved for this week is reused, which makes overlapping calls
// idempotent. A week that has already published is skipped, unless the caller
// explicitly retries. A one-off batch neither reads nor writes the week mark.
export function batchDecision(
  catalog: Catalog,
  day: string,
  options: { retry?: boolean; oneOff?: boolean } = {},
): BatchDecision {
  const week = weekOf(day);
  const pending = catalog.pending;
  if (pending && !options.oneOff && weekOf(pending.day) === week) return { action: "reuse", pending };

  const lastWeek = catalog.lastCollectedWeek
    ?? (catalog.lastCollectedDay ? weekOf(catalog.lastCollectedDay) : null);
  if (!options.retry && !options.oneOff && lastWeek && lastWeek >= week) {
    return { action: "skip", reason: "week" };
  }

  const remaining = Math.min(MAX_BATCH, MAX_PAINTINGS - catalog.paintings.length);
  if (remaining < 1) return { action: "skip", reason: "full" };
  return { action: "collect", week, remaining };
}
