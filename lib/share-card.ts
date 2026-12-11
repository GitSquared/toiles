import sharp from "sharp";

export const SHARE_WIDTH = 1200;
export const SHARE_HEIGHT = 630;

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]!));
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
  const top = gallery ? 268 : 313;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <defs><linearGradient id="t"><stop stop-color="#142017" stop-opacity=".94"/><stop offset=".31" stop-color="#142017" stop-opacity=".81"/><stop offset=".65" stop-color="#142017" stop-opacity="0"/></linearGradient>
    <linearGradient id="b" x2="0%" y2="100%"><stop offset=".68" stop-color="#111911" stop-opacity="0"/><stop offset="1" stop-color="#111911" stop-opacity=".86"/></linearGradient></defs>
    <path d="M0 0h1200v630H0z" fill="url(#t)"/><path d="M0 0h1200v630H0z" fill="url(#b)"/>
    <path d="M68 85V68a12 12 0 0 1 24 0v17z M68 77h24" stroke="#fffdf2" stroke-width="2" fill="none"/>
    <text x="104" y="84" font-size="32" fill="#fffdf2" font-family="serif" font-weight="700">Toiles</text>
    ${lines.map((l,i) => `<text x="64" y="${top + i*92}" font-family="serif" font-size="${gallery ? 89 : 49}" font-weight="400" fill="#fffdf2">${xml(l)}</text>`).join("")}
    ${gallery ? '<text x="68" y="429" fill="#fffdf2" font-family="sans-serif" font-size="23">Toiles curates atmospheric art for</text><text x="68" y="460" fill="#fffdf2" font-family="sans-serif" font-size="23">your desktop wallpaper.</text>' : ""}
    <text x="1136" y="575" text-anchor="end" fill="#fffdf2" font-family="serif" font-size="22">${xml(clip(title, 62))}</text>
    <text x="1136" y="604" text-anchor="end" fill="#fffdf2" font-family="sans-serif" font-size="15">${xml(clip(credit, 110))}</text>
    </svg>`);
  return sharp(backdrop).composite([
    { input: blurred, raw: { width: SHARE_WIDTH, height: SHARE_HEIGHT, channels: 4 } },
    { input: svg },
  ]).jpeg({quality: 84}).toBuffer();
}
