import { compareCurators } from "../lib/curate";
import { collectCandidates } from "../lib/sources";

// A diagnostic, not a collection run: it ranks one fixed shortlist with both
// curator candidates and returns their picks and aggregate usage. It exists so
// the choice of default model is made from evidence, not asserted in a commit,
// and it never publishes anything.
export async function compareCuratorsForDay(day: string) {
  "use workflow";
  return await runComparison(day);
}

async function runComparison(day: string) {
  "use step";
  const candidates = await collectCandidates(day);
  return { day, results: await compareCurators(candidates, 4) };
}
