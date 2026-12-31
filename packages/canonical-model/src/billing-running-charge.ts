import type { BillingCoverageLine } from './billing-charge-set.js';
import type { ChargeBalance } from './charge-balance.js';
import { moneyText } from './money-text.js';

/**
 * RUNNING-CHARGE-2: what one billed record has been charged so far, before
 * tax, as of a stated moment. It is split the way Generate charges splits it:
 * `billed` is what already stands on an invoice (a draft included), and
 * `unbilled` is exactly what Generate would draft now, pressed until nothing
 * more is due (each press drafts one closed period). No amount is worked out
 * here: both parts are sums of cents the billing engine returned.
 */
export type ChargeSoFar =
  | {
      readonly status: 'charge';
      /** Exact decimals with two decimals, e.g. "210.00". */
      readonly total: string;
      readonly billed: string;
      readonly unbilled: string;
      readonly currency: string;
      /** The review instant the engine worked to. */
      readonly asOf: string;
      /** No billing period has closed or opened yet under any of its rules,
       * and nothing was ever charged. */
      readonly nothingDueYet: boolean;
      /** Price rules billed once, when the service ends, that wait for that
       * end: all of the record's rules, some of them, or none (null). */
      readonly atEnd: 'all' | 'some' | null;
      /** MERGE-RECORDS-1: its service has not ended, so time alone can still
       * bring a charge: the day of the next bill, null when that waits for an
       * end nobody knows yet. Absent once every rule's service has ended. */
      readonly running?: { readonly nextBill: string | null };
      /** SEVERAL-UNITS-1: the lines of a record of which something is not
       * billed yet, by name. */
      readonly unbilledOn?: readonly string[];
      /** RATE-CARD-1: for each part not billed yet of a rule with several
       * time prices, which of them were used and why. */
      readonly reasons?: readonly string[];
      /** BILL-AT-CAP-1: why the period now running is not due yet and from
       * when it is, for each rule that bills a period once its price is
       * reached. */
      readonly waits?: readonly string[];
      /** BILL-AT-CAP-1: more is billed than the time until now costs, in
       * words with the amount, for each rule of which that is so. */
      readonly overBilled?: readonly string[];
      /** PRICE-KIND-1, only where it was asked: what the time until now comes to
       * under one rule, also of a period that still runs; what of it stands on
       * invoices, what the next bill is, and whether a draft stands. */
      readonly comesTo?: {
        readonly total: string;
        readonly billed: string;
        readonly next: string;
        readonly drafts: boolean;
      };
      /** HIRE-CORRECT-1: what was credited and is owed again, which no charge
       * bills by itself, in words with the amount a person has to bill. */
      readonly byHand?: readonly string[];
      /** BATCH-268: the credits those words call drafted, not issued yet: a link
       * for whoever may read each. */
      readonly creditDrafts?: readonly {
        readonly entityId: string;
        readonly recordId: string;
      }[];
      /** CANCELLED-CHARGES-1, only of a record that is or was cancelled. */
      readonly calledOff?: ChargeCalledOff;
      /** What "Ready to bill" says beside the amount, when it asked. */
      readonly due?: DueNow;
    }
  | {
      readonly status: 'refused';
      readonly reason: string;
      /** `later`: the page's time or periods were used up before this row.
       * `stopped`: a record as it stands now is not charged at all. Absent:
       * its charge cannot be worked out. */
      readonly kind?: 'later' | 'stopped';
      /** MERGE-RECORDS-1, only where it was asked (`finished`): the answer is
       * known although there is no charge. Nothing more is owed, or invoices
       * stand for time that is not charged and have to be credited. Absent: it
       * cannot be told. */
      readonly leaves?: 'nothing' | 'credit';
    };

/**
 * BILL-AT-CAP-1: the part not billed yet as something to bill now. A held
 * record is never billed with others: an invoice of it was voided, or its
 * draft removed, and nobody has billed it again since. A draft a person
 * changed is left to that person.
 */
export interface DueNow {
  readonly customerId: string;
  /** What its charges are worked out from, as one digest: each rule with its
   * version, how often it was charged and voided, and the use it bills by. */
  readonly coverage: string;
  /** Since when the oldest part is due; null when nothing is. */
  readonly since: string | null;
  /** The zone the price rule counts its days in. */
  readonly zone: string;
  /** Drafts its charges stand on now, this record's part of each. */
  readonly drafts: readonly {
    readonly entityId: string;
    readonly documentId: string;
    readonly madeAt: string;
    readonly cents: string;
  }[];
  readonly why: readonly string[];
  readonly hold: string | null;
  readonly touched: string | null;
  /** A draft stands that was made before a correction, and nothing is due. */
  readonly outdated?: true;
  /** HIRE-CORRECT-1: what a person has to do that no charge does: an amount to
   * bill or a credit to give after a correction, in words. */
  readonly toDo?: readonly string[];
  /** By draft invoice: what of it was credited for a hand-over that was taken
   * back and is charged again there, in words. */
  readonly chargedAgain?: Readonly<Record<string, string>>;
  /** The drafts that were made before a change of the record, whatever is due
   * now: they cannot be issued as they stand. */
  readonly stale?: readonly string[];
}

/** A page's charges: `withheld` when the viewer may not read the prices or
 * the invoices (the column is left out, never shown as zero). */
export type ChargesSoFar =
  | {
      readonly status: 'withheld';
      /** The records billed too much so far, named to a person who may read
       * the prices but not the invoices, without any figure. */
      readonly overBilled?: readonly string[];
    }
  | {
      readonly status: 'read';
      readonly cells: Readonly<Record<string, ChargeSoFar>>;
    };

/** The last use of a booking as a correction would leave it. */
export interface PlannedUse {
  readonly start: string;
  readonly end: string | null;
  /** From when the charge was to stop, where the return that is corrected had
   * taken that stop off: it counts again in this use. */
  readonly stop?: string | null;
}
/** HIRE-CORRECT-1: a question before the dates of a booking are changed: the
 * whole price of the record for each of these dates, before tax. */
export interface DatesPriceRequest {
  readonly entityId: string;
  readonly recordId: string;
  readonly company: string;
  /** The booking role whose dates are asked about. */
  readonly slotId: string;
  /** The first as it stands now, the others as they would be saved. */
  readonly dates: readonly {
    /** What the record's own dates would say, by field; others stay. */
    readonly record: Readonly<Record<string, string>>;
    /** The booked time, for a rule that bills from hand-over to return. */
    readonly booked: { readonly start: string; readonly end: string };
    /** Its last use as it would be recorded (no end while it is out), or null
     * when none would be; left out, as it is recorded now. */
    readonly use?: PlannedUse | null;
    /** RENT-STOPS-1: one stop or collection of its use as it would be put
     * right: from then on, or taken back (null). `stop`: a stop planned for
     * later that counts again with it. */
    readonly moment?: {
      readonly id: string;
      readonly start: string | null;
      readonly stop?: string;
    };
  }[];
  /** Also what is owed after the last of the dates, with the booking that is
   * asked about: what was billed by hand for it is found by it. */
  readonly billed?: true;
  readonly bookingId?: string;
}
export type DatesPrice =
  | {
      readonly status: 'price';
      readonly currency: string;
      /** One exact decimal for each of the dates asked, in their order. */
      readonly amounts: readonly string[];
      /** A rule bills when it really goes out and comes back. */
      readonly byUse: boolean;
      /** What each rule is owed after it (`billed`), for each that has an issued
       * invoice; `withheld` from a person who may not read the invoices. */
      readonly balances?: readonly ChargeBalance[] | 'withheld';
      /** An invoice stands by a rule that credits time not used itself, and bills
       * a longer time itself (CREDIT-AHEAD-1), and some use is left. */
      readonly givesBack?: true;
      /** DATES-CREDIT-1: what still stands billed for an earlier booking whose
       * hand-over was taken back, a sentence for each rule: Generate's own. It is
       * in no balance. */
      readonly earlier?: readonly string[];
    }
  | { readonly status: 'none' | 'withheld' }
  | { readonly status: 'refused'; readonly reason: string };

/** Cents as an exact decimal of two places ("-5" -> "-0.05"). */
export function centsAmount(cents: bigint): string {
  const negative = cents < 0n;
  const digits = (negative ? -cents : cents).toString().padStart(3, '0');
  return `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** CANCELLED-CHARGES-1: when a billed record was cancelled, for the words. */
export interface ChargeCalledOff {
  /** The zone its price rule counts its days in. */
  readonly zone: string;
  /** Since when it is cancelled; null while it stands. */
  readonly since: string | null;
  /** Its time had begun by then, under any of its rules. */
  readonly began: boolean;
  /** It is charged until then all the same: a rule of it says so of an early
   * end, or that time stood on a bill already. */
  readonly until?: string;
  /** While it was cancelled, before it was opened again. */
  readonly breaks: readonly { readonly start: string; readonly end: string }[];
}

/** What one review was worked out from, as those words need it. */
export function chargeCalledOffOf(
  rules: readonly {
    readonly zone: string;
    readonly anchor: string;
    readonly serviceEnd: string | null;
    readonly calledOff?:
      | readonly { readonly start: string; readonly end: string | null }[]
      | undefined;
    /** What of the cancelled time is charged all the same. */
    readonly kept?:
      readonly { readonly start: string; readonly end: string }[] | undefined;
  }[],
): ChargeCalledOff | undefined {
  const [first] = rules;
  const times = first?.calledOff ?? [];
  if (!first || !times.length) return undefined;
  const since = times.find(({ end }) => end === null)?.start ?? null;
  const at = Date.parse;
  const until =
    since === null
      ? undefined
      : rules
          .flatMap(({ serviceEnd, kept = [] }) =>
            [serviceEnd, ...kept.map(({ end }) => end)].filter(
              (end) => end !== null && at(end) > at(since),
            ),
          )
          .filter((end) => end !== null)
          .sort()
          .at(-1);
  return {
    zone: first.zone,
    since,
    began: since === null || rules.some(({ anchor }) => at(anchor) < at(since)),
    ...(until !== undefined && { until }),
    // Of a break only what no rule of it charges.
    breaks: times.flatMap(({ start, end }) => {
      if (end === null) return [];
      const from = rules
        .flatMap(({ kept = [] }) => kept)
        .filter((one) => at(one.start) <= at(start) && at(one.end) > at(start))
        .reduce((so, one) => Math.max(so, at(one.end)), at(start));
      return from < at(end)
        ? [{ start: new Date(from).toISOString(), end }]
        : [];
    }),
  };
}

/** The same of a record and its lines: said once where it is one cancelling.
 * What began of any of them began; undefined where one of them differs. */
export function calledOffTogether(
  parts: readonly (ChargeCalledOff | undefined)[],
): ChargeCalledOff | undefined {
  const [first] = parts;
  const key = (one: ChargeCalledOff | undefined) =>
    JSON.stringify([one?.since, one?.breaks]);
  if (!first || parts.some((one) => key(one) !== key(first))) return undefined;
  const until = parts
    .flatMap((one) => one?.until ?? [])
    .sort()
    .at(-1);
  return {
    ...first,
    began: parts.some((one) => one!.began),
    ...(until !== undefined && { until }),
  };
}

const momentIn = (timeZone: string) => (instant: string) => {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone, ...options }).format(
      new Date(instant),
    );
  return `${part({ day: 'numeric', month: 'long', year: 'numeric' })}, ${part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
};

/** Before the yes to an action that takes a cancelled record up again. */
export const takenUpAgainWords = (
  zone: string,
  since: string,
  /** A rule keeps a period in advance whole, so that time is in it. */
  keeps: boolean,
): string =>
  keeps
    ? 'Its price rules charge again from this moment.'
    : `Its price rules charge again from this moment, never for the time since ${momentIn(zone)(since)}, when it was cancelled.`;

/** The one sentence about it: when its charges stopped, and what is still owed
 * for the time before. */
export function calledOffWords(
  charge: Pick<
    Extract<ChargeSoFar, { status: 'charge' }>,
    'calledOff' | 'unbilled' | 'currency'
  >,
): string {
  const { calledOff } = charge;
  if (!calledOff) return '';
  const moment = momentIn(calledOff.zone);
  const { since, began, until, breaks } = calledOff;
  const left = (time: string) =>
    /[1-9]/u.test(charge.unbilled)
      ? `${charge.currency} ${moneyText(charge.unbilled)} ${time}is still to bill`
      : `nothing ${time}is left to bill`;
  return [
    ...breaks.map(
      ({ start, end }) =>
        `Not charged from ${moment(start)} to ${moment(end)}, while it was cancelled.`,
    ),
    ...(since === null
      ? []
      : !began
        ? [
            `Cancelled on ${moment(since)}, before its time began: nothing is charged for it.`,
          ]
        : until
          ? [
              `Cancelled on ${moment(since)}; it is charged until ${moment(until)}, by its price rule or by a bill that stands: ${left('')}.`,
            ]
          : [
              `Cancelled on ${moment(since)}, and its charges stopped then: ${left('for the time before ')}.`,
            ]),
  ].join(' ');
}

/** One price rule's review, as Generate's own review returns it. */
export interface ReviewedCharge {
  /** The lines that still stand on an invoice (`liveCoverage`). */
  readonly live: readonly Pick<BillingCoverageLine, 'cents'>[];
  /** The lines Generate would draft until nothing is due (`chargeSetOf`). */
  readonly drafting: readonly {
    readonly cents: string;
    readonly currency: string;
  }[];
  readonly currency: string;
  readonly asOf: string;
  readonly reviewStatus: string;
  /** Generate has already recorded a charge set under this rule. */
  readonly charged: boolean;
  /** Billed once, when the service ends, and it has not ended yet. */
  readonly waitsForEnd: boolean;
  /** Its service has not ended (`upcomingCharge`). */
  readonly upcoming?: { readonly day: string | null } | null;
  readonly reasons?: readonly string[];
  readonly waits?: string;
  readonly overBilled?: string;
  readonly byHand?: string;
  readonly creditDrafts?: readonly {
    readonly entityId: string;
    readonly recordId: string;
  }[];
}

/** Every price rule of one record together, as one Generate drafts them. */
export function chargeSoFarOf(rules: readonly ReviewedCharge[]): ChargeSoFar {
  const currency = rules[0]?.currency;
  if (
    currency === undefined ||
    rules.some(
      (rule) =>
        rule.currency !== currency ||
        rule.drafting.some((line) => line.currency !== currency),
    )
  )
    return { status: 'refused', reason: 'Its price rules use two currencies.' };
  const sum = (lines: readonly { readonly cents: string }[]) =>
    lines.reduce((total, line) => total + BigInt(line.cents), 0n);
  const billed = rules.reduce((total, rule) => total + sum(rule.live), 0n);
  const unbilled = rules.reduce(
    (total, rule) => total + sum(rule.drafting),
    0n,
  );
  const upcoming = rules.flatMap((rule) => rule.upcoming ?? []);
  return {
    status: 'charge',
    total: centsAmount(billed + unbilled),
    billed: centsAmount(billed),
    unbilled: centsAmount(unbilled),
    currency,
    asOf: rules
      .map((rule) => rule.asOf)
      .sort()
      .at(-1)!,
    nothingDueYet: rules.every(
      (rule) => rule.reviewStatus === 'notDue' && !rule.charged,
    ),
    atEnd: rules.every((rule) => rule.waitsForEnd)
      ? 'all'
      : rules.some((rule) => rule.waitsForEnd)
        ? 'some'
        : null,
    ...(upcoming.length > 0 && {
      running: {
        nextBill:
          upcoming
            .flatMap(({ day }) => day ?? [])
            .sort()
            .at(0) ?? null,
      },
    }),
    ...(rules.some((rule) => rule.reasons?.length) && {
      reasons: rules.flatMap((rule) => rule.reasons ?? []),
    }),
    ...(rules.some((rule) => rule.waits) && {
      waits: rules.flatMap((rule) => (rule.waits ? [rule.waits] : [])),
    }),
    ...(rules.some((rule) => rule.byHand) && {
      byHand: rules.flatMap((rule) => rule.byHand ?? []),
    }),
    ...(rules.some((rule) => rule.overBilled) && {
      overBilled: rules.flatMap((rule) => rule.overBilled ?? []),
    }),
    ...(rules.some((rule) => rule.creditDrafts?.length) && {
      creditDrafts: eachOnce(rules.flatMap((rule) => rule.creditDrafts ?? [])),
    }),
  };
}

/** DATES-CREDIT-2: one credit drafted for several rules or lines is one paper. */
export const eachOnce = <T extends { readonly recordId: string }>(
  papers: readonly T[],
): readonly T[] => [
  ...new Map(papers.map((one) => [one.recordId, one] as const)).values(),
];

/** Why a figure may still be 0.00 or incomplete, in words; empty when all of
 * it is worked out as time passes. */
export const atEndNote = (
  charge: Pick<Extract<ChargeSoFar, { status: 'charge' }>, 'atEnd'>,
): string =>
  charge.atEnd === 'all'
    ? 'Billed once, when it ends.'
    : charge.atEnd === 'some'
      ? 'One part is billed once, when it ends.'
      : '';

const withoutCalledOff = (
  charge: Extract<ChargeSoFar, { status: 'charge' }>,
): Extract<ChargeSoFar, { status: 'charge' }> => {
  const rest = { ...charge };
  delete (rest as { calledOff?: unknown }).calledOff;
  return rest;
};

/** What the record page adds under the figure about what is due. */
export function dueNote(
  charge: Extract<ChargeSoFar, { status: 'charge' }>,
): string {
  const next = charge.waits?.join(' ') ?? '';
  const withNext = (words: string) => [words, next].filter(Boolean).join(' ');
  const waits = atEndNote(charge);
  const calledOff = calledOffWords(charge);
  if (charge.calledOff?.since) return withNext(calledOff);
  if (calledOff)
    return [calledOff, dueNote(withoutCalledOff(charge))]
      .filter(Boolean)
      .join(' ');
  if (waits) return withNext(waits);
  if (charge.nothingDueYet) return withNext('No billing period is due yet.');
  return withNext(
    BigInt(charge.unbilled.replace('.', '')) === 0n &&
      BigInt(charge.billed.replace('.', '')) !== 0n
      ? 'Nothing more is due now.'
      : '',
  );
}
