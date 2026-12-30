/**
 * BILLING-FOLLOWUPS-1 round 2: the days a charge line's amount is for. The
 * dates printed on a line do not say it: time is rated as one running total
 * from the service start, so a line can bill a voided earlier week, or correct
 * weeks already billed, under later dates. The days are worked out once, when
 * the line is drafted, and stored with it.
 */

import type { BillingQuoteEvidence } from './billing-evidence.js';

/** [start, end) instants, in order, never overlapping. */
export type BillingCover = readonly (readonly [string, string])[];
export type Span = readonly [number, number];

/** What a component's occurrence had come to when the service had run only
 * through an instant, in cents; null when that cannot be worked out. */
export type OwedThrough = (
  componentId: string,
  occurrence: string,
  through: number,
) => bigint | null;

/** OUTSIDE-1: what a least amount or a least time of a rule added to its whole
 * price, in the cents of its lines. */
export interface LeastAdded {
  /** By part of the rule; null where a least one is stated and what it added
   * cannot be told apart. */
  readonly parts: Readonly<Record<string, string | null>>;
  /** Its least time ends after what is agreed, and all of it is charged. */
  readonly longer?: true;
}
/** What an occurrence charges for, read from its own stored key: time or a
 * recurring fee is for days, and so is a percentage of either. */
export function periodKind(
  occurrence: string,
): 'time' | 'fee' | 'other' | 'unknown' {
  let parts: unknown;
  try {
    parts = JSON.parse(occurrence);
  } catch {
    return 'unknown';
  }
  const [kind, base] = Array.isArray(parts) ? (parts as unknown[]) : [];
  switch (kind) {
    case 'time':
    case 'fee':
      return kind;
    case 'serviceStart':
    case 'serviceEnd':
    case 'meter':
      return 'other';
    case 'pct':
      return typeof base === 'string' ? periodKind(base) : 'unknown';
    default:
      return 'unknown';
  }
}

/** The days a stored line covers. One stored without them covers every day up
 * to its end: a day that cannot be read counts as billed. */
export function coverSpans(line: {
  readonly covers?: BillingCover | null | undefined;
  readonly periodEnd: string;
}): Span[] {
  return line.covers?.length
    ? line.covers.map(([s, e]) => [Date.parse(s), Date.parse(e)] as const)
    : [[Number.NEGATIVE_INFINITY, Date.parse(line.periodEnd)]];
}

export const spansMeet = (a: readonly Span[], b: readonly Span[]) =>
  a.some(([s, e]) => b.some(([from, to]) => s < to && from < e));

/** The parts of [from, to) that no span covers, in order. */
export function uncovered(
  from: number,
  to: number,
  spans: readonly Span[],
): Span[] {
  const out: Span[] = [];
  let at = from;
  for (const [s, e] of [...spans].sort((a, b) => a[0] - b[0])) {
    if (s > at && at < to) out.push([at, Math.min(s, to)]);
    if (e > at) at = e;
  }
  if (at < to) out.push([at, to]);
  return out;
}

/** Whether every day of `spans` is one of `runs`. */
export const daysWithin = (spans: readonly Span[], runs: readonly Span[]) =>
  spans.every(([s, e]) => uncovered(s, e, runs).length === 0);

/**
 * The days a record runs on, as its review read them: the intervals it was in
 * use (or its agreed ones) between its present start and end, without its
 * pauses. The start, the end and a hand-over can all be corrected after a
 * charge, so a charge may be for days that are no longer among these.
 */
export function runDays(
  evidence: Pick<
    BillingQuoteEvidence,
    'anchor' | 'serviceEnd' | 'bands' | 'pauses'
  >,
): Span[] {
  const from = Date.parse(evidence.anchor);
  const to = evidence.serviceEnd ? Date.parse(evidence.serviceEnd) : Infinity;
  const span = (i: { readonly start: string; readonly end: string | null }) =>
    [
      Date.parse(i.start),
      i.end === null ? Infinity : Date.parse(i.end),
    ] as const;
  const used = evidence.bands.flatMap((band) => band.intervals.map(span));
  const idle = [
    ...(used.length ? uncovered(from, to, used) : []),
    ...evidence.pauses.map(span),
  ];
  return uncovered(from, to, idle);
}

export const coverOf = (spans: readonly Span[]): BillingCover =>
  spans.map(([s, e]) => [new Date(s).toISOString(), new Date(e).toISOString()]);

/**
 * The days a new line of a running total is for. The total is split at the
 * instants the live lines leave open: when those lines hold exactly what
 * their own days cost, the difference is the open days', and a day that costs
 * nothing (a week at no price) is not one of them. Otherwise the line also
 * corrects days already billed, by an amount no single day owns, so it covers
 * every day of the total (`exact` is then false).
 */
export function runningCover(o: {
  readonly from: number;
  /** Where the review's own period starts: a week at no price ends here. */
  readonly reviewed: number;
  readonly to: number;
  readonly live: readonly {
    readonly spans: readonly Span[];
    readonly cents: bigint;
  }[];
  readonly difference: bigint;
  readonly owed: (through: number) => bigint | null;
}): { readonly exact: boolean; readonly spans: Span[] } {
  const whole = { exact: false, spans: [[o.from, o.to] as const] };
  const held = o.live.reduce((sum, line) => sum + line.cents, 0n);
  // The end of the total is what the line itself says it is.
  const at = (instant: number) =>
    instant === o.from
      ? 0n
      : instant === o.to
        ? held + o.difference
        : o.owed(instant);
  const cost = ([s, e]: Span) => {
    const [a, b] = [at(s), at(e)];
    return a === null || b === null ? null : b - a;
  };
  const open = uncovered(
    o.from,
    o.to,
    o.live.flatMap((line) => line.spans),
  );
  const spans: Span[] = [];
  let found = 0n;
  for (const [s, e] of open)
    for (const part of (s < o.reviewed && o.reviewed < e
      ? [
          [s, o.reviewed],
          [o.reviewed, e],
        ]
      : [[s, e]]) as Span[]) {
      const cents = cost(part);
      if (cents === null) return whole;
      found += cents;
      const last = spans.at(-1);
      if (cents === 0n) continue;
      if (last && last[1] === part[0])
        spans[spans.length - 1] = [last[0], part[1]];
      else spans.push(part);
    }
  return found === o.difference && spans.length
    ? { exact: true, spans }
    : whole;
}

/** PRICE-KIND-1: every line of the time until the review, in cents. */
export interface TimeSoFar {
  readonly total: string;
  readonly unbilled: string;
}
