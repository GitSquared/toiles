import { timingSafeEqual } from "node:crypto";
import { start } from "workflow/api";
import { blobEnabled } from "../../../../lib/catalog";
import { collectPaintings } from "../../../../workflows/collect-paintings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return new Response("Not found", { status: 404 });
  const expected = Buffer.from(`Bearer ${secret}`);
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!blobEnabled()) return new Response("Catalog storage is not configured", { status: 503 });
  const day = new Date().toISOString().slice(0, 10);
  const run = await start(collectPaintings, [day]);
  return Response.json({ accepted: true, runId: run.runId }, { status: 202 });
}
