import type { SourceId } from "./sources/source";

// Locally stored thumbnails of site icons officially published by each museum.
// These identify the source; they are not artwork or an endorsement.
export interface MuseumMark {
  readonly iconPath?: `/museum-marks/${SourceId}.png`;
  readonly monogram?: string;
}

export const MUSEUM_MARKS = {
  cma: { iconPath: "/museum-marks/cma.png" },
  rijks: { iconPath: "/museum-marks/rijks.png" },
  staedel: { iconPath: "/museum-marks/staedel.png" },
  wellcome: { iconPath: "/museum-marks/wellcome.png" },
  nms: { iconPath: "/museum-marks/nms.png" },
  nga: { iconPath: "/museum-marks/nga.png", monogram: "NGA" },
  met: { iconPath: "/museum-marks/met.png", monogram: "MET" },
  petitpalais: { iconPath: "/museum-marks/petitpalais.png", monogram: "PP" },
  saam: { iconPath: "/museum-marks/saam.png", monogram: "SAAM" },
  smk: { iconPath: "/museum-marks/smk.png", monogram: "SMK" },
  getty: { iconPath: "/museum-marks/getty.png", monogram: "GETTY" },
  fng: { monogram: "FNG" },
  tepapa: { iconPath: "/museum-marks/tepapa.png", monogram: "TP" },
  ycba: { iconPath: "/museum-marks/ycba.png", monogram: "YCBA" },
} as const satisfies Record<SourceId, MuseumMark>;

export function museumMark(sourceId: string): MuseumMark | undefined {
  return Object.hasOwn(MUSEUM_MARKS, sourceId) ? MUSEUM_MARKS[sourceId as SourceId] : undefined;
}

// Small words that would make every mark read the same; single letters (as in
// "Musée d'Orsay") are dropped the same way.
const CONNECTORS = new Set(["the", "of", "and", "for", "a", "an", "&"]);

/** Up to three initials, e.g. "The Cleveland Museum of Art" -> "CMA". */
export function museumInitials(name: string): string {
  const words = name
    .replace(/\(.*?\)/g, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const significant = words.filter(
    (word) => word.length > 1 && !CONNECTORS.has(word.toLowerCase()),
  );
  const chosen = (significant.length ? significant : words).slice(0, 3);
  return chosen.map((word) => word[0]!.toUpperCase()).join("") || "?";
}
