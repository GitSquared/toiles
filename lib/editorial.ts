// Source-qualified IDs explicitly declined for this collection. Keep the
// underlying catalog records and images so removing an entry is reversible.
const excludedIds = new Set([
  "cma-147016", // Virgin and Child in a Landscape
  "cma-98000", // Beach Scene
  "met-439343", // Copenhagen Harbor by Moonlight
  "cma-135964", // Text-heavy scroll
  "met-36090", // Text dominates the composition
  "smk-398", // Frame and calibration target visible
  "smk-3672", // Blurry monochrome reproduction, not suitable as a wallpaper
  "cma-136296", // Extreme scroll aspect ratio
]);

export function isEditoriallyExcluded(id: string): boolean {
  return excludedIds.has(id);
}

export function visiblePaintings<T extends { id: string }>(paintings: T[]): T[] {
  return paintings.filter(({ id }) => !isEditoriallyExcluded(id));
}
