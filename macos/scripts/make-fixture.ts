import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { fixturePaintings } from "../../data/paintings";
import { dailyWallpaper } from "../../lib/daily-wallpaper";

// Synthetic pixels; no museum download, credentials, or live endpoint required.
async function main() {
const directory = resolve(process.argv[2] ?? "macos/.build/fixture");
const image = await sharp({ create: { width: 640, height: 400, channels: 3, background: "#456d72" } }).jpeg().toBuffer();
const manifest = dailyWallpaper([{
  ...fixturePaintings[0]!, title: "Synthetic integration fixture", width: 640, height: 400,
  imageRevision: createHash("sha256").update(image).digest("hex"), imageBytes: image.length,
}]);
if (!manifest) throw new Error("Fixture manifest unavailable");
await mkdir(directory, { recursive: true });
await writeFile(resolve(directory, "original.jpg"), image);
await writeFile(resolve(directory, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(directory);

}
main().catch(error => { console.error(error); process.exitCode = 1; });
