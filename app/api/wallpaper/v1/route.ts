import { readCatalogState } from "../../../../lib/catalog";
import { dailyWallpaper } from "../../../../lib/daily-wallpaper";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const headers = { "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  try {
    const { paintings, unavailable } = await readCatalogState();
    const manifest = !unavailable && dailyWallpaper(paintings);
    if (!manifest) return Response.json({ error: "Daily original unavailable" }, { status: 503, headers });
    return Response.json(manifest, { headers });
  } catch {
    return Response.json({ error: "Daily original unavailable" }, { status: 503, headers });
  }
}
