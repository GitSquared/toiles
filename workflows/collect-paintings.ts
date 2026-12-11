import { get, put } from "@vercel/blob";
import { FatalError, getWorkflowMetadata } from "workflow";
import { getRun } from "workflow/api";
import { blobEnabled, imagePath, readCatalogForWrite, releaseUnfilledReservation, writeCatalog, type Catalog } from "../lib/catalog";
import { curate, gatewayAvailable, type CurationResult, type CurationUsage } from "../lib/curate";
import { isEditoriallyExcluded } from "../lib/editorial";
import { blurHashFromJpeg, prepareThumbnail } from "../lib/palette";
import { resolveReviewedSeed, type ApprovedImages } from "../lib/reviewed-seed";
import { inspectArtwork, makeStorableOriginal, superiorScan } from "../lib/artwork-original";
import { storeOriginal } from "../lib/artwork-original-store";
import { MAX_IMAGE_BYTES, type Candidate, type Metadata } from "../lib/paintings";
import { curateWeekly } from "../lib/proposals";
import { batchDecision, batchRemaining, confirmedFailed, publicationFor } from "../lib/schedule";
import { collectCandidates, downloadOriginal, downloadPainting } from "../lib/sources";
import { readLimited } from "../lib/sources/source";

export interface CollectOptions {
  /** The authenticated Sunday cron: strict visual curation without an operator seed. */
  automatic?: boolean;
  /** A bounded list of source-qualified ids for an explicit one-off batch. */
  seed?: string[];
  /** Exact source image URLs the reviewer approved for each seed ID. */
  approvedImages?: ApprovedImages;
  /** Replace this week's reservation only if its run is confirmed failed. */
  retry?: boolean;
  /** One qualifying batch per UTC day until 100 visible works. */
  catchUp?: boolean;
  /** One exact-image-reviewed publication per UTC week after launch. */
  cruise?: boolean;
}

// A scheduled run collects once for a UTC week; a one-off run may seed specific
// works. Both go through the same rights-checked adapters, the same shared cap,
// and the same atomic publication, so a seed batch can never bypass a rule.
export async function collectPaintings(day: string, options: CollectOptions = {}) {
  "use workflow";
  const plan = await prepareBatch(day, options);
  if (!plan?.runId) return { day, added: 0 };
  const review = options.approvedImages;
  const assets = await Promise.all(plan.candidates
    .filter(({ id, upstreamImage }) => !isEditoriallyExcluded(id)
      && (review === undefined || review[id] === upstreamImage))
    .map((candidate) => storePainting(candidate)));
  const usage = plan.usage ?? { model: null, calls: 0, images: 0, inputTokens: 0, outputTokens: 0 };
  return await publishBatch(plan.day, plan.runId, assets.flatMap((asset) => asset ? [asset] : []), usage);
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
  if (!gatewayAvailable()) throw new FatalError("Curator AI Gateway credentials are unavailable");
  const runId = getWorkflowMetadata().workflowRunId;
  const seeded = Boolean(options.seed?.length);
  const cruise = options.cruise === true;
  const oneOff = seeded && !cruise;
  const catchUp = options.catchUp === true;
  if (options.automatic && (seeded || cruise || catchUp)) {
    throw new FatalError("Scheduled publishing cannot be combined with manual options");
  }
  if (cruise && (!seeded || !options.approvedImages || options.seed!.some((id) => !options.approvedImages![id]))) {
    throw new FatalError("Weekly publication requires exact reviewed image URLs");
  }
  if (options.approvedImages !== undefined && !seeded) throw new Error("Image pins require an explicit seed");
  if (seeded && catchUp) throw new Error("Cannot combine explicit seeds and catch-up");

  const { catalog, etag } = await readCatalogForWrite();
  const decision = batchDecision(catalog, day, runId, { automatic: options.automatic, retry: options.retry, oneOff, catchUp, cruise });
  if (decision.action === "bail" || decision.action === "skip") return null;
  // A retry may only replace a reservation whose run failed; a still-running or
  // unreadable one is left for the owner.
  if (decision.action === "inspect" && !await reservationFailed(decision.pending)) return null;
  // Our own finished reservation is reused without repeating discovery.
  if (decision.action === "resume" && decision.pending.filled) return decision.pending;

  const week = decision.action === "resume" ? decision.pending.week : decision.week;
  const remaining = decision.action === "resume"
    ? batchRemaining(catalog, decision.pending.catchUp)
    : decision.remaining;

  // Reserve before paying for discovery or the model. The reservation is the
  // catalog's own pending slot, owned by this run, so it adds no new storage.
  if (decision.action !== "resume") {
    const reservation = { day, runId, candidates: [], filled: false, ...(catchUp ? { catchUp: true as const } : oneOff ? {} : { week }) };
    if (!await writeCatalog({ ...catalog, pending: reservation }, etag)) return null;
  }

  const ids = new Set(catalog.paintings.map((item) => item.id));
  const pool = seeded
    ? await resolveReviewedSeed(options.seed!, options.approvedImages)
    : await collectCandidates(day);
  const source = pool.filter((candidate) => !ids.has(candidate.id) && !isEditoriallyExcluded(candidate.id));

  // A short or empty batch is a valid outcome: the curator may find nothing
  // that genuinely qualifies.
  let curation: CurationResult;
  try {
    curation = await (options.automatic ? curateWeekly : curate)(source, remaining);
  } catch {
    try {
      await releaseUnfilledReservation(day, runId);
    } catch {
      // If Blob is down as well, the confirmed failed-run retry still works.
      console.warn("Toiles could not release its failed curator reservation");
    }
    throw new FatalError("Curator ranking failed; no paintings were published");
  }
  const { selected, usage } = curation;

  // Fill the reservation only while this run still owns it. If another run
  // replaced it while the source or the model was answering, hand it back.
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readCatalogForWrite();
    const pending = current.catalog.pending;
    if (!pending || pending.runId !== runId || pending.day !== day) return null;
    const filled = { ...pending, candidates: selected, usage, filled: true };
    if (await writeCatalog({ ...current.catalog, pending: filled }, current.etag)) return filled;
  }
  // Contention, not a lost reservation: fail so the run is marked failed and a
  // retry may replace it, rather than stranding an unfilled reservation.
  throw new Error("Toiles could not fill its reservation");
}

async function storePainting(candidate: Candidate): Promise<Metadata | null> {
  "use step";
  const { upstreamImage, originalImage, ...metadata } = candidate;
  let bytes: Awaited<ReturnType<typeof downloadPainting>>;
  try {
    bytes = await downloadPainting(upstreamImage);
  } catch {
    // An unavailable image is omitted; it never replaces the live catalog.
    console.warn("Toiles skipped an unavailable museum image", candidate.id);
    return null;
  }
  if (originalImage) {
    try {
      const { bytes: original, info: full } = await makeStorableOriginal(await downloadOriginal(candidate));
      const preview = await inspectArtwork(bytes);
      if (superiorScan(preview, full)) {
        await storeOriginal(candidate.id, original, full);
        return { ...metadata, ...full, palette: metadata.palette ?? full.palette };
      }
    } catch (error) {
      console.warn("Toiles kept the museum web scan instead of the original", candidate.id,
        error instanceof Error ? error.name : "UnknownError");
    }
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
    // A prior attempt may have stored different bytes at the immutable path.
    const { blurHash: _upstreamHash, ...rest } = metadata;
    const stored = await readLimited(new Response(existing.stream), MAX_IMAGE_BYTES).catch(() => null);
    const blurHash = stored && blurHashFromJpeg(stored);
    return blurHash ? { ...rest, blurHash } : rest;
  }
  // The thumbnail pass usually labelled the work. If it did not, label from the
  // stored asset rather than leaving the collection without a light/dark side.
  if (metadata.blurHash && metadata.palette && metadata.width != null && metadata.height != null) return metadata;
  const tone = prepareThumbnail(bytes);
  if (!tone) return metadata;
  return {
    ...metadata,
    palette: metadata.palette ?? tone.palette,
    blurHash: metadata.blurHash ?? tone.blurHash,
    width: metadata.width ?? tone.width,
    height: metadata.height ?? tone.height,
  };
}

async function publishBatch(day: string, runId: string, assets: Metadata[], usage: CurationUsage) {
  "use step";
  for (let attempt = 0; attempt < 3; attempt++) {
    const { catalog, etag } = await readCatalogForWrite();
    const publication = publicationFor(catalog, { day, runId, assets, usage });
    // Not our reservation any more: publish nothing rather than a stale batch.
    if (!publication) return { day, added: 0 };
    if (await writeCatalog(publication.catalog, etag)) return { day, added: publication.added };
  }
  throw new Error("Toiles catalog was modified during publication");
}
