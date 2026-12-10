import { decode } from "blurhash";

// 4 × 3 components: fixed length and size flag, so decoding costs stay bounded.
export function isPaintingBlurHash(value: string) {
  return value.length === 28 && /^L[0-9A-Za-z#$%*+,.:;=?@\[\]^_{|}~\/-]{27}$/.test(value);
}

/** A tiny inline BMP decoded from the hash, independent of the full image request. */
export function blurPlaceholder(hash?: string): string | undefined {
  if (!hash || !isPaintingBlurHash(hash)) return;
  const edge = 8;
  const rgba = decode(hash, edge, edge);
  // 24-bit BGR rows, already aligned to four bytes. A negative height means
  // top-down storage, matching BlurHash's row order.
  const bmp = new Uint8Array(54 + edge * edge * 3);
  const header = new DataView(bmp.buffer);
  bmp.set([0x42, 0x4d]);
  header.setUint32(2, bmp.length, true);
  header.setUint32(10, 54, true);
  header.setUint32(14, 40, true);
  header.setInt32(18, edge, true);
  header.setInt32(22, -edge, true);
  header.setUint16(26, 1, true);
  header.setUint16(28, 24, true);
  header.setUint32(34, bmp.length - 54, true);
  for (let pixel = 0; pixel < edge * edge; pixel++) {
    bmp.set([rgba[pixel * 4 + 2], rgba[pixel * 4 + 1], rgba[pixel * 4]], 54 + pixel * 3);
  }
  return `data:image/bmp;base64,${btoa(String.fromCharCode(...bmp))}`;
}
