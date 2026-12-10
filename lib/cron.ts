import { timingSafeEqual } from "node:crypto";
import { blobEnabled } from "./catalog";

export function checkCronRequest(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return new Response("Not found", { status: 404 });
  const expected = Buffer.from(`Bearer ${secret}`);
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!blobEnabled()) return new Response("Catalog storage is not configured", { status: 503 });
  return null;
}

export function utcToday() {
  return new Date().toISOString().slice(0, 10);
}
