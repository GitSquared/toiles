import type { GetBlobResult } from "@vercel/blob";
import { artworkUrl, IMAGE_REVISION, MAX_IMAGE_BYTES, MAX_ORIGINAL_BYTES, PAINTING_ID } from "./paintings";

const PUBLIC_ORIGIN = "https://toiles.gaby.dev";
const LEGACY_EDGE_TTL = 30 * 24 * 60 * 60;
const REVISIONED_EDGE_TTL = 365 * 24 * 60 * 60;
const BROWSER_TTL = 60 * 60;

function isPublicImageGet(request: Request, id: string, environment: string | undefined, revision?: string) {
  const url = new URL(request.url);
  return environment === "production"
    && request.method === "GET"
    && url.origin === PUBLIC_ORIGIN
    && url.pathname === artworkUrl(id, revision)
    && url.search === ""
    && !["authorization", "cookie", "range", "x-vercel-protection-bypass"]
      .some((key) => request.headers.has(key));
}

function noStore(headers?: HeadersInit) {
  const response = new Headers(headers);
  response.set("Cache-Control", "private, no-store");
  response.set("Vercel-CDN-Cache-Control", "no-store");
  return response;
}

export function paintingImageError(status: 404 | 503) {
  return new Response(status === 404 ? "Not found" : "Image unavailable", {
    status,
    headers: noStore(),
  });
}

// Call only after confirming the ID is visible and published. Revision URLs
// identify immutable bytes; the per-ID tag is the withdrawal path at the edge.
export async function publishedPaintingImage(
  request: Request,
  id: string,
  blob: GetBlobResult | null,
  environment = process.env.VERCEL_ENV,
  revision?: string,
) {
  if (!blob || !PAINTING_ID.test(id) || (revision && !IMAGE_REVISION.test(revision))) return paintingImageError(404);
  const headers = noStore({ "X-Content-Type-Options": "nosniff", ETag: blob.blob.etag });
  if (blob.statusCode === 304) return new Response(null, { status: 304, headers });
  if (blob.blob.contentType !== "image/jpeg" || blob.blob.size > (revision ? MAX_ORIGINAL_BYTES : MAX_IMAGE_BYTES)) {
    await blob.stream.cancel();
    return paintingImageError(404);
  }
  if (isPublicImageGet(request, id, environment, revision)) {
    // The browser may cache for an hour. Only Vercel's CDN may cache for longer.
    headers.set("Cache-Control", `private, max-age=${BROWSER_TTL}`);
    headers.set("Vercel-CDN-Cache-Control", `public, s-maxage=${revision ? REVISIONED_EDGE_TTL : LEGACY_EDGE_TTL}`);
    headers.set("Vercel-Cache-Tag", `painting-${id}`);
  }
  headers.set("Content-Type", "image/jpeg");
  return new Response(blob.stream, { headers });
}
