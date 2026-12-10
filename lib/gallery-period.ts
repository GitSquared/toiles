function ordinal(number: number) {
  const end = number % 100;
  const ending = end >= 11 && end <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[number % 10] ?? "th");
  return `${number}${ending}`;
}

export function periodName(period: string) {
  return period === "undated" ? "Undated or uncertain" : `${ordinal(Number(period))} century`;
}

function romanNumber(value: string) {
  const numerals: Record<string, number> = { I: 1, V: 5, X: 10 };
  let result = 0;
  let previous = 0;
  for (const character of [...value.toUpperCase()].reverse()) {
    const number = numerals[character];
    if (!number) return 0;
    result += number < previous ? -number : number;
    previous = number;
  }
  return result;
}

function centuryRange(start: number, end: number) {
  const min = Math.min(start, end);
  const max = Math.max(start, end);
  if (!Number.isInteger(min) || min < 1 || max > 30 || max - min > 3) return ["undated"];
  return Array.from({ length: max - min + 1 }, (_, step) => String(min + step));
}

const century = (year: number) => Math.ceil(year / 100);

/** Interpret museum date labels without inventing exact dates or movements.
 * A securely described range belongs to each century it overlaps. An
 * approximate single year goes in its stated century, not a guessed range.
 */
export function periodsOf(date: string | null | undefined): string[] {
  const label = date?.trim() ?? "";
  if (!label || /\b(?:B\.?C\.?E?\.?|av\.?\s+(?:J\.?[- ]?C\.?|n\.\s*è))\b/i.test(label)) return ["undated"];
  // 17th–18th century / XVIIe–XVIIIe siècle: the unit can follow both numbers.
  const explicit = /(?:(\d{1,2}|[IVX]{1,6})\s*(?:st|nd|rd|th|e|er|ème|eme|\.)?\s*(?:[-–—/]|\b(?:to|or|and)\b)\s*\s*)?(\d{1,2}|[IVX]{1,6})\s*(?:st|nd|rd|th|e|er|ème|eme|\.)?\s*(?:-\s*)?(?:centur(?:y|ies)|siècle|siecle|Jahrhundert)\b/i.exec(label);
  if (explicit) {
    const parse = (value: string) => /^\d+$/.test(value) ? Number(value) : romanNumber(value);
    const end = parse(explicit[2]!);
    return centuryRange(explicit[1] ? parse(explicit[1]) : end, end);
  }

  // YYYY–YY, including across 1700 as in 1698–02. Long endpoints are below.
  const compact = /\b([1-2][0-9]{3})\s*[-–—/]\s*([0-9]{2})(?!\d)/.exec(label);
  if (compact) {
    const start = Number(compact[1]);
    let end = Math.floor(start / 100) * 100 + Number(compact[2]);
    if (end < start) end += 100;
    return centuryRange(century(start), century(end));
  }
  const years = [...label.matchAll(/\b([1-2][0-9]{3})(s)?\b/gi)];
  if (years.length === 0 || years.length > 2) return ["undated"];
  const values = years.map((match) => Number(match[1]) + (match[2] ? 1 : 0));
  return centuryRange(century(values[0]!), century(values.at(-1)!));
}
