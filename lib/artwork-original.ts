import { createHash } from "node:crypto";
import sharp from "sharp";
import { MAX_ORIGINAL_BYTES } from "./paintings";
import { prepareThumbnail } from "./palette";

const MAX_PIXELS = 48_000_000;
const MAX_SIDE = 8192; // The Vercel image optimizer's source dimension limit.

export async function inspectArtwork(bytes: Uint8Array) {
  if (bytes.length > MAX_ORIGINAL_BYTES) throw new Error("Artwork exceeds the stored byte limit");
  const source = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "warning" });
  const image = await source.metadata();
  if (image.format !== "jpeg" || !image.width || !image.height
    || image.width > MAX_SIDE || image.height > MAX_SIDE
    || (image.orientation && image.orientation !== 1)) {
    throw new Error("Artwork is not a supported upright JPEG");
  }
  // Decode a tiny rendition for validation and BlurHash, never store it.
  const rendered = await source.resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 75 }).toBuffer();
  const thumbnail = prepareThumbnail(rendered);
  if (!thumbnail) throw new Error("Artwork could not be decoded");
  return {
    width: image.width, height: image.height, imageBytes: bytes.length,
    imageRevision: createHash("sha256").update(bytes).digest("hex"),
    palette: thumbnail.palette, blurHash: thumbnail.blurHash, hasColor: thumbnail.hasColor,
  };
}

export function superiorScan(
  current: { width: number; height: number },
  next: { width: number; height: number },
) {
  const sizeOK = next.width >= current.width && next.height >= current.height
    && next.width * next.height > current.width * current.height;
  const ratio = (next.width / next.height) / (current.width / current.height);
  return sizeOK && ratio >= 0.96 && ratio <= 1.04;
}

/** Preserve the museum JPEG whenever possible; only re-encode at a delivery
 * ceiling. Reducing the pixel dimensions is the last resort, and never upscale. */
export async function makeStorableOriginal(input: Uint8Array) {
  const maxInputPixels = 90_000_000;
  const source = sharp(input, { limitInputPixels: maxInputPixels, failOn: "warning" });
  const image = await source.metadata();
  if (!["jpeg", "tiff"].includes(image.format ?? "") || !image.width || !image.height) throw new Error("Original is not a supported scan");
  const keepExact = image.format === "jpeg" && input.length <= MAX_ORIGINAL_BYTES && image.width <= MAX_SIDE && image.height <= MAX_SIDE
    && image.width * image.height <= MAX_PIXELS && (!image.orientation || image.orientation === 1);
  if (keepExact) return { bytes: input, info: await inspectArtwork(input) };

  const areaScale = Math.min(1, Math.sqrt(MAX_PIXELS / (image.width * image.height)));
  const limit = Math.min(MAX_SIDE, Math.floor(Math.max(image.width, image.height) * areaScale));
  for (const edge of [...new Set([limit, Math.min(limit, 5120), Math.min(limit, 4096), Math.min(limit, 3072)])]) {
    const scaled = source.clone().autoOrient().resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true });
    for (const quality of [92, 83, 74]) {
      const bytes = await scaled.clone().jpeg({ quality, mozjpeg: true }).toBuffer();
      if (bytes.length <= MAX_ORIGINAL_BYTES) return { bytes, info: await inspectArtwork(bytes) };
    }
  }
  throw new Error("Original does not fit the safe image budget");
}

/** Only wallpaper-sized scans may enter the published collection. The
 * thumbnail seen by the Curator is intentionally not subject to this gate. */
export function hasWallpaperResolution(info: { width: number; height: number }) {
  return info.width >= 2560 && info.height >= 1440;
}

/** Inspect the actual final JPEG, not dimensions supplied by the adapter. */
export async function inspectWallpaper(bytes: Uint8Array) {
  const info = await inspectArtwork(bytes);
  return hasWallpaperResolution(info) && info.hasColor ? info : null;
}

/** Review previews may be small provided the original is a real upgrade of
 * the same composition and survives the existing byte cap above the floor. */
export async function qualifyingOriginal(preview: Uint8Array, input: Uint8Array) {
  const original = await makeStorableOriginal(input);
  const review = await inspectArtwork(preview);
  return hasWallpaperResolution(original.info) && original.info.hasColor && superiorScan(review, original.info) ? original : null;
}
