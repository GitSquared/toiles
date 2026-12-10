import { start } from "workflow/api";
import { checkCronRequest, utcToday } from "../../../../lib/cron";
import { gatewayAvailable } from "../../../../lib/curate";
import { MAX_BATCH, PAINTING_ID } from "../../../../lib/paintings";
import { isUtcDay } from "../../../../lib/proposals";
import { backfillPaletteLabels } from "../../../../workflows/backfill-labels";
import { collectPaintings } from "../../../../workflows/collect-paintings";
import { compareCuratorsForDay } from "../../../../workflows/compare-curators";
import { proposePaintings } from "../../../../workflows/propose-paintings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// A one-off batch is a bounded list of source-qualified ids. It can never
// exceed the shared cap, and each id must be one this app can address.
function parseSeed(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_BATCH) return null;
  if (!value.every((id) => typeof id === "string" && PAINTING_ID.test(id))) return null;
  return [...new Set(value as string[])];
}

export async function GET(request: Request) {
  const rejected = checkCronRequest(request);
  if (rejected) return rejected;
  const run = await start(collectPaintings, [utcToday(), {}]);
  return Response.json({ accepted: true, runId: run.runId }, { status: 202 });
}

// The same authenticated workflow handles the one-off seed batch, an explicit
// retry of a failed week, the label backfill, and the curator comparison.
// Nothing here widens the caps.
export async function POST(request: Request) {
  const rejected = checkCronRequest(request);
  if (rejected) return rejected;
  const body = await request.json().catch(() => null) as
    { task?: unknown; seed?: unknown; retry?: unknown; day?: unknown } | null;
  const day = typeof body?.day === "string" && DAY.test(body.day) ? body.day : utcToday();

  if (body?.task === "propose") {
    if (body.day !== undefined && (typeof body.day !== "string" || !isUtcDay(body.day))) {
      return new Response("Invalid UTC proposal day", { status: 400 });
    }
    const run = await start(proposePaintings, [day]);
    return Response.json({ accepted: true, task: "propose", runId: run.runId }, { status: 202 });
  }
  if (body?.task === "labels") {
    const run = await start(backfillPaletteLabels, []);
    return Response.json({ accepted: true, task: "labels", runId: run.runId }, { status: 202 });
  }
  if (body?.task === "compare") {
    if (!gatewayAvailable()) return new Response("Curator model access is not configured", { status: 503 });
    const run = await start(compareCuratorsForDay, [day]);
    return Response.json({ accepted: true, task: "compare", runId: run.runId }, { status: 202 });
  }

  const seed = body?.seed === undefined ? undefined : parseSeed(body.seed);
  if (body?.seed !== undefined && seed === null) return new Response("Invalid seed batch", { status: 400 });
  const options = { ...(seed ? { seed } : {}), ...(body?.retry === true ? { retry: true } : {}) };
  const run = await start(collectPaintings, [day, options]);
  return Response.json({ accepted: true, seeded: Boolean(seed), retry: body?.retry === true, runId: run.runId }, { status: 202 });
}
