import { start } from "workflow/api";
import { checkCronRequest, utcToday } from "../../../../lib/cron";
import { gatewayAvailable } from "../../../../lib/curate";
import { planPaintingOperation, type PaintingOperation } from "../../../../lib/painting-cron";
import { backfillOriginals } from "../../../../workflows/backfill-originals";
import { backfillBlurHashes } from "../../../../workflows/backfill-blurhash";
import { backfillPaletteLabels } from "../../../../workflows/backfill-labels";
import { collectPaintings } from "../../../../workflows/collect-paintings";
import { compareCuratorsForDay } from "../../../../workflows/compare-curators";
import { proposePaintings } from "../../../../workflows/propose-paintings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function dispatch(operation: PaintingOperation) {
  if ("error" in operation) return new Response(operation.error, { status: 400 });
  if (operation.task !== "labels" && operation.task !== "blurhash" && operation.task !== "originals" && !gatewayAvailable()) {
    return new Response("Curator model access is not configured", { status: 503 });
  }
  switch (operation.task) {
    case "weekly": {
      const run = await start(collectPaintings, [operation.day, { automatic: true }]);
      return Response.json({ accepted: true, task: "weekly", runId: run.runId }, { status: 202 });
    }
    case "propose": {
      const run = await start(proposePaintings, [operation.day, operation.mode ?? "launch"]);
      return Response.json({ accepted: true, task: "propose", runId: run.runId }, { status: 202 });
    }
    case "originals": {
      const run = await start(backfillOriginals, [operation.ids, operation.apply]);
      return Response.json({ accepted: true, task: "originals", runId: run.runId }, { status: 202 });
    }
    case "blurhash": {
      const run = await start(backfillBlurHashes, []);
      return Response.json({ accepted: true, task: "blurhash", runId: run.runId }, { status: 202 });
    }
    case "labels": {
      const run = await start(backfillPaletteLabels, []);
      return Response.json({ accepted: true, task: "labels", runId: run.runId }, { status: 202 });
    }
    case "compare": {
      const run = await start(compareCuratorsForDay, [operation.day]);
      return Response.json({ accepted: true, task: "compare", runId: run.runId }, { status: 202 });
    }
    case "publish": {
      const { day, seed, approvedImages, retry, cruise } = operation;
      const run = await start(collectPaintings, [day, { seed, approvedImages, ...(retry ? { retry: true } : {}), ...(cruise ? { cruise: true } : {}) }]);
      return Response.json({ accepted: true, seeded: true, retry, runId: run.runId }, { status: 202 });
    }
  }
}

export async function GET(request: Request) {
  const rejected = checkCronRequest(request);
  return rejected ?? dispatch(planPaintingOperation("GET", utcToday()));
}

export async function POST(request: Request) {
  const rejected = checkCronRequest(request);
  if (rejected) return rejected;
  const body: unknown = await request.json().catch(() => null);
  return dispatch(planPaintingOperation("POST", utcToday(), body));
}
