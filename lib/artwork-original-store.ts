import { head, put } from "@vercel/blob";
import { inspectArtwork } from "./artwork-original";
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
    const existing = await head(path).catch(() => null);
    if (!existing || existing.pathname !== path || existing.size !== bytes.length
      || existing.contentType !== "image/jpeg") throw error;
  }
}
