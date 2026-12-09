import { get, put } from "@vercel/blob";
import { getWorkflowMetadata } from "workflow";
import { getRun } from "workflow/api";
import { blobEnabled, imagePath, readCatalogForWrite, writeCatalog, type Catalog } from "../lib/catalog";
import { curate, type CurationUsage } from "../lib/curate";
import { prepareThumbnail } from "../lib/palette";
import { MAX_BATCH, MAX_PAINTINGS, type Candidate, type Metadata } from "../lib/paintings";
import { batchDecision, confirmedFailed } from "../lib/schedule";
import { collectCandidates, downloadPainting, fetchCandidate } from "../lib/sources";

export interface CollectOptions {
  /** A bounded list of source-qualified ids for an explicit one-off batch. */
  seed?: string[];
  /** Replace this week's reservation only if its run is confirmed failed. */
  retry?: boolean;
}

// A scheduled run collects once for a UTC week; a one-off run may seed specific
// works. Both go through the same rights-checked adapters, the same shared cap,
// and the same atomic publication, so a seed batch can never bypass a rule.
export async function collectPaintings(day: string, options: CollectOptions = {}) {
  "use workflow";
  const plan = await prepareBatch(day, options);
  if (!plan) return { day, added: 0 };
  const assets = await Promise.all(plan.candidates.map((candidate) => storePainting(candidate)));
  const usage = plan.usage ?? { model: null, calls: 0, images: 0, inputTokens: 0, outputTokens: 0 };
  return await publishBatch(plan.day, assets.flatMap((asset) => asset ? [asset] : []), usage);
}

// A reservation is only replaced once its run is known to have failed. A run
// that is still going, has finished, or cannot be read leaves the reservation
// alone.
async function reservationFailed(pending: NonNullable<Catalog["pending"]>) {
  if (!pending.runId) return false;
  try {
    return confirmedFailed(await getRun(pending.runId).status);
  } catch {
    return false;
  }
}

async function prepareBatch(day: string, options: CollectOptions) {
  "use step";
  if (!blobEnabled()) throw new Error("Toiles Blob storage is not configured");
  const existing = await readCatalogForWrite();
  const oneOff = Boolean(options.seed?.length);
  const decision = batchDecision(existing.catalog, day, { retry: options.retry, oneOff });
  if (decision.action === "reuse") return decision.pending;
  if (decision.action === "skip") return null;
  // A retry or a one-off may only replace a reservation whose run failed;
  // never a published, still-running or unreadable one.
  if (decision.action === "inspect" && !await reservationFailed(decision.pending)) {
    console.warn("Toiles left an unfinished batch in place", decision.pending.day);
    return null;
  }

  const ids = new Set(existing.catalog.paintings.map((item) => item.id));
  const pool = oneOff
    ? (await Promise.all(options.seed!.slice(0, MAX_BATCH).map((id) => fetchCandidate(id))))
      .flatMap((candidate) => candidate ? [candidate] : [])
    : await collectCandidates(day);
  const source = pool.filter((candidate) => !ids.has(candidate.id));

  // A short or empty batch is a valid outcome: the curator may find nothing
  // that genuinely qualifies, and the week is still marked as collected.
  const { selected, usage } = await curate(source, decision.remaining);
  const runId = getWorkflowMetadata().workflowRunId;
  const pending = oneOff
    ? { day, candidates: selected, usage, runId }
    : { day, candidates: selected, usage, week: decision.week, runId };
  if (await writeCatalog({ ...existing.catalog, pending }, existing.etag)) return pending;

  // A concurrent run reserved this week while a source or the model was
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
    // A one-off batch carries no week, so it leaves the week mark as it was.
    const week = catalog.pending.week ?? catalog.lastCollectedWeek ?? null;
    if (await writeCatalog({
      ...catalog,
      paintings: [...additions, ...catalog.paintings],
      lastCollectedDay: day,
      lastCollectedWeek: week,
      pending: null,
      lastRun: { day, added: additions.length, ...usage },
    }, etag)) return { day, added: additions.length };
  }
  throw new Error("Toiles catalog was modified during publication");
}
