import { readCatalogState } from "../../../lib/catalog";
import { FILTER_KEYS, FILTER_LENGTH, galleryQuery } from "../../../lib/gallery-filter";
import { galleryPage } from "../../../lib/gallery-page";
import { PAINTING_ID } from "../../../lib/paintings";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const after = searchParams.get("after");
  if (!after || !PAINTING_ID.test(after) || FILTER_KEYS.some((key) =>
    searchParams.getAll(key).some((value) => value.length > FILTER_LENGTH[key]))) {
    return Response.json({ error: "Invalid gallery page." }, { status: 400, headers });
  }
  const { paintings, unavailable } = await readCatalogState();
  if (unavailable) return Response.json({ error: "Collection unavailable." }, { status: 503, headers });
  const page = galleryPage(paintings, galleryQuery(searchParams), after);
  if (!page) return Response.json({ error: "Collection changed." }, { status: 409, headers });
  return Response.json({ items: page.items, next: page.next }, { headers });
}
