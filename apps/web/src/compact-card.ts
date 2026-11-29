/** Rank the read-only facts once for a set of rows, without changing table order. */
export function compactCardFacts<T>(
  columns: readonly T[],
  priority?: (column: T) => number,
): (column: T) => string {
  const ranked = priority
    ? [...columns].sort((left, right) => priority(left) - priority(right))
    : columns;
  const shown = ranked.slice(0, 3);
  return (column) => {
    const index = shown.indexOf(column);
    return ` data-card-slot="${index < 0 ? 'rest' : `fact-${index + 1}`}"`;
  };
}
