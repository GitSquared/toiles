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
  "wellcome-vdqakhyc", // December 31 daily pick: monochrome landscape by Matsuzaki
  "cma-136296", // Extreme scroll aspect ratio
  // December 29, 2026: decoded stored scans below the 2560×1440 wallpaper floor.
  // Reconsider these IDs only if a better original becomes available.
  "cma-119717", // 3400×1405
  "cma-125093", // 1233×893
  "cma-125236", // 1263×691
  "cma-128363", // 1263×588
  "cma-136911", // 900×554
  "cma-140338", // 1263×711
  "cma-142394", // 1191×893
  "cma-143272", // 1235×893
  "cma-148365", // 1263×857
  "cma-152006", // 1166×893
  "cma-154962", // 1047×893
  "cma-92936", // 900×689
  "cma-98043", // 1263×678
  "nms-150967", // 1920×792
  "nms-17176", // 1920×1428
  "nms-18218", // 1920×1434
  "nms-18455", // 1920×1451
  "nms-20956", // 1920×1408
  "nms-21817", // 1920×1281
  "nms-21879", // 1920×1484
  "nms-23844", // 1920×1632
  "smk-1215", // 1600×1129
  "smk-3680", // 1600×747
  "smk-3771", // 1600×1209
  "smk-397", // 1280×1072
  "smk-963", // 1600×1152
  "staedel-1144", // 1024×754
  "staedel-1272", // 1024×900
  "staedel-1433", // 1024×716
  "staedel-1559", // 1024×648
  "staedel-18", // 1024×788
  "staedel-1821", // 1024×743
  "staedel-19", // 1024×786
  "staedel-2349", // 1024×755
  "staedel-754", // 1024×853
  "staedel-875", // 1024×662
  "tepapa-38773", // 1000×572
  "tepapa-41318", // 1000×599
]);

export function isEditoriallyExcluded(id: string): boolean {
  return excludedIds.has(id);
}

export function visiblePaintings<T extends { id: string }>(paintings: T[]): T[] {
  return paintings.filter(({ id }) => !isEditoriallyExcluded(id));
}
