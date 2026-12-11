import { MAX_BATCH, PAINTING_ID } from "./paintings";
import { isUtcDay, type ProposalMode } from "./proposals";
import { weekOf } from "./schedule";
import { parseApprovedImages, type ApprovedImages } from "./reviewed-seed";

export type PaintingOperation =
  | { task: "weekly"; day: string }
  | { task: "propose"; day: string; mode?: ProposalMode }
  | { task: "compare"; day: string }
  | { task: "labels" }
  | { task: "blurhash" }
  | { task: "originals"; ids: string[]; apply: boolean }
  | { task: "publish"; day: string; seed: string[]; approvedImages: ApprovedImages; retry: boolean; cruise?: true }
  | { error: string };

// The authenticated schedule publishes via the weekly Curator. Explicit
// operator-supplied seeds are still required to pin every source image.
export function planPaintingOperation(method: "GET" | "POST", today: string, value?: unknown): PaintingOperation {
  if (method === "GET") return { task: "weekly", day: today };
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Invalid request" };

  const body = value as { task?: unknown; ids?: unknown; apply?: unknown; seed?: unknown; approvedImages?: unknown; retry?: unknown; day?: unknown; mode?: unknown };
  if (body.task === "labels") return { task: "labels" };
  if (body.task === "blurhash") return { task: "blurhash" };
  if (body.task === "originals") {
    if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 10
      || !body.ids.every((id) => typeof id === "string" && PAINTING_ID.test(id))
      || (body.apply !== undefined && typeof body.apply !== "boolean")) return { error: "Invalid originals batch" };
    return { task: "originals", ids: [...new Set(body.ids as string[])], apply: body.apply === true };
  }
  if (body.task !== undefined && body.task !== "propose" && body.task !== "compare") {
    return { error: "Unknown painting task" };
  }
  if (body.day !== undefined && (typeof body.day !== "string" || !isUtcDay(body.day))) {
    return { error: "Invalid UTC painting day" };
  }
  const day = (body.day ?? today) as string;
  if (body.mode !== undefined && body.mode !== "cruise") return { error: "Unknown painting mode" };
  const cruise = body.mode === "cruise";
  if (cruise && (day > today || weekOf(day) !== weekOf(today))) {
    return { error: "Cruise day must be in the current UTC week" };
  }
  if (body.task === "compare") {
    return cruise ? { error: "Comparison does not have a cruise mode" } : { task: "compare", day };
  }
  if (body.task === "propose") return { task: "propose", day, ...(cruise ? { mode: "cruise" as const } : {}) };

  if (!Array.isArray(body.seed) || !body.seed.length || body.seed.length > MAX_BATCH
    || !body.seed.every((id) => typeof id === "string" && PAINTING_ID.test(id))) {
    return { error: "An approved seed batch is required" };
  }
  const seed = [...new Set(body.seed as string[])];
  const approvedImages = parseApprovedImages(seed, body.approvedImages);
  if (!approvedImages) return { error: "Pin the reviewed source image URL for every seeded work" };
  return { task: "publish", day, seed, approvedImages, retry: body.retry === true, ...(cruise ? { cruise: true as const } : {}) };
}
