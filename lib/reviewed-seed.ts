import { isEditoriallyExcluded } from "./editorial";
import { candidateSchema, MAX_BATCH, PAINTING_ID } from "./paintings";
import { fetchCandidate, sourceForId } from "./sources";

export type ApprovedImages = Record<string, string>;

// Require a pin for every distinct ID, and no extra IDs or arbitrary origins.
// The URL is an assertion about the image last reviewed, not a fetch target.
export function parseApprovedImages(seed: string[], input: unknown): ApprovedImages | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const pins = input as Record<string, unknown>;
  if (Object.keys(pins).length !== seed.length) return null;
  const approved: ApprovedImages = {};
  for (const id of seed) {
    if (!PAINTING_ID.test(id) || !Object.hasOwn(pins, id)) return null;
    const url = pins[id];
    if (typeof url !== "string" || url.length > 2048 || !sourceForId(id)?.imageUrl(url)) return null;
    approved[id] = url;
  }
  return approved;
}

export async function resolveReviewedSeed(
  ids: string[], pins?: ApprovedImages, resolve: typeof fetchCandidate = fetchCandidate,
) {
  const unique = [...new Set(ids.slice(0, MAX_BATCH))];
  const approved = pins === undefined ? undefined : parseApprovedImages(unique, pins);
  if (approved === null) throw new Error("Invalid approved image pins");
  const results = await Promise.all(unique.filter((id) => !isEditoriallyExcluded(id)).map(async (id) => {
    const candidate = await resolve(id);
    if (!candidate || candidate.id !== id) return null;
    const checked = candidateSchema.safeParse(candidate);
    if (!checked.success || (approved && checked.data.upstreamImage !== approved[id])) return null;
    return checked.data;
  }));
  return results.flatMap((candidate) => candidate ? [candidate] : []);
}
