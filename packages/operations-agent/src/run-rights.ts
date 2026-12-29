/**
 * AI-BASE-1: what the AI may do, and the limits a company may set on it.
 *
 * Owner, 28 December 2026: "ai can do whatever it needs to, build ti with all
 * permissions and then fi needed restrcitions can be applied". So no limit is
 * the beginning: every kind of deed is done at once, with or without somebody
 * there. A limit is a row that a person adds; it asks first, or forbids.
 *
 * Fixed code, asked by the host before every deed. The model never sees or
 * sets a limit. It names no record type or trade: ids come from the caller.
 */
import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import { planConfirmationClasses, type ConfirmationClass } from './risk.js';
import type { RunCleared, RunMoves, RunState } from './run-state.js';

/** What a limit can be about: every kind of plan, and asking a person, which is
 * no deed on a record. */
export type LimitedKind = ConfirmationClass | 'askPerson';

export interface AiLimit {
  readonly limitId: string;
  /** Which kinds of deed; `all` is every one, also those added later. */
  readonly kinds: readonly LimitedKind[] | 'all';
  /** Which record types; `all` is every one. */
  readonly recordTypeIds: readonly string[] | 'all';
  readonly how: 'ask' | 'never';
  readonly when: 'always' | 'nobodyThere';
  /**
   * Only above this amount, in the smallest unit of the currency. Amounts are
   * added up over one plan, and over one chat with the chats it opened.
   */
  readonly above: {
    readonly currency: string;
    readonly amount: bigint;
  } | null;
}

/** One thing the AI is about to do, as the host reads it from the design. */
export interface AiDeed {
  readonly kinds: readonly LimitedKind[];
  readonly recordTypeIds: readonly string[];
  /** Whether its person is in the talk now (`run-there.ts`). */
  readonly somebodyThere: boolean;
  /** What it moves; `null` when it moves none or the host cannot tell. */
  readonly amount: {
    readonly currency: string;
    readonly amount: bigint;
  } | null;
}

/**
 * An exact amount in the smallest unit of its currency; `null` when either is
 * not known. A part of the smallest unit counts as a whole one, so that an
 * amount never looks smaller than it is.
 */
export function deedAmount(
  currency: unknown,
  amount: unknown,
): AiDeed['amount'] {
  if (typeof currency !== 'string' || typeof amount !== 'string') return null;
  if (!Object.hasOwn(CURRENCY_MINOR_UNITS_V0, currency)) return null;
  const units =
    CURRENCY_MINOR_UNITS_V0[currency as keyof typeof CURRENCY_MINOR_UNITS_V0];
  const parts = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(amount);
  if (!parts) return null;
  const [, minus, whole, rest = ''] = parts;
  const size =
    BigInt(whole + rest.slice(0, units).padEnd(units, '0')) +
    (/[1-9]/u.test(rest.slice(units)) ? 1n : 0n);
  return { currency, amount: minus ? -size : size };
}

/** The beginning: the AI may do everything. */
export const NO_LIMITS: readonly AiLimit[] = Object.freeze([]);

type Amount = NonNullable<AiDeed['amount']>;

/** A deed that was done, or of which nobody knows that it was not. */
export interface DoneDeed {
  /** Empty: not known, so it may be of any. The same for the types. */
  readonly kinds: readonly string[];
  readonly recordTypeIds: readonly string[];
  readonly amount: AiDeed['amount'];
  /** Whether a yes answered this limit about it. */
  cleared(limitId: string): boolean;
}

/** What a limit with an amount adds up to; `null` where a part is not known. */
export interface LimitSum {
  readonly limitId: string;
  readonly above: Amount;
  /** What was done before, since the last yes that showed this sum. */
  readonly before: Amount | null;
  /** The same with what is about to be done. */
  readonly total: Amount | null;
  /** What is about to be done by itself, by currency; `null`: not known. */
  readonly now: readonly Amount[] | null;
}

export type AiMay =
  | { readonly may: 'do' }
  | {
      readonly may: 'ask' | 'never';
      /** Which limits said so: the card names them, a person can lift them. */
      readonly limitIds: readonly string[];
      /** Of those with an amount. The card shows them: a yes clears no other. */
      readonly sums?: readonly LimitSum[];
    };

/** The strongest answer to one deed, or to several that are done together. */
export function aiMay(
  limits: readonly AiLimit[],
  deeds: AiDeed | readonly AiDeed[],
  done: readonly DoneDeed[] = [],
): AiMay {
  const asked = Array.isArray(deeds)
    ? (deeds as readonly AiDeed[])
    : [deeds as AiDeed];
  const hit = limits.flatMap((limit) => {
    const about = asked.filter(
      (deed) =>
        isAbout(limit, deed) &&
        !(limit.when === 'nobodyThere' && deed.somebodyThere),
    );
    if (about.length === 0) return [];
    const { above, limitId } = limit;
    if (above === null) return [{ limit, sum: [] }];
    const earlier = done.filter(
      (deed) =>
        isAbout(limit, deed) &&
        // What a company forbids, no yes has answered.
        (limit.how !== 'ask' || !deed.cleared(limitId)),
    );
    const before = added(above.currency, earlier);
    const total = added(above.currency, [...earlier, ...about]);
    return total && total.amount <= above.amount
      ? []
      : [
          {
            limit,
            sum: [{ limitId, above, before, total, now: byCurrency(about) }],
          },
        ];
  });
  const never = hit.filter(({ limit }) => limit.how !== 'ask');
  const strongest = never.length > 0 ? never : hit;
  if (strongest.length === 0) return { may: 'do' };
  const sums = strongest.flatMap(({ sum }) => sum);
  return {
    may: never.length > 0 ? 'never' : 'ask',
    limitIds: strongest.map(({ limit }) => limit.limitId),
    ...(sums.length > 0 ? { sums } : {}),
  };
}

/** Money out may be written as a minus: its size counts, and nothing is netted. */
function added(
  currency: string,
  parts: readonly Pick<AiDeed, 'amount'>[],
): Amount | null {
  let sum = 0n;
  for (const { amount } of parts) {
    if (amount?.currency !== currency) return null;
    sum += amount.amount < 0n ? -amount.amount : amount.amount;
  }
  return { currency, amount: sum };
}

function byCurrency(
  parts: readonly Pick<AiDeed, 'amount'>[],
): readonly Amount[] | null {
  if (parts.some(({ amount }) => amount === null)) return null;
  return [...new Set(parts.map(({ amount }) => amount!.currency))].map(
    (currency) =>
      added(
        currency,
        parts.filter(({ amount }) => amount!.currency === currency),
      )!,
  );
}

/** A deed as whoever plans it knows it. */
export type PlannedFacts = Pick<AiDeed, 'recordTypeIds' | 'amount'> & {
  readonly kind: ConfirmationClass;
  /** What it is besides, as the design declares it: a move that books. */
  readonly also?: readonly ConfirmationClass[];
};

/** Its own kinds, and "many at once" where it is one of many. */
export const kindsOf = (
  { kind, also = [] }: Pick<PlannedFacts, 'kind' | 'also'>,
  size: number,
): readonly ConfirmationClass[] => [
  ...new Set([kind, ...also]),
  ...planConfirmationClasses(
    Array.from({ length: size }, () => 'read' as const),
  ).filter((one) => one === 'bulk'),
];

/**
 * What the limits say to a plan, or to one deed of a plan with `size` steps,
 * after what was `done`. Every chat asks this one, whoever works in it.
 */
export const planMay = (
  limits: readonly AiLimit[],
  somebodyThere: boolean,
  steps: readonly PlannedFacts[],
  done: readonly DoneDeed[] = [],
  size = steps.length,
): AiMay =>
  aiMay(
    limits,
    steps.map((step) => ({
      kinds: kindsOf(step, size),
      recordTypeIds: step.recordTypeIds,
      somebodyThere,
      amount: step.amount,
    })),
    done,
  );

/** Whether any limit needs to know what was done before. */
export const addsUp = (limits: readonly AiLimit[]): boolean =>
  limits.some(({ above }) => above !== null);

/** The yes of a person to the plan of a deed. */
export interface SaidYes {
  /** Whether the card showed the sum of this limit. */
  showed(limitId: string): boolean;
  /** The amount of this deed on the card; `null`: that it is not known. */
  readonly amount: AiDeed['amount'];
}

/**
 * The same for one deed right before it is done. A yes answers every limit that
 * asks about it, but a limit with an amount only for what the card showed: its
 * sum, and no more for this deed than was read there.
 */
export function deedMay(
  limits: readonly AiLimit[],
  somebodyThere: boolean,
  deed: PlannedFacts,
  size: number,
  done: readonly DoneDeed[],
  yes: SaidYes | null,
): AiMay {
  const may = planMay(limits, somebodyThere, [deed], done, size);
  if (may.may !== 'ask' || !yes) return may;
  const sizeOf = ({ amount }: Amount) => (amount < 0n ? -amount : amount);
  const asRead =
    yes.amount === null ||
    (deed.amount?.currency === yes.amount.currency &&
      sizeOf(deed.amount) <= sizeOf(yes.amount));
  const open = (may.sums ?? []).filter(
    ({ limitId }) => !(asRead && yes.showed(limitId)),
  );
  return open.length === 0
    ? { may: 'do' }
    : { may: 'ask', limitIds: open.map(({ limitId }) => limitId), sums: open };
}

/** How a deed is written down before it is done, for the sums after it. */
export const movesOf = (deed: PlannedFacts, size: number): RunMoves => ({
  kinds: kindsOf(deed, size),
  recordTypeIds: deed.recordTypeIds,
  currency: deed.amount?.currency ?? null,
  amount: deed.amount?.amount.toString() ?? null,
});

/**
 * Every deed of these runs that counts: one whose end is not known too, and one
 * that is about to be tried again. `except`: the one that is asked about.
 */
export function doneIn(
  runs: readonly RunState[],
  except?: { readonly runId: string; readonly no: number },
): readonly DoneDeed[] {
  return runs.flatMap((run) =>
    run.steps
      .filter(
        ({ no, writes, state, moves }) =>
          writes &&
          state !== 'refused' &&
          moves !== null &&
          !(run.runId === except?.runId && no === except.no),
      )
      .map(({ no, moves, yes }): DoneDeed => {
        const wait = yes && run.waits.find((w) => w.waitId === yes.waitId);
        const shown = wait?.for.kind === 'yes' ? wait.for.clears : undefined;
        return {
          kinds: moves?.kinds ?? [],
          recordTypeIds: moves?.recordTypeIds ?? [],
          amount:
            moves?.currency && moves.amount !== null
              ? { currency: moves.currency, amount: BigInt(moves.amount) }
              : null,
          cleared: (limitId) =>
            shown?.[limitId] !== undefined ||
            runs.some(
              ({ cleared }) => (cleared[limitId]?.[run.runId] ?? 0) >= no,
            ),
        };
      }),
  );
}

/** What a card that shows these sums, taken from these runs, is about. */
export const clearedBy = (
  may: AiMay,
  runs: readonly RunState[],
): RunCleared => {
  const upTo = Object.fromEntries(
    runs.map(({ runId, steps }) => [runId, steps.length]),
  );
  return Object.fromEntries(
    (may.may === 'ask' ? (may.sums ?? []) : []).map(({ limitId }) => [
      limitId,
      upTo,
    ]),
  );
};

/** Why a deed is not done now, for the AI and the person; `null`: it is. */
export function whyNot(may: AiMay): string | null {
  return may.may === 'never'
    ? 'Your company does not let the AI do this.'
    : may.may === 'ask'
      ? 'Your company now wants a person to say yes to this. Plan it again.'
      : null;
}

/** Whether a limit is about this deed. In doubt it is: somebody set it. */
function isAbout(
  { kinds, recordTypeIds, above }: AiLimit,
  deed: Pick<DoneDeed, 'kinds' | 'recordTypeIds'>,
): boolean {
  // A question moves no amount, so one above an amount is not about it.
  if (
    above &&
    deed.kinds.length > 0 &&
    deed.kinds.every((kind) => kind === 'askPerson')
  )
    return false;
  return (
    (kinds === 'all' ||
      deed.kinds.length === 0 ||
      kinds.some((kind) => deed.kinds.includes(kind))) &&
    // A deed whose record types are not known may be about any of them.
    (recordTypeIds === 'all' ||
      deed.recordTypeIds.length === 0 ||
      deed.recordTypeIds.some((id) => recordTypeIds.includes(id)))
  );
}
