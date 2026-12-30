import { readStoredCatalog } from "./catalog";
import { curate, modelCandidates, type CurationResult } from "./curate";
import { isEditoriallyExcluded, visiblePaintings } from "./editorial";
import { MAX_BATCH, MAX_CURATOR_SHORTLISTS, type Candidate } from "./paintings";
import { batchRemaining, CATCH_UP_TARGET, lastPublicationWeek, weekOf } from "./schedule";
import { collectCandidates } from "./sources";

export const REVIEW_COLLECTION_TARGET = CATCH_UP_TARGET;
export type ProposalMode = "launch" | "auto" | "cruise";

export class CruiseRankingError extends Error {
  constructor(cause: unknown) {
    super("A cruise shortlist failed curator ranking", { cause });
  }
}

async function rankCruise(eligible: Candidate[], rank: typeof curate): Promise<CurationResult[]> {
  const pools: Candidate[][] = [];
  let remaining = eligible;
  for (let i = 0; i < MAX_CURATOR_SHORTLISTS && remaining.length; i++) {
    // Remove every inspected ID, not just picks. The strict model's rejected
    // work doesn't get another chance, and each shortlist rotates museums.
    const pool = modelCandidates(remaining);
    pools.push(pool);
    const used = new Set(pool.map(({ id }) => id));
    remaining = remaining.filter(({ id }) => !used.has(id));
  }
  try {
    return await Promise.all(pools.map(async (pool) => {
      const result = await rank(pool, Math.min(MAX_BATCH, pool.length));
      const ids = new Set(pool.map(({ id }) => id));
      if (result.selected.some(({ id }) => !ids.has(id))) {
        throw new Error("Cruise selection is outside its shortlist");
      }
      return result;
    }));
  } catch (error) {
    throw new CruiseRankingError(error);
  }
}

function combinedUsage(ranked: CurationResult[]): CurationResult["usage"] {
  return ranked.reduce((total, batch) => ({
    model: total.model ?? batch.usage.model,
    calls: total.calls + batch.usage.calls,
    images: total.images + batch.usage.images,
    inputTokens: total.inputTokens + batch.usage.inputTokens,
    outputTokens: total.outputTokens + batch.usage.outputTokens,
  }), { model: null as string | null, calls: 0, images: 0, inputTokens: 0, outputTokens: 0 });
}

/** Pick only curator-approved images, taking the best from each pool in turn. */
export async function curateWeekly(
  eligible: Candidate[], count: number, rank: typeof curate = curate,
): Promise<CurationResult> {
  const max = Math.min(MAX_BATCH, Math.max(0, count));
  if (!max) return { selected: [], usage: combinedUsage([]) };
  const ranked = await rankCruise(eligible, rank);
  const selected = new Map<string, Candidate>();
  for (let i = 0; i < MAX_BATCH && selected.size < max; i++) {
    for (const { selected: picks } of ranked) {
      const pick = picks[i];
      if (pick && !selected.has(pick.id)) selected.set(pick.id, pick);
      if (selected.size === max) break;
    }
  }
  return { selected: [...selected.values()], usage: combinedUsage(ranked) };
}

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

  const input = [...eligible.values()];
  const ranked = cruise
    ? await rankCruise(input, readers.curate)
    : [await readers.curate(input, count)];
  const usage = combinedUsage(ranked);
  const selected = ranked.flatMap((batch) => batch.selected);
  const reviewLimit = cruise ? MAX_CURATOR_SHORTLISTS * MAX_BATCH : count;
  const shortlist = new Map<string, Candidate>();
  for (const { id, palette } of selected) {
    const source = eligible.get(id);
    if (source && !shortlist.has(id)) shortlist.set(id, { ...source, palette });
    if (shortlist.size >= reviewLimit) break;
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
