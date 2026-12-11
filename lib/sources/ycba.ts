import { candidateSchema, type Candidate } from "../paintings";
import { boundedText, fetchSourceJson, paintingId, SOURCES, type SourceAdapter } from "./source";

// Bounded editorial index from the museum's own exhibitions and collection
// highlights. The official live canvases (not this list) decide image reuse.
// https://britishart.yale.edu/exhibitions-programs/john-constable-landscape-reimagined
// https://britishart.yale.edu/exhibitions-programs/paintings-collection-view-yale-university-art-gallery
// https://britishart.yale.edu/prints-and-drawings
// https://britishart.yale.edu/exhibitions-programs/study-room-open-house-j-m-w-turner
// https://britishart.yale.edu/exhibitions-programs/nobleness-and-grandeur-forging-historical-landscape-britain-1760-1850
// https://britishart.yale.edu/whose-view-limitations-labels
const HIGHLIGHTS = new Map([
  ["5001", "1829"], ["5485", "ca. 1815"], ["834", "1776"], ["667", "1821"],
  ["5010", "1814–1815"], ["5494", "ca. 1841"], ["5052", "1819–1820"], ["627", "1822"],
  ["5472", "ca. 1818–1820"], ["34", "1818"],
]);
const BATCH_SIZE = 5;
const RIGHTS = "https://creativecommons.org/publicdomain/zero/1.0/";
const IMAGE_RIGHTS = "No Copyright: You can copy, modify, distribute and perform the work, even for commercial purposes, all without asking permission. (CC0 1.0)";
const MANIFEST = "https://manifests.collections.yale.edu/ycba/obj/";
const SERVICE = /^https:\/\/images\.collections\.yale\.edu\/iiif\/2\/ycba:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

type Fields = Record<string, unknown>;
const fields = (value: unknown) => value && typeof value === "object" ? value as Fields : {};
const nodes = (value: unknown): Fields[] => Array.isArray(value) ? value.map(fields) : [];
const en = (value: unknown): string[] => Array.isArray(fields(value).en)
  ? (fields(value).en as unknown[]).filter((entry): entry is string => typeof entry === "string")
  : [];
const metadata = (value: Fields, key: string) => nodes(value.metadata).filter((item) => en(item.label).includes(key))
  .flatMap((item) => en(item.value));
const only = (actual: string[], expected: string) => actual.length === 1 && actual[0] === expected;

export function asYcbaCandidate(raw: unknown, id: string): Candidate | null {
  const date = HIGHLIGHTS.get(id);
  const manifest = fields(raw);
  if (!date || manifest.id !== MANIFEST + id || manifest.type !== "Manifest" || manifest.rights !== RIGHTS
    || !only(metadata(manifest, "Copyright Statement"), "Public Domain")
    || !only(metadata(manifest, "Institution"), "Yale Center for British Art")) return null;
  const sourceUrl = `https://collections.britishart.yale.edu/catalog/tms:${id}`;
  if (!nodes(manifest.homepage).some((entry) => entry.id === sourceUrl)) return null;
  const medium = metadata(manifest, "Medium");
  if (medium.length !== 1 || !/^(?:oil\b|watercolou?r\b)/i.test(medium[0]!)) return null;

  // Manifest-level CC0 can cover only metadata. Require the exact CC0 notice on
  // the canvas selected for download. Prefer the actual painting, not a frame.
  const fronts = nodes(manifest.items).filter((canvas) => canvas.type === "Canvas"
    && /^(?:recto, cropped to image|recto)$/.test(en(canvas.label)[0] ?? ""));
  fronts.sort((a, b) => Number(en(b.label)[0] === "recto, cropped to image") - Number(en(a.label)[0] === "recto, cropped to image"));
  const canvas = fronts[0];
  if (!canvas || !only(metadata(canvas, "Image Use Rights"), IMAGE_RIGHTS)) return null;
  const paintings = nodes(canvas.items).flatMap((page) => nodes(page.items)).filter((annotation) =>
    annotation.motivation === "painting" && annotation.target === canvas.id);
  if (paintings.length !== 1) return null;
  const body = fields(paintings[0]?.body);
  const service = nodes(body.service).find((entry) => typeof entry["@id"] === "string"
    && SERVICE.test(entry["@id"]) && body.id === `${entry["@id"]}/full/full/0/default.jpg`);
  if (body.type !== "Image" || body.format !== "image/jpeg" || typeof service?.["@id"] !== "string") return null;
  const parsed = candidateSchema.safeParse({
    id: paintingId("ycba", id),
    title: boundedText(metadata(manifest, "Title")[0], 300),
    artist: boundedText(metadata(manifest, "Creator")[0]?.split(/, (?:born|ca\. |[0-9])/)[0], 500),
    date,
    sourceName: SOURCES.ycba.sourceName,
    sourceUrl,
    creditLine: boundedText(metadata(manifest, "Credit Line")[0], 700) ?? SOURCES.ycba.sourceName,
    license: "CC0",
    width: null,
    height: null,
    subject: "landscape",
    originalImage: body.id,
    upstreamImage: `${service["@id"]}/full/!1600,1600/0/default.jpg`,
  });
  return parsed.success ? parsed.data : null;
}

async function resolve(id: string) {
  return asYcbaCandidate(await fetchSourceJson(new URL(MANIFEST + id)), id);
}

export const ycba: SourceAdapter = {
  id: "ycba",
  rules: SOURCES.ycba,
  async collect(day) {
    const dayIndex = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(dayIndex) || dayIndex < 0) throw new Error("Invalid collection day");
    const keys = [...HIGHLIGHTS.keys()];
    const start = (dayIndex + Math.floor(dayIndex / 7)) % keys.length;
    const batch = [...keys.slice(start), ...keys.slice(0, start)].slice(0, BATCH_SIZE);
    const results = await Promise.allSettled(batch.map(resolve));
    if (results.every((result) => result.status === "rejected")) throw new Error("Yale IIIF unavailable");
    return results.flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
  },
  async fetchById(id) {
    return HIGHLIGHTS.has(id) ? resolve(id).catch(() => null) : null;
  },
};
