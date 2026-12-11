import { start } from "workflow/api";
import { checkCronRequest } from "../../../../../lib/cron";
import { backfillOriginals } from "../../../../../workflows/backfill-originals";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Short-lived, explicitly operator-invoked migration schedules.
export async function GET(request: Request, context: { params: Promise<{ batch: string }> }) {
  const rejected = checkCronRequest(request);
  if (rejected) return rejected;
  const { batch } = await context.params;
  if (process.env.VERCEL_ENV !== "production" || !["marine", "library"].includes(batch)) {
    return new Response("Not found", { status: 404 });
  }
  const run = await start(backfillOriginals, [batch === "marine" ? ["met-437587"] : "library", true]);
  return Response.json({ accepted: true, runId: run.runId }, { status: 202 });
}
