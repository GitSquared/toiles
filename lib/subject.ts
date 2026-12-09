// A conservative subject reading of museum metadata. It is deliberately
// narrow: a work is called a landscape only when the metadata says so, called
// people-first when the metadata names a person or a figure, and left unknown
// otherwise. An unknown subject is never treated as a landscape, so the
// deterministic path skips it rather than guessing from the title.
//
// It runs on the museum's own words (a title, a tag, a genre term). It is
// evidence, not a classifier, and it never overrules a source's rights rule.
export type Subject = "landscape" | "people" | "unknown";

// A person or a figure is the subject. Checked first, so "Virgin and Child in a
// Landscape" is people-first even though it also names a landscape.
const PEOPLE = [
  "portrait", "portraits", "portraiture", "self-portrait",
  "madonna", "virgin", "child", "children", "infant", "baby",
  "christ", "saint", "saints", "angel", "angels", "apostle", "apostles",
  "man", "men", "woman", "women", "boy", "girl", "family", "mother", "father",
  "peasant", "peasants", "soldier", "soldiers", "musician", "musicians",
  "dancer", "dancers", "dancing", "ballet", "nude", "nudes",
  "figure", "figures", "person", "persons", "people",
  "king", "queen", "prince", "princess", "emperor", "empress", "pope",
  "bishop", "knight", "lady", "ladies", "gentleman", "gentlemen",
  "adoration", "annunciation", "crucifixion", "deposition", "pieta",
  "nativity", "baptism", "martyrdom", "allegory", "bust",
];

// Landscape and light as the main subject. Ambiguous words are deliberately
// absent: "beach" and "scene" describe a genre too loosely (a beach scene is
// often people-first), so a title that only offers them stays unknown.
const LANDSCAPE = [
  "landscape", "landscapes", "seascape", "seascapes", "seashore",
  "coast", "coastal", "shore", "harbor", "harbour", "bay",
  "mountain", "mountains", "hill", "hills", "valley", "valleys", "vale",
  "dale", "glen", "river", "rivers", "stream", "creek", "lake", "lakes",
  "waterfall", "cascade", "forest", "forests", "wood", "woods", "wooded",
  "grove", "tree", "trees", "meadow", "meadows", "field", "fields",
  "pasture", "countryside", "garden", "gardens", "park",
  "sky", "skies", "cloud", "clouds", "sunset", "sunrise", "twilight",
  "dawn", "dusk", "horizon", "vista", "panorama", "cliff", "cliffs",
  "rock", "rocks", "rocky", "island", "marsh", "moor", "heath",
  "plain", "plains", "prairie", "desert", "snow", "winter", "autumn",
  "summer", "spring", "moonlight", "wilderness", "riverbank", "shoreline",
  "farmland", "estuary", "fjord", "glacier", "lakefront", "waterside", "waterway",
];

function escapeTerm(term: string) {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentions(text: string, terms: string[]) {
  return terms.some((term) => new RegExp(`\\b${escapeTerm(term)}\\b`).test(text));
}

export function classifySubject(...parts: Array<string | null | undefined>): Subject {
  const text = parts
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ")
    .toLowerCase();
  if (!text) return "unknown";
  if (mentions(text, PEOPLE)) return "people";
  if (mentions(text, LANDSCAPE)) return "landscape";
  return "unknown";
}
