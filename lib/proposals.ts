import { readStoredCatalog } from "./catalog";
import { curate } from "./curate";
import { isEditoriallyExcluded, visiblePaintings } from "./editorial";
import { MAX_BATCH, type Candidate } from "./paintings";
import { batchRemaining, CATCH_UP_TARGET, lastPublicationWeek, weekOf } from "./schedule";
import { collectCandidates } from "./sources";

export const REVIEW_COLLECTION_TARGET = CATCH_UP_TARGET;
export type ProposalMode = "launch" | "auto" | "cruise";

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
  day: string, readers: typeof productionReaders = productionReaders, mode: ProposalMode = "launch",
) {
  if (!isUtcDay(day)) throw new Error("Invalid UTC proposal day");
  const { catalog } = await readers.readCatalog();
  const visibleCount = visiblePaintings(catalog.paintings).length;
  const cruise = mode === "cruise" || (mode === "auto" && visibleCount >= REVIEW_COLLECTION_TARGET);
  const max = batchRemaining(catalog);
  const lastWeek = lastPublicationWeek(catalog);
  if (cruise && (visibleCount < REVIEW_COLLECTION_TARGET || (lastWeek && lastWeek >= weekOf(day)))) {
    return { day, visibleCount, atTarget: false, mode: "cruise" as const, candidates: [], usage: null };
  }
  const count = cruise ? max : Math.min(MAX_BATCH, max, Math.max(0, REVIEW_COLLECTION_TARGET - visibleCount));
  const resultMode = cruise ? { mode: "cruise" as const } : {};
  if (!count) return { day, visibleCount, atTarget: true, ...resultMode, candidates: [], usage: null };

  const published = new Set(catalog.paintings.map(({ id }) => id));
  const eligible = new Map(
    (await readers.collect(day))
      .filter(({ id }) => !published.has(id) && !isEditoriallyExcluded(id))
      .map((item) => [item.id, item]),
  );
  if (!eligible.size) return { day, visibleCount, atTarget: false, ...resultMode, candidates: [], usage: null };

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
    ...resultMode,
    candidates: [...shortlist.values()].map(({ upstreamImage, ...metadata }) => ({
      ...metadata,
      imageUrl: upstreamImage,
    })),
    usage,
  };
}
