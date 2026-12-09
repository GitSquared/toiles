import { get, put } from "@vercel/blob";
import { blobEnabled, imagePath, readCatalogForWrite, writeCatalog } from "../lib/catalog";
import { curate, type CurationUsage } from "../lib/curate";
import { prepareThumbnail } from "../lib/palette";
import { MAX_DAILY_BATCH, MAX_PAINTINGS, type Candidate, type Metadata } from "../lib/paintings";
import { collectCandidates, downloadPainting, fetchCandidate } from "../lib/sources";

// A daily run adds a bounded batch; a one-off run may seed specific works. Both
// go through the same rights-checked adapters, the same caps, and the same
// atomic publication, so a seed batch can never bypass a rule.
export async function collectPaintings(day: string, seed?: string[]) {
  "use workflow";
  const plan = await prepareBatch(day, seed);
  if (!plan) return { day, added: 0 };
  const assets = await Promise.all(plan.candidates.map((candidate) => storePainting(candidate)));
  const usage = plan.usage ?? { model: null, calls: 0, images: 0, inputTokens: 0, outputTokens: 0 };
  return await publishBatch(plan.day, assets.flatMap((asset) => asset ? [asset] : []), usage);
}

async function prepareBatch(day: string, seed?: string[]) {
  "use step";
  if (!blobEnabled()) throw new Error("Toiles Blob storage is not configured");
  const existing = await readCatalogForWrite();
  if (existing.catalog.pending) return existing.catalog.pending;
  // A scheduled run is once a day; a bounded seed run is allowed on top of it.
  const oneOff = Boolean(seed?.length);
  if (!oneOff && existing.catalog.lastCollectedDay && existing.catalog.lastCollectedDay >= day) return null;
  const ids = new Set(existing.catalog.paintings.map((item) => item.id));
  const remaining = Math.min(MAX_DAILY_BATCH, MAX_PAINTINGS - ids.size);
  if (!remaining) return null;

  const pool = oneOff
    ? (await Promise.all(seed!.slice(0, MAX_DAILY_BATCH).map((id) => fetchCandidate(id))))
      .flatMap((candidate) => candidate ? [candidate] : [])
    : await collectCandidates(day);
  const source = pool.filter((candidate) => !ids.has(candidate.id));
  const { selected, usage } = await curate(source, remaining);
  if (!selected.length) return null;
  const pending = { day, candidates: selected, usage };
  if (await writeCatalog({ ...existing.catalog, pending }, existing.etag)) return pending;

  // A concurrent run reserved this day while a source or the model was
  // answering. Never upload a different selection if our reservation lost.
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
    // An unavailable image is omitted; it never replaces the live catalog.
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
  // The thumbnail pass usually labelled the work. If it did not, label from the
  // stored asset rather than leaving the collection without a light/dark side.
  if (metadata.palette && metadata.width != null && metadata.height != null) return metadata;
  const tone = prepareThumbnail(bytes);
  if (!tone) return metadata;
  return {
    ...metadata,
    palette: metadata.palette ?? tone.palette,
    width: metadata.width ?? tone.width,
    height: metadata.height ?? tone.height,
  };
}

async function publishBatch(day: string, assets: Metadata[], usage: CurationUsage) {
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
      lastRun: { day, added: additions.length, ...usage },
    }, etag)) return { day, added: additions.length };
  }
  throw new Error("Toiles catalog was modified during publication");
}
