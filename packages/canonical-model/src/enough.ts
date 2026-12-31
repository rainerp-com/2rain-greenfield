import {
  buyingOrdersDeclared,
  exactDecimal,
  exactUnits,
} from './buying-orders.js';
import type { ExpectedEvery, ExpectedOfItem } from './expected-need.js';
import { madePlanDeclared } from './made-plan.js';

/**
 * BUY-ENOUGH-1: what is enough of an item. A company says in which fields its
 * smallest order, its pack size and its spare amount stand, on the item or on a
 * record type of its own that links to a supplier and an item, and over how many
 * days its use is counted. This file is the declaration and the arithmetic, one
 * for what is bought and what is made (`made-plan.ts`); what is read is in
 * `postgres-provider/src/enough-read.ts`.
 */
export const ENOUGH_SURFACE_READER = 305;
export const MOST_USED_DAYS = 730;

/** Numbers of one place: the item itself, or a record type that links to it. */
export interface EnoughSizes {
  readonly smallest?: string | undefined;
  readonly pack?: string | undefined;
  /** Its link to the item; without one the fields are the item's own. */
  readonly item?: string | undefined;
  /** Its link to the supplier it is about. */
  readonly supplier?: string | undefined;
}
export interface EnoughDeclaration {
  /** In the order they are asked. */
  readonly sizes?: readonly EnoughSizes[] | undefined;
  readonly spare?:
    { readonly field: string; readonly item?: string | undefined } | undefined;
  readonly usedDays?: number | undefined;
  /** A date of an order whose lines are promised, or of those lines. */
  readonly neededOn?: string | undefined;
}
export const enoughDeclared = (
  application: unknown,
): EnoughDeclaration | null =>
  buyingOrdersDeclared(application)?.enough ?? null;
/** The day an order needs its goods: the plan for made parts names it, or what
 * is enough does. */
export const neededOnOf = (application: unknown): string | undefined =>
  madePlanDeclared(application)?.neededOn ??
  enoughDeclared(application)?.neededOn;
/** Whether it says how many must be there, and not only in what sizes. */
export const countsNeed = (enough: EnoughDeclaration | null): boolean =>
  enough?.spare !== undefined || enough?.usedDays !== undefined;

export interface Sizes {
  readonly smallest: string | null;
  readonly pack: string | null;
  /** Rows that say different numbers, in words; nothing is rounded by them. */
  readonly unclear: string | null;
}
export const NO_SIZES: Sizes = { smallest: null, pack: null, unclear: null };

/** What is known of one item, as read. */
export interface ItemEnough {
  readonly spare: string | null;
  /** What left stock in the days that are counted; `short`: too little history
   * to say; null: use is not counted. */
  readonly used:
    | { readonly quantity: string; readonly days: number; readonly to: string }
    | {
        readonly short: true;
        readonly days: number;
        readonly from: string;
        /** What left stock since then, though it is too little to go by. */
        readonly left: string;
      }
    | null;
  /** The company's own day. */
  readonly today: string;
  readonly sizesOf: (supplierId: string | null) => Sizes;
  /** DEMAND-1: the numbers that say what is likely to come; past use counts for
   * the days none of them covers. */
  readonly expected?: ExpectedOfItem | undefined;
}
/** The day lies in a week or month with an expected number. */
export const coveredBy = (
  expected: ExpectedOfItem | undefined,
  day: string,
): boolean =>
  expected?.times.some((one) => one.from <= day && day < one.to) ?? false;
/** So many that come on a day; no day: they count as there. */
export interface Coming {
  readonly quantity: string;
  readonly day: string | null;
  /** The record it is being made on. */
  readonly made?: string | undefined;
}
/** What is being made and there in time, by the record it is made on. */
export interface BeingMade {
  readonly quantity: string;
  readonly made: string;
  readonly draft: boolean;
}

const PLACES = 9;
const STEP = 10n ** BigInt(30 - PLACES);
const above = (n: bigint, d: bigint) => (n + d - 1n) / d;
/** `n / d`, rounded up to what a quantity can hold. */
const up = (n: bigint, d = 1n) => above(n, d * STEP) * STEP;
const positive = (value: string | null) => {
  const units = value === null ? 0n : exactUnits(value);
  return units > 0n ? units : 0n;
};
export const dayAfter = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Up to the smallest order, then up to whole packs; nothing stays nothing. */
export function inSizes(quantity: string, { smallest, pack }: Sizes): string {
  let units = exactUnits(quantity);
  if (units <= 0n) return quantity;
  const least = positive(smallest);
  const whole = positive(pack);
  if (units < least) units = least;
  if (whole > 0n) units = above(units, whole) * whole;
  return exactDecimal(units);
}
/** What is wrong with a quantity somebody wrote, in words, or null. */
export function besideSizes(
  quantity: string,
  { smallest, pack }: Sizes,
  unit: string,
): string | null {
  const units = exactUnits(quantity);
  const whole = positive(pack);
  const said = [
    ...(units < positive(smallest)
      ? [`the smallest order is ${withUnit(smallest!, unit)}`]
      : []),
    ...(whole > 0n && units % whole !== 0n
      ? [`it comes in packs of ${withUnit(pack!, unit)}`]
      : []),
  ];
  return units > 0n && said.length ? said.join(', and ') : null;
}
export const levelWords = (level: string, unit: string) =>
  `Up to its minimum or level: ${withUnit(level, unit)}.`;
const withUnit = (quantity: string, unit: string) =>
  `${exactDecimal(exactUnits(quantity))}${unit ? ` ${unit}` : ''}`;

/** What must be there on the day the goods can be here: use until then, where it
 * is more than what is promised by then, and the spare amount beside it. */
export interface EnoughNeed {
  /** The first day goods ordered today are here; null: nobody said how long
   * it takes. */
  readonly by: string | null;
  readonly used: bigint;
  /** Over so many of the days until then use counts: all but those an expected
   * number covers. */
  readonly usedDays: number;
  readonly spare: bigint;
}
export function enoughNeed(
  enough: ItemEnough,
  leadDays: number | null,
): EnoughNeed {
  const { used, expected } = enough;
  let usedDays = leadDays ?? 0;
  if (expected)
    for (let day = (leadDays ?? 0) - 1; day >= 0; day -= 1)
      if (coveredBy(expected, dayAfter(enough.today, day))) usedDays -= 1;
  return {
    usedDays,
    by: leadDays === null ? null : dayAfter(enough.today, leadDays),
    used:
      used && 'quantity' in used && leadDays !== null
        ? up(positive(used.quantity) * BigInt(usedDays), BigInt(used.days))
        : 0n,
    spare: positive(enough.spare),
  };
}

/** The sum of one item, as it is shown line by line, in its own unit. */
export interface EnoughSum {
  readonly by: string | null;
  readonly inStock: string;
  /** On the way and there by that day, or without a day. */
  readonly inTime: string;
  /** Of `inTime`, what is being made. */
  readonly making: readonly BeingMade[];
  readonly late: readonly Coming[];
  readonly promised: string;
  /** For what is made of it, by that day. */
  readonly parts: string;
  readonly used: string;
  readonly spare: string;
  readonly drafted: string;
  /** DEMAND-1: what is likely beyond what really came or is ordered, by that
   * day; where the item has expected numbers. */
  readonly expected?: {
    readonly every: ExpectedEvery;
    /** The weeks or months that begin by that day. */
    readonly times: readonly {
      readonly from: string;
      readonly likely: string;
      /** Really ordered in it, open or finished. */
      readonly real: string;
      /** What of the rest is wanted by that day. */
      readonly wanted: string;
      readonly whose?: string;
    }[];
    readonly more: string;
    /** Days until then that use counts for, for no number covers them. */
    readonly usedDays: number;
    /** What is really wanted on those days: use is compared with that alone. */
    readonly against: string;
    /** The first day no number is there for, where a later one was needed. */
    readonly ends?: string;
    /** Of what is made: what it takes that has no delivery days. */
    readonly noLead?: readonly string[];
  };
  /** Missing on that day; and what is missing only later. */
  readonly missing: string;
  readonly later: string;
}

/** The sum in words, one line for each figure. `proposed`: rounded. */
export function sumLines(
  sum: EnoughSum,
  enough: ItemEnough,
  sizes: Sizes,
  {
    unit,
    proposed,
    level,
    made,
  }: {
    readonly unit: string;
    readonly proposed: string;
    /** What the minimum or the level asks for, where that is more. */
    readonly level?: string;
    readonly made: boolean;
  },
): string[] {
  const count = (quantity: string) => withUnit(quantity, unit);
  const { used } = enough;
  const by = sum.by === null ? '' : ` by ${sum.by}`;
  const wanted = sum.expected
    ? exactUnits(sum.expected.against)
    : exactUnits(sum.promised) + exactUnits(sum.parts);
  const byUse = exactUnits(sum.used) > wanted;
  const larger = byUse ? sum.used : exactDecimal(wanted);
  const all = exactDecimal(exactUnits(sum.missing) + exactUnits(sum.later));
  return [
    `In stock: ${count(sum.inStock)}.`,
    `On the way${by}: ${count(sum.inTime)}${madeOnWords(sum.making, unit)}.`,
    ...sum.late.map(
      ({ quantity, day, made: on }) =>
        `On the way, but too late to count: ${count(quantity)} on ${day!}${on === undefined ? '' : `, being made on “${on}”`}.`,
    ),
    `Promised${by}: ${count(sum.promised)}.`,
    ...(sum.parts === '0'
      ? []
      : [`Needed for made parts: ${count(sum.parts)}.`]),
    ...expectedLines(sum, enough, unit),
    ...(used === null || sum.expected?.usedDays === 0
      ? []
      : 'short' in used
        ? [
            `Used until it can be here: too little history. Nothing of it moved before ${used.from}, and use is counted over ${String(used.days)} days.${exactUnits(used.left) > 0n ? ` ${count(used.left)} left stock since, which counts for nothing here.` : ''}`,
          ]
        : sum.by === null
          ? [
              `Used until it can be here: not known, for nobody said how many days it takes. ${usedWords(used, unit)}`,
            ]
          : [
              `Used until ${sum.by}: ${count(sum.used)}. ${usedWords(used, unit)}`,
              `The larger of the two counts, never both: ${count(larger)}${byUse ? ', what is used' : `, what is promised${sum.parts === '0' ? '' : ' and needed for made parts'}`}.`,
            ]),
    ...(enough.spare === null ? [] : [`Spare: ${count(sum.spare)}.`]),
    ...(sum.drafted === '0'
      ? []
      : [`On drafts already: ${count(sum.drafted)}.`]),
    ...(sum.later === '0'
      ? []
      : [
          `Missing${by}: ${count(sum.missing)}, and ${count(sum.later)} later.`,
        ]),
    ...(level === undefined ? [] : [levelWords(level, unit)]),
    sizedWords(level ?? all, proposed, sizes, unit, made),
    ...(sizes.unclear
      ? [`${sizes.unclear}, so nothing is rounded by them.`]
      : []),
  ];
}
/** What is likely, beside what is real: never both for the same time. */
function expectedLines(
  { expected, by }: EnoughSum,
  enough: ItemEnough,
  unit: string,
): string[] {
  if (!expected || !expected.times.length) return [];
  const { every, times, more, usedDays, ends, noLead = [] } = expected;
  const count = (quantity: string) => withUnit(quantity, unit);
  const named = times.slice(0, MOST_NAMED).map((time) => {
    const rest = exactUnits(time.likely) - exactUnits(time.real);
    const all = rest <= 0n || exactUnits(time.wanted) >= rest;
    return `${every === 'week' ? `week from ${time.from}` : time.from.slice(0, 7)}: ${count(time.likely)} expected${time.whose === undefined ? '' : ` (${time.whose})`}, ${count(time.real)} really ordered${
      rest <= 0n
        ? ''
        : all
          ? `, ${count(time.wanted)} more`
          : `, the rest laid over its days: ${count(time.wanted)} wanted by ${by ?? enough.today}`
    }`;
  });
  return [
    `Expected${by === null ? ` in this ${every}, for nobody said how many days it takes` : ` by ${by}`}, the larger of expected and really ordered in each ${every}, never both: ${named.join('; ')}${times.length > named.length ? `; and ${String(times.length - named.length)} more ${every}s` : ''}. That is ${count(more)} beside what is promised.`,
    ...(ends === undefined
      ? []
      : [
          `No expected number stands from ${ends} on, and later days count too.`,
        ]),
    ...(noLead.length
      ? [
          `How far ahead its parts must be looked at is not known: ${noLead.join(', ')} ${noLead.length === 1 ? 'has' : 'have'} no delivery days.`,
        ]
      : []),
    ...(enough.used === null
      ? []
      : [
          usedDays === 0
            ? 'Past use does not count: an expected number covers every one of these days.'
            : `Past use counts for ${String(usedDays)} of these days only, those no expected number covers, and is compared with what is promised in those alone.`,
        ]),
  ];
}
const MOST_NAMED = 5;
const madeOnWords = (making: readonly BeingMade[], unit: string) => {
  if (!making.length) return '';
  const named = making
    .slice(0, MOST_NAMED)
    .map(
      ({ quantity, made, draft }) =>
        `${withUnit(quantity, unit)} being made on ${draft ? 'the draft ' : ''}“${made}”`,
    );
  const more = making.length - named.length;
  return `, of it ${named.join(', ')}${more ? ` and more on ${String(more)} others` : ''}`;
};
const usedWords = (
  used: {
    readonly quantity: string;
    readonly days: number;
    readonly to: string;
  },
  unit: string,
) => {
  const total = positive(used.quantity);
  const each = up(total, BigInt(used.days));
  const exact = each * BigInt(used.days) === total;
  const thousandth = 10n ** 27n;
  const shown = exact ? each : above(each, thousandth) * thousandth;
  return `${withUnit(used.quantity, unit)} left stock in the ${String(used.days)} days up to ${used.to}, ${exact ? '' : 'about '}${withUnit(exactDecimal(shown), unit)} a day.`;
};
/** "12 needed, in packs of 10, so 20". */
export function sizedWords(
  needed: string,
  proposed: string,
  sizes: Sizes,
  unit: string,
  made: boolean,
): string {
  const count = (quantity: string) => withUnit(quantity, unit);
  if (exactUnits(needed) === exactUnits(proposed))
    return `Proposed: ${count(proposed)}.`;
  const why = [
    ...(exactUnits(needed) < positive(sizes.smallest)
      ? [`${made ? 'made' : 'sold'} from ${count(sizes.smallest!)}`]
      : []),
    ...(positive(sizes.pack) > 0n
      ? [
          `${made ? 'made in batches' : 'sold in packs'} of ${count(sizes.pack!)}`,
        ]
      : []),
  ].join(', ');
  return `${count(needed)} needed, ${why}, so ${count(proposed)}.`;
}
