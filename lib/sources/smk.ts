import index from "../../data/smk-open-access.json";
import { candidateSchema, type Candidate } from "../paintings";
import { COMMONS_AGENT, SOURCES, boundedText, dimension, fetchSourceJson, paintingId, type SourceAdapter } from "./source";

const COMMONS = "https://commons.wikimedia.org/w/api.php";
const PARTNERSHIP = "Images from the partnership with Statens Museum for Kunst";
const CC0 = "Images released under the CC0 1.0 Universal license by Statens Museum for Kunst";
const PAGE_SIZE = 8;
type Work = typeof index[number];
const artworks = new Map<number, Work>(index.map((work) => [work.objectId, work]));
type CommonsPage = {
  pageid?: number; ns?: number; title?: string;
  imageinfo?: {
    sha1?: string; mime?: string; user?: string; comment?: string; url?: string; thumburl?: string;
    thumbwidth?: number; thumbheight?: number;
    extmetadata?: { Categories?: { value?: string }; License?: { value?: string };
      Restrictions?: { value?: string }; Copyrighted?: { value?: string } };
  }[];
};

// This catalogue considers only the partnership's exact original uploads
// for identified paintings; a public-domain underlying subject isn't enough.
export function asSmkCandidate(work: Work, page: CommonsPage): Candidate | null {
  if (work.rights !== "CC0" || page.pageid !== work.commonsPage || page.ns !== 6
      || page.title !== work.fileTitle || !Array.isArray(page.imageinfo) || page.imageinfo.length !== 1) return null;
  const image = page.imageinfo[0];
  const rights = image?.extmetadata;
  const tags = typeof rights?.Categories?.value === "string" ? rights.Categories.value.split("|") : [];
  if (image?.sha1 !== work.sha1 || image?.mime !== "image/jpeg" || image?.user !== "WLKBot"
      || image?.comment !== `{{SMK Open|KMS${work.objectId}}}` || rights?.License?.value !== "pd"
      || rights.Restrictions?.value !== "" || rights.Copyrighted?.value !== "False"
      || !tags.includes(PARTNERSHIP) || !tags.includes(CC0)
      || typeof image?.thumburl !== "string" || typeof image?.url !== "string") return null;
  let thumbnail: URL;
  let original: URL;
  try {
    thumbnail = new URL(image.thumburl);
    original = new URL(image.url);
  } catch {
    return null;
  }
  thumbnail.search = "";
  original.search = "";
  const parts = thumbnail.pathname.split("/");
  if (!SOURCES.smk.imageUrl(thumbnail.href) || original.origin !== "https://upload.wikimedia.org"
      || original.username || original.password || original.hash
      || original.pathname !== `/wikipedia/commons/${parts[4]}/${parts[5]}/${parts[6]}`
      || !parts[6]?.endsWith(`%2C_KMS${work.objectId}%2C_Statens_Museum_for_Kunst.jpg`)) return null;
  try {
    if (`File:${decodeURIComponent(parts[6]).replaceAll("_", " ")}` !== work.fileTitle) return null;
  } catch {
    return null;
  }
  const parsed = candidateSchema.safeParse({
    id: paintingId("smk", work.objectId),
    title: boundedText(work.title, 300),
    artist: boundedText(work.artist, 500),
    date: boundedText(work.date, 120),
    sourceName: SOURCES.smk.sourceName,
    sourceUrl: `https://open.smk.dk/artwork/image/KMS${work.objectId}`,
    creditLine: "Statens Museum for Kunst, Copenhagen",
    license: "CC0",
    width: dimension(image.thumbwidth),
    height: dimension(image.thumbheight),
    // A manually checked landscape-painting set, not unreviewed category results.
    subject: "landscape",
    upstreamImage: thumbnail.href,
    originalImage: SOURCES.smk.originalUrl?.(original.href) ? original.href : undefined,
  });
  return parsed.success ? parsed.data : null;
}

async function resolve(selected: Work[]) {
  if (!selected.length) return [];
  const url = new URL(COMMONS);
  url.search = new URLSearchParams({
    action: "query", format: "json", formatversion: "2",
    pageids: selected.map((work) => work.commonsPage).join("|"),
    prop: "imageinfo", iiprop: "url|size|mime|extmetadata|sha1|user|comment",
    iiextmetadatafilter: "Categories|Copyrighted|License|Restrictions", iiurlwidth: "1280",
  }).toString();
  const response = await fetchSourceJson(url, "application/json", COMMONS_AGENT) as { query?: { pages?: CommonsPage[] } };
  if (!Array.isArray(response?.query?.pages)) throw new Error("SMK partnership metadata unavailable");
  const pages = new Map(response.query.pages.filter((page) => page && typeof page.pageid === "number").map((page) => [page.pageid, page]));
  return selected.flatMap((work) => {
    const page = pages.get(work.commonsPage);
    return page ? asSmkCandidate(work, page) ?? [] : [];
  });
}

export const smk: SourceAdapter = {
  id: "smk",
  rules: SOURCES.smk,

  async collect(day) {
    const epochDay = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(epochDay) || epochDay < 0) throw new Error("Invalid collection day");
    const pageCount = Math.ceil(index.length / PAGE_SIZE);
    const start = pageCount ? epochDay % pageCount * PAGE_SIZE : 0;
    return resolve(index.slice(start, start + PAGE_SIZE));
  },

  async fetchById(id) {
    if (!/^[1-9][0-9]{0,6}$/.test(id)) return null;
    const work = artworks.get(Number(id));
    return work ? (await resolve([work]).catch(() => []))[0] ?? null : null;
  },
};
