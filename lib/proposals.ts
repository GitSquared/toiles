import { readStoredCatalog } from "./catalog";
import { curate } from "./curate";
import { isEditoriallyExcluded, visiblePaintings } from "./editorial";
import { MAX_BATCH, type Candidate } from "./paintings";
import { collectCandidates } from "./sources";

export const REVIEW_COLLECTION_TARGET = 100;

export function isUtcDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const time = Date.parse(day);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
}

const productionReaders = {
  readCatalog: readStoredCatalog,
  collect: collectCandidates,
  curate,
};

// The proposal has no publication capability: its dependencies only read the
// existing catalog and museum data, or rank the latter. No reservation is made.
export async function buildPaintingProposal(
  day: string, readers: typeof productionReaders = productionReaders,
) {
  if (!isUtcDay(day)) throw new Error("Invalid UTC proposal day");
  const { catalog } = await readers.readCatalog();
  const visibleCount = visiblePaintings(catalog.paintings).length;
  const count = Math.min(MAX_BATCH, Math.max(0, REVIEW_COLLECTION_TARGET - visibleCount));
  if (!count) return { day, visibleCount, atTarget: true, candidates: [], usage: null };

  const published = new Set(catalog.paintings.map(({ id }) => id));
  const eligible = new Map(
    (await readers.collect(day))
      .filter(({ id }) => !published.has(id) && !isEditoriallyExcluded(id))
      .map((item) => [item.id, item]),
  );
  if (!eligible.size) return { day, visibleCount, atTarget: false, candidates: [], usage: null };

  const { selected, usage } = await readers.curate([...eligible.values()], count);
  const shortlist = new Map<string, Candidate>();
  for (const { id, palette } of selected) {
    const source = eligible.get(id);
    if (source && !shortlist.has(id)) shortlist.set(id, { ...source, palette });
    if (shortlist.size >= count) break;
  }
  return {
    day,
    visibleCount,
    atTarget: false,
    candidates: [...shortlist.values()].map(({ upstreamImage, ...metadata }) => ({
      ...metadata,
      imageUrl: upstreamImage,
    })),
    usage,
  };
}
