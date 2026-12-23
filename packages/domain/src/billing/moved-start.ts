import type { BillingPlan } from '../../../canonical-model/src/billing.js';
import type { BillingQuoteEvidence } from '../../../canonical-model/src/billing-evidence.js';
import { BillingCalendar, instant, iso } from './calendar.js';
import { occurrences, pricingWindows } from './occurrences.js';

/** The one of `openings` nearest to an instant. */
const nearestOf = (openings: readonly number[], at: number) =>
  openings.reduce<number | undefined>(
    (best, opening) =>
      best === undefined || Math.abs(opening - at) < Math.abs(best - at)
        ? opening
        : best,
    undefined,
  );

/**
 * The checkpoint of what is billed, on the periods of the corrected start: a
 * period that is billed stays billed when its bounds move with the hand-over.
 * The amount never rests on it: time is rated whole, from the start.
 */
export function movedPeriodStart(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  startedAt: string,
): string {
  const { periodStart, anchor, zone, asOf } = evidence;
  const [from, to, billed] = [startedAt, anchor, periodStart].map(instant) as [
    number,
    number,
    number,
  ];
  if (startedAt === anchor || plan.schedule.kind === 'onServiceEnd')
    return periodStart;
  const openings = occurrences(
    new BillingCalendar(to, zone),
    plan.schedule,
    // The billed period may end after this moment on the corrected start.
    Math.max(instant(asOf), billed + Math.abs(to - from)) + 1,
    null,
  ).map((period) => period.start);
  return iso(nearestOf(openings, billed) ?? to);
}

/**
 * EARLY-OUT-1: prices are pinned by the moment their period opened. When a
 * service charged from its hand-over has that hand-over corrected, every
 * period opens at another moment, and a price published since would be chosen
 * for time that is already billed. So each period opening on the new start
 * takes the pin of the nearest opening on the start that was billed, when
 * that one was pinned; one never priced before chooses its own.
 */
export function movedTermPins(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  startedAt: string,
): NonNullable<BillingQuoteEvidence['termPins']> {
  const pins = new Map(
    (evidence.termPins ?? []).map((pin) => [instant(pin.opening), pin]),
  );
  const from = instant(startedAt),
    to = instant(evidence.anchor);
  if (from === to) return [...pins.values()];
  const through = instant(evidence.asOf);
  const openings = (start: number) => {
    const calendar = new BillingCalendar(start, evidence.zone);
    const window = plan.pricingWindow;
    return [
      ...(window === 'serviceTerm'
        ? []
        : [pricingWindows(calendar, window, through, null)]),
      ...[
        plan.schedule,
        ...plan.components.flatMap((c) =>
          c.kind === 'fixed' && c.occurrence.kind === 'recurring'
            ? [c.occurrence.cadence]
            : [],
        ),
      ]
        .filter((schedule) => schedule.kind !== 'onServiceEnd')
        .map((schedule) => occurrences(calendar, schedule, through, null)),
    ].map((periods) => periods.map((period) => period.start));
  };
  const moved = new Map<number, number>([[to, from]]);
  const billed = openings(from);
  for (const [k, starts] of openings(to).entries())
    for (const start of starts) {
      if (moved.has(start)) continue;
      const nearest = nearestOf(billed[k]!, start);
      if (nearest !== undefined) moved.set(start, nearest);
    }
  const result = new Map(pins);
  for (const [start, at] of moved) {
    const pin = pins.get(at);
    if (pin) result.set(start, { ...pin, opening: iso(start) });
  }
  return [...result.values()].sort((a, b) =>
    a.opening < b.opening ? -1 : a.opening > b.opening ? 1 : 0,
  );
}
