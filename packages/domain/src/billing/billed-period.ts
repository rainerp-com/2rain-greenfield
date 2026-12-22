/**
 * BOOKING-EDGES-1 (N5): the period of a billed line in words. Time billed by
 * use is charged from the hand-over to the return, while the line is keyed by
 * the agreed start; a person reads when it was really out, with the agreed
 * time beside it where the two differ. It takes no amount and gives none.
 */
export interface BilledUse {
  /** The hand-over and the return; null while it is still out. */
  readonly start: string;
  readonly end: string | null;
  /** The record's own agreed end; null when it has none. */
  readonly agreedEnd: string | null;
}

/** The line's From and To, as `wall` writes an instant (to the minute). */
export function billedPeriodWords(
  line: { readonly periodStart: string; readonly periodEnd: string },
  use: BilledUse | undefined,
  wall: (instant: string) => string,
): readonly [string, string] {
  const at = Date.parse;
  const [from, to] = [wall(line.periodStart), wall(line.periodEnd)];
  if (!use) return [from, to];
  const beside = (real: string, agreed: string) =>
    real === agreed ? real : `${real} (agreed ${agreed})`;
  const startsHere =
    at(use.start) > at(line.periodStart) && at(use.start) < at(line.periodEnd);
  // The line the return falls in. Billed on to a later agreed end, it says
  // when it came back; billed to the return, it says what was agreed.
  const endsHere =
    use.end !== null &&
    at(use.end) > at(line.periodStart) &&
    at(use.end) <= at(line.periodEnd);
  const back = endsHere ? wall(use.end!) : to;
  return [
    startsHere ? beside(wall(use.start), from) : from,
    back !== to
      ? beside(back, to)
      : endsHere && use.agreedEnd !== null
        ? beside(to, wall(use.agreedEnd))
        : to,
  ];
}
