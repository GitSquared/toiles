// Source-qualified IDs explicitly declined for this collection. Keep the
// underlying catalog records and images so removing an entry is reversible.
const excludedIds = new Set([
  "cma-147016", // Virgin and Child in a Landscape
  "cma-98000", // Beach Scene
  "met-439343", // Copenhagen Harbor by Moonlight
]);

export function isEditoriallyExcluded(id: string): boolean {
  return excludedIds.has(id);
}

export function visiblePaintings<T extends { id: string }>(paintings: T[]): T[] {
  return paintings.filter(({ id }) => !isEditoriallyExcluded(id));
}
