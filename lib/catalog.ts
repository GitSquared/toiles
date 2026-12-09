import { BlobNotFoundError, BlobPreconditionFailedError, get, head, put } from "@vercel/blob";
import { z } from "zod";
import { fixturePaintings } from "../data/paintings";
import {
  MAX_PAINTINGS, metadataSchema, museumImageUrl, type Painting,
} from "./paintings";

const CATALOG = "catalog/v1.json";
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const candidateSchema = metadataSchema.extend({
  upstreamImage: z.url().refine(museumImageUrl),
});
const catalogSchema = z.object({
  version: z.literal(1),
  paintings: z.array(metadataSchema).max(MAX_PAINTINGS),
  lastCollectedDay: dateSchema.nullable(),
  pending: z.object({ day: dateSchema, candidates: z.array(candidateSchema).max(3) }).nullable(),
});
export type Catalog = z.infer<typeof catalogSchema>;

const emptyCatalog: Catalog = { version: 1, paintings: [], lastCollectedDay: null, pending: null };
export function blobEnabled() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}
export function imagePath(id: string) {
  return `paintings/${id}.jpg`;
}

async function readCatalogBody(urlOrPathname: string): Promise<Catalog | null> {
  const blob = await get(urlOrPathname, { access: "private", useCache: false });
  if (!blob) return null;
  if (blob.statusCode !== 200 || blob.blob.size > 200_000) {
    await blob.stream?.cancel();
    throw new Error("Unusable Toiles catalog");
  }
  return catalogSchema.parse(await new Response(blob.stream).json());
}

export async function readStoredCatalog(): Promise<{ catalog: Catalog }> {
  return { catalog: (await readCatalogBody(CATALOG)) ?? emptyCatalog };
}

async function headCatalog() {
  try {
    const metadata = await head(CATALOG);
    if (!metadata.etag) throw new Error("Toiles catalog has no storage version");
    return metadata;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}

export async function readCatalogForWrite(): Promise<{ catalog: Catalog; etag: string | null }> {
  // Blob's delivery response has an HTTP cache validator. Conditional put needs
  // the storage version from the control plane. Read directly from origin, and
  // bracket that read so we never pair an old body with a newer version.
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = await headCatalog();
    if (!before) return { catalog: emptyCatalog, etag: null };
    const catalog = await readCatalogBody(before.url);
    const after = await headCatalog();
    if (catalog && after?.etag === before.etag) {
      return { catalog, etag: before.etag };
    }
  }
  throw new Error("Toiles catalog changed during the origin read");
}

export async function writeCatalog(catalog: Catalog, etag: string | null) {
  const checked = catalogSchema.parse(catalog);
  try {
    await put(CATALOG, JSON.stringify(checked), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: etag !== null,
      ...(etag ? { ifMatch: etag } : {}),
      contentType: "application/json",
      cacheControlMaxAge: 60,
    });
    return true;
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) return false;
    // The SDK exposes an ETag mismatch, but an initial create race may instead
    // be a general Blob error. Only treat it as a conflict if a winner exists.
    if (etag === null && await headCatalog()) return false;
    throw error;
  }
}

export async function readCatalog(): Promise<Painting[]> {
  if (!blobEnabled()) return fixturePaintings;
  try {
    const { catalog } = await readStoredCatalog();
    return catalog.paintings.length
      ? catalog.paintings.map((item) => ({ ...item, imageUrl: `/api/art/${item.id}` }))
      : fixturePaintings;
  } catch {
    // A cold or unavailable store must not make the gallery itself unavailable.
    console.warn("Toiles catalog unavailable; showing the public museum sample");
    return fixturePaintings;
  }
}

// A missing or unreadable store is a gallery-level state, not a page error: the
// gallery stays browsable and only a direct painting URL is treated as unknown.
export async function readCatalogState(): Promise<{ paintings: Painting[]; unavailable: boolean }> {
  try {
    return { paintings: await readCatalog(), unavailable: false };
  } catch (error) {
    console.error("Could not read the Toiles catalog", error instanceof Error ? error.name : "UnknownError");
    return { paintings: [], unavailable: true };
  }
}
