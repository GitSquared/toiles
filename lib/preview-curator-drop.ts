import { z } from "zod";

const origin = "https://toiles.gaby.dev";
const maxBytes = 32 * 1024;
const paintingId = /^[a-z][a-z0-9]{0,23}-[A-Za-z0-9]{1,24}$/;
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const itemSchema = z.strictObject({
  id: z.string().regex(paintingId),
  title: z.string().trim().min(1).max(300),
  imageUrl: z.string().max(200),
  href: z.string().max(100),
}).refine(({ id, imageUrl, href }) => {
  const imageBase = `${origin}/api/art/${id}`;
  return href === `${origin}/paintings/${id}` && (
    imageUrl === imageBase ||
    (imageUrl.startsWith(imageBase + "/") && /^[a-f0-9]{64}$/.test(imageUrl.slice(imageBase.length + 1)))
  );
});
const responseSchema = z.strictObject({
  drop: z.strictObject({ day: isoDay, paintings: z.array(itemSchema).min(1).max(15) }).nullable(),
});
export type PreviewCuratorDrop = NonNullable<z.infer<typeof responseSchema>["drop"]>;

// Reuse a public snapshot's placeholder only for the exact published scan.
export function matchingPublishedPainting<T extends { id: string; imageUrl: string; blurHash?: string }>(
  item: PreviewCuratorDrop["paintings"][number], catalog: readonly T[],
): T | undefined {
  return catalog.find(painting => painting.id === item.id && painting.imageUrl === item.imageUrl && painting.blurHash);
}

export function previewRailImage(item: PreviewCuratorDrop["paintings"][number], width: 384 | 512 | 768 | 1024 = 384): string {
  const validated = itemSchema.parse(item);
  const pathname = new URL(validated.imageUrl).pathname;
  return `${origin}/_next/image?url=${encodeURIComponent(pathname)}&w=${width}&q=75`;
}

async function boundedJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing published drop body");
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let text = "";
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("Published drop payload exceeds limit");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

// A fixed public route so protected preview deployments need no Blob token.
// Never feed production tokens, a user-supplied URL, or cookies to this request.
export async function readPreviewCuratorDrop(
  environment = process.env.VERCEL_ENV,
  fetcher = fetch,
): Promise<PreviewCuratorDrop | undefined> {
  if (environment !== "preview") return undefined;
  try {
    const response = await fetcher(`${origin}/api/curator/latest`, {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) return undefined;
    const parsed = responseSchema.safeParse(await boundedJson(response));
    return parsed.success ? parsed.data.drop ?? undefined : undefined;
  } catch {
    return undefined;
  }
}

