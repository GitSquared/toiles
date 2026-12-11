import index from "../../data/saam-open-access.json";
import { candidateSchema, type Candidate } from "../paintings";
import { classifySubject } from "../subject";
import { SOURCES, boundedText, paintingId, type SourceAdapter } from "./source";

// Only the museum unit's painting records with a separately verified CC0
// image enter this checked-in sample. See scripts/build-saam-index.py.
const records = new Map<number, unknown>(index.artworks.map((record) => [record.id, record]));
const PAGE_SIZE = 12;

export function asSaamCandidate(value: unknown): Candidate | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (item.mediaAccess !== "CC0" || typeof item.id !== "number"
    || !/^[1-9][0-9]{0,11}$/.test(String(item.id))
    || typeof item.asset !== "string" || !/^SAAM-[A-Za-z0-9._-]{1,60}$/.test(item.asset)) return null;
  const title = boundedText(item.title, 300);
  const parsed = candidateSchema.safeParse({
    id: paintingId("saam", item.id),
    title,
    artist: boundedText(item.artist, 500),
    date: boundedText(item.date, 120),
    sourceName: SOURCES.saam.sourceName,
    sourceUrl: `https://americanart.si.edu/collections/search/artwork/?id=${item.id}`,
    creditLine: boundedText(item.credit, 700),
    license: "CC0",
    width: null,
    height: null,
    subject: classifySubject(title),
    originalImage: `https://ids.si.edu/ids/deliveryService?id=${item.asset}`,
    upstreamImage: `https://ids.si.edu/ids/deliveryService?id=${item.asset}&max=1280`,
  });
  return parsed.success ? parsed.data : null;
}

export const saam: SourceAdapter = {
  id: "saam",
  rules: SOURCES.saam,

  async collect(day) {
    const dayIndex = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(dayIndex) || dayIndex < 0) throw new Error("Invalid collection day");
    const pages = Math.ceil(index.artworks.length / PAGE_SIZE);
    const start = pages ? dayIndex % pages * PAGE_SIZE : 0;
    return index.artworks.slice(start, start + PAGE_SIZE).flatMap((record) => asSaamCandidate(record) ?? []);
  },

  async fetchById(id) {
    return /^[1-9][0-9]{0,11}$/.test(id) ? asSaamCandidate(records.get(Number(id))) : null;
  },
};
