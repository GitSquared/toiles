import { BlobNotFoundError, BlobPreconditionFailedError, get, head, put } from "@vercel/blob";
import { z } from "zod";
import type { CuratorDrop } from "./home-editorial";
import { visiblePaintings } from "./editorial";
import previewSnapshot from "../data/preview-gallery-snapshot.json";
import { fixturePaintings } from "../data/paintings";
import {
  MAX_BATCH, MAX_CURATOR_SHORTLISTS, MAX_PAINTINGS, PAINTING_ID, artworkUrl, candidateSchema, metadataSchema, type Painting,
} from "./paintings";

const CATALOG = "catalog/v1.json";
export const MAX_CATALOG_BYTES = 4 * 1024 * 1024;
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// Aggregate curator usage for the last published batch, so a later task can
// audit how much model work a collection run needed without storing a key.
const usageSchema = z.object({
  model: z.string().max(120).nullable(),
  calls: z.number().int().min(0),
  images: z.number().int().min(0).max(MAX_CURATOR_SHORTLISTS * MAX_BATCH),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
});
const runSchema = usageSchema.extend({
  day: dateSchema,
  added: z.number().int().min(0).max(MAX_BATCH),
});
export type RunSummary = z.infer<typeof runSchema>;

export const catalogSchema = z.object({
  version: z.literal(1),
  paintings: z.array(metadataSchema).max(MAX_PAINTINGS),
  dailyPicks: z.array(z.object({ day: dateSchema, id: z.string().regex(PAINTING_ID) })).max(2).optional(),
  // The day is informational; `lastCollectedWeek` is the idempotency key for
  // scheduled runs. Both are optional so pre-weekly catalogs still parse.
  lastCollectedDay: dateSchema.nullable().optional(),
  lastCollectedWeek: dateSchema.nullable().optional(),
  catchUp: z.object({
    day: dateSchema,
    emptyStreak: z.number().int().min(0),
  }).optional(),
  pending: z.object({
    day: dateSchema,
    candidates: z.array(candidateSchema).max(MAX_BATCH),
    usage: usageSchema.optional(),
    // Present for a scheduled run; a one-off batch leaves the week mark alone.
    week: dateSchema.optional(),
    catchUp: z.literal(true).optional(),
    // The run that reserved this batch, so a retry can check whether it is
    // still in flight before replacing it.
    runId: z.string().max(200).optional(),
    // False while the reservation is claimed but discovery has not filled it.
    filled: z.boolean().optional(),
  }).nullable(),
  // Absent in catalogs written before the label backfill; still optional here.
  lastRun: runSchema.nullable().optional(),
});
export type Catalog = z.infer<typeof catalogSchema>;

const emptyCatalog: Catalog = {
  version: 1, paintings: [], lastCollectedDay: null, lastCollectedWeek: null, pending: null,
};
export function blobEnabled() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}
export function imagePath(id: string, revision?: string) {
  return revision ? `paintings/${id}/${revision}.jpg` : `paintings/${id}.jpg`;
}

// Add labels to works that do not have one, keeping every other field, the id
// and the order untouched. Already-labelled works are never rewritten.
export function withPaletteLabels<T extends { id: string; palette?: "light" | "dark" | null }>(
  paintings: T[], labels: Map<string, "light" | "dark">,
): T[] {
  return paintings.map((painting) => {
    const palette = painting.palette ? null : labels.get(painting.id);
    return palette ? { ...painting, palette } : painting;
  });
}

async function readCatalogBody(urlOrPathname: string, useCache = false, read = get): Promise<Catalog | null> {
  const blob = await read(urlOrPathname, { access: "private", useCache });
  if (!blob) return null;
  if (blob.statusCode !== 200 || blob.blob.size > MAX_CATALOG_BYTES) {
    await blob.stream?.cancel();
    throw new Error("Unusable Toiles catalog");
  }
  // Cached responses may be compressed or omit Content-Length. Bound the
  // decoded stream, not just the advertised size.
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = blob.stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_CATALOG_BYTES) {
        await reader.cancel();
        throw new Error("Unusable Toiles catalog");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return catalogSchema.parse(JSON.parse(Buffer.concat(chunks, size).toString("utf8")));
}

export async function readStoredCatalog(read = get): Promise<{ catalog: Catalog }> {
  return { catalog: (await readCatalogBody(CATALOG, false, read)) ?? emptyCatalog };
}

async function readCachedDisplayCatalog(read = get): Promise<Catalog> {
  return (await readCatalogBody(CATALOG, true, read)) ?? emptyCatalog;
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

export function encodeCatalog(catalog: Catalog): string {
  const serialized = JSON.stringify(catalogSchema.parse(catalog));
  if (Buffer.byteLength(serialized, "utf8") > MAX_CATALOG_BYTES) throw new Error("Toiles catalog is too large");
  return serialized;
}

export async function writeCatalog(catalog: Catalog, etag: string | null) {
  const body = encodeCatalog(catalog);
  try {
    await put(CATALOG, body, {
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

// A failed Curator run may release only its own unfilled reservation. If a
// concurrent operation moved the catalog, keep its changes and retry the CAS.
export async function releaseUnfilledReservation(
  day: string, runId: string,
  storage = { read: readCatalogForWrite, write: writeCatalog },
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { catalog, etag } = await storage.read();
    const pending = catalog.pending;
    if (pending?.day !== day || pending.runId !== runId || pending.filled) return;
    if (await storage.write({ ...catalog, pending: null }, etag)) return;
  }
  throw new Error("Toiles could not release its unfilled reservation");
}

function publicPainting(item: Catalog["paintings"][number]): Painting {
  return { ...item, imageUrl: artworkUrl(item.id, item.imageRevision) };
}

async function readGalleryCatalog(environment = process.env.VERCEL_ENV, read = get): Promise<{ paintings: Painting[]; drop?: CuratorDrop; dailyPicks?: Catalog["dailyPicks"] }> {
  if (environment === "preview") {
    // Public, dated snapshot only; preview never needs production Blob access.
    // Build-time snapshot is allowlisted from the public gallery. Do not bind it
    // to the source adapters on this branch: production can know newer museums.
    const snapshot = visiblePaintings((previewSnapshot as Painting[]).filter((painting) =>
      painting.imageUrl === `https://toiles.gaby.dev${artworkUrl(painting.id, painting.imageRevision)}`));
    if (snapshot.length > 0) return { paintings: snapshot };
  }
  if (!blobEnabled()) return { paintings: visiblePaintings(fixturePaintings) };
  try {
    // Discovery pages and the daily manifest can tolerate the catalog object's
    // 60-second Blob CDN TTL. Never use this path to authorize image delivery,
    // decide whether a work was withdrawn, or read before a catalog mutation.
    const catalog = await readCachedDisplayCatalog(read);
    const latest = catalog.lastRun && catalog.lastRun.added > 0
      ? visiblePaintings(catalog.paintings.slice(0, catalog.lastRun.added)).map(publicPainting)
      : [];
    return {
      paintings: catalog.paintings.length ? visiblePaintings(catalog.paintings).map(publicPainting) : visiblePaintings(fixturePaintings),
      dailyPicks: catalog.dailyPicks,
      drop: catalog.lastRun && latest.length > 0 ? { day: catalog.lastRun.day, paintings: latest } : undefined,
    };
  } catch {
    // A cold or unavailable store must not make the gallery itself unavailable.
    console.warn("Toiles catalog unavailable; showing the public museum sample");
    return { paintings: visiblePaintings(fixturePaintings) };
  }
}

export async function readCatalog(environment?: string, read = get): Promise<Painting[]> {
  return (await readGalleryCatalog(environment, read)).paintings;
}

// A missing or unreadable store is a gallery-level state, not a page error.
export async function readCatalogState(read = get): Promise<{ paintings: Painting[]; unavailable: boolean; drop?: CuratorDrop; dailyPicks?: Catalog["dailyPicks"] }> {
  try {
    return { ...await readGalleryCatalog(undefined, read), unavailable: false };
  } catch (error) {
    console.error("Could not read the Toiles catalog", error instanceof Error ? error.name : "UnknownError");
    return { paintings: [], unavailable: true };
  }
}
