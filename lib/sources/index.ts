import { MAX_IMAGE_BYTES, type Candidate } from "../paintings";
import { cleveland } from "./cleveland";
import { met } from "./met";
import { nga } from "./nga";
import { rijks } from "./rijks";
import { staedel } from "./staedel";
import { wellcome } from "./wellcome";
import { smk } from "./smk";
import { ycba } from "./ycba";
import { saam } from "./saam";
import { petitPalais } from "./petit-palais";
import { nationalmuseum } from "./nationalmuseum";
import { getty } from "./getty";
import { fng } from "./fng";
import { tepapa } from "./tepapa";
import { COMMONS_AGENT, SOURCES, fetchSourceJson, readLimited, sourceForId, sourceImageAllowed, type SourceAdapter, type SourceId } from "./source";

export { SOURCES, sourceForId, sourceImageAllowed, type SourceAdapter, type SourceId } from "./source";

export const ADAPTERS: readonly SourceAdapter[] = [cleveland, met, nga, rijks, staedel, wellcome, nationalmuseum, petitPalais, saam, smk, ycba, tepapa, fng, getty];

export function adapterForId(id: string): SourceAdapter | null {
  const rules = sourceForId(id);
  return rules ? ADAPTERS.find((adapter) => adapter.id === rules.id) ?? null : null;
}

// Every configured source contributes one bounded page. A source that is down
// is skipped so the day's batch still publishes from the others; if every
// source is down the run fails, so the week is not marked as collected.
export async function collectCandidates(day: string): Promise<Candidate[]> {
  const settled = await Promise.allSettled(ADAPTERS.map((adapter) => adapter.collect(day)));
  const byId = new Map<string, Candidate>();
  let available = 0;
  let firstFailure: unknown;
  settled.forEach((result, index) => {
    if (result.status === "rejected") {
      firstFailure ??= result.reason;
      console.warn("Toiles source unavailable for the week's batch", ADAPTERS[index].id);
      return;
    }
    available++;
    for (const candidate of result.value) if (!byId.has(candidate.id)) byId.set(candidate.id, candidate);
  });
  if (!available) {
    throw firstFailure instanceof Error ? firstFailure : new Error("No artwork source was available");
  }
  return [...byId.values()];
}

export async function fetchCandidate(id: string): Promise<Candidate | null> {
  const adapter = adapterForId(id);
  if (!adapter) return null;
  return adapter.fetchById(id.slice(adapter.id.length + 1));
}

export async function downloadPainting(url: string) {
  if (!sourceImageAllowed(url)) throw new Error("Unapproved museum image origin");
  return downloadMuseumJpeg(url, MAX_IMAGE_BYTES);
}

export async function downloadOriginal(candidate: Candidate) {
  const url = candidate.originalImage;
  if (!url || !sourceForId(candidate.id)?.originalUrl?.(url)) throw new Error("No approved original for this work");
  const target = candidate.id.startsWith("tepapa-") ? await tePapaLargestJpeg(url) : url;
  const stockholm = candidate.id.startsWith("nms-");
  try {
    return await downloadMuseumJpeg(target, 32 * 1024 * 1024, stockholm);
  } catch (error) {
    if (!stockholm || !SOURCES.nms.imageUrl(candidate.upstreamImage)) throw error;
    // The pinned, rights-checked TIFF can be too large to load. Keep the same
    // asset but request Commons' supported larger first-page JPEG rendition.
    return downloadMuseumJpeg(candidate.upstreamImage.replace("/lossy-page1-1280px-", "/lossy-page1-1920px-"),
      32 * 1024 * 1024);
  }
}

async function tePapaLargestJpeg(infoUrl: string) {
  const info = await fetchSourceJson(new URL(infoUrl)) as {
    "@id"?: unknown; width?: unknown; height?: unknown; profile?: Array<Record<string, unknown> | string>;
  } | null;
  const service = infoUrl.slice(0, -"/info.json".length);
  const width = Number(info?.width);
  const height = Number(info?.height);
  const limits = Array.isArray(info?.profile) ? info.profile.find(
    (part): part is Record<string, unknown> => !!part && typeof part === "object" && Array.isArray(part.supports)
      && part.supports.includes("sizeByW"),
  ) : undefined;
  const maxArea = Number(limits?.maxArea);
  if (info?.["@id"] !== service || !Number.isSafeInteger(width) || !Number.isSafeInteger(height)
    || width < 1 || height < 1 || width > 50_000 || height > 50_000
    || !Number.isSafeInteger(maxArea) || maxArea < 1 || maxArea > 90_000_000) {
    throw new Error("Unverified Te Papa IIIF original");
  }
  // IIIF rounds the derived height. Leave a one-pixel margin below maxArea.
  const allowedWidth = Math.min(width, 8192, Math.floor(8192 * width / height), Math.floor(Math.sqrt(maxArea * width / height)) - 1);
  if (allowedWidth < 1) throw new Error("Invalid Te Papa IIIF dimensions");
  return `${service}/full/${allowedWidth},/0/default.jpg`;
}

async function downloadMuseumJpeg(url: string, limit: number, allowTiff = false) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12_000), redirect: "error",
    ...((SOURCES.nms.imageUrl(url) || SOURCES.nms.originalUrl?.(url) || url.includes("/lossy-page1-1920px-") || SOURCES.petitpalais.imageUrl(url) || SOURCES.smk.imageUrl(url) || SOURCES.smk.originalUrl?.(url) || SOURCES.petitpalais.originalUrl?.(url)) ? { headers: { "User-Agent": COMMONS_AGENT } } : {}),
  });
  const mime = response.headers.get("content-type")?.split(";", 1)[0].trim();
  const tiff = allowTiff && mime === "image/tiff";
  if (mime !== "image/jpeg" && !tiff) {
    throw new Error("Source asset was not a JPEG");
  }
  const bytes = await readLimited(response, limit);
  if (tiff && bytes.length >= 8 && ((bytes[0] === 73 && bytes[1] === 73 && bytes[2] === 42 && bytes[3] === 0)
    || (bytes[0] === 77 && bytes[1] === 77 && bytes[2] === 0 && bytes[3] === 42))) return bytes;
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Error("Invalid museum JPEG bytes");
  }
  return bytes;
}
