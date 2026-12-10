// Museum marks are the small round badges that identify where a painting comes
// from. A mark is only ever an icon the museum itself publishes, listed by hand
// below with where it came from; nothing is guessed from a host or fetched from
// a generated favicon URL. A source with no verified icon falls back to its
// initials, which also covers a slow or offline connection and an image error.
export interface MuseumMark {
  /** A verified official icon published by the museum itself, if one exists. */
  readonly iconUrl?: string;
}

export const MUSEUM_MARKS: Record<string, MuseumMark> = {
  cma: {
    // The Cleveland Museum of Art's own apple-touch-icon, from the
    // <link rel="apple-touch-icon"> it serves on clevelandart.org.
    iconUrl: "https://www.clevelandart.org/images/apple-touch-icon-180x180.png",
  },
  nga: {
    // The museum asks not to reuse its logo; use a neutral initial badge.
  },
  met: {
    // The Met publishes no usable site icon, so its mark uses initials.
  },
};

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
