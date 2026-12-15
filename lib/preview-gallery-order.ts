import { createHash } from "node:crypto";

const parisDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

export function previewGallerySeed(environment = process.env.VERCEL_ENV, now = new Date()): string | undefined {
  return environment === "preview" || environment === "production" ? parisDay.format(now) : undefined;
}

export function previewGalleryOrder<T extends { id: string }>(paintings: T[], seed?: string): T[] {
  if (!seed) return paintings;
  return paintings.map(painting => ({
    painting, rank: createHash("sha256").update(seed).update(":").update(painting.id).digest("hex"),
  })).sort((a, b) => a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0).map(({ painting }) => painting);
}
