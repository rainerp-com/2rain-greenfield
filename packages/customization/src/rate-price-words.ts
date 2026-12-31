import { optionalPriceSlots } from '../../canonical-model/src/billing-selection.js';
import {
  BILLING_LINE_WORDS_LIMIT,
  BillingListAssignmentSchema,
  BillingPlansSchema,
  BillingRateTableSchema,
  type AuthoredBillingPlan,
  type BillingRateTable,
} from '../../canonical-model/src/billing.js';
import {
  daysWithin,
  type Span,
} from '../../canonical-model/src/billing-cover.js';
import { reading } from '../../canonical-model/src/billing-refusals.js';
import {
  BillingRoleBindingsSchema,
  runtimeBillingRoles,
} from '../../canonical-model/src/billing-role-sources.js';
import { UNUSED_TIME_LABEL } from './unused-time-draft.js';
import { zoneOffsetSeconds } from '../../canonical-model/src/date-time-field.js';
import { bindingWords } from './billing-binding.js';
import {
  planPriceUnits,
  planPriceWords,
  TIME_PRICE_UNITS,
  type TimePriceUnit,
} from './booked-record-draft.js';

/**
 * PRICE-FORMS-2: a price in words, pure. One wording for the price forms,
 * their confirmations, the published prices and the stored proposal shown
 * among a record's fields (moved here from RENTAL-FORMS-1's price form).
 */
type Slot = AuthoredBillingPlan['slots'][number];

/** FEE-28-1: which percentage of the time a slot holds, for a rule whose
 * prices are otherwise told in full; null for any other slot. */
const percentageWords = (plan: AuthoredBillingPlan, slot: Slot) => {
  const charged = planPriceUnits(plan)
    ? plan.components.find((c) => c.kind === 'percentage' && c.rate === slot.id)
    : undefined;
  return charged
    ? `for ${bindingWords(charged.id)}, of the time charged`
    : null;
};
/** What one slot's amount buys. A plan with other terms is not described by
 * its prices: its slot is named by its ID, and the words say there is more. */
export const slotWords = (plan: AuthoredBillingPlan, slot: Slot) =>
  planPriceWords(plan, slot.id) ??
  percentageWords(plan, slot) ??
  `for ${slot.id.replace(/[_-]+/gu, ' ')}, with the rule’s other terms`;
export const slotUnit = (slot: Slot) =>
  slot.kind === 'money'
    ? slot.currency
    : slot.kind === 'quantity'
      ? slot.unit
      : '%';

/** The slots as people read prices, shortest time first. A release keeps
 * them in the order of their IDs, which would put a day before an hour. */
export const slotsInOrder = (plan: AuthoredBillingPlan): readonly Slot[] => {
  const order = (planPriceUnits(plan) ?? []).map((price) => price.slot);
  // What is no price for a time comes after them.
  const place = (slot: Slot) => {
    const at = order.indexOf(slot.id);
    return at < 0 ? order.length : at;
  };
  return [...plan.slots].sort((a, b) => place(a) - place(b));
};

/** The stored decimal, never rounded, with at least the slot's cents. */
const amountText = (value: string, slot: Slot) => {
  if (slot.kind !== 'money') return value;
  const [whole = '0', fraction = ''] = value.split('.');
  return `${whole}.${fraction.padEnd(Math.min(slot.scale, 2), '0')}`;
};
export const priceWords = (
  plan: AuthoredBillingPlan,
  table: Pick<BillingRateTable, 'values'>,
) =>
  slotsInOrder(plan).map((slot) => {
    // PRICE-KIND-1: a price this set leaves out is said, never shown as 0.
    if (table.values[slot.id] === undefined)
      return `no price ${slotWords(plan, slot)}`;
    const value = amountText(table.values[slot.id] ?? '', slot);
    const amount =
      slot.kind === 'money'
        ? `${slot.currency} ${value}`
        : `${value} ${slotUnit(slot)}`;
    return `${amount} ${slotWords(plan, slot)}`;
  });

const RATE_NAMES: Record<TimePriceUnit, string> = {
  hour: 'hourly rate',
  hourBlock: 'rate for a block of hours',
  day: 'daily rate',
  week: 'weekly rate',
  fourWeek: '4-week rate',
  month: 'monthly rate',
};
interface PricedBlock {
  readonly period: TimePriceUnit;
  readonly rate: string;
  readonly hours?: number;
}
/** "4-hour rate" for a block of hours, else the name of its period. */
const rateName = ({ period, hours }: Pick<PricedBlock, 'period' | 'hours'>) =>
  hours === undefined ? RATE_NAMES[period] : `${String(hours)}-hour rate`;
/** One pricing window as the billing engine rated it (`timeWindows` of its quote). */
export interface RatedTime {
  readonly quantity: string;
  readonly days: number;
  readonly restMs: number;
  readonly monthDays: number;
  readonly blocks: readonly PricedBlock[];
  readonly cents: string;
  readonly instead: Cover | null;
  /** The part of this window before the time now reviewed; null without one. */
  readonly billed: Cover | null;
  /** Every price this window could choose from, by its period. */
  readonly rates: Readonly<Partial<Record<TimePriceUnit, string>>>;
  /** The moment one continuous stretch was counted from (`serviceTerm`). */
  readonly from?: {
    readonly at: string;
    readonly kind: 'agreedStart' | 'handOver' | 'firstCharged';
  };
  /** PRICE-KIND-1: another agreed price counts from inside this window; the
   * blocks are all of its time at that price. */
  readonly agreed?: {
    readonly since: string;
    readonly beforeCents: string;
    readonly chargedCents: string;
    readonly comesToCents: string;
    readonly held?: true;
  };
  /** The period of a bill made before its end, and since when its price
   * could no longer change. */
  readonly reached?: {
    readonly start: string;
    readonly end: string;
    readonly since: string;
  };
}
interface Cover {
  readonly blocks: readonly PricedBlock[];
  readonly cents: string;
}

/** PRICE-DAYS-1: started days and what they cost (`timeShares` of a quote). */
export interface RatedShare {
  readonly from: string;
  readonly to: string;
  readonly days: number;
  readonly quantity: string;
  readonly blocks: readonly {
    readonly period: TimePriceUnit;
    readonly rate: string;
    readonly days: number;
    readonly of: number;
    readonly whole?: true;
  }[];
  readonly begins: readonly [string, string];
  readonly cents: string;
  readonly since?: string;
  readonly least?: string;
}
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
const monthDay = (date: string) =>
  `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]!} ${String(Number(date.slice(8)))}`;
/** "June 11 to 30", "June 11 to July 9", "June 30". */
const datesWords = (from: string, to: string) =>
  from === to
    ? monthDay(from)
    : `${monthDay(from)} to ${from.slice(0, 7) === to.slice(0, 7) ? String(Number(to.slice(8))) : monthDay(to)}`;
/** "June 11 to 30: 20 of 30 days of 930.00 = 620.00". */
function shareWords(share: RatedShare): string {
  const { blocks, cents, quantity, since, least } = share;
  const parts = blocks.reduce<
    { count: number; block: (typeof blocks)[number] }[]
  >((all, block) => {
    const last = all.at(-1);
    if (
      last?.block.period === block.period &&
      last.block.whole === block.whole &&
      (block.whole ||
        (last.block.days === block.days && last.block.of === block.of))
    )
      last.count += 1;
    else all.push({ count: 1, block });
    return all;
  }, []);
  // One month of the calendar is always told by its days, a whole one too.
  const calendar =
    blocks.length === 1 && blocks[0]!.period === 'month' && !blocks[0]!.whole;
  const sum = parts
    .map(({ count, block: { period, days, of, rate, whole } }) => {
      const price = plainAmount(rate);
      return whole || (!calendar && days === of)
        ? `${count > 1 ? `${String(count)} x ` : ''}${RATE_NAMES[period]} ${price}`
        : `${String(days)} of ${String(of)} days of ${price}`;
    })
    .join(' + ');
  const each = /^1(?:\.0*)?$/u.test(quantity)
    ? ''
    : ` x ${quantity.replace(/\.0*$/u, '')}`;
  const amount = centsWords(BigInt(cents));
  const lead = `${datesWords(share.from, share.to)}: `;
  const said = since
    ? `${String(share.days)} day${share.days === 1 ? '' : 's'}, with a new price from ${monthDay(since)} on = ${amount}`
    : `${calendar ? '' : `${String(share.days)} day${share.days === 1 ? '' : 's'}: `}${each && parts.length > 1 ? `(${sum})` : sum}${each} = ${amount}`;
  return `${lead}${said}${least ? `, at least ${centsWords(BigInt(least))} in all` : ''}`;
}
/**
 * PRICE-DAYS-1: what a time charge that counts started days is for. The months
 * whose own days the live lines cover are left out, when those lines hold what
 * these months cost and what is left is one stretch; otherwise all of it is
 * told and what is billed already is said beside it. The sum alone does not say
 * which: two months can cost the same, and one of them can be voided.
 */
export function shareChargeWords(
  shares: readonly RatedShare[],
  billed: {
    readonly before: string;
    readonly now: string;
    readonly planned?: string;
    /** The days of the lines that hold what was billed before. */
    readonly live: readonly Span[];
  },
  lead = '',
  limit = BILLING_LINE_WORDS_LIMIT,
): string | null {
  const before = BigInt(billed.before),
    planned = BigInt(billed.planned ?? '0');
  // A day is billed with the bill that holds its beginning.
  const isBilled = ({ begins: [first, last] }: RatedShare) =>
    daysWithin([[Date.parse(first), Date.parse(last) + 1]], billed.live);
  const open = shares.filter((share) => !isBilled(share));
  const from = shares.indexOf(open[0]!);
  const ownDays =
    before > 0n &&
    open.length > 0 &&
    open.every((share, k) => share === shares[from + k]) &&
    // The least amount is for all of the time, and is said of the last month.
    (open.at(-1) === shares.at(-1) || !shares.at(-1)!.least) &&
    shares.reduce(
      (sum, share) => (open.includes(share) ? sum : sum + BigInt(share.cents)),
      0n,
    ) === before;
  const told = ownDays ? open : shares;
  const held = before - planned;
  const after =
    before !== 0n && !ownDays
      ? ` ${[
          ...(held > 0n ? [`${centsWords(held)} is billed already`] : []),
          ...(planned > 0n
            ? [`${centsWords(planned)} will be on the bills before this one`]
            : []),
        ].join(' and ')}.`
      : '';
  const add = (rows: readonly RatedShare[]) =>
    centsWords(rows.reduce((all, row) => all + BigInt(row.cents), 0n));
  for (let last = told.length; last > 0; last--) {
    const earlier = told.slice(0, told.length - last);
    const words =
      (lead && `${lead} `) +
      [
        ...(earlier.length
          ? [
              `${datesWords(earlier[0]!.from, earlier.at(-1)!.to)}: ${add(earlier)}`,
            ]
          : []),
        ...told.slice(told.length - last).map(shareWords),
      ].join('; ') +
      '.' +
      after;
    if (words.length <= limit) return words;
  }
  return lead || null;
}

const grouped = (whole: string) => whole.replace(/\B(?=(?:\d{3})+$)/gu, ',');
/** "1,000.00": a stored price with its cents, never rounded. */
const plainAmount = (value: string) => {
  const [whole = '0', fraction = ''] = value.split('.');
  return `${grouped(whole)}.${fraction.padEnd(2, '0')}`;
};
const centsWords = (cents: bigint) => {
  const digits = cents.toString().padStart(3, '0');
  return `${grouped(digits.slice(0, -2))}.${digits.slice(-2)}`;
};

/** The blocks longest first, equal ones counted together. */
const blockGroups = (blocks: readonly PricedBlock[]) =>
  [...TIME_PRICE_UNITS].reverse().flatMap((period) => {
    const same = blocks.filter((block) => block.period === period);
    return same.length
      ? [
          {
            period,
            named: rateName(same[0]!),
            count: same.length,
            rate: plainAmount(same[0]!.rate),
          },
        ]
      : [];
  });

function lengthWords(
  { days, restMs, monthDays }: RatedTime,
  monthly: boolean,
): string {
  const minutes = Math.ceil(restMs / 60_000);
  const count = (n: number, unit: string) =>
    n ? [`${String(n)} ${unit}${n === 1 ? '' : 's'}`] : [];
  const rest = [
    ...count(Math.floor(minutes / 60), 'hour'),
    ...count(minutes % 60, 'minute'),
  ];
  if (monthly && !rest.length && days >= 28 && days === monthDays)
    return '1 month';
  const whole =
    !rest.length && days % 7 === 0
      ? count(days / 7, 'week')
      : count(days, 'day');
  return [...whole, ...rest].join(' ') || 'No time';
}

const COUNTED_FROM = {
  agreedStart: 'the agreed start on ',
  handOver: 'the hand-over on ',
  firstCharged: '',
} as const;
function windowWords(
  window: RatedTime,
  monthly: boolean,
  why: boolean,
  zone: string | undefined,
): string {
  const used = blockGroups(window.blocks)
    .map(
      ({ named, count, rate }) =>
        `${count > 1 ? `${String(count)} x ` : ''}${named} ${rate}`,
    )
    .join(' + ');
  const { instead, agreed } = window;
  const dearer =
    why && !agreed && instead && BigInt(instead.cents) > BigInt(window.cents)
      ? `, cheaper than ${blockGroups(instead.blocks)
          .map(({ count, rate }) => `${String(count)} x ${rate}`)
          .join(' + ')}`
      : '';
  const { from } = window;
  const counted =
    from && zone
      ? `, counted from ${COUNTED_FROM[from.kind]}${reading(zone, true)(from.at)}`
      : '';
  // PRICE-KIND-1: every amount this window comes to can be added up from it.
  const cents = (amount: string) => centsWords(BigInt(amount));
  const since = agreed
    ? agreed.held
      ? ` (at most ${cents(agreed.comesToCents)} in all, as at the prices before)`
      : ` (${cents(agreed.beforeCents)} of it for the time before ${zone ? reading(zone)(agreed.since) : agreed.since.slice(0, 10)}, which was charged ${cents(agreed.chargedCents)}: ${cents(agreed.comesToCents)} in all)`
    : '';
  return `${lengthWords(window, monthly)}${counted}: ${used}${dearer}${since}`;
}

const wallDay = (instant: string, zone: string) =>
  Date.parse(instant) + zoneOffsetSeconds(zone, Date.parse(instant)) * 1000;
/** "the whole 28 days, 4 May to 1 Jun". */
const periodWords = (start: string, end: string, zone: string) => {
  const days = Math.round(
    (wallDay(end, zone) - wallDay(start, zone)) / 86_400_000,
  );
  const day = reading(zone);
  return `whole ${String(days)} day${days === 1 ? '' : 's'}, ${day(start)} to ${day(end)}`;
};
/** Why a period is billed before its end; empty for any other bill. */
function reachedWords(window: RatedTime, zone: string | undefined): string {
  const { reached, blocks } = window;
  if (!reached || !zone) return '';
  const price = blocks.every((b) => b.period === 'fourWeek')
    ? 'the 28-day price'
    : 'the price of all of it';
  return `W${periodWords(reached.start, reached.end, zone).slice(1)}: ${price} was reached on ${reading(zone)(reached.since)}. `;
}
/** BILL-AT-CAP-1: more is billed than the time until now costs. The same words
 * on the record, before Generate charges and on "Ready to bill", every day for
 * as long as it is so. */
export function overBilledWords(
  over: {
    readonly cents: string;
    readonly goesOn: boolean;
  },
  /** FEE-28-1: percentages of the time are in the amount too. */
  percentages = false,
): string {
  const amount = `${centsWords(BigInt(over.cents))}${percentages ? ' (with its percentages)' : ''}`;
  return over.goesOn
    ? `Billed ${amount} more than the time costs so far; it is taken off the next bills, or credit it. After a credit, bill that part by hand: the next bills still take it off.`
    : `Billed ${amount} more than the time costs; no later bill can take it off, so credit it.`;
}
/** CREDIT-AHEAD-1: time billed ahead that a rule gives back when it is not used. */
export function unusedTimeWords(over: {
  readonly cents: string;
  readonly ended: boolean;
  readonly sameQuantity: boolean;
}): string {
  const amount = centsWords(BigInt(over.cents));
  const billed = `Billed ${amount} ahead for time that is not used`;
  return !over.ended
    ? `${billed}, as the dates stand now. It can be credited once the time has ended.`
    : over.sameQuantity
      ? `${billed}. “${UNUSED_TIME_LABEL}” makes the credit note as a draft; nothing is credited until a person issues it.`
      : `${billed}, by the quantity this record has now, which is not the one that was billed. Credit it by hand after checking since when the quantity changed.`;
}
/** The same for a person who may not see the amounts. */
export const OVER_BILLED_UNSEEN =
  'More is billed than the time costs so far. Ask somebody who may see the amounts to look at it.';
/** DATES-CREDIT-2: what a person still does by hand, for one who may not read
 * the invoices it is about. */
export const BY_HAND_UNSEEN =
  'Something is still to be done by hand about what was invoiced. Ask somebody who may see the invoices to look at it.';
/** OUTSIDE-1: time charged again after a credit, and a credit beside down time,
 * for the same person. */
export const CHARGED_AGAIN_UNSEEN =
  'Time that was billed and credited is charged again. Ask somebody who may see the invoices whether any of that credit was goodwill.';
export const CREDITED_BESIDE_UNSEEN =
  'Some of the earlier bills was credited, and no later bill counts a credit. Ask somebody who may see the invoices whether something is to be billed by hand.';
/** And of a record that never was handed over: what still stands of it. */
export const NEVER_OUT_UNSEEN =
  'It was never handed over, and something is still billed for it. Ask somebody who may see the invoices to look at it.';
export const neverOutDraftUnseen = (made: string): string =>
  `A draft invoice made on ${made} still asks something for it and can no longer be issued: somebody who may see the invoices must archive that draft, its lines first.`;
/** And of a record that was billed before its price rules were changed. */
export const CHARGED_BEFORE_UNSEEN =
  'Nothing was drafted. This record was already billed before the billing rules changed, and billing it again could charge the same thing twice. Ask somebody who may see the invoices to look at it, or put the earlier billing rules back, then generate charges again.';
/** BILL-AT-CAP-1: why the period now running is not due, and from when. */
export function nextDueWords(
  plan: Pick<AuthoredBillingPlan, 'bindings'>,
  next: {
    readonly start: string;
    readonly end: string;
    readonly from: string | null;
  },
): string {
  const zone = plan.bindings?.agreedInterval?.zone;
  if (!zone) return '';
  const time = reading(zone, true);
  const period = `The ${periodWords(next.start, next.end, zone)}, are not due yet`;
  return next.from === null
    ? `${period}: no time is charged so far. They are billed when they end, on ${time(next.end)}, or before that once their price is reached.`
    : `${period}: more time can still cost more. If it goes on, their price is reached on ${time(next.from)} and they can be billed from then; at the latest on ${time(next.end)}.`;
}

/** FEE-AT-28-1: a fee charged once that is not billed yet, on the record. */
export const feeWaitsWords = (rule: string): string =>
  `“${rule}” goes with the first bill of the time it belongs to.`;

/**
 * FEE-28-1: what a percentage of the time was taken of, from the reviewed
 * quote itself: its rate and the time amount of the same occurrence, which is
 * all of it since the start. What is billed of it already is said beside it.
 */
export function percentageChargeWords(
  line: {
    readonly componentId: string;
    readonly occurrence: string;
    readonly derivation: readonly unknown[];
  },
  lines: readonly {
    readonly componentId: string;
    readonly occurrence: string;
    readonly entitlementCents: string;
  }[],
  billed: { readonly before: string; readonly planned?: string },
): string | null {
  const [taken] = line.derivation as readonly (
    | {
        readonly rate: string;
        readonly base: string;
        /** PRICE-KIND-1: when its rate changed: what was earned at which. */
        readonly parts?: readonly {
          readonly rate: string;
          readonly baseCents: string;
        }[];
      }
    | undefined
  )[];
  const of = lines.find(
    (other) =>
      other.componentId === taken?.base &&
      JSON.stringify(['pct', other.occurrence]) === line.occurrence,
  );
  if (!taken || !of) return null;
  const before = BigInt(billed.before),
    planned = BigInt(billed.planned ?? '0');
  const parts = [
    ...(before > planned
      ? [`${centsWords(before - planned)} of this percentage is billed already`]
      : []),
    ...(planned > 0n
      ? [`${centsWords(planned)} will be on the bills before this one`]
      : []),
  ];
  const rates = (taken.parts ?? []).reduce<{ rate: string; of: bigint }[]>(
    (all, { rate, baseCents }) => {
      const last = all.at(-1);
      if (last?.rate === rate) last.of += BigInt(baseCents);
      else all.push({ rate, of: BigInt(baseCents) });
      return all;
    },
    [],
  );
  const share =
    rates.length > 1
      ? rates
          .map(({ rate, of }) => `${rate} % of ${centsWords(of)}`)
          .join(' + ')
      : `${taken.rate} % of ${centsWords(BigInt(of.entitlementCents))}`;
  return `${bindingWords(line.componentId)}: ${share} for the time charged${before > 0n ? ' since the start' : ''}${parts.length ? `; ${parts.join(' and ')}` : ''}.`;
}

/** How much of a long charge is told: this many pricing periods one by one,
 * with their reasons or not; the first of these that fits the line's text. */
const TELLINGS = [
  [3, true],
  [2, true],
  [1, true],
  [1, false],
] as const;

/**
 * RATE-CARD-1: which of a rule's rates a time charge used and why, from the
 * blocks the engine charged. The time is all of it so far; what is billed
 * already is said beside it, and so is a longer rate that took over and made
 * this bill smaller. `planned` is the part of `before` that no stored line
 * holds: bills that are only worked out, never called billed. Null for a rule with one price or with other terms,
 * whose amounts these words would not account for.
 */
export function timeChargeWords(
  plan: Pick<
    AuthoredBillingPlan,
    'components' | 'bindings' | 'pricingWindow' | 'schedule'
  >,
  windows: readonly RatedTime[],
  billed: {
    readonly before: string;
    readonly now: string;
    readonly planned?: string;
  },
  /** EARLY-OUT-1: what is said first, whatever else has room. */
  lead = '',
  /** The room these words have: less when something is said after them. */
  limit = BILLING_LINE_WORDS_LIMIT,
): string | null {
  const alone = lead || null;
  if ((planPriceUnits(plan)?.length ?? 0) < 2) return alone;
  const last = windows.at(-1);
  if (!last || !/^[1-9]\d*$/u.test(last.quantity)) return alone;
  const units = BigInt(last.quantity);
  const sum = (rows: readonly RatedTime[]) =>
    rows.reduce((total, row) => total + BigInt(row.cents), 0n);
  const stretch = plan.pricingWindow === 'serviceTerm';
  const monthly = stretch
    ? last.rates.month !== undefined
    : (plan.pricingWindow ?? 'month') === 'month';
  const before = BigInt(billed.before),
    now = BigInt(billed.now),
    planned = BigInt(billed.planned ?? '0');
  const [longest] = blockGroups(last.blocks);
  const earlier = sum(windows.slice(0, -1)) * units;
  // Without the longest rate this bill would have been the rest of the
  // shorter ones. It took over only when the bills before are the engine's
  // own price of the time before, worked out without that rate.
  const without =
    !last.agreed &&
    last.instead &&
    last.billed &&
    before === earlier + BigInt(last.billed.cents) * units &&
    !last.billed.blocks.some((block) => block.period === longest?.period)
      ? earlier + BigInt(last.instead.cents) * units - before
      : 0n;
  const held = before - planned;
  const later = planned > 0n;
  const part = (of: string) =>
    [
      ...(held > 0n ? [`${centsWords(held)}${of} is billed already`] : []),
      ...(later
        ? [
            `${centsWords(planned)}${held > 0n ? '' : of} will be on the bills before this one`,
          ]
        : []),
    ].join(' and ');
  const after =
    before <= 0n
      ? ''
      : without > now
        ? ` The ${longest!.named} ${later ? 'takes' : 'took'} over: ${part('')}, so this bill ${later ? 'will be' : 'is'} ${centsWords(now)} instead of ${centsWords(without)}.`
        : ` ${part(' of it')}.`;
  const early = reachedWords(last, plan.bindings?.agreedInterval?.zone);
  const each = units === 1n ? '' : `For each of ${String(units)} units, `;
  const repriced = windows.map(
    (window, k) =>
      k > 0 &&
      TIME_PRICE_UNITS.some(
        (unit) => window.rates[unit] !== windows[k - 1]!.rates[unit],
      ),
  );
  // One stretch has no earlier part to sum, so a long one leaves out why this
  // bill is smaller before it says nothing.
  const tellings = stretch
    ? ([
        [1, true, after],
        [1, false, after],
        [1, false, before > 0n ? ` ${part(' of it')}.` : ''],
      ] as const)
    : TELLINGS.map(([most, why]) => [most, why, after] as const);
  for (const [most, why, then] of tellings) {
    const untold = Math.max(0, windows.length - most);
    const words =
      (lead && `${lead} `) +
      early +
      each +
      [
        ...(untold
          ? [
              `${String(untold)} earlier ${monthly ? 'month' : '4-week period'}${untold === 1 ? '' : 's'}${repriced.slice(0, untold).includes(true) ? ', at changing prices' : ''}: ${centsWords(sum(windows.slice(0, untold)))}`,
            ]
          : []),
        ...windows
          .slice(untold)
          .map(
            (w, k) =>
              `${repriced[untold + k] ? 'at new prices, ' : ''}${windowWords(w, monthly, why, plan.bindings?.agreedInterval?.zone)}`,
          ),
      ].join('; then ') +
      '.' +
      then;
    if (words.length <= limit) return words;
  }
  return [lead, early.trim()].filter(Boolean).join(' ') || null;
}

/**
 * REPEAT-BILL-1: what a person must know of a charge for days that were invoiced
 * before, when the record has another quantity now: which one it is charged for.
 * `days` are the invoiced days of the same charge, `covers` those of this one.
 * Null when it holds none of them, or the quantity is the same.
 */
export function billedQuantityWords(
  days: readonly {
    readonly start: string;
    readonly end: string;
    readonly quantity: string | null;
  }[],
  covers: readonly (readonly [string, string])[],
  now: string,
  zone: string,
): string | null {
  const at = (instant: number) => new Date(instant).toISOString();
  const again = days.flatMap((day) =>
    day.quantity !== null && Number(day.quantity) === Number(now)
      ? []
      : covers.flatMap(([start, end]) => {
          const from = Math.max(Date.parse(start), Date.parse(day.start));
          const to = Math.min(Date.parse(end), Date.parse(day.end));
          return from < to
            ? [{ start: at(from), end: at(to), quantity: day.quantity }]
            : [];
        }),
  );
  const [first] = again;
  if (!first) return null;
  const spans = `${dayIn(first.start, zone)} to ${lastDayIn(first.end, zone)}${again.length > 1 ? ' and other invoiced days' : ''}`;
  return first.quantity === null
    ? `${spans}: which quantity it was invoiced for before is not recorded, so it is charged for ${now}, the quantity now.`
    : `${spans}: charged for ${first.quantity}, the quantity it was invoiced for before, not for ${now}, the quantity now.`;
}
/** Beside several prices, why a bill is not the quantity of now times its rates. */
export const quantityChangedWords = (
  now: string,
  before: string,
  cents: string,
) =>
  `The quantity is ${now} now. What was invoiced keeps the quantity it was invoiced for: ${centsWords(BigInt(before))} is billed already, and this bill adds ${centsWords(BigInt(cents))}.`;

/** The calendar day an instant falls on in the plan's zone. */
export const dayIn = (instant: string, zone: string) => {
  const at = Date.parse(instant);
  return new Date(at + zoneOffsetSeconds(zone, at) * 1000)
    .toISOString()
    .slice(0, 10);
};
/** An end is stored as the first instant after the last day. */
export const lastDayIn = (end: string, zone: string) =>
  dayIn(new Date(Date.parse(end) - 1).toISOString(), zone);

/**
 * The customer a rule bills for a record, when the record as read says so;
 * null when the page did not read it, or it sits on the record's parent.
 */
export function billedCustomer(
  surfacePayload: unknown,
  plan: AuthoredBillingPlan,
  record: {
    readonly values: Readonly<Record<string, unknown>>;
    readonly relationLabels?:
      | Readonly<Record<string, { readonly recordId: string | null }>>
      | undefined;
  },
): string | null {
  const bindings =
    surfacePayload &&
    typeof surfacePayload === 'object' &&
    'billingRoleSources' in surfacePayload
      ? BillingRoleBindingsSchema.parse(surfacePayload.billingRoleSources)
      : [];
  const source = runtimeBillingRoles(plan, bindings)?.customer;
  if (!source || source.parent) return null;
  const id =
    source.read === 'linkTarget'
      ? record.relationLabels?.[source.sourceId]?.recordId
      : record.values[source.sourceId];
  return typeof id === 'string' && id ? id : null;
}

const proposalPlans = new WeakMap<
  object,
  ReadonlyMap<string, AuthoredBillingPlan>
>();
/** The fields that hold a price rule's stored proposal, with their rule. */
export function priceProposalFields(
  surfacePayload: unknown,
): ReadonlyMap<string, AuthoredBillingPlan> {
  if (
    !surfacePayload ||
    typeof surfacePayload !== 'object' ||
    !('billingPlans' in surfacePayload)
  )
    return new Map();
  let fields = proposalPlans.get(surfacePayload);
  if (!fields) {
    fields = new Map(
      BillingPlansSchema.parse(surfacePayload.billingPlans).flatMap((plan) =>
        plan.bindings?.agreedInterval
          ? [[plan.bindings.termsFieldId, plan] as const]
          : [],
      ),
    );
    proposalPlans.set(surfacePayload, fields);
  }
  return fields;
}

/** A price agreed on a record holds for the whole record, so it has no first
 * day of its own: this one is before every record. */
export const AGREED_FOR_ALL_OF_IT = '2000-01-01T00:00:00.000Z';
/**
 * The text stored in a proposal field, in words. It is what somebody last
 * entered on this record, published or not, and the words say so. `customer`
 * is the record's own customer now, when the page read it: a proposal stored
 * for another one says so.
 */
export function priceProposalWords(
  plan: AuthoredBillingPlan,
  text: string,
  customer: string | null = null,
): string {
  const zone = plan.bindings?.agreedInterval?.zone;
  const unreadable = 'Text that is not a price for this rule.';
  if (!zone) return unreadable;
  let stored: unknown;
  try {
    stored = JSON.parse(text);
  } catch {
    return unreadable;
  }
  const span = (row: {
    effectiveFrom: string;
    effectiveEnd?: string | undefined;
  }) =>
    `from ${dayIn(row.effectiveFrom, zone)}${row.effectiveEnd ? ` until ${lastDayIn(row.effectiveEnd, zone)}` : ''}`;
  const seen = 'Published prices are under Show prices.';
  const one = (customerId: string) =>
    customer === null
      ? 'one customer'
      : customerId === customer
        ? 'this record’s customer'
        : 'another customer, not this record’s customer';
  const given = BillingListAssignmentSchema.safeParse(stored);
  if (given.success)
    return `Last entered here: price list ${given.data.listId} for ${one(given.data.customerId)}, ${span(given.data)}. ${seen}`;
  const table = BillingRateTableSchema.safeParse(stored);
  if (
    !table.success ||
    table.data.currency !== plan.currency ||
    plan.slots.some(
      (slot) =>
        table.data.values[slot.id] === undefined &&
        !optionalPriceSlots(plan).has(slot.id),
    )
  )
    return unreadable;
  const { selector } = table.data;
  const whom =
    selector.kind === 'base'
      ? 'everyone'
      : selector.kind === 'customer'
        ? one(selector.customerId)
        : selector.kind === 'priceList'
          ? `price list ${selector.listId}`
          : {
              record: 'this record',
              item: 'one of what it prices',
              group: 'one kind',
              customerItem: 'one customer and one of what it prices',
              customerGroup: 'one customer and one kind',
              listGroup: 'one kind on a price list',
            }[selector.kind];
  const prices = priceWords(plan, table.data).join(', ');
  // A price agreed on a record names no first day when it is all of it.
  const days =
    selector.kind === 'record' &&
    table.data.effectiveFrom === AGREED_FOR_ALL_OF_IT
      ? 'all of it'
      : span(table.data);
  return `Last entered here: ${table.data.takenBack ? `take back ${prices}` : prices} for ${whom}, ${days}. ${seen}`;
}
