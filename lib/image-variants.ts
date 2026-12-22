// Keep gallery cards on their existing four cache variants; only the full-width
// hero needs larger responsive candidates for high-DPI and desktop displays.
export const CARD_WIDTHS = [384, 512, 768, 1024] as const;
export const HERO_WIDTHS = [...CARD_WIDTHS, 1600, 2048, 2560, 3840] as const;
export function cardImageUrl(original: string, width: typeof CARD_WIDTHS[number], origin = "") {
  return `${origin}/_next/image?url=${encodeURIComponent(original)}&w=${width}&q=75`;
}
export function cardImageSrcSet(original: string, origin = "") {
  return CARD_WIDTHS.map(width => `${cardImageUrl(original, width, origin)} ${width}w`).join(", ");
}
