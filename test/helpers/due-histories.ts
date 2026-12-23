/**
 * SERVICE-DUE-1: histories of a meter as they really were, told to the
 * application the way people would, for the generated test.
 *
 * The model knows what the application cannot: the true moment of every
 * reading, the meter it was read from and what the meter really showed. It
 * holds no order of readings, no rule about a day and no refusal of its own:
 * the use since something was last done is what the stored readings of one
 * meter rose, in their true order, added up.
 */
import { plusDays } from './due-world.js';

export interface Moment {
  /** Its place in true time; days hold several. */
  readonly at: number;
  readonly day: string;
  readonly meter: number;
  /** The first reading of its meter. */
  readonly begins: boolean;
  readonly truth: number;
  typed: number;
  readonly job: boolean;
}

export function seeded(seed: number): (below: number) => number {
  let state = seed >>> 0;
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
}

/** One machine's true history, and the order in which people tell it. */
export function history(
  seed: number,
  today: string,
): {
  readonly first: number;
  readonly told: readonly Moment[];
  /** Told as it happened, not late and in another order. */
  readonly inOrder: boolean;
} {
  const any = seeded(seed);
  const first = 100 + any(400);
  let meter = 0;
  let shows = first;
  let day = -40;
  const slips = any(2) === 0;
  const moments: Moment[] = [];
  for (let at = 0; at < 9; at += 1) {
    // Half of the readings are on the day of the one before.
    if (any(2) === 0) day += 1 + any(3);
    if (at > 0 && any(4) === 0) {
      meter += 1;
      // A new meter, or a used one that shows more than the old one did.
      shows = any(3) === 0 ? shows + any(200) : any(20);
    } else shows += any(60);
    const slip = slips && any(5) === 0;
    moments.push({
      at,
      day: plusDays(today, day),
      meter,
      begins: moments.at(-1)?.meter !== meter,
      truth: shows,
      typed: slip ? shows + 1 + any(600) : shows,
      job: any(4) === 0,
    });
  }
  // Without a slip of the pen the notes also come in late, in any order; the
  // first reading of a new meter is told before its others.
  const told = [...moments];
  if (!slips)
    for (let i = told.length - 1; i > 0; i -= 1) {
      const j = any(i + 1);
      [told[i], told[j]] = [told[j]!, told[i]!];
    }
  return {
    first,
    inOrder: slips,
    told: told.flatMap((m) => {
      if (m.meter === 0) return [m];
      if (m.begins)
        return told
          .filter((x) => x.meter === m.meter)
          .sort((a, b) => Number(b.begins) - Number(a.begins));
      return [];
    }),
  };
}

/** The use since it was last done; null when no reader could know better. */
export function trueUse(
  first: number,
  stored: readonly Moment[],
): number | null {
  const line = [...stored].sort((a, b) => a.at - b.at);
  const from = line.findLastIndex((m) => m.job);
  let use = 0;
  let last: Pick<Moment, 'meter' | 'truth'> = { meter: 0, truth: first };
  for (const [i, m] of line.entries()) {
    // A figure typed wrong that no later day contradicts cannot be seen.
    const later = line.filter(
      (x) => x.at > m.at && x.meter === m.meter && x.day > m.day,
    );
    const beside = i < from && m.day === line[from]!.day;
    const counts = beside || i === from || m.meter !== last.meter;
    if (
      m.typed !== m.truth &&
      (beside || i >= from) &&
      (counts ? !later.some((x) => x.typed < m.typed) : later.length === 0)
    )
      return null;
    if (i === from) use = 0;
    else if (m.meter === last.meter) use += m.truth - last.truth;
    last = m;
  }
  return use;
}
