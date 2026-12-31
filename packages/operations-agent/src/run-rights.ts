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
  /** Only these steps of its one record type, by operation; else every one. */
  readonly steps?: readonly string[];
  /**
   * Every step that this type had when the limit was set. One that is not here
   * came later, so nobody left it out, and the limit is about it too. Absent
   * beside `steps`: not known. Then every other step may be such a one, and the
   * AI asks first.
   */
  readonly stepsThen?: readonly string[];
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
  /**
   * The amount or total of its one record type that `above` goes by, where a
   * step names no amount of its own. It counts once for each record and step.
   */
  readonly goesBy?: string;
  /**
   * AI-SEND-1: only above so many, in place of an amount. Records, each once;
   * of something told or asked, the people it goes to. Added up as amounts are.
   */
  readonly aboveMany?: number;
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
  /** The operations that it is; absent: not known, so it may be any. */
  readonly steps?: readonly string[];
  /** Of which type each of them is, in the same order; absent: not known. */
  readonly stepTypes?: readonly string[];
  /** The record it is about, where there is one already. */
  readonly recordId?: string | null;
  /**
   * The amounts of that record that limits go by; one that is not here is not
   * known. `null`: the step names an amount itself, and that one counts.
   */
  readonly by?: Readonly<Record<string, AiDeed['amount']>> | null;
  /** How many records it is about, or people it goes to. Absent: one. `null`:
   * nobody knows. */
  readonly many?: number | null;
}

/** The tool by which the AI asks a person something (`run-asks.ts`). It is no
 * deed on a record, and counts where a limit counts how many. */
export const ASKING_TOOL = 'person_ask';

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

/** The same the other way round: exact, without the marks for people. */
export function moneyText({
  currency,
  amount,
}: NonNullable<AiDeed['amount']>): {
  readonly currency: string;
  readonly total: string;
} {
  const units =
    CURRENCY_MINOR_UNITS_V0[currency as keyof typeof CURRENCY_MINOR_UNITS_V0];
  const digits = (amount < 0n ? -amount : amount)
    .toString()
    .padStart(units + 1, '0');
  const at = digits.length - units;
  return {
    currency,
    total: `${amount < 0n ? '-' : ''}${digits.slice(0, at)}${units ? `.${digits.slice(at)}` : ''}`,
  };
}

/** The beginning: the AI may do everything. */
export const NO_LIMITS: readonly AiLimit[] = Object.freeze([]);

type Amount = NonNullable<AiDeed['amount']>;

/** The amount of a deed, and what tells whether it is the same as another. */
type Moved = Pick<
  AiDeed,
  'amount' | 'steps' | 'stepTypes' | 'recordId' | 'by' | 'many'
>;

/** A deed that was done, or of which nobody knows that it was not. */
export interface DoneDeed extends Moved {
  /** Empty: not known, so it may be of any. The same for the types. */
  readonly kinds: readonly string[];
  readonly recordTypeIds: readonly string[];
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
  /** BULK-1: a job over many records is among what was before. It counts whole
   * from its beginning, also when it was stopped: it was begun, not all done. */
  readonly begun?: true;
}

/** The same of a limit with a number; `null` where a part is not known. */
export interface LimitCount {
  readonly limitId: string;
  readonly aboveMany: number;
  readonly before: number | null;
  readonly total: number | null;
  readonly now: number | null;
}

export type AiMay =
  | { readonly may: 'do' }
  | {
      readonly may: 'ask' | 'never';
      /** Which limits said so: the card names them, a person can lift them. */
      readonly limitIds: readonly string[];
      /** Of those with an amount or a number. The card shows them: a yes clears
       * no other. */
      readonly sums?: readonly (LimitSum | LimitCount)[];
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
  const hit = limits.flatMap(
    (
      set,
    ): readonly {
      readonly limit: AiLimit;
      readonly sum: readonly (LimitSum | LimitCount)[];
    }[] => {
      const about = asked.filter(
        (deed) =>
          isAbout(set, deed) &&
          !(set.when === 'nobodyThere' && deed.somebodyThere),
      );
      if (about.length === 0) return [];
      // Nobody knows whether these steps came later: a person says.
      const limit: AiLimit =
        set.steps && !set.stepsThen && !about.some((deed) => isNamed(set, deed))
          ? { ...set, how: 'ask' }
          : set;
      const { above, aboveMany, limitId } = limit;
      if (above === null && aboveMany === undefined)
        return [{ limit, sum: [] }];
      const earlier = done.filter(
        (deed) =>
          isAbout(limit, deed) &&
          // What a company forbids, no yes has answered.
          (limit.how !== 'ask' || !deed.cleared(limitId)),
      );
      if (above === null) {
        const total = counted([...earlier, ...about]);
        return total !== null && total <= aboveMany!
          ? []
          : [
              {
                limit,
                sum: [
                  {
                    limitId,
                    aboveMany: aboveMany!,
                    before: counted(earlier),
                    total,
                    now: counted(about),
                  },
                ],
              },
            ];
      }
      const before = added(above.currency, movedBy(limit, earlier));
      const total = added(
        above.currency,
        movedBy(limit, [...earlier, ...about]),
      );
      return total && total.amount <= above.amount
        ? []
        : [
            {
              limit,
              sum: [
                {
                  limitId,
                  above,
                  before,
                  total,
                  now: byCurrency(movedBy(limit, about)),
                  ...(earlier.some(({ kinds }) => kinds.includes('bulk')) && {
                    begun: true as const,
                  }),
                },
              ],
            },
          ];
    },
  );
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

/** How many these deeds are about together: a record that is named counts once,
 * whatever is done with it. `null` where nobody knows of one of them. */
function counted(deeds: readonly Moved[]): number | null {
  const records = new Set<string>();
  let sum = 0;
  for (const { many = 1, recordId } of deeds) {
    if (many === null) return null;
    if (recordId && many === 1) records.add(recordId);
    else sum += many;
  }
  return sum + records.size;
}

/** What a deed moves for a limit: what its step names, else what that goes by. */
const goingBy = (
  { goesBy }: Pick<AiLimit, 'goesBy'>,
  { amount, by }: Pick<Moved, 'amount' | 'by'>,
): AiDeed['amount'] => (goesBy && by ? (by[goesBy] ?? null) : amount);

const sizeOf = ({ amount }: Amount): bigint => (amount < 0n ? -amount : amount);

/** What these deeds move for a limit. An amount that is read from the record
 * is the whole of it each time, so the same step on the same record is one. */
function movedBy(
  limit: AiLimit,
  deeds: readonly Moved[],
): readonly AiDeed['amount'][] {
  const once = new Map<string, AiDeed['amount']>();
  const each: AiDeed['amount'][] = [];
  for (const deed of deeds) {
    const amount = goingBy(limit, deed);
    if (!limit.goesBy || !deed.by || !deed.recordId || !deed.steps) {
      each.push(amount);
      continue;
    }
    const key = JSON.stringify([deed.recordId, ...deed.steps]);
    const known = once.get(key);
    // The larger one, and "not known" before any.
    if (known === undefined || amount === null) once.set(key, amount);
    else if (known !== null)
      if (known.currency !== amount.currency) each.push(amount);
      else if (sizeOf(amount) > sizeOf(known)) once.set(key, amount);
  }
  return [...each, ...once.values()];
}

/** Money out may be written as a minus: its size counts, and nothing is netted. */
function added(
  currency: string,
  parts: readonly AiDeed['amount'][],
): Amount | null {
  let sum = 0n;
  for (const part of parts) {
    if (part?.currency !== currency) return null;
    sum += sizeOf(part);
  }
  return { currency, amount: sum };
}

function byCurrency(
  parts: readonly AiDeed['amount'][],
): readonly Amount[] | null {
  const known = parts.filter((part) => part !== null);
  if (known.length < parts.length) return null;
  return [...new Set(known.map(({ currency }) => currency))].map((currency) =>
    added(
      currency,
      known.filter((part) => part.currency === currency),
    )!,
  );
}

/** A deed as whoever plans it knows it. */
export type PlannedFacts = Moved & {
  readonly recordTypeIds: readonly string[];
  readonly kind: LimitedKind;
  /** What it is besides: a move that books, as the design declares it, or a file
   * that makes records and books them. Its amount counts once. */
  readonly also?: readonly ConfirmationClass[];
  /** BULK-1: one deed that changes many records. */
  readonly bulk?: true;
};

/** Its own kinds, and "many at once" where it is one of many, or a job over
 * many records. */
export const kindsOf = (
  { kind, also = [], bulk }: Pick<PlannedFacts, 'kind' | 'also' | 'bulk'>,
  size: number,
): readonly LimitedKind[] => [
  ...new Set([kind, ...also]),
  // Telling several people is no change to many records.
  ...(kind === 'askPerson'
    ? []
    : bulk
      ? (['bulk'] as const)
      : planConfirmationClasses(
          Array.from({ length: size }, () => 'read' as const),
        ).filter((one) => one === 'bulk')),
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
      ...movedOf(step),
      kinds: kindsOf(step, size),
      recordTypeIds: step.recordTypeIds,
      somebodyThere,
    })),
    done,
  );

const movedOf = ({
  amount,
  steps,
  stepTypes,
  recordId,
  by,
  many,
}: Moved): Moved => ({
  amount,
  ...(steps && { steps }),
  ...(stepTypes && { stepTypes }),
  ...(recordId === undefined ? {} : { recordId }),
  ...(by === undefined ? {} : { by }),
  ...(many === undefined ? {} : { many }),
});

/** Whether any limit needs to know what was done before. */
export const addsUp = (limits: readonly AiLimit[]): boolean =>
  limits.some(
    ({ above, aboveMany }) => above !== null || aboveMany !== undefined,
  );

/** The yes of a person to the plan of a deed. */
export interface SaidYes {
  /** Whether the card showed the sum of this limit. */
  showed(limitId: string): boolean;
  /** The amounts of this deed on the card; `null`: that it is not known. */
  readonly amount: AiDeed['amount'];
  readonly by?: Exclude<AiDeed['by'], undefined>;
  /** How many it was about there. */
  readonly many?: number | null;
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
  const asRead = (limitId: string) => {
    const limit = limits.find((one) => one.limitId === limitId)!;
    if (limit.aboveMany !== undefined) {
      const { many: read = 1 } = yes;
      const { many: now = 1 } = deed;
      return read === null || (now !== null && now <= read);
    }
    const [read, now] = [goingBy(limit, yes), goingBy(limit, deed)];
    return (
      read === null ||
      (now?.currency === read.currency && sizeOf(now) <= sizeOf(read))
    );
  };
  const open = (may.sums ?? []).filter(
    ({ limitId }) => !(yes.showed(limitId) && asRead(limitId)),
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
  steps: deed.steps ?? null,
  stepTypes: deed.stepTypes ?? null,
  recordId: deed.recordId ?? null,
  by: deed.by
    ? Object.fromEntries(
        Object.entries(deed.by).map(([id, amount]) => [
          id,
          amount && {
            currency: amount.currency,
            amount: amount.amount.toString(),
          },
        ]),
      )
    : null,
  many: deed.many === undefined ? 1 : deed.many,
});
const amountIn = (
  written: {
    readonly currency: string | null;
    readonly amount: string | null;
  } | null,
): AiDeed['amount'] =>
  written?.currency && written.amount !== null
    ? { currency: written.currency, amount: BigInt(written.amount) }
    : null;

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
        ({ no, tool, writes, state, moves }) =>
          (writes
            ? state !== 'refused' && moves !== null
            : tool === ASKING_TOOL && state === 'done') &&
          !(run.runId === except?.runId && no === except.no),
      )
      .map(({ no, moves, yes, writes }): DoneDeed => {
        const wait = yes && run.waits.find((w) => w.waitId === yes.waitId);
        const shown = wait?.for.kind === 'yes' ? wait.for.clears : undefined;
        // What was written down before there were numbers was one record, but a
        // job, of which nobody can say it here.
        const many = moves?.many ?? (moves?.kinds.includes('bulk') ? null : 1);
        return {
          many: moves?.many === null ? null : many,
          kinds: writes ? (moves?.kinds ?? []) : ['askPerson'],
          recordTypeIds: moves?.recordTypeIds ?? [],
          amount: amountIn(moves ?? null),
          ...(moves?.steps && { steps: moves.steps }),
          ...(moves?.stepTypes && { stepTypes: moves.stepTypes }),
          recordId: moves?.recordId ?? null,
          by: moves?.by
            ? Object.fromEntries(
                Object.entries(moves.by).map(([id, one]) => [
                  id,
                  amountIn(one),
                ]),
              )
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

/** Whether a limit names a step of this deed; one that is not known may be it. */
const isNamed = ({ steps }: AiLimit, deed: Pick<DoneDeed, 'steps'>): boolean =>
  !steps || !deed.steps || deed.steps.some((id) => steps.includes(id));

/** Whether a step of this deed, on a type of the limit, came after it was set. */
const isNewer = (
  { recordTypeIds, stepsThen }: AiLimit,
  { steps = [], stepTypes }: Pick<DoneDeed, 'steps' | 'stepTypes'>,
): boolean =>
  steps.some((id, at) => {
    const type = stepTypes?.[at];
    return (
      !stepsThen?.includes(id) &&
      (type === undefined ||
        recordTypeIds === 'all' ||
        recordTypeIds.includes(type))
    );
  });

/** Whether a limit is about this deed. In doubt it is: somebody set it. */
function isAbout(
  limit: AiLimit,
  deed: Pick<DoneDeed, 'kinds' | 'recordTypeIds' | 'steps' | 'stepTypes'>,
): boolean {
  const { kinds, recordTypeIds, above, steps } = limit;
  // A question moves no amount and is no step of a type, so a limit above an
  // amount, or on steps that it names, is not about it.
  if (
    (above || steps) &&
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
      deed.recordTypeIds.some((id) => recordTypeIds.includes(id))) &&
    (isNamed(limit, deed) || isNewer(limit, deed))
  );
}
