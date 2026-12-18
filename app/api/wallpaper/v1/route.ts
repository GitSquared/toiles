import { readCatalogState } from "../../../../lib/catalog";
import { dailyWallpaper } from "../../../../lib/daily-wallpaper";

import { displayedDailyPainting } from "../../../../lib/daily-selection";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const headers = { "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  try {
    const now = new Date();
    const state = await readCatalogState();
    const manifest = !state.unavailable && dailyWallpaper(displayedDailyPainting(state, now), now);
    if (!manifest) return Response.json({ error: "Daily original unavailable" }, { status: 503, headers });
    return Response.json(manifest, { headers });
  } catch {
    return Response.json({ error: "Daily original unavailable" }, { status: 503, headers });
  }
}
