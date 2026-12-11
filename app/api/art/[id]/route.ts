import { get } from "@vercel/blob";
import { isEditoriallyExcluded } from "../../../../lib/editorial";
import { blobEnabled, imagePath, readStoredCatalog } from "../../../../lib/catalog";
import { paintingImageError, publishedPaintingImage } from "../../../../lib/painting-image-response";
import { artworkUrl, PAINTING_ID } from "../../../../lib/paintings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!blobEnabled() || !PAINTING_ID.test(id) || isEditoriallyExcluded(id)) return paintingImageError(404);
  try {
    // The app may serve catalog artwork, not arbitrary objects in the store.
    // Preview access is inherited from Vercel Deployment Protection.
    const { catalog } = await readStoredCatalog();
    const painting = catalog.paintings.find((item) => item.id === id);
    if (!painting) return paintingImageError(404);
    if (painting.imageRevision) {
      // Old links remain useful after we retire their superseded scan.
      return new Response(null, { status: 307, headers: {
        Location: artworkUrl(id, painting.imageRevision),
        "Cache-Control": "private, no-store", "Vercel-CDN-Cache-Control": "no-store",
      } });
    }
    const blob = await get(imagePath(id), {
      access: "private",
      ifNoneMatch: request.headers.get("if-none-match") ?? undefined,
    });
    return await publishedPaintingImage(request, id, blob);
  } catch {
    return paintingImageError(503);
  }
}
