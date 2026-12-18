import type { Painting } from "./paintings";

const dayMs = 86400_000;
const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

export function parisDay(now = new Date()): string { return dayFormatter.format(now); }

export function dailyPainting(paintings: readonly Painting[], now = new Date()): Painting | undefined {
  const landscapes = paintings.filter(({ subject, width, height }) => subject !== "people" && width && height && width >= 1.2 * height);
  const pool = (landscapes.length ? landscapes : [...paintings]).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (!pool.length) return undefined;
  const day = Math.floor(Date.parse(parisDay(now)) / dayMs);
  return pool[((day % pool.length) + pool.length) % pool.length];
}

export type CuratorDrop = { day: string; paintings: Painting[] };

export function isNewThisWeek(day: string, now = new Date()): boolean {
  const days = (Date.parse(parisDay(now)) - Date.parse(day)) / dayMs;
  return days >= 0 && days < 7;
}

/** ISO weeks run Monday–Sunday; week 1 contains the year's first Thursday. */
export function isoWeekLabel(day: string): string {
  const thursday = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(thursday.getTime())) return day;
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(((thursday.getTime() - Date.UTC(year, 0, 1)) / dayMs + 1) / 7);
  return `Week ${week}, ${year}`;
}
