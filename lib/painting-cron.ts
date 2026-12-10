import { MAX_BATCH, PAINTING_ID } from "./paintings";
import { isUtcDay } from "./proposals";
import { parseApprovedImages, type ApprovedImages } from "./reviewed-seed";

export type PaintingOperation =
  | { task: "propose" | "compare"; day: string }
  | { task: "labels" }
  | { task: "publish"; day: string; seed: string[]; approvedImages: ApprovedImages; retry: boolean }
  | { error: string };

// Until editorial review is finished, the weekly cron remains a discovery
// trigger only. Publication always requires explicitly supplied approved IDs.
export function planPaintingOperation(method: "GET" | "POST", today: string, value?: unknown): PaintingOperation {
  if (method === "GET") return { task: "propose", day: today };
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Invalid request" };

  const body = value as { task?: unknown; seed?: unknown; approvedImages?: unknown; retry?: unknown; day?: unknown };
  if (body.task === "labels") return { task: "labels" };
  if (body.task !== undefined && body.task !== "propose" && body.task !== "compare") {
    return { error: "Unknown painting task" };
  }
  if (body.day !== undefined && (typeof body.day !== "string" || !isUtcDay(body.day))) {
    return { error: "Invalid UTC painting day" };
  }
  const day = (body.day ?? today) as string;
  if (body.task === "propose" || body.task === "compare") return { task: body.task, day };

  if (!Array.isArray(body.seed) || !body.seed.length || body.seed.length > MAX_BATCH
    || !body.seed.every((id) => typeof id === "string" && PAINTING_ID.test(id))) {
    return { error: "An approved seed batch is required" };
  }
  const seed = [...new Set(body.seed as string[])];
  const approvedImages = parseApprovedImages(seed, body.approvedImages);
  if (!approvedImages) return { error: "Pin the reviewed source image URL for every seeded work" };
  return { task: "publish", day, seed, approvedImages, retry: body.retry === true };
}
