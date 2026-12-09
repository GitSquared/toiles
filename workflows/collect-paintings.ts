import { get, put } from "@vercel/blob";
import { blobEnabled, imagePath, readCatalogForWrite, writeCatalog } from "../lib/catalog";
import { curate } from "../lib/curate";
import { collectCandidates, downloadPainting } from "../lib/museum";
import { MAX_PAINTINGS, type Candidate, type Metadata } from "../lib/paintings";

export async function collectPaintings(day: string) {
  "use workflow";
  const plan = await prepareBatch(day);
  if (!plan) return { day, added: 0 };
  const assets = await Promise.all(plan.candidates.map((candidate) => storePainting(candidate)));
  return await publishBatch(plan.day, assets.flatMap((asset) => asset ? [asset] : []));
}

async function prepareBatch(day: string) {
  "use step";
  if (!blobEnabled()) throw new Error("Toiles Blob storage is not configured");
  const existing = await readCatalogForWrite();
  if (existing.catalog.pending) return existing.catalog.pending;
  if (existing.catalog.lastCollectedDay && existing.catalog.lastCollectedDay >= day) return null;
  const ids = new Set(existing.catalog.paintings.map((item) => item.id));
  const remaining = Math.min(3, MAX_PAINTINGS - ids.size);
  if (!remaining) return null;

  const source = (await collectCandidates(day)).filter((candidate) => !ids.has(candidate.id));
  const candidates = await curate(source, remaining);
  const pending = { day, candidates };
  if (await writeCatalog({ ...existing.catalog, pending }, existing.etag)) return pending;

  // A concurrent run reserved this day while the museum or model was answering.
  // Never upload a different selection if our own reservation didn't win.
  const after = await readCatalogForWrite();
  return after.catalog.pending;
}

async function storePainting(candidate: Candidate): Promise<Metadata | null> {
  "use step";
  const { upstreamImage, ...metadata } = candidate;
  let bytes: Awaited<ReturnType<typeof downloadPainting>>;
  try {
    bytes = await downloadPainting(upstreamImage);
  } catch {
    // An unavailable museum asset is omitted; it never replaces the live catalog.
    console.warn("Toiles skipped an unavailable museum image", candidate.id);
    return null;
  }
  const path = imagePath(candidate.id);
  try {
    await put(path, new Blob([bytes], { type: "image/jpeg" }), {
      access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: "image/jpeg",
    });
  } catch (error) {
    const existing = await get(path, { access: "private", useCache: false });
    if (!existing || existing.statusCode !== 200 || existing.blob.contentType !== "image/jpeg") {
      await existing?.stream?.cancel();
      throw error;
    }
    await existing.stream.cancel();
  }
  return metadata;
}

async function publishBatch(day: string, assets: Metadata[]) {
  "use step";
  for (let attempt = 0; attempt < 3; attempt++) {
    const { catalog, etag } = await readCatalogForWrite();
    if (catalog.pending?.day !== day) return { day, added: 0 };
    const plan = new Set(catalog.pending.candidates.map((item) => item.id));
    const existing = new Set(catalog.paintings.map((item) => item.id));
    const additions = assets
      .filter((item) => plan.has(item.id) && !existing.has(item.id))
      .slice(0, MAX_PAINTINGS - catalog.paintings.length);
    if (await writeCatalog({
      ...catalog,
      paintings: [...additions, ...catalog.paintings],
      lastCollectedDay: day,
      pending: null,
    }, etag)) return { day, added: additions.length };
  }
  throw new Error("Toiles catalog was modified during publication");
}
