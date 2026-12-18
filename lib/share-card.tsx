import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import React from "react";
import sharp from "sharp";
import { TrameMark } from "../app/trame-mark";

export const SHARE_WIDTH = 1200;
export const SHARE_HEIGHT = 630;

// The SVG rasterizer's system fonts are not available in all production
// functions. Shape text with a bundled font instead of relying on the host.
let font: Promise<ArrayBuffer> | undefined;
const shareFont = () => font ??= readFile(join(process.cwd(), "assets/fonts/SourceSerif4-Regular.otf"))
  .then((bytes) => new Uint8Array(bytes).buffer);

const clip = (s: string, n: number) => Array.from(s).length <= n ? s : Array.from(s).slice(0, n - 1).join("") + "…";

export async function renderShareCard(jpeg: Buffer, title: string, credit: string, gallery: boolean) {
  const size = { width: SHARE_WIDTH, height: SHARE_HEIGHT, fit: "cover" as const, position: "centre" as const };
  const backdrop = await sharp(jpeg, {limitInputPixels: 30_000_000}).rotate().resize(size).removeAlpha().jpeg().toBuffer();
  const blurred = await sharp(backdrop).blur(26).ensureAlpha().raw().toBuffer();
  for (let x = 0; x < SHARE_WIDTH; x++) {
    const t = Math.max(0, Math.min(1, (x - 250) / 440));
    const opacity = Math.round(255 * (1 - t*t*(3 - 2*t)));
    for (let y = 0; y < SHARE_HEIGHT; y++) blurred[(y*SHARE_WIDTH + x)*4 + 3] = opacity;
  }
  const words = title.trim().split(/\s+/);
  const titleLines = [""];
  for (const word of words) {
    const next = [titleLines.at(-1), word].filter(Boolean).join(" ");
    if (Array.from(next).length > 23 && titleLines[0]) {
      if (titleLines.length === 2) {
        titleLines[1] = clip(next + "…", 24);
        break;
      }
      titleLines.push(clip(word, 23));
    } else {
      titleLines[titleLines.length - 1] = clip(next, 23);
    }
  }
  const lines = gallery ? ["Curated art", "every day"] : titleLines;
  const ink = "#fffdf2";
  const type = new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", color: ink, fontFamily: "Source Serif 4" }}>
      <div style={{ display: "flex", position: "absolute", left: 61, top: 53, color: ink, width: 40, height: 33 }}>
        <TrameMark width={40} height={33} />
      </div>
      <div style={{ display: "flex", position: "absolute", left: 111, top: 47, fontSize: 32 }}>Toiles</div>
      <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 64, top: gallery ? 179 : 243, width: gallery ? 570 : 540, fontSize: gallery ? 84 : 48, lineHeight: 1.06 }}>
        {lines.map((line, i) => <div key={i} style={{ display: "flex" }}>{line}</div>)}
      </div>
      {gallery && <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 68, top: 404, fontSize: 24 }}>
        <div>Toiles curates atmospheric art for</div>
        <div>your desktop wallpaper.</div>
      </div>}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", position: "absolute", right: 64, bottom: 20, maxWidth: 1050 }}>
        <div style={{ fontSize: 24 }}>{clip(title, 62)}</div>
        <div style={{ fontSize: 18 }}>{clip(credit, 110)}</div>
      </div>
    </div>,
    { width: SHARE_WIDTH, height: SHARE_HEIGHT, fonts: [{ name: "Source Serif 4", data: await shareFont(), weight: 400, style: "normal" }] },
  );
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <defs><linearGradient id="t"><stop stop-color="#142017" stop-opacity=".94"/><stop offset=".31" stop-color="#142017" stop-opacity=".81"/><stop offset=".65" stop-color="#142017" stop-opacity="0"/></linearGradient>
    <linearGradient id="b" x2="0%" y2="100%"><stop offset=".68" stop-color="#111911" stop-opacity="0"/><stop offset="1" stop-color="#111911" stop-opacity=".86"/></linearGradient></defs>
    <path d="M0 0h1200v630H0z" fill="url(#t)"/><path d="M0 0h1200v630H0z" fill="url(#b)"/>
    </svg>`);
  return sharp(backdrop).composite([
    { input: blurred, raw: { width: SHARE_WIDTH, height: SHARE_HEIGHT, channels: 4 } },
    { input: svg },
    { input: Buffer.from(await type.arrayBuffer()) },
  ]).jpeg({quality: 84}).toBuffer();
}
