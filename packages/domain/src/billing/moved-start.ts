import type { BillingPlan } from '../../../canonical-model/src/billing.js';
import type { BillingQuoteEvidence } from '../../../canonical-model/src/billing-evidence.js';
import type { BilledStart } from '../../../canonical-model/src/billing-charge-set.js';
import { movedAcrossPrices } from '../../../canonical-model/src/billing-refusals.js';
import { BillingCalendar, instant, iso } from './calendar.js';
import { occurrences, pricingWindows } from './occurrences.js';
import { digest } from './terms.js';

type TermPin = NonNullable<BillingQuoteEvidence['termPins']>[number];

const DAY = 86_400_000;

/**
 * The checkpoint of what is billed, on the periods of a start that moved to a
 * later moment of the day: the billed period then ends a little after the
 * checkpoint, and it stays billed, so the next press bills the next one. The
 * amount never rests on it: time is rated whole, from the start. An earlier
 * start needs nothing (the checkpoint falls into the next period), and one
 * moved by a day or more has its period reviewed again (`reviewPeriodStart`).
 */
export function movedPeriodStart(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
): string {
  const { periodStart, anchor, zone, asOf } = evidence;
  if (plan.schedule.kind === 'onServiceEnd') return periodStart;
  const billed = instant(periodStart);
  const next = occurrences(
    new BillingCalendar(instant(anchor), zone),
    plan.schedule,
    // The billed period may end after this moment on the corrected start.
    Math.max(instant(asOf), billed + DAY),
    null,
  ).find((period) => period.start >= billed);
  return next && next.start - billed < DAY ? iso(next.start) : periodStart;
}

/** Whether two pinned price lists charge the same. */
const pricesOf = (evidence: BillingQuoteEvidence, pin: TermPin) => {
  const table = evidence.tables.find((t) => t.version === pin.version);
  return table ? digest(table.values) : pin.tableDigest;
};

/**
 * EARLY-OUT-1: prices are pinned by the moment their period opened. When the
 * start of a service moves, by a corrected hand-over or an edited agreed start,
 * every period opens at another moment, and a price published since would be
 * chosen for time that is already billed. So every period on the new start
 * takes the prices of the billed time in it, whichever start that was counted
 * from: `billed` names every start a live line was counted from and the time
 * billed on it, the oldest first.
 *
 * - A pricing window that holds billed time takes that time's price list. When
 *   two of them charge differently no price is right for the whole window, so
 *   it is refused and never guessed. A start moved by less than a day only
 *   shifts the bounds: what a window gains by that alone does not count while
 *   the service goes on into it, for as much leaves it at the other end.
 * - A period that opens less than a day from one that was priced is that one.
 * - Any other was never priced before and chooses its own, so the amount never
 *   depends on when somebody pressed (round 2, B1).
 *
 * A carried list is read as of the opening it was chosen at (`readAt`): it may
 * apply only from a day between the two (round 2, B2).
 */
export function movedTermPins(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  billed: readonly BilledStart[],
): readonly TermPin[] {
  const pins = new Map(
    (evidence.termPins ?? []).map((pin) => [instant(pin.opening), pin]),
  );
  const to = instant(evidence.anchor);
  const starts = billed.map(({ at, days }) => ({
    at: instant(at),
    days: days.map(([from, until]) => [instant(from), instant(until)] as const),
  }));
  if (starts.every(({ at }) => at === to)) return [...pins.values()];
  const through = Math.max(
    instant(evidence.asOf),
    ...starts.flatMap(({ days }) => days.map(([, until]) => until)),
  );
  const ended =
    evidence.serviceEnd === null ? Infinity : instant(evidence.serviceEnd);
  const window = plan.pricingWindow;
  /** The windows time is priced in, then the periods of each cadence. */
  const periods = (start: number) => {
    const calendar = new BillingCalendar(start, evidence.zone);
    return {
      windows:
        window === 'serviceTerm'
          ? []
          : pricingWindows(calendar, window, through, null),
      cadences: [
        plan.schedule,
        ...plan.components.flatMap((c) =>
          c.kind === 'fixed' && c.occurrence.kind === 'recurring'
            ? [c.occurrence.cadence]
            : [],
        ),
      ]
        .filter((schedule) => schedule.kind !== 'onServiceEnd')
        .map((schedule) => occurrences(calendar, schedule, through, null)),
    };
  };
  const before = starts.map((start) => ({ ...start, ...periods(start.at) }));
  const now = periods(to);
  const moved = new Map<number, TermPin>();
  const nearPin = (
    opening: number,
    openings: (start: (typeof before)[number]) => readonly { start: number }[],
  ) => {
    for (const from of before)
      for (const { start } of openings(from)) {
        const pin = pins.get(start);
        if (pin && Math.abs(start - opening) < DAY) return pin;
      }
    return undefined;
  };
  /** The billed time a window holds, by the period it was priced in. */
  const held = (
    { start, fullEnd }: (typeof now.windows)[number],
    counts: (shared: number, from: (typeof before)[number]) => boolean,
  ) =>
    before.flatMap((from) =>
      from.windows.flatMap((period) => {
        const pin = pins.get(period.start);
        const parts = from.days
          .map(
            ([a, b]) =>
              [
                Math.max(a, period.start, start),
                Math.min(b, period.fullEnd, fullEnd),
              ] as const,
          )
          .filter(([a, b]) => a < b);
        const shared = parts.reduce((sum, [a, b]) => sum + b - a, 0);
        return pin && shared > 0 && counts(shared, from)
          ? [{ pin, parts }]
          : [];
      }),
    );
  for (const opened of now.windows) {
    const own = held(opened, (shared, { at }) => {
      const shift = Math.abs(to - at);
      return shift >= DAY || shared > shift;
    });
    // The last hours of a service that has ended: nothing in them is new.
    const found =
      own.length || ended > opened.fullEnd
        ? own
        : held(opened, (_, { days }) =>
            days.some(([, until]) => until >= ended),
          );
    const lists = new Map<string, typeof found>();
    for (const one of found) {
      const prices = pricesOf(evidence, one.pin);
      lists.set(prices, [...(lists.get(prices) ?? []), one]);
    }
    if (lists.size > 1)
      throw movedAcrossPrices(
        evidence.zone,
        [...lists.values()]
          .map((same) => {
            const parts = same.flatMap((one) => one.parts);
            const { pin } = same[0]!;
            const table = evidence.tables.find(
              (t) => t.version === pin.version,
            );
            return {
              from: Math.min(...parts.map(([a]) => a)),
              to: Math.max(...parts.map(([, b]) => b)),
              list: {
                from: table?.effectiveFrom ?? pin.opening,
                publishedAt: pin.publishedAt,
              },
            };
          })
          .sort((a, b) => a.from - b.from),
        billed.at(-1)!.at,
      );
    const pin = found[0]?.pin ?? nearPin(opened.start, (from) => from.windows);
    if (pin) moved.set(opened.start, pin);
  }
  // What is charged once at the start keeps its price however far that moved.
  if (
    !moved.has(to) &&
    plan.components.some(
      (c) =>
        c.kind === 'fixed' &&
        c.occurrence.kind === 'oneOff' &&
        c.occurrence.at === 'serviceStart',
    ) &&
    // The continuous window keeps its own billed prices, also at this moment.
    !(evidence.pricedAt && instant(evidence.pricedAt) === to)
  ) {
    const pin = before.map(({ at }) => pins.get(at)).find(Boolean);
    if (pin) moved.set(to, pin);
  }
  for (const [k, openings] of now.cadences.entries())
    for (const { start } of openings) {
      if (moved.has(start)) continue;
      const pin = nearPin(start, (from) => from.cadences[k]!);
      if (pin) moved.set(start, pin);
    }
  for (const [start, { readAt, ...pin }] of moved) {
    const chosen = readAt ?? pin.opening;
    pins.set(start, {
      ...pin,
      opening: iso(start),
      ...(instant(chosen) !== start && { readAt: chosen }),
    });
  }
  return [...pins.values()].sort((a, b) =>
    a.opening < b.opening ? -1 : a.opening > b.opening ? 1 : 0,
  );
}
