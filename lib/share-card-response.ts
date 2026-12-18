import { get } from "@vercel/blob";
import { blobEnabled, imagePath, readStoredCatalog } from "./catalog";
import { isEditoriallyExcluded } from "./editorial";
import { IMAGE_REVISION, MAX_ORIGINAL_BYTES, PAINTING_ID } from "./paintings";
import { renderShareCard } from "./share-card";

const error = (status: 404 | 503) => new Response(status === 404 ? "Not found" : "Image unavailable", {
  status, headers: { "Cache-Control": "private, no-store" },
});

export type ShareCardParams = { kind: string; id: string; revision: string };
const defaultStorage = {
  enabled: blobEnabled,
  readCatalog: readStoredCatalog,
  readImage: (path: string) => get(path, { access: "private" }),
};

export async function serveShareCard(request: Request, { kind, id, revision }: ShareCardParams, storage = defaultStorage) {
  if (!storage.enabled() || !["daily-v1", "work-v1", "daily-v2", "work-v2"].includes(kind) || !PAINTING_ID.test(id)
      || !IMAGE_REVISION.test(revision) || isEditoriallyExcluded(id)) return error(404);
  try {
    const { catalog } = await storage.readCatalog();
    const painting = catalog.paintings.find((item) => item.id === id && item.imageRevision === revision);
    if (!painting) return error(404);
    const blob = await storage.readImage(imagePath(id, revision));
    if (!blob || blob.statusCode !== 200 || blob.blob.contentType !== "image/jpeg" || blob.blob.size > MAX_ORIGINAL_BYTES) {
      await blob?.stream?.cancel();
      return error(404);
    }
    const reader = blob.stream.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ORIGINAL_BYTES) {
        await reader.cancel();
        return error(404);
      }
      chunks.push(value);
    }
    const credit = [painting.artist, painting.date, painting.sourceName].filter(Boolean).join(" · ");
    const card = await renderShareCard(Buffer.concat(chunks, size), painting.title, credit, kind === "daily-v2" || kind === "daily-v1");
    const headers = new Headers({ "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" });
    const url = new URL(request.url);
    if (process.env.VERCEL_ENV === "production" && url.origin === "https://toiles.gaby.dev" && !url.search
        && !["authorization", "cookie", "range", "x-vercel-protection-bypass"].some((key) => request.headers.has(key))) {
      headers.set("Cache-Control", "private, max-age=3600");
      headers.set("Vercel-CDN-Cache-Control", "public, s-maxage=604800");
      headers.set("Vercel-Cache-Tag", `painting-${id}`);
    }
    return new Response(new Uint8Array(card), { headers });
  } catch {
    return error(503);
  }
}
