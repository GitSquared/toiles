import { readCatalogState } from "../../../lib/catalog";
import { galleryPage } from "../../../lib/gallery-page";
import { PAINTING_ID } from "../../../lib/paintings";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const after = searchParams.get("after");
  const source = searchParams.get("source");
  if (!after || !PAINTING_ID.test(after) || (source && source.length > 32)) {
    return Response.json({ error: "Invalid gallery page." }, { status: 400, headers });
  }
  const { paintings, unavailable } = await readCatalogState();
  if (unavailable) return Response.json({ error: "Collection unavailable." }, { status: 503, headers });
  const page = galleryPage(paintings, source, after);
  if (!page) return Response.json({ error: "Collection changed." }, { status: 409, headers });
  return Response.json({ items: page.items, next: page.next }, { headers });
}
