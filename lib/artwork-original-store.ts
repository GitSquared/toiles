import { get, put } from "@vercel/blob";
import { inspectArtwork } from "./artwork-original";
import { MAX_ORIGINAL_BYTES } from "./paintings";
import { readLimited } from "./sources/source";
import { imagePath } from "./catalog";

type InspectedArtwork = Awaited<ReturnType<typeof inspectArtwork>>;

export async function storeOriginal(id: string, bytes: Uint8Array, info: InspectedArtwork) {
  const path = imagePath(id, info.imageRevision);
  try {
    await put(path, Buffer.from(bytes), {
      access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: "image/jpeg",
    });
  } catch (error) {
    // Retries reuse an immutable content-addressed asset. Don't overwrite a
    // conflicting object or change the catalog when the upload failed.
    const existing = await get(path, { access: "private", useCache: false }).catch(() => null);
    if (!existing || existing.statusCode !== 200 || existing.blob.pathname !== path
      || existing.blob.size !== bytes.length || existing.blob.contentType !== "image/jpeg") {
      await existing?.stream?.cancel();
      throw error;
    }
    const saved = await readLimited(new Response(existing.stream), MAX_ORIGINAL_BYTES);
    const actual = await inspectArtwork(saved);
    if (actual.imageRevision !== info.imageRevision) throw error;
  }
}
