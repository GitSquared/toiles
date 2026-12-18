import { isEditoriallyExcluded } from "./editorial";
import { parisDay } from "./home-editorial";
import { MAX_ORIGINAL_BYTES, type Metadata, type Painting } from "./paintings";

export type DailyPick = { day: string; id: string };
type DailyState<T> = { paintings: readonly T[]; dailyPicks?: readonly DailyPick[] };

// Transport compatibility, not taste. Toiles 0.1.0 validates source IDs and
// image limits before downloading; newer museum IDs need a future app release.
export function canServeDaily(painting: Metadata): boolean {
  const { id, imageRevision, imageBytes, width, height } = painting;
  const oldClientId = !id.startsWith("fng-") && !id.startsWith("getty-");
  return oldClientId && !isEditoriallyExcluded(id) && Boolean(
    imageRevision && imageBytes && imageBytes <= MAX_ORIGINAL_BYTES &&
    width && height && width <= 8192 && height <= 8192 && width * height <= 48_000_000,
  );
}

export function displayedDailyPainting(state: DailyState<Painting>, now: Date, sample = false) {
  const day = parisDay(now);
  const candidates = new Map(state.paintings.filter(canServeDaily).map((painting) => [painting.id, painting]));
  for (const pick of [...(state.dailyPicks ?? [])].sort((a, b) => b.day.localeCompare(a.day))) {
    if (pick.day <= day && candidates.has(pick.id)) return candidates.get(pick.id);
  }
  // Protected previews/local development can use a sample without production credentials.
  if (sample) return state.paintings.find(({ id }) => !isEditoriallyExcluded(id));
  // Legacy catalog only: seed from its oldest compatible painting. Publication
  // prepends artwork, so this is stable until the schedule saves its first pick.
  if (!state.dailyPicks) return state.paintings.findLast(canServeDaily);
}

// Keep just today and tomorrow. A missed run leaves the previous saved pick
// on display. A withdrawn work is never advertised and can be replaced.
export function planDailyPicks(state: DailyState<Metadata>, now: Date, random = Math.random): DailyPick[] | undefined {
  const eligible = state.paintings.filter(canServeDaily);
  if (!eligible.length) return;
  const ids = new Set(eligible.map(({ id }) => id));
  const day = parisDay(now);
  const tomorrow = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
  const saved = state.dailyPicks ?? [];
  const previous = [...saved].filter((pick) => pick.day < day && ids.has(pick.id))
    .sort((a, b) => b.day.localeCompare(a.day))[0];
  const choose = (avoid?: string) => {
    const pool = eligible.length > 1 ? eligible.filter(({ id }) => id !== avoid) : eligible;
    return pool[Math.floor(random() * pool.length)]!.id;
  };
  const existingTomorrow = saved.find((pick) => pick.day === tomorrow && ids.has(pick.id));
  const current = saved.find((pick) => pick.day === day && ids.has(pick.id))
    ?? { day, id: state.dailyPicks ? choose(existingTomorrow?.id ?? previous?.id) : eligible.at(-1)!.id };
  return [current, existingTomorrow ?? { day: tomorrow, id: choose(current.id) }];
}
