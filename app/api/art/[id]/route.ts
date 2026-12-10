import { get } from "@vercel/blob";
import { isEditoriallyExcluded } from "../../../../lib/editorial";
import { blobEnabled, imagePath, readStoredCatalog } from "../../../../lib/catalog";
import { MAX_IMAGE_BYTES, PAINTING_ID } from "../../../../lib/paintings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!blobEnabled() || !PAINTING_ID.test(id) || isEditoriallyExcluded(id)) return new Response("Not found", { status: 404 });
  try {
    // The app may serve catalog artwork, not arbitrary objects in the store.
    // Preview access is inherited from Vercel Deployment Protection.
    const { catalog } = await readStoredCatalog();
    if (!catalog.paintings.some((item) => item.id === id)) {
      return new Response("Not found", { status: 404 });
    }
    const blob = await get(imagePath(id), {
      access: "private",
      ifNoneMatch: request.headers.get("if-none-match") ?? undefined,
    });
    if (!blob) return new Response("Not found", { status: 404 });
    const headers = {
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      ETag: blob.blob.etag,
    };
    if (blob.statusCode === 304) return new Response(null, { status: 304, headers });
    if (blob.blob.contentType !== "image/jpeg" || blob.blob.size > MAX_IMAGE_BYTES) {
      await blob.stream.cancel();
      return new Response("Not found", { status: 404 });
    }
    return new Response(blob.stream, { headers: { ...headers, "Content-Type": "image/jpeg" } });
  } catch {
    return new Response("Image unavailable", { status: 503 });
  }
}
