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
import { tepapa } from "./tepapa";
import { COMMONS_AGENT, SOURCES, readLimited, sourceForId, sourceImageAllowed, type SourceAdapter, type SourceId } from "./source";

export { SOURCES, sourceForId, sourceImageAllowed, type SourceAdapter, type SourceId } from "./source";

export const ADAPTERS: readonly SourceAdapter[] = [cleveland, met, nga, rijks, staedel, wellcome, nationalmuseum, petitPalais, saam, smk, ycba, tepapa];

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
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12_000), redirect: "error",
    ...((SOURCES.nms.imageUrl(url) || SOURCES.petitpalais.imageUrl(url) || SOURCES.smk.imageUrl(url)) ? { headers: { "User-Agent": COMMONS_AGENT } } : {}),
  });
  if (response.headers.get("content-type")?.split(";", 1)[0].trim() !== "image/jpeg") {
    throw new Error("Source asset was not a JPEG");
  }
  const bytes = await readLimited(response, MAX_IMAGE_BYTES);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Error("Invalid museum JPEG bytes");
  }
  return bytes;
}
