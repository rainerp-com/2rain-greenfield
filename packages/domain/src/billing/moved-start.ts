import {
  billingEvidenceQuery,
  type BillingPlan,
} from '../../../canonical-model/src/billing.js';
import type { BillingQuoteEvidence } from '../../../canonical-model/src/billing-evidence.js';
import type { BilledStart } from '../../../canonical-model/src/billing-charge-set.js';
import { movedAcrossPrices } from '../../../canonical-model/src/billing-refusals.js';
import {
  pricedThing,
  selectedValues,
} from '../../../canonical-model/src/billing-selection.js';
import { BillingCalendar, instant, iso } from './calendar.js';
import { occurrences, pricingWindows } from './occurrences.js';
import { digest, selectTable } from './terms.js';

type TermPin = NonNullable<BillingQuoteEvidence['termPins']>[number];

/** The one of `openings` nearest to an instant. */
const nearestOf = (openings: readonly number[], at: number) =>
  openings.reduce<number | undefined>(
    (best, opening) =>
      best === undefined || Math.abs(opening - at) < Math.abs(best - at)
        ? opening
        : best,
    undefined,
  );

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

const tableOf = (evidence: BillingQuoteEvidence, pin: TermPin) =>
  evidence.tables.find((t) => t.version === pin.version);
/** Whether two pinned price lists charge the same. */
const pricesOf = (evidence: BillingQuoteEvidence, pin: TermPin) => {
  const table = tableOf(evidence, pin);
  const fill =
    pin.fill && evidence.tables.find((t) => t.version === pin.fill!.version);
  return table
    ? digest(
        selectedValues({
          table,
          ...(fill && { fill: { table: fill, assignment: null } }),
        }),
      )
    : pin.tableDigest;
};
/** Whether what applies at an instant today charges what a pin did. */
const appliesAt = (
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  at: number,
  pin: TermPin,
) => {
  try {
    const selected = selectTable(
      evidence.tables,
      evidence.customerId,
      evidence.assignments,
      at,
      instant(evidence.asOf),
      pricedThing(plan, evidence),
    );
    return digest(selectedValues(selected)) === pricesOf(evidence, pin);
  } catch {
    return false;
  }
};

/**
 * EARLY-OUT-1: prices are pinned by the moment their period opened. When the
 * start of a service moves, by a corrected hand-over or an edited agreed start,
 * every period opens at another moment, and a price published since would be
 * chosen for time that is already billed. So every period on the new start
 * takes the prices of the billed time in it, whichever start that was counted
 * from: `billed` names every start a live line was counted from and how far it
 * was billed, the oldest first.
 *
 * - A pricing window that holds billed time takes that time's price list. When
 *   two of them charge differently no price is right for the whole window, so
 *   it is refused and never guessed. A start moved by less than a day only
 *   shifts the bounds: what a window gains by that alone does not count while
 *   the service goes on into it, for as much leaves it at the other end.
 * - Any other period takes the pin of the nearest opening on the first billed
 *   start that was pinned there, when that is less than a day away: the same
 *   period, moved by hours. Further away it is another period, and what that
 *   one cost says nothing about this one.
 * - One never priced before chooses its own.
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
  const starts = billed.map(({ at, through }) => ({
    at: instant(at),
    through: Math.max(instant(through), instant(at)),
  }));
  if (starts.every(({ at }) => at === to)) return [...pins.values()];
  const through = Math.max(
    instant(evidence.asOf),
    ...starts.map((start) => start.through),
  );
  const window = plan.pricingWindow;
  const fromHandOver =
    billingEvidenceQuery(plan.bindings?.arrearsSource)?.earlyHandOver ===
    'handOver';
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
  const ended =
    evidence.serviceEnd === null ? Infinity : instant(evidence.serviceEnd);
  const moved = new Map<number, TermPin>();
  const nearestPin = (
    opening: number,
    openings: (start: (typeof before)[number]) => readonly { start: number }[],
  ) => {
    for (const start of before) {
      const nearest = nearestOf(
        openings(start).map((period) => period.start),
        opening,
      );
      if (nearest === undefined || Math.abs(nearest - opening) >= DAY) continue;
      const pin = pins.get(nearest);
      if (pin) return pin;
    }
    return undefined;
  };
  /** The pins of the billed time a window holds. */
  const heldPins = (
    { start, fullEnd }: (typeof now.windows)[number],
    counts: (shared: number, from: (typeof before)[number]) => boolean,
  ) =>
    before.flatMap((from) =>
      from.windows.flatMap((period) => {
        const pin = pins.get(period.start);
        const shared =
          Math.min(period.fullEnd, from.through, fullEnd) -
          Math.max(period.start, start);
        return pin && shared > 0 && counts(shared, from) ? [pin] : [];
      }),
    );
  for (const opened of now.windows) {
    const { start, fullEnd } = opened;
    const own = heldPins(opened, (shared, { at }) => {
      const shift = Math.abs(to - at);
      return shift >= DAY || shared > shift;
    });
    // The last hours of a service that has ended: nothing in them is new.
    const held =
      own.length || ended > fullEnd
        ? own
        : heldPins(opened, (_, from) => from.through >= ended);
    if (new Set(held.map((pin) => pricesOf(evidence, pin))).size > 1)
      throw movedAcrossPrices(
        evidence.zone,
        fromHandOver,
        held.map((pin) => tableOf(evidence, pin)?.effectiveFrom),
      );
    const pin = held[0] ?? nearestPin(start, (from) => from.windows);
    if (pin) moved.set(start, pin);
  }
  // The start itself: what is charged once there. The continuous window keeps
  // its own billed prices (`pricedAt`), also when it opens at this moment.
  if (
    !moved.has(to) &&
    !(evidence.pricedAt && instant(evidence.pricedAt) === to)
  ) {
    const pin = before.map(({ at }) => pins.get(at)).find(Boolean);
    // A first pricing window that holds no billed time chooses its own prices,
    // at this same moment. A fee charged once there was billed at the pin's:
    // where the two differ no one price list is right for both.
    const timed =
      now.windows.length > 0 && plan.components.some((c) => c.kind === 'time');
    const charged = plan.components.some(
      (c) =>
        c.kind === 'fixed' &&
        c.occurrence.kind === 'oneOff' &&
        c.occurrence.at === 'serviceStart',
    );
    if (pin && timed && charged && !appliesAt(plan, evidence, to, pin))
      throw movedAcrossPrices(evidence.zone, fromHandOver, []);
    if (pin && (charged || !timed)) moved.set(to, pin);
  }
  for (const [k, openings] of now.cadences.entries())
    for (const { start } of openings) {
      if (moved.has(start)) continue;
      const pin = nearestPin(start, (from) => from.cadences[k]!);
      if (pin) moved.set(start, pin);
    }
  for (const [start, pin] of moved)
    pins.set(start, { ...pin, opening: iso(start) });
  return [...pins.values()].sort((a, b) =>
    a.opening < b.opening ? -1 : a.opening > b.opening ? 1 : 0,
  );
}
