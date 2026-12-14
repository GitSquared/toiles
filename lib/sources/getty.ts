import { candidateSchema, type Candidate } from "../paintings";
import { classifySubject } from "../subject";
import { SOURCES, boundedText, readLimited, type SourceAdapter } from "./source";

// Bounded editorial seed; exact current image rights are checked on each record.
const REFS = ["103QT7", "103QTP"];
const ID = /^[0-9A-Z]{6}$/;
const CC0 = /^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/$/;
const IMAGE = /^(https:\/\/media\.getty\.edu\/iiif\/image\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/full\/!300,300\/0\/default\.jpg$/;

export function gettyCandidate(id: string, html: string): Candidate | null {
  if (!ID.test(id)) return null;
  const sourceUrl = `https://www.getty.edu/art/collection/object/${id}`;
  for (const match of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let record;
    try { record = JSON.parse(match[1]); } catch { continue; }
    if (record?.["@type"] !== "Painting" || record.url !== sourceUrl || record.sameAs !== sourceUrl
      || typeof record.license !== "string" || !CC0.test(record.license)
      || typeof record.thumbnailUrl !== "string") continue;
    const service = IMAGE.exec(record.thumbnailUrl)?.[1];
    if (!service) continue;
    const title = boundedText(record.name, 300);
    const parsed = candidateSchema.safeParse({
      id: `getty-${id}`, title, artist: boundedText(record.creator?.[0]?.name, 500),
      date: boundedText(record.temporal, 120), sourceName: SOURCES.getty.sourceName, sourceUrl,
      creditLine: "Digital image courtesy of Getty’s Open Content Program.", license: "CC0",
      width: null, height: null, subject: classifySubject(title),
      upstreamImage: `${service}/full/1200,/0/default.jpg`,
      originalImage: `${service}/full/4096,/0/default.jpg`,
    });
    if (parsed.success) return parsed.data;
  }
  return null;
}

async function fetchGetty(id: string) {
  if (!ID.test(id)) return null;
  const response = await fetch(`https://www.getty.edu/art/collection/object/${id}`, {
    signal: AbortSignal.timeout(8_000), redirect: "error", headers: { Accept: "text/html" },
  });
  if (!response.headers.get("content-type")?.startsWith("text/html")) throw new Error("Getty did not return HTML");
  return gettyCandidate(id, new TextDecoder().decode(await readLimited(response, 512 * 1024)));
}

export const getty: SourceAdapter = {
  id: "getty", rules: SOURCES.getty,
  async collect() {
    const results = await Promise.allSettled(REFS.map(fetchGetty));
    if (results.every((result) => result.status === "rejected")) throw new Error("Getty records unavailable");
    return results.flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
  },
  fetchById: fetchGetty,
};
