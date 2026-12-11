import { candidateSchema, type Candidate } from "../paintings";
import { classifySubject } from "../subject";
import { SOURCES, boundedText, fetchSourceJson, paintingId, type OpenLicense, type SourceAdapter } from "./source";

const SEARCH = "https://data.rijksmuseum.nl/search/collection";
const RESOLVER = "https://id.rijksmuseum.nl/";
const TOPICS = ["landscape", "seascape", "forest", "mountain", "river", "shore", "sunset"];
const RECORD_LIMIT = 12;
const CONCURRENCY = 6;
const AAT = (id: string) => `http://vocab.getty.edu/aat/${id}`;
const ENGLISH = AAT("300388277");
const TITLE = AAT("300417200");
const PAINTING = AAT("300033618");
const CREDIT = AAT("300026687");
const RIGHTS = "https://vocab.getty.edu/aat/300460240";
const DOMAIN_MARK = "https://creativecommons.org/publicdomain/mark/1.0/";
const CC0 = "https://creativecommons.org/publicdomain/zero/1.0/";

type RecordValue = Record<string, unknown>;
const fields = (value: unknown) => value && typeof value === "object" ? value as RecordValue : {};
const nodes = (value: unknown): RecordValue[] => Array.isArray(value) ? value.map(fields) : [];
const hasId = (value: unknown, id: string) => nodes(value).some((item) => item.id === id);
const classified = (value: RecordValue, id: string) => hasId(value.classified_as, id);
const english = (node: RecordValue) => hasId(node.language, ENGLISH);

function findContent(value: unknown, max: number) {
  const options = nodes(value);
  return boundedText((options.find(english) ?? options[0])?.content, max);
}

function imageLicense(digital: RecordValue): OpenLicense | null {
  const rights = new Set(nodes(digital.referred_to_by).filter((note) => classified(note, RIGHTS))
    .map((note) => note.content));
  if (rights.size !== 1) return null;
  if (rights.has(DOMAIN_MARK)) return "Public Domain Mark 1.0";
  if (rights.has(CC0)) return "CC0";
  return null;
}

function sourceId(value: unknown) {
  return typeof value === "string" ? /^https:\/\/id\.rijksmuseum\.nl\/([1-9][0-9]{0,11})$/.exec(value)?.[1] : undefined;
}

export function asRijksCandidate(value: unknown, expected: string): Candidate | null {
  const item = fields(value);
  const objectId = sourceId(item.id);
  if (!objectId || objectId !== expected || item.type !== "HumanMadeObject") return null;
  if (!nodes(item.classified_as).some((type) => hasId(type.equivalent, PAINTING))) return null;

  const digital = nodes(item.subject_of).flatMap((record) => nodes(record.digitally_carried_by));
  const sources = digital.flatMap((record) => nodes(record.access_point).map((entry) => entry.id));
  const sourceUrl = sources.find((url) => typeof url === "string" && SOURCES.rijks.sourcePage(url));
  const photos = new Map<string, Set<OpenLicense | null>>();
  for (const record of digital) {
    for (const entry of nodes(record.access_point)) {
      if (typeof entry.id !== "string") continue;
      const match = /^https:\/\/iiif\.micr\.io\/([A-Za-z0-9]{3,30})\/full\/max\/0\/default\.jpg$/.exec(entry.id);
      if (!match) continue;
      const fixed = `https://iiif.micr.io/${match[1]}/full/1200,/0/default.jpg`;
      const votes = photos.get(fixed) ?? new Set();
      votes.add(imageLicense(record));
      photos.set(fixed, votes);
    }
  }
  // An image qualifies only through its own digital carrier's rights record,
  // never from top-level CC0 metadata or a differently licensed photo.
  const allowed = [...photos].find(([, licenses]) => licenses.size === 1 && !licenses.has(null));
  if (!allowed) return null;
  const [upstreamImage, licenses] = allowed;
  const [license] = licenses;
  const title = findContent(nodes(item.identified_by).filter((name) => classified(name, TITLE)), 300);
  const production = fields(item.produced_by);
  const parts = [production, ...nodes(production.part)];
  const names = parts.flatMap((part) => nodes(part.carried_out_by)).flatMap((person) => {
    const labels = nodes(person.notation);
    const match = labels.find((label) => label["@language"] === "en") ?? labels[0];
    const label = boundedText(match?.["@value"] ?? person._label, 230);
    return label ? [label] : [];
  });
  const credit = findContent(nodes(item.referred_to_by).filter((record) => classified(record, CREDIT)), 650);
  const parsed = candidateSchema.safeParse({
    id: paintingId("rijks", objectId),
    title,
    artist: boundedText([...new Set(names)].join("; "), 500),
    date: findContent(fields(production.timespan).identified_by, 120),
    sourceName: SOURCES.rijks.sourceName,
    sourceUrl,
    creditLine: credit ? `${credit}; Rijksmuseum, Amsterdam` : "Rijksmuseum, Amsterdam",
    license,
    width: null,
    height: null,
    subject: classifySubject(title),
    upstreamImage,
    originalImage: upstreamImage.replace("/full/1200,/", "/full/max/"),
  });
  return parsed.success ? parsed.data : null;
}

async function readRecord(id: string) {
  return asRijksCandidate(await fetchSourceJson(new URL(id, RESOLVER), "application/ld+json"), id);
}

export const rijks: SourceAdapter = {
  id: "rijks",
  rules: SOURCES.rijks,

  async collect(day) {
    const dayIndex = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(dayIndex) || dayIndex < 0) throw new Error("Invalid collection day");
    // Use a stride that doesn't repeat the same term each Sunday.
    const topic = TOPICS[(dayIndex + Math.floor(dayIndex / 7)) % TOPICS.length];
    const search = new URL(SEARCH);
    search.search = new URLSearchParams({ title: topic, type: "painting", imageAvailable: "true" }).toString();
    const results = fields(await fetchSourceJson(search));
    if (!Array.isArray(results.orderedItems)) throw new Error("Unexpected Rijksmuseum search response");
    const items = nodes(results.orderedItems).flatMap(({ id }) => sourceId(id) ?? []);
    const ids = [...new Set(items)];
    const pages = Math.ceil(ids.length / RECORD_LIMIT);
    const offset = (pages ? Math.floor(dayIndex / 7) % pages : 0) * RECORD_LIMIT;
    const batch = ids.slice(offset, offset + RECORD_LIMIT);
    const candidates: Candidate[] = [];
    for (let index = 0; index < batch.length; index += CONCURRENCY) {
      const settled = await Promise.allSettled(batch.slice(index, index + CONCURRENCY).map(readRecord));
      for (const result of settled) if (result.status === "fulfilled" && result.value) candidates.push(result.value);
      if (settled.every((result) => result.status === "rejected") && index === 0 && !candidates.length) {
        throw new Error("Rijksmuseum collection records unavailable");
      }
    }
    return candidates;
  },

  async fetchById(remoteId) {
    if (!/^[1-9][0-9]{0,11}$/.test(remoteId)) return null;
    return readRecord(remoteId).catch(() => null);
  },
};
