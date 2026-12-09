import { timingSafeEqual } from "node:crypto";
import { start } from "workflow/api";
import { blobEnabled } from "../../../../lib/catalog";
import { gatewayAvailable } from "../../../../lib/curate";
import { MAX_BATCH, PAINTING_ID } from "../../../../lib/paintings";
import { backfillPaletteLabels } from "../../../../workflows/backfill-labels";
import { collectPaintings } from "../../../../workflows/collect-paintings";
import { compareCuratorsForDay } from "../../../../workflows/compare-curators";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

// A one-off batch is a bounded list of source-qualified ids. It can never
// exceed the shared cap, and each id must be one this app can address.
function parseSeed(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_BATCH) return null;
  if (!value.every((id) => typeof id === "string" && PAINTING_ID.test(id))) return null;
  return [...new Set(value as string[])];
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) return new Response("Not found", { status: 404 });
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  if (!blobEnabled()) return new Response("Catalog storage is not configured", { status: 503 });
  const run = await start(collectPaintings, [today(), {}]);
  return Response.json({ accepted: true, runId: run.runId }, { status: 202 });
}

// The same authenticated workflow handles the one-off seed batch, an explicit
// retry of a failed week, the label backfill, and the curator comparison.
// Nothing here widens the caps.
export async function POST(request: Request) {
  if (!process.env.CRON_SECRET) return new Response("Not found", { status: 404 });
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  if (!blobEnabled()) return new Response("Catalog storage is not configured", { status: 503 });
  const body = await request.json().catch(() => null) as
    { task?: unknown; seed?: unknown; retry?: unknown; day?: unknown } | null;
  const day = typeof body?.day === "string" && DAY.test(body.day) ? body.day : today();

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
