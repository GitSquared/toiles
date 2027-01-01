import { decode, encode } from "jpeg-js";
import { encode as encodeBlurHash } from "blurhash";

// A deterministic light/dark label for a wallpaper. It comes from the tonal
// balance of the artwork itself, never from its title, so the same image always
// receives the same label and a title edit can never move a work between the
// light and dark collections.
export interface Tone {
  palette: "light" | "dark";
  /** Mean relative luminance of the sampled pixels, 0 (black) to 1 (white). */
  luminance: number;
}

export interface Thumbnail extends Tone {
  blurHash: string;
  /** False for effectively grayscale scans, allowing for JPEG noise. */
  hasColor: boolean;
  /** A bounded, low-resolution JPEG that can be sent to the curator. */
  jpeg: Uint8Array;
  width: number;
  height: number;
}

/** A painting at or above this mean luminance reads as a light wallpaper. */
export const LIGHT_THRESHOLD = 0.5;
const SAMPLE_STEP = 3;
const MAX_EDGE = 512;
const JPEG_QUALITY = 72;
const MAX_SOURCE_MEGAPIXELS = 4;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function toneFromPixels(data: Uint8Array, width: number, height: number, step = SAMPLE_STEP): Tone {
  const stride = Math.max(1, Math.floor(step));
  let sum = 0;
  let count = 0;
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const index = (y * width + x) * 4;
      // Weighted sRGB luma; transparency is not expected in a museum JPEG.
      sum += (0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2]) / 255;
      count++;
    }
  }
  const luminance = count ? sum / count : 0;
  return { palette: luminance >= LIGHT_THRESHOLD ? "light" : "dark", luminance };
}

// Do not equate subdued color with grayscale: even a small but meaningful
// colored part of the image qualifies. A slight paper tint is judged by the
// visual rubric rather than aggressively filtering muted oil paintings.
export function hasVisibleColor(data: Uint8Array): boolean {
  let colored = 0;
  const pixels = Math.floor(data.length / 4);
  for (let i = 0; i < pixels * 4; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) >= 8) colored++;
  }
  return pixels > 0 && colored / pixels >= 0.02;
}

interface Decoded { width: number; height: number; data: Uint8Array }

function decodeJpeg(bytes: Uint8Array): Decoded | null {
  try {
    const image = decode(bytes, {
      useTArray: true,
      formatAsRGBA: true,
      maxResolutionInMP: MAX_SOURCE_MEGAPIXELS,
      maxMemoryUsageInMB: 64,
    });
    return { width: image.width, height: image.height, data: image.data };
  } catch {
    return null;
  }
}

export function toneFromJpeg(bytes: Uint8Array): (Tone & { width: number; height: number }) | null {
  const image = decodeJpeg(bytes);
  if (!image) return null;
  return { ...toneFromPixels(image.data, image.width, image.height), width: image.width, height: image.height };
}

function downscale(image: Decoded, maxEdge: number): Decoded {
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  if (width === image.width && height === image.height) return image;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * image.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * image.height) / height));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor((x * image.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * image.width) / width));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const index = (sy * image.width + sx) * 4;
          r += image.data[index]; g += image.data[index + 1];
          b += image.data[index + 2]; a += image.data[index + 3];
          n++;
        }
      }
      const out = (y * width + x) * 4;
      data[out] = Math.round(r / n);
      data[out + 1] = Math.round(g / n);
      data[out + 2] = Math.round(b / n);
      data[out + 3] = Math.round(a / n);
    }
  }
  return { width, height, data };
}

function hashPixels(image: Decoded) {
  const small = downscale(image, 32);
  return encodeBlurHash(new Uint8ClampedArray(small.data), small.width, small.height, 4, 3);
}

export function blurHashFromJpeg(bytes: Uint8Array): string | null {
  const image = decodeJpeg(bytes);
  return image ? hashPixels(image) : null;
}

// Decode once to produce both the label and the bounded thumbnail the curator
// may see. Returns null for bytes that are not a decodable, bounded JPEG.
export function prepareThumbnail(bytes: Uint8Array, maxEdge = MAX_EDGE): Thumbnail | null {
  const source = decodeJpeg(bytes);
  if (!source) return null;
  const small = downscale(source, clamp(maxEdge, 64, 1024));
  const encoded = encode({ data: Buffer.from(small.data), width: small.width, height: small.height }, JPEG_QUALITY);
  const tone = toneFromPixels(source.data, source.width, source.height);
  return { ...tone, hasColor: hasVisibleColor(small.data), blurHash: hashPixels(source), jpeg: new Uint8Array(encoded.data), width: source.width, height: source.height };
}
