import { get } from "@vercel/blob";
import { blobEnabled, imagePath, readStoredCatalog } from "../../../../../lib/catalog";
import { isEditoriallyExcluded } from "../../../../../lib/editorial";
import { paintingImageError, publishedPaintingImage } from "../../../../../lib/painting-image-response";
import { IMAGE_REVISION, PAINTING_ID } from "../../../../../lib/paintings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string; revision: string }> }) {
  const { id, revision } = await context.params;
  if (!blobEnabled() || !PAINTING_ID.test(id) || !IMAGE_REVISION.test(revision) || isEditoriallyExcluded(id)) {
    return paintingImageError(404);
  }
  try {
    const { catalog } = await readStoredCatalog();
    if (!catalog.paintings.some((item) => item.id === id && item.imageRevision === revision)) {
      return paintingImageError(404);
    }
    const blob = await get(imagePath(id, revision), {
      access: "private",
      ifNoneMatch: request.headers.get("if-none-match") ?? undefined,
    });
    return publishedPaintingImage(request, id, blob, process.env.VERCEL_ENV, revision);
  } catch {
    return paintingImageError(503);
  }
}
