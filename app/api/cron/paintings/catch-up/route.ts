import { start } from "workflow/api";
import { readStoredCatalog } from "../../../../../lib/catalog";
import { checkCronRequest, utcToday } from "../../../../../lib/cron";
import { visiblePaintings } from "../../../../../lib/editorial";
import { catchUpStopReason } from "../../../../../lib/schedule";
import { collectPaintings } from "../../../../../workflows/collect-paintings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const rejected = checkCronRequest(request);
  if (rejected) return rejected;

  const day = utcToday();
  const { catalog } = await readStoredCatalog();
  const count = visiblePaintings(catalog.paintings).length;
  const reason = catchUpStopReason(catalog, day);
  // No workflow or model spend for already-completed or terminal catches.
  // The workflow checks the same budget again, and claims ownership with CAS.
  if (reason) return Response.json({ accepted: false, day, count, reason });
  const run = await start(collectPaintings, [day, { catchUp: true }]);
  return Response.json({ accepted: true, day, count, runId: run.runId }, { status: 202 });
}
