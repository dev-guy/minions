// Fuzzy matching for filters: the query's characters must appear in order,
// ignoring case and spaces, so "mnx" matches "minions-ex".

// The indexes in `text` that match `query`, or null when it doesn't match.
// A contiguous match is preferred; otherwise each character is taken as early
// as possible.
export function fuzzyMatch(text: string, query: string): number[] | null {
  const needle = query.toLowerCase().replace(/\s+/g, "");
  if (!needle) return [];
  const haystack = text.toLowerCase();
  const start = haystack.indexOf(needle);
  if (start >= 0) return [...needle].map((_, i) => start + i);
  const indexes: number[] = [];
  let from = 0;
  for (const char of needle) {
    const index = haystack.indexOf(char, from);
    if (index < 0) return null;
    indexes.push(index);
    from = index + 1;
  }
  return indexes;
}

export function fuzzyMatches(text: string, query: string): boolean {
  return fuzzyMatch(text, query) !== null;
}

// The texts that match, best first: tighter, earlier matches, then by name.
export function fuzzyRank(texts: string[], query: string): string[] {
  return texts
    .flatMap((text) => {
      const indexes = fuzzyMatch(text, query);
      if (!indexes) return [];
      const span = indexes.length
        ? indexes[indexes.length - 1] - indexes[0]
        : 0;
      return [{ text, span, start: indexes[0] ?? 0 }];
    })
    .sort(
      (a, b) =>
        a.span - b.span ||
        a.start - b.start ||
        a.text.localeCompare(b.text, undefined, { numeric: true }),
    )
    .map(({ text }) => text);
}

// A filter over `names`: text equal to one of them (ignoring case) keeps only
// that name, as when it was picked from suggestions; other text matches fuzzily.
export function nameMatcher(
  names: string[],
  query: string,
): (name: string) => boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return () => true;
  if (names.some((name) => name.toLowerCase() === needle))
    return (name) => name.toLowerCase() === needle;
  return (name) => fuzzyMatches(name, needle);
}
