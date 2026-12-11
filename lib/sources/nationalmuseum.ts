import index from "../../data/nationalmuseum-open-access.json";
import { candidateSchema, type Candidate } from "../paintings";
import { classifySubject } from "../subject";
import { COMMONS_AGENT, SOURCES, SOURCE_PAGE_SIZE, boundedText, dimension, fetchSourceJson, paintingId, type SourceAdapter } from "./source";

const API = "https://commons.wikimedia.org/w/api.php";
const PRIMARY = "Images from the Nationalmuseum Stockholm";
const PDM_CATEGORY = "CC-PD-Mark";
const PDM = "http://creativecommons.org/publicdomain/mark/1.0/";
const OBJECT_ID = /^[1-9][0-9]{0,11}$/;
type Record = typeof index.artworks[number];
const records = new Map(index.artworks.map((item) => [item.objectId, item]));

type CommonsImage = {
  sha1?: string; mime?: string; thumburl?: string; url?: string; thumbwidth?: number; thumbheight?: number;
  extmetadata?: { Categories?: { value?: string }; License?: { value?: string }; Copyrighted?: { value?: string }; Restrictions?: { value?: string } };
};
type CommonsPage = { pageid?: number; ns?: number; title?: string; imageinfo?: CommonsImage[] };

export function asNationalmuseumCandidate(item: Record, page: CommonsPage): Candidate | null {
  if (item.imageRights !== PDM || page.pageid !== item.pageId || page.ns !== 6
      || page.title !== item.fileTitle || !Array.isArray(page.imageinfo) || page.imageinfo.length !== 1) return null;
  const image = page.imageinfo[0];
  if (!image || typeof image !== "object") return null;
  const metadata = image.extmetadata;
  const categoryValue = metadata?.Categories?.value;
  const categories = typeof categoryValue === "string" ? categoryValue.split("|") : [];
  if (image.sha1 !== item.sha1 || image.mime !== "image/tiff"
      || metadata?.License?.value !== "pd" || metadata?.Copyrighted?.value !== "False"
      || metadata?.Restrictions?.value !== ""
      || !categories.includes(PRIMARY) || !categories.includes(PDM_CATEGORY)
      || typeof image.thumburl !== "string" || typeof image.url !== "string") return null;
  // The documented API returns an attribution URL with analytics query
  // parameters. Only keep a matched official TIFF derivative, without query.
  let thumbnail: URL;
  let original: URL;
  let decodedFileName: string;
  try {
    thumbnail = new URL(image.thumburl);
    original = new URL(image.url);
    decodedFileName = decodeURIComponent(original.pathname.split("/").at(-1) ?? "").replaceAll("_", " ");
  } catch {
    return null;
  }
  thumbnail.search = "";
  original.search = "";
  const parts = thumbnail.pathname.split("/");
  if (!SOURCES.nms.imageUrl(thumbnail.href)
      || original.origin !== "https://upload.wikimedia.org" || original.username || original.password || original.hash
      || original.pathname !== `/wikipedia/commons/${parts[4]}/${parts[5]}/${parts[6]}`
      || `File:${decodedFileName}` !== item.fileTitle
      || !parts[6]?.endsWith(`_-_Nationalmuseum_-_${item.objectId}.tif`)) return null;

  const title = boundedText(item.title, 300);
  const photographer = boundedText(item.photographer, 200);
  const parsed = candidateSchema.safeParse({
    id: paintingId("nms", item.objectId),
    title,
    artist: boundedText(item.artist, 500),
    date: boundedText(item.date, 120),
    sourceName: SOURCES.nms.sourceName,
    sourceUrl: `https://collection.nationalmuseum.se/eMuseumPlus/?service=ExternalInterface&module=collection&objectId=${item.objectId}&viewType=detailView`,
    creditLine: photographer ? `Nationalmuseum, Sweden (Photo: ${photographer})` : "Nationalmuseum, Sweden",
    license: "Public Domain Mark 1.0",
    width: dimension(image.thumbwidth),
    height: dimension(image.thumbheight),
    // Commons category membership is editorial discovery, not museum
    // subject evidence; keep the existing deterministic title fallback.
    subject: classifySubject(title),
    upstreamImage: thumbnail.href,
    originalImage: SOURCES.nms.originalUrl?.(original.href) ? original.href : undefined,
  });
  return parsed.success ? parsed.data : null;
}

async function resolve(selected: Record[]): Promise<Candidate[]> {
  if (!selected.length) return [];
  const url = new URL(API);
  url.search = new URLSearchParams({
    action: "query", format: "json", formatversion: "2",
    pageids: selected.map((item) => item.pageId).join("|"),
    prop: "imageinfo", iiprop: "url|size|mime|extmetadata|sha1",
    iiextmetadatafilter: "Categories|Copyrighted|License|Restrictions", iiurlwidth: "1280",
  }).toString();
  const response = await fetchSourceJson(url, "application/json", COMMONS_AGENT) as { query?: { pages?: CommonsPage[] } };
  if (!Array.isArray(response?.query?.pages)) throw new Error("Nationalmuseum release metadata unavailable");
  const byPage = new Map(response.query.pages.filter((item) => item && typeof item.pageid === "number").map((item) => [item.pageid, item]));
  return selected.flatMap((item) => {
    const page = byPage.get(item.pageId);
    return page ? asNationalmuseumCandidate(item, page) ?? [] : [];
  });
}

export const nationalmuseum: SourceAdapter = {
  id: "nms",
  rules: SOURCES.nms,
  async collect(day) {
    const epochDay = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(epochDay) || epochDay < 0) throw new Error("Invalid collection day");
    const pageCount = Math.ceil(index.artworks.length / SOURCE_PAGE_SIZE);
    const start = (epochDay % pageCount) * SOURCE_PAGE_SIZE;
    return resolve(index.artworks.slice(start, start + SOURCE_PAGE_SIZE));
  },
  async fetchById(remoteId) {
    if (!OBJECT_ID.test(remoteId)) return null;
    const record = records.get(Number(remoteId));
    if (!record) return null;
    return (await resolve([record]))[0] ?? null;
  },
};
