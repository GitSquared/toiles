import { isEditoriallyExcluded } from "./editorial";

type HashablePainting = { id: string; blurHash?: string };

export function missingPaintingHashes<T extends HashablePainting>(paintings: T[], only?: ReadonlySet<string>) {
  return paintings.filter(({ id, blurHash }) => !blurHash && !isEditoriallyExcluded(id) && (!only || only.has(id)));
}

export function withPaintingHashes<T extends HashablePainting>(paintings: T[], hashes: ReadonlyMap<string, string>) {
  let added = 0;
  const updated = paintings.map((painting) => {
    const blurHash = hashes.get(painting.id);
    if (!blurHash || painting.blurHash || isEditoriallyExcluded(painting.id)) return painting;
    added++;
    return { ...painting, blurHash };
  });
  return { paintings: updated, added };
}
