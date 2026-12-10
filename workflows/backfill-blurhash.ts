import { get } from "@vercel/blob";
import { FatalError } from "workflow";
import { blobEnabled, imagePath, readCatalogForWrite, writeCatalog } from "../lib/catalog";
import { missingPaintingHashes, withPaintingHashes } from "../lib/blurhash-backfill";
import { MAX_IMAGE_BYTES } from "../lib/paintings";
import { blurHashFromJpeg } from "../lib/palette";
import { readLimited } from "../lib/sources/source";

const MAX_BACKFILL = 120;
const CHUNK = 8;

export async function backfillBlurHashes() {
  "use workflow";
  const { ids, remaining } = await findMissingHashes();
  let added = 0, unreadable = 0;
  for (let offset = 0; offset < ids.length; offset += CHUNK) {
    const result = await backfillChunk(ids.slice(offset, offset + CHUNK));
    added += result.added;
    unreadable += result.unreadable;
  }
  return { examined: ids.length, added, unreadable, remaining };
}

async function findMissingHashes() {
  "use step";
  if (!blobEnabled()) throw new FatalError("Toiles Blob storage is not configured");
  const { catalog } = await readCatalogForWrite();
  const ids = missingPaintingHashes(catalog.paintings).map(({ id }) => id);
  return { ids: ids.slice(0, MAX_BACKFILL), remaining: Math.max(0, ids.length - MAX_BACKFILL) };
}

async function backfillChunk(ids: string[]) {
  "use step";
  const { catalog } = await readCatalogForWrite();
  const missing = missingPaintingHashes(catalog.paintings, new Set(ids));
  const hashes = new Map<string, string>();
  for (const { id } of missing) {
    try {
      const blob = await get(imagePath(id), { access: "private", useCache: false });
      if (!blob || blob.statusCode !== 200 || blob.blob.size > MAX_IMAGE_BYTES
        || blob.blob.contentType !== "image/jpeg") {
        await blob?.stream?.cancel();
        continue;
      }
      const jpeg = await readLimited(new Response(blob.stream), MAX_IMAGE_BYTES);
      const hash = blurHashFromJpeg(jpeg);
      if (hash) hashes.set(id, hash);
    } catch {
      console.warn("Toiles could not read a stored image for BlurHash", id);
    }
  }

  const unreadable = missing.length - hashes.size;
  if (!hashes.size) return { added: 0, unreadable };
  // Images are immutable. Reuse computed hashes on contention, but always
  // merge into the latest catalog without replacing existing hashes or works.
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readCatalogForWrite();
    const { paintings, added } = withPaintingHashes(current.catalog.paintings, hashes);
    if (!added || await writeCatalog({ ...current.catalog, paintings }, current.etag)) {
      return { added, unreadable };
    }
  }
  throw new Error("Toiles catalog was modified during the BlurHash backfill");
}
