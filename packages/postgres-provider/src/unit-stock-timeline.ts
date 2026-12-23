/**
 * HIRE-CORRECT-1: what stock has to be told so that it says of a booked unit
 * what its booking says of its use, at every moment.
 *
 * Nothing that stands is changed or taken out: a stretch in which stock is
 * wrong gets a transfer where it begins and one where it ends. Stock counts in
 * order of time and, at one moment, in the order written; so a stretch that
 * runs up to a transfer that stands closes one millisecond before it, and the
 * unit is never twice away or twice at home. `booking_stock_true` (0272) asks
 * the same at commit, from the transfers themselves.
 */
export interface StockStep {
  readonly out: boolean;
  readonly at: string;
}
export interface UnitUse {
  readonly start: string;
  /** Null while it is out. */
  readonly end: string | null;
}
export interface StockStretch {
  /** What begins it: the unit goes out, or it comes back. */
  readonly phase: 'out' | 'back';
  readonly from: string;
  /** What ends it is the opposite; null when nothing does, up to now. */
  readonly until: string | null;
}

/** `steps` in the order stock counts them; `uses` as they are to be. */
export function stretchesToCorrect(
  steps: readonly StockStep[],
  uses: readonly UnitUse[],
): StockStretch[] {
  const out = uses
    .map((use) => [
      Date.parse(use.start),
      use.end === null ? Infinity : Date.parse(use.end),
    ])
    .sort((a, b) => a[0]! - b[0]!) as [number, number][];
  // Where it is at home: before, between and after the times it is out.
  const home = [
    -Infinity,
    ...out.flat().filter((at) => at !== Infinity),
    ...(out.at(-1)?.[1] === Infinity ? [] : [Infinity]),
  ].reduce<[number, number][]>(
    (all, at, i, edges) =>
      i % 2 === 0 && edges[i + 1] !== undefined
        ? [...all, [at, edges[i + 1]!]]
        : all,
    [],
  );
  const told = [
    { out: false, at: -Infinity },
    ...steps.map((s) => ({ out: s.out, at: Date.parse(s.at) })),
  ];
  return told.flatMap((now, i) => {
    const next = told[i + 1]?.at ?? Infinity;
    return (now.out ? home : out).flatMap(([from, until]) => {
      const begins = Math.max(from, now.at);
      const ends = until >= next && next !== Infinity ? next - 1 : until;
      if (begins >= ends) return [];
      return [
        {
          phase: now.out ? ('back' as const) : ('out' as const),
          from: new Date(begins).toISOString(),
          until: ends === Infinity ? null : new Date(ends).toISOString(),
        },
      ];
    });
  });
}
