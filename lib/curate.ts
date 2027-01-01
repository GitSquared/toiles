import { generateText, Output, type FilePart, type TextPart } from "ai";
import { z } from "zod";
import { prepareThumbnail, type Thumbnail } from "./palette";
import { MAX_BATCH, PAINTING_ID, type Candidate } from "./paintings";
import { downloadPainting } from "./sources";
import { TASTE_RUBRIC } from "./taste";

// The curator is a ranking aid, never a rights decision: only candidates that
// already passed a source adapter enter this list.
const SHORTLIST_LIMIT = MAX_BATCH;

// Both models support image input and structured outputs on Token Pass.
// Prefer the faster, cheaper model; use the alternate only when explicitly
// requested by the operator or the read-only comparison.
export const DEFAULT_CURATOR_MODEL = "zai/glm-5.3-flash";
export const ALTERNATE_CURATOR_MODEL = "moonshotai/kimi-k3.1-pro";

function curatorModel(model: string): string {
  if (model !== DEFAULT_CURATOR_MODEL && model !== ALTERNATE_CURATOR_MODEL) {
    throw new Error("Curator model must be a supported Token Pass vision model (see TOILES_CURATOR_MODEL)");
  }
  return model;
}

// A conservative landscape gate with two parts: shape and subject. A wide,
// non-square image is a wallpaper shape, not evidence that a work depicts a
// landscape, so only the visual ranker decides aesthetic fit. It may inspect
// unknown subjects but may not override a people-first source.
export const LANDSCAPE_MIN_RATIO = 1.1;
// Allow ultrawide desktop compositions without treating panoramic scrolls as wallpapers.
const LANDSCAPE_MAX_RATIO = 3;
export function hasLandscapeShape(value: { width: number | null; height: number | null }): boolean {
  const { width, height } = value;
  if (width == null || height == null || height <= 0) return false;
  const ratio = width / height;
  return ratio >= LANDSCAPE_MIN_RATIO && ratio <= LANDSCAPE_MAX_RATIO;
}

/** The model may see a wide work that is not people-first. */
export function eligibleForModel(candidate: Candidate): boolean {
  return hasLandscapeShape(candidate) && candidate.subject !== "people";
}

export interface CurationUsage {
  model: string | null;
  calls: number;
  images: number;
  inputTokens: number;
  outputTokens: number;
}

export type ThumbnailLoader = (candidate: Candidate) => Promise<Thumbnail | null>;

export interface VisualRankerInput {
  shortlist: Candidate[];
  thumbnails: Map<string, Uint8Array>;
  count: number;
  model: string;
  rubric?: string;
}
export type VisualRanker = (input: VisualRankerInput) => Promise<{ ids: string[]; usage: CurationUsage }>;

export interface CurateOptions {
  model?: string;
  loadThumbnail?: ThumbnailLoader;
  rank?: VisualRanker;
}

export interface CurationResult {
  selected: Candidate[];
  usage: CurationUsage;
}

const emptyUsage = (model: string | null): CurationUsage => ({
  model, calls: 0, images: 0, inputTokens: 0, outputTokens: 0,
});

const response = z.object({
  picks: z.array(z.string().regex(PAINTING_ID)).max(MAX_BATCH),
});

// Deterministic, source-agnostic ordering: each source contributes in turn so
// one museum cannot fill the shortlist, and within a source landscape work
// comes first. The order does not depend on which source answered first.
export function modelCandidates(candidates: Candidate[]): Candidate[] {
  const bySource = new Map<string, Candidate[]>();
  for (const candidate of candidates) {
    const source = candidate.id.split("-", 1)[0];
    const list = bySource.get(source);
    if (list) list.push(candidate);
    else bySource.set(source, [candidate]);
  }
  const landscape = (item: Candidate) => Number((item.width ?? 0) > (item.height ?? 0));
  const ranked = [...bySource.values()].map((list) =>
    [...list].sort((a, b) => landscape(b) - landscape(a) || a.id.localeCompare(b.id)));
  const shortlist: Candidate[] = [];
  for (let round = 0; shortlist.length < SHORTLIST_LIMIT; round++) {
    let advanced = false;
    for (const list of ranked) {
      if (list[round] && shortlist.length < SHORTLIST_LIMIT) { shortlist.push(list[round]); advanced = true; }
    }
    if (!advanced) break;
  }
  return shortlist;
}

async function loadThumbnailFromSource(candidate: Candidate): Promise<Thumbnail | null> {
  const bytes = await downloadPainting(candidate.upstreamImage);
  return prepareThumbnail(bytes);
}

// One bounded pass over the shortlist: the same bytes give the deterministic
// label and the low-res thumbnail the model may see. The decoded size fills in
// dimensions a source did not report, so the gate can judge every work.
async function prepareShortlist(candidates: Candidate[], load: ThumbnailLoader) {
  const thumbnails = new Map<string, Uint8Array>();
  const shortlist = await Promise.all(modelCandidates(candidates).map(async (candidate) => {
    try {
      const thumbnail = await load(candidate);
      if (!thumbnail || !thumbnail.hasColor || !hasLandscapeShape(thumbnail)) return candidate;
      thumbnails.set(candidate.id, thumbnail.jpeg);
      return {
        ...candidate,
        palette: thumbnail.palette,
        blurHash: thumbnail.blurHash,
        width: candidate.width ?? thumbnail.width,
        height: candidate.height ?? thumbnail.height,
      };
    } catch {
      // No decoded thumbnail means no visual decision is possible.
      console.warn("Toiles could not prepare a curator thumbnail", candidate.id);
      return candidate;
    }
  }));
  return { shortlist, thumbnails };
}

export function gatewayAvailable() {
  // Vercel supplies deployment identity in the request context. Let the
  // Gateway SDK authenticate it on the actual model request.
  return Boolean(process.env.VERCEL || process.env.AI_GATEWAY_API_KEY?.trim());
}

export function requireCuratorGateway() {
  if (!gatewayAvailable()) throw new Error("Curator AI Gateway credentials are unavailable");
}

// The default ranker sends one bounded batch of low-res thumbnails through the
// project's existing Vercel AI Gateway identity. It never upgrades the plan and
// never holds a key of its own.
async function gatewayRanker({ shortlist, thumbnails, count, model, rubric = TASTE_RUBRIC }: VisualRankerInput) {
  const content: Array<TextPart | FilePart> = [
    { type: "text", text: `Choose up to ${count} of the following paintings for this collection. Return only ids that appear below, best first, and fewer if fewer qualify.` },
  ];
  for (const candidate of shortlist) {
    const label = [candidate.title, candidate.artist, candidate.date].filter(Boolean).join(" — ");
    content.push({ type: "text", text: `${candidate.id}: ${label}` });
    const image = thumbnails.get(candidate.id);
    if (image) content.push({ type: "file", data: image, mediaType: "image/jpeg" });
  }
  const result = await generateText({
    model: curatorModel(model),
    // Fail closed on depleted allowance, pacing or provider errors instead of
    // letting standard Gateway credentials consume paid credit on another route.
    providerOptions: { gateway: { only: ["token-pass"] } },
    reasoning: "low",
    system: rubric,
    messages: [{ role: "user", content }],
    output: Output.object({ schema: response }),
    maxRetries: 0,
    // The models count reasoning toward the output budget as well as the picks.
    maxOutputTokens: 1024,
    timeout: 30_000,
  });
  return {
    ids: result.output.picks,
    usage: {
      model, calls: 1, images: thumbnails.size,
      inputTokens: result.usage.inputTokens ?? 0,
      outputTokens: result.usage.outputTokens ?? 0,
    },
  };
}

// Trust the model's order, but only for works the adapter already accepted and
// the gate accepted. The model's answer is final: a short list stays short.
function resolvePicks(gated: Candidate[], ids: string[], count: number): Candidate[] {
  const valid = response.safeParse({ picks: ids });
  const eligible = new Map(gated.map((item) => [item.id, item]));
  if (!valid.success || ids.length > count || new Set(ids).size !== ids.length
    || ids.some((id) => !eligible.has(id))) {
    throw new Error("Curator returned an invalid painting selection");
  }
  return ids.map((id) => eligible.get(id)!);
}

export async function curate(
  candidates: Candidate[],
  count: number,
  options: CurateOptions = {},
): Promise<CurationResult> {
  if (!options.rank) requireCuratorGateway();
  const model = curatorModel(options.model ?? process.env.TOILES_CURATOR_MODEL ?? DEFAULT_CURATOR_MODEL);
  if (count < 1) return { selected: [], usage: emptyUsage(model) };
  const load = options.loadThumbnail ?? loadThumbnailFromSource;
  const { shortlist, thumbnails } = await prepareShortlist(candidates, load);
  const modelPool = shortlist.filter((candidate) => eligibleForModel(candidate) && thumbnails.has(candidate.id));

  if (!modelPool.length) return { selected: [], usage: emptyUsage(model) };
  const ranked = await (options.rank ?? gatewayRanker)({ shortlist: modelPool, thumbnails, count, model });
  return { selected: resolvePicks(modelPool, ranked.ids, count), usage: ranked.usage };
}

// A small, fixed comparison between two Token Pass vision models. It only
// runs through the gateway when the operator asks for it; the repository does
// not claim a winner on its behalf.
export async function compareCurators(
  candidates: Candidate[],
  count: number,
  options: { loadThumbnail?: ThumbnailLoader; rank?: VisualRanker; rubric?: string } = {},
): Promise<Array<{ model: string; ids: string[]; usage: CurationUsage }>> {
  if (!options.rank) requireCuratorGateway();
  const load = options.loadThumbnail ?? loadThumbnailFromSource;
  const { shortlist, thumbnails } = await prepareShortlist(candidates, load);
  const modelPool = shortlist.filter((candidate) => eligibleForModel(candidate) && thumbnails.has(candidate.id));
  const models = [DEFAULT_CURATOR_MODEL, ALTERNATE_CURATOR_MODEL];
  if (!modelPool.length) return models.map((model) => ({ model, ids: [], usage: emptyUsage(model) }));
  const results = [];
  for (const model of models) {
    const ranked = await (options.rank ?? gatewayRanker)({ shortlist: modelPool, thumbnails, count, model, rubric: options.rubric });
    results.push({ model, ids: ranked.ids, usage: ranked.usage });
  }
  return results;
}
