import type { PauseReason } from '../../canonical-model/src/service-evidence.js';
import { reading } from '../../canonical-model/src/billing-refusals.js';
import { zoneOffsetSeconds } from '../../canonical-model/src/date-time-field.js';

/**
 * PAUSE-RENT-1: time that is not charged, in one wording for the page, the
 * review, the charge so far and the invoice line. It takes no amount and gives
 * none: the engine subtracts the time, these words name the same facts.
 */
export interface NotCharged {
  readonly start: string;
  /** Null while it goes on. */
  readonly end: string | null;
  readonly recordedAt?: string | undefined;
  readonly reason?: PauseReason | undefined;
}
export interface PausesOfUse {
  readonly pauses: readonly NotCharged[];
  readonly takenBack: readonly NotCharged[];
}
type Span = readonly [number, number];

/** "2 days", "1 day 12 hours", "45 minutes": whole days as the wall clock of
 * the zone turns them, so 09:00 to 09:00 is a day also when clocks change. */
export function timeLength(spans: readonly Span[], zone: string): string {
  const wall = (at: number) => at + zoneOffsetSeconds(zone, at) * 1000;
  const minutes = Math.round(
    spans.reduce((all, [from, to]) => all + wall(to) - wall(from), 0) / 60_000,
  );
  const part = (n: number, unit: string) =>
    n ? [`${String(n)} ${unit}${n === 1 ? '' : 's'}`] : [];
  return (
    [
      ...part(Math.floor(minutes / 1440), 'day'),
      ...part(Math.floor((minutes % 1440) / 60), 'hour'),
      ...part(minutes % 60, 'minute'),
    ].join(' ') || 'Less than a minute'
  );
}

const WHY: Record<PauseReason, string> = {
  serviceInterrupted: 'unit down',
  operatorRequested: 'charge stopped',
  collected: 'collected',
};
/** How many times are named one by one; the rest are counted. */
const NAMED = 2;

interface Told {
  readonly spans: readonly Span[];
  readonly open: boolean;
  readonly reason: PauseReason;
}
const timesOf = (told: readonly Told[], zone: string) => {
  const at = reading(zone, true);
  const times = told.map(({ spans, open }) => {
    const from = at(spans[0]![0]);
    return open ? `since ${from}` : `${from} to ${at(spans.at(-1)![1])}`;
  });
  const more = times.length - NAMED;
  return [
    ...times.slice(0, NAMED),
    ...(more > 0 ? [`${String(more)} more`] : []),
  ].join('; ');
};
/** "2 days not charged: unit down (12 May, 09:00 to 14 May, 09:00)." */
export function notChargedWords(told: readonly Told[], zone: string): string {
  return (Object.keys(WHY) as PauseReason[])
    .flatMap((reason) => {
      const of = told.filter((one) => one.reason === reason);
      return of.length
        ? [
            `${timeLength(
              of.flatMap(({ spans }) => spans),
              zone,
            )} not charged: ${WHY[reason]} (${timesOf(of, zone)}).`,
          ]
        : [];
    })
    .join(' ');
}

const money = (cents: bigint) => {
  const digits = cents.toString().padStart(3, '0');
  return `${digits.slice(0, -2).replace(/\B(?=(?:\d{3})+$)/gu, ',')}.${digits.slice(-2)}`;
};
/** More is billed than the time costs because of time that is not charged. While
 * the time goes on the next bills give it back, so nobody has to credit it; not
 * so what was charged for use in a period that is over (`ended`). */
export function overBilledByPauseWords(
  over: {
    readonly cents: string;
    readonly goesOn: boolean;
    readonly ended?: string;
  },
  /** FEE-28-1: percentages of the time are in the amount too. */
  percentages = false,
): string {
  const ended = BigInt((over.goesOn && over.ended) || '0');
  const time = BigInt(over.cents) - ended;
  const amount = `${money(time)}${percentages ? ' (with its percentages)' : ''}`;
  return over.goesOn
    ? [
        time > 0n &&
          `Billed ${amount} more than the time costs so far, because some of it is not charged. The next bills are smaller by it: do not credit it.`,
        ended > 0n &&
          `Billed ${money(ended)} more for use in a period that is over, because some of its time is not charged. No later bill can take it off, so credit it.`,
      ]
        .filter(Boolean)
        .join(' ')
    : `Billed ${amount} more than the time costs, because some of it is not charged. No later bill can take it off, so credit it.`;
}
/** Time given back by a credit, and then billed or given back by the bills once
 * more: the bills never count a credit, so the amount is named for a person. */
export const creditedBesidePauseWords = (cents: bigint): string =>
  `${money(cents)} of the earlier bills was credited, and no later bill counts a credit. If it was for time that was marked as down, bill ${money(cents)} by hand: the bills settle that time themselves.`;

/** What is left of some spans once others are cut out of them. */
function without(spans: readonly Span[], cut: readonly Span[]): Span[] {
  return cut.reduce<Span[]>(
    (left, [from, to]) =>
      left.flatMap(([start, end]) =>
        to <= start || end <= from
          ? [[start, end] as const]
          : [
              ...(start < from ? [[start, from] as const] : []),
              ...(to < end ? [[to, end] as const] : []),
            ],
      ),
    [...spans],
  );
}
/** One that is down when the charge stops is told once, as the stop, and one
 * that is collected after it too: the calculation takes their time off once. */
const FIRST: readonly PauseReason[] = [
  'operatorRequested',
  'collected',
  'serviceInterrupted',
];
export interface Stops {
  readonly reason: PauseReason;
  readonly span: Span;
}
export const stopsOf = (pauses: readonly NotCharged[]): Stops[] =>
  pauses.flatMap((p) =>
    p.reason === 'operatorRequested' || p.reason === 'collected'
      ? [
          {
            reason: p.reason,
            span: [
              Date.parse(p.start),
              p.end === null ? Infinity : Date.parse(p.end),
            ] as const,
          },
        ]
      : [],
  );
export const toldOnce = (
  p: NotCharged,
  spans: readonly Span[],
  stops: readonly Stops[],
): Span[] => {
  const own = FIRST.indexOf(p.reason ?? 'serviceInterrupted');
  return without(
    spans,
    stops
      .filter(({ reason }) => FIRST.indexOf(reason) < own)
      .map(({ span }) => span),
  );
};

const within = (p: NotCharged, spans: readonly Span[]): Span[] =>
  spans.flatMap(([from, to]) => {
    const start = Math.max(from, Date.parse(p.start));
    const end = Math.min(to, p.end === null ? Infinity : Date.parse(p.end));
    return start < end ? [[start, end] as const] : [];
  });

/**
 * What the line of a time charge says of time that is not charged: every pause
 * inside the time the line bills, and one that was entered, changed or taken
 * back after an earlier bill for its time and that this line now settles.
 * `corrects` is whether the bills before hold something else than their own
 * time costs now; without it they knew, and said it themselves.
 */
export function pausedChargeWords(
  { pauses, takenBack }: PausesOfUse,
  line: {
    readonly spans: readonly Span[];
    readonly earlier: readonly {
      readonly spans: readonly Span[];
      readonly suppliedAt: string;
    }[];
    readonly corrects: boolean;
    /** The time costs the same with this time counted, so the words say it. */
    readonly samePrice: boolean;
  },
  zone: string,
): string {
  const end = Math.max(...line.spans.map(([, to]) => to));
  const known = Math.max(
    -Infinity,
    ...line.earlier.map((bill) => Date.parse(bill.suppliedAt)),
  );
  const billed = line.earlier.flatMap((bill) => bill.spans);
  /** Of a bill that was made early and ran past the time it was made: a pause
   * after that moves the days after it, and no bill has said so yet. */
  const ahead = (p: NotCharged) =>
    p.recordedAt !== undefined &&
    Date.parse(p.recordedAt) > known &&
    line.earlier.some(
      (bill) =>
        Date.parse(bill.suppliedAt) < Date.parse(p.start) &&
        within(p, bill.spans).length > 0,
    );
  /** Entered since the last bill, for time that a bill already charged. */
  const late = (p: NotCharged) =>
    line.corrects &&
    !ahead(p) &&
    p.recordedAt !== undefined &&
    Date.parse(p.recordedAt) > known &&
    within(p, billed).length > 0;
  const stops = stopsOf(pauses);
  const told = (
    of: readonly NotCharged[],
    spansOf: (p: NotCharged) => Span[],
  ) =>
    of.flatMap((p) => {
      const spans = toldOnce(p, spansOf(p), stops);
      return spans.length
        ? [
            {
              spans,
              open: p.end === null,
              reason: p.reason ?? ('serviceInterrupted' as const),
            },
          ]
        : [];
    });
  const sorted = [...pauses].sort(
    (a, b) => Date.parse(a.start) - Date.parse(b.start),
  );
  const own = told(
    sorted.filter((p) => !late(p)),
    (p) => within(p, ahead(p) ? [[-Infinity, end]] : line.spans),
  );
  const since = told(sorted.filter(late), (p) => within(p, [[-Infinity, end]]));
  const back = told(takenBack.filter(late), (p) =>
    within(p, [[-Infinity, end]]),
  );
  return [
    notChargedWords(own, zone),
    own.length && line.samePrice && 'The price of the time stays the same.',
    since.length &&
      `${notChargedWords(since, zone)} This was entered or changed after an earlier bill, and is settled here.`,
    back.length &&
      `${timeLength(
        back.flatMap(({ spans }) => spans),
        zone,
      )} charged after all: no longer marked as down (${timesOf(back, zone)}).`,
  ]
    .filter(Boolean)
    .join(' ');
}
