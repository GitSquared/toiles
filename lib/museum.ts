import { MAX_IMAGE_BYTES, metadataSchema, museumImageUrl, type Candidate } from "./paintings";

const TOPICS = ["landscape", "seascape", "forest", "mountain", "river", "garden", "sky"];
const PAGE_SIZE = 24;
const MAX_JSON_BYTES = 5 * 1024 * 1024;

function boundedText(value: unknown, length: number) {
  return typeof value === "string" ? value.trim().slice(0, length) || null : null;
}

function dimension(value: unknown) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= 20_000 ? n : null;
}

export function asCandidate(value: unknown): Candidate | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown> & {
    creators?: Array<{ description?: unknown; role?: unknown }>;
    images?: { web?: { url?: unknown; width?: unknown; height?: unknown; filesize?: unknown } };
  };
  if (item.type !== "Painting" || item.share_license_status !== "CC0") return null;
  if (typeof item.id !== "number" || !Number.isSafeInteger(item.id)) return null;
  const image = item.images?.web;
  if (typeof image?.url !== "string" || !museumImageUrl(image.url)) return null;
  if (image.filesize != null && Number(image.filesize) > MAX_IMAGE_BYTES) return null;
  const credits = Array.isArray(item.creators)
    ? item.creators.map((creator) => boundedText(creator?.description, 230)).filter(Boolean).join("; ")
    : null;
  const result = metadataSchema.safeParse({
    id: `cma-${item.id}`,
    title: boundedText(item.title, 300),
    artist: boundedText(credits, 500),
    date: boundedText(item.creation_date, 120),
    sourceName: "The Cleveland Museum of Art",
    sourceUrl: item.url,
    creditLine: boundedText(item.creditline, 700),
    license: "CC0",
    width: dimension(image.width),
    height: dimension(image.height),
  });
  return result.success ? { ...result.data, upstreamImage: image.url } : null;
}

async function readLimited(response: Response, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > maxBytes) {
    throw new Error(`Museum response unavailable or too large (${response.status})`);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error("Museum response exceeds size limit");
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function collectCandidates(day: string): Promise<Candidate[]> {
  const dayIndex = Math.floor(Date.parse(day) / 86_400_000);
  if (!Number.isFinite(dayIndex) || dayIndex < 0) throw new Error("Invalid collection day");
  const url = new URL("https://openaccess-api.clevelandart.org/api/artworks/");
  const topic = TOPICS[dayIndex % TOPICS.length];
  const round = Math.floor(dayIndex / TOPICS.length) % 4;
  url.search = new URLSearchParams({
    type: "Painting", cc0: "1", has_image: "1",
    q: topic, limit: String(PAGE_SIZE),
    skip: String(round * PAGE_SIZE),
  }).toString();
  const response = await fetch(url, {
    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000), redirect: "error",
  });
  if (!response.headers.get("content-type")?.startsWith("application/json")) {
    throw new Error("Museum did not return JSON");
  }
  const parsed = JSON.parse(new TextDecoder().decode(await readLimited(response, MAX_JSON_BYTES)));
  if (!Array.isArray(parsed.data)) throw new Error("Unexpected museum catalog");

  const byId = new Map<string, Candidate>();
  for (const item of parsed.data.slice(0, PAGE_SIZE)) {
    const candidate = asCandidate(item);
    if (candidate) byId.set(candidate.id, candidate);
  }
  return [...byId.values()];
}

export async function downloadPainting(url: string) {
  if (!museumImageUrl(url)) throw new Error("Unapproved museum image origin");
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: "error" });
  if (response.headers.get("content-type")?.split(";", 1)[0].trim() !== "image/jpeg") {
    throw new Error("Museum asset was not a JPEG");
  }
  const bytes = await readLimited(response, MAX_IMAGE_BYTES);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Error("Invalid museum JPEG bytes");
  }
  return bytes;
}
