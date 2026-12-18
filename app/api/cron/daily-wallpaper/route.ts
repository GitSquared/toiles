import { readCatalogForWrite, writeCatalog } from "../../../../lib/catalog";
import { checkCronRequest } from "../../../../lib/cron";
import { planDailyPicks } from "../../../../lib/daily-selection";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV === "preview") return new Response("Not found", { status: 404 });
  const rejected = checkCronRequest(request);
  if (rejected) return rejected;
  const now = new Date();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { catalog, etag } = await readCatalogForWrite();
    const dailyPicks = planDailyPicks(catalog, now);
    if (!dailyPicks) return new Response("No published originals available", { status: 503 });
    if (JSON.stringify(dailyPicks) === JSON.stringify(catalog.dailyPicks)) return Response.json({ dailyPicks });
    if (await writeCatalog({ ...catalog, dailyPicks }, etag)) return Response.json({ dailyPicks });
  }
  return new Response("Catalog changed; retry the schedule run", { status: 503 });
}
