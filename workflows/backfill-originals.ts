import { get } from "@vercel/blob";
import { inspectArtwork, makeStorableOriginal, superiorScan } from "../lib/artwork-original";
import { storeOriginal } from "../lib/artwork-original-store";
import { imagePath, readCatalogForWrite, readStoredCatalog, writeCatalog } from "../lib/catalog";
import { isEditoriallyExcluded } from "../lib/editorial";
import { MAX_ORIGINAL_BYTES } from "../lib/paintings";
import { downloadOriginal, fetchCandidate } from "../lib/sources";
import { readLimited } from "../lib/sources/source";

export async function backfillOriginals(ids: string[], apply: boolean) {
  "use workflow";
  const results = [];
  for (const id of ids) results.push(await checkOriginal(id, apply));
  return { apply, results };
}

async function checkOriginal(id: string, apply: boolean) {
  "use step";
  if (isEditoriallyExcluded(id)) return { id, outcome: "excluded" };
  const { catalog } = await readStoredCatalog();
  const original = catalog.paintings.find((item) => item.id === id);
  if (!original) return { id, outcome: "not-published" };
  let candidate, bytes, next, current;
  try {
    candidate = await fetchCandidate(id);
    if (!candidate || candidate.id !== id || candidate.license !== original.license
      || candidate.sourceUrl !== original.sourceUrl) return { id, outcome: "source-not-verified" };
    if (!candidate.originalImage) return { id, outcome: "no-verified-original" };
    ({ bytes, info: next } = await makeStorableOriginal(await downloadOriginal(candidate)));
    if (original.imageRevision === next.imageRevision) return { id, outcome: "already-current" };
    const blob = await get(imagePath(id, original.imageRevision), { access: "private", useCache: false });
    if (!blob || blob.statusCode !== 200 || blob.blob.contentType !== "image/jpeg" || blob.blob.size > MAX_ORIGINAL_BYTES) {
      await blob?.stream?.cancel();
      return { id, outcome: "existing-image-unavailable" };
    }
    current = await inspectArtwork(await readLimited(new Response(blob.stream), MAX_ORIGINAL_BYTES));
  } catch {
    return { id, outcome: "scan-unavailable-or-over-limit" };
  }
  const metrics = {
    from: { width: current.width, height: current.height, bytes: current.imageBytes },
    to: { width: next.width, height: next.height, bytes: next.imageBytes },
  };
  if (!superiorScan(current, next)) return { id, outcome: "not-a-like-for-like-upgrade", ...metrics };
  if (!apply) return { id, outcome: "would-upgrade", ...metrics };

  await storeOriginal(id, bytes, next);
  for (let attempt = 0; attempt < 3; attempt++) {
    const { catalog: latest, etag } = await readCatalogForWrite();
    const item = latest.paintings.find((entry) => entry.id === id);
    if (!item || isEditoriallyExcluded(id) || item.license !== original.license || item.sourceUrl !== original.sourceUrl
      || item.imageRevision !== original.imageRevision) return { id, outcome: "changed-concurrently" };
    const paintings = latest.paintings.map((entry) => entry.id === id
      ? { ...entry, ...next, palette: entry.palette ?? next.palette }
      : entry);
    if (await writeCatalog({ ...latest, paintings }, etag)) return { id, outcome: "upgraded", ...metrics };
  }
  throw new Error("Toiles catalog was modified during original scan upgrade");
}
