import { get } from "@vercel/blob";
import { blobEnabled, imagePath, readCatalogForWrite, withPaletteLabels, writeCatalog } from "../lib/catalog";
import { toneFromJpeg } from "../lib/palette";

// Give works collected before the light/dark label existed a label derived from
// their stored image. This is non-destructive: it reads the existing blobs,
// keeps every id and byte exactly as it was, and only writes the catalogue with
// the added labels. It runs through the same authenticated route as collection.
export async function backfillPaletteLabels() {
  "use workflow";
  return await labelStoredPaintings();
}

async function labelStoredPaintings() {
  "use step";
  if (!blobEnabled()) throw new Error("Toiles Blob storage is not configured");
  for (let attempt = 0; attempt < 3; attempt++) {
    const { catalog, etag } = await readCatalogForWrite();
    const unlabeled = catalog.paintings.filter((painting) => !painting.palette);
    if (!unlabeled.length) return { labeled: 0, unreadable: 0 };

    const labels = new Map<string, "light" | "dark">();
    for (const painting of unlabeled) {
      let blob: Awaited<ReturnType<typeof get>>;
      try {
        blob = await get(imagePath(painting.id), { access: "private", useCache: false });
      } catch {
        // A work without a stored image simply stays unlabeled.
        continue;
      }
      if (!blob || blob.statusCode !== 200) continue;
      const tone = toneFromJpeg(new Uint8Array(await new Response(blob.stream).arrayBuffer()));
      if (tone) labels.set(painting.id, tone.palette);
    }

    const paintings = withPaletteLabels(catalog.paintings, labels);
    if (await writeCatalog({ ...catalog, paintings }, etag)) {
      return { labeled: labels.size, unreadable: unlabeled.length - labels.size };
    }
  }
  throw new Error("Toiles catalog was modified during the label backfill");
}
