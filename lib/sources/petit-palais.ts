import index from "../../data/petit-palais-open-access.json";
import { candidateSchema, type Candidate } from "../paintings";
import { SOURCES, boundedText, dimension, paintingId, type SourceAdapter } from "./source";

// Only manually reviewed museum originals bearing the explicit CC0 image
// notice and matching a public-domain Paris Musées partnership file qualify.
const records = new Map<number, unknown>(index.map((record) => [record.id, record]));

export function asPetitPalaisCandidate(value: unknown): Candidate | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (item.museumRights !== "CC0" || item.commonsRights !== "Public domain"
      || typeof item.id !== "number" || !/^160[0-9]{6}$/.test(String(item.id))
      || typeof item.commonsPage !== "number" || !Number.isSafeInteger(item.commonsPage) || item.commonsPage <= 0
      || typeof item.accession !== "string" || !/^PPP[1-9][0-9]{0,5}$/.test(item.accession)
      || typeof item.imageUrl !== "string" || !SOURCES.petitpalais.imageUrl(item.imageUrl)
      || !item.imageUrl.includes(`_-_${item.accession}_-_`)) return null;
  const candidate = candidateSchema.safeParse({
    id: paintingId("petitpalais", item.id),
    title: boundedText(item.title, 300),
    artist: boundedText(item.artist, 500),
    date: boundedText(item.date, 120),
    sourceName: SOURCES.petitpalais.sourceName,
    sourceUrl: item.sourceUrl,
    creditLine: boundedText(item.creditLine, 700),
    license: "CC0",
    width: dimension(item.width),
    height: dimension(item.height),
    subject: "landscape", // confirmed from the museum's work metadata in this reviewed shortlist
    upstreamImage: item.imageUrl,
    originalImage: verifiedCommonsOriginal(item.imageUrl),
  });
  return candidate.success ? candidate.data : null;
}

export const petitPalais: SourceAdapter = {
  id: "petitpalais",
  rules: SOURCES.petitpalais,

  async collect() {
    return index.slice(0, 12).flatMap((record) => asPetitPalaisCandidate(record) ?? []);
  },

  async fetchById(id) {
    return /^160[0-9]{6}$/.test(id) ? asPetitPalaisCandidate(records.get(Number(id))) : null;
  },
};

function verifiedCommonsOriginal(thumb: string) {
  if (!SOURCES.petitpalais.imageUrl(thumb)) return undefined;
  const url = new URL(thumb);
  const original = new URL(url.pathname.replace("/commons/thumb/", "/commons/").split("/").slice(0, -1).join("/"), "https://upload.wikimedia.org");
  return SOURCES.petitpalais.originalUrl?.(original.href) ? original.href : undefined;
}
