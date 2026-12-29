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
  /** Only above this amount, in the smallest unit of the currency. */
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

export type AiMay =
  | { readonly may: 'do' }
  /** Which limits said so: the card names them, and a person can lift them. */
  | { readonly may: 'ask' | 'never'; readonly limitIds: readonly string[] };

export function aiMay(limits: readonly AiLimit[], deed: AiDeed): AiMay {
  const hit = limits.filter((limit) => holds(limit, deed));
  const never = hit.filter((limit) => limit.how !== 'ask');
  const strongest = never.length > 0 ? never : hit;
  return strongest.length === 0
    ? { may: 'do' }
    : {
        may: never.length > 0 ? 'never' : 'ask',
        limitIds: strongest.map((limit) => limit.limitId),
      };
}

/** A deed as whoever plans it knows it. */
export type PlannedFacts = Pick<AiDeed, 'recordTypeIds' | 'amount'> & {
  readonly kind: ConfirmationClass;
};

/**
 * What the limits say to a plan, or to one deed of a plan with `size` steps.
 * Every chat asks this one, whoever works in it. The strongest answer counts.
 */
export function planMay(
  limits: readonly AiLimit[],
  somebodyThere: boolean,
  steps: readonly PlannedFacts[],
  size = steps.length,
): AiMay {
  const bulk = planConfirmationClasses(
    Array.from({ length: size }, () => 'read' as const),
  ).filter((kind) => kind === 'bulk');
  const answers = steps.map(({ kind, recordTypeIds, amount }) =>
    aiMay(limits, {
      kinds: [kind, ...bulk],
      recordTypeIds,
      somebodyThere,
      // Not known: a limit above an amount then counts for it.
      amount,
    }),
  );
  return (
    answers.find(({ may }) => may === 'never') ??
    answers.find(({ may }) => may === 'ask') ?? { may: 'do' }
  );
}

/** Why a deed is not done now, for the AI and the person; `null`: it is. */
export function whyNot(may: AiMay): string | null {
  return may.may === 'never'
    ? 'Your company does not let the AI do this.'
    : may.may === 'ask'
      ? 'Your company now wants a person to say yes to this. Plan it again.'
      : null;
}

/** Whether a limit is about this deed. In doubt it is: somebody set it. */
function holds(limit: AiLimit, deed: AiDeed): boolean {
  const { kinds, recordTypeIds, above } = limit;
  if (kinds !== 'all' && !deed.kinds.some((kind) => kinds.includes(kind)))
    return false;
  // A deed whose record types are not known may be about any of them.
  if (
    recordTypeIds !== 'all' &&
    deed.recordTypeIds.length > 0 &&
    !deed.recordTypeIds.some((id) => recordTypeIds.includes(id))
  )
    return false;
  if (limit.when === 'nobodyThere' && deed.somebodyThere) return false;
  // A question moves no amount, so one above an amount is not about it.
  if (above && deed.kinds.every((kind) => kind === 'askPerson')) return false;
  if (above && deed.amount && deed.amount.currency === above.currency) {
    const { amount } = deed.amount;
    // Money out may be written as a minus: its size counts.
    return (amount < 0n ? -amount : amount) > above.amount;
  }
  return true;
}
