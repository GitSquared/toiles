import artworks from "../../data/finnish-national-gallery.json";
import { candidateSchema, type Candidate } from "../paintings";
import { SOURCES, paintingId, type SourceAdapter } from "./source";

// Only individual museum-origin scans marked CC0 on the Commons file page.
// The frozen list avoids treating aggregator-wide metadata rights as image rights.
const records = new Map(artworks.map((work) => [String(work.id), work]));
type Work = typeof artworks[number];

function candidate(work: Work | undefined): Candidate | null {
  if (!work || work.license !== "CC0") return null;
  const parsed = candidateSchema.safeParse({
    id: paintingId("fng", work.id),
    title: work.title,
    artist: work.artist,
    date: work.date,
    width: work.width,
    height: work.height,
    license: work.license,
    sourceName: SOURCES.fng.sourceName,
    sourceUrl: `https://www.kansallisgalleria.fi/en/object/${work.id}`,
    creditLine: "Finnish National Gallery / Ateneum Art Museum",
    subject: "landscape",
    upstreamImage: work.image,
    originalImage: work.image,
  });
  return parsed.success ? parsed.data : null;
}

export const fng: SourceAdapter = {
  id: "fng",
  rules: SOURCES.fng,
  async collect() {
    return artworks.flatMap((work) => candidate(work) ?? []);
  },
  async fetchById(id) {
    return candidate(records.get(id));
  },
};
