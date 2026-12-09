import { z } from "zod";

export const MAX_PAINTINGS = 60;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const PAINTING_ID = /^cma-[1-9][0-9]{0,9}$/;

const sourceUrl = z.url().refine((value) => {
  try {
    const url = new URL(value);
    return url.origin === "https://clevelandart.org" && /^\/art\/[\w.-]+$/.test(url.pathname)
      && !url.search && !url.hash && !url.username && !url.password;
  } catch {
    return false;
  }
});

export function museumImageUrl(value: string) {
  try {
    const url = new URL(value);
    return url.origin === "https://openaccess-cdn.clevelandart.org"
      && /^\/[\w.-]+\/[\w.-]+_web\.jpg$/.test(url.pathname)
      && !url.search && !url.hash && !url.username && !url.password;
  } catch {
    return false;
  }
}

export const metadataSchema = z.object({
  id: z.string().regex(PAINTING_ID),
  title: z.string().min(1).max(300),
  artist: z.string().max(500).nullable(),
  date: z.string().max(120).nullable(),
  sourceName: z.literal("The Cleveland Museum of Art"),
  sourceUrl,
  creditLine: z.string().max(700).nullable(),
  license: z.literal("CC0"),
  width: z.number().int().positive().max(20_000).nullable(),
  height: z.number().int().positive().max(20_000).nullable(),
  palette: z.enum(["light", "dark"]).nullable().optional(),
});

export type Metadata = z.infer<typeof metadataSchema>;
export type Painting = Metadata & { imageUrl: string; thumbnailUrl?: string | null };
export type Candidate = Metadata & { upstreamImage: string };
