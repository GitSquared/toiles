import { z } from "zod";
import { isPaintingBlurHash } from "./painting-blurhash";
import { OPEN_LICENSES, sourceForId, type OpenLicense } from "./sources/source";

// The gallery grows towards this ceiling, never past it.
export const MAX_PAINTINGS = 900;
// How many works one collection run may add, shared across every source.
export const MAX_BATCH = 15;
// The Curator can review two disjoint shortlists before selecting a batch.
export const MAX_CURATOR_SHORTLISTS = 2;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_ORIGINAL_BYTES = 8 * 1024 * 1024;
export const IMAGE_REVISION = /^[a-f0-9]{64}$/;
// A work is identified by its source and the source's own id, so it keeps the
// same identity across collection runs. See lib/sources/source.ts.
export const PAINTING_ID = /^(?:(?:cma|met|nga|rijks|staedel|nms|petitpalais|saam|smk|ycba|tepapa|fng)-[1-9][0-9]{0,11}|getty-[0-9A-Z]{6}|wellcome-[a-z0-9]{8})$/;

const metadataFields = {
  id: z.string().regex(PAINTING_ID),
  title: z.string().min(1).max(300),
  artist: z.string().max(500).nullable(),
  date: z.string().max(120).nullable(),
  sourceName: z.string().min(1).max(120),
  sourceUrl: z.url().max(2048),
  creditLine: z.string().max(700).nullable(),
  license: z.enum(OPEN_LICENSES),
  width: z.number().int().positive().max(20_000).nullable(),
  height: z.number().int().positive().max(20_000).nullable(),
  // Museum evidence that the work is landscape-led, people-first or unknown.
  // Optional so catalogs written before it still parse; the deterministic
  // curator path only accepts an explicit "landscape".
  subject: z.enum(["landscape", "people", "unknown"]).optional(),
  // The light/dark label is derived from the image, never from the title. It is
  // optional so catalogs written before the label existed still parse.
  palette: z.enum(["light", "dark"]).nullable().optional(),
  blurHash: z.string().refine(isPaintingBlurHash).optional(),
  imageRevision: z.string().regex(IMAGE_REVISION).optional(),
  imageBytes: z.number().int().positive().max(MAX_ORIGINAL_BYTES).optional(),
};

// Rights and attribution come from the source, keyed off the id prefix. An id
// that names no adapter, a source name that disagrees with it, or a page that
// is not the shape that adapter documents is rejected.
function checkSource(value: { id: string; sourceName: string; sourceUrl: string; license: OpenLicense }, ctx: z.RefinementCtx) {
  const rules = sourceForId(value.id);
  if (!rules) {
    ctx.addIssue({ code: "custom", message: "Unknown artwork source", path: ["id"] });
    return;
  }
  if (rules.sourceName !== value.sourceName) {
    ctx.addIssue({ code: "custom", message: "Source name does not match the artwork id", path: ["sourceName"] });
  }
  if (!rules.licenses.includes(value.license)) {
    ctx.addIssue({ code: "custom", message: "License is not approved for this source", path: ["license"] });
  }
  if (!rules.sourcePage(value.sourceUrl)) {
    ctx.addIssue({ code: "custom", message: "Source link is not an approved page", path: ["sourceUrl"] });
  }
}

export const metadataSchema = z.object(metadataFields).superRefine(checkSource);

export const candidateSchema = z.object({
  ...metadataFields,
  upstreamImage: z.url().max(2048),
  originalImage: z.url().max(2048).optional(),
}).superRefine((value, ctx) => {
  checkSource(value, ctx);
  const rules = sourceForId(value.id);
  if (value.originalImage && !rules?.originalUrl?.(value.originalImage)) {
    ctx.addIssue({ code: "custom", message: "Original is not from the artwork's approved source", path: ["originalImage"] });
  }
  if (rules && !rules.imageUrl(value.upstreamImage)) {
    ctx.addIssue({ code: "custom", message: "Image is not from the artwork's approved source", path: ["upstreamImage"] });
  }
});

export type Metadata = z.infer<typeof metadataSchema>;
export function artworkUrl(id: string, revision?: string) {
  return `/api/art/${id}${revision ? `/${revision}` : ""}`;
}

export type Painting = Metadata & { imageUrl: string; thumbnailUrl?: string | null };
export type Candidate = Metadata & { upstreamImage: string; originalImage?: string };
