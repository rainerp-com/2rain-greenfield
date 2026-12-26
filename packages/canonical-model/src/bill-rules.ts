/**
 * STAGE-BILLS-1: what the owner of a bill button says about the lines it
 * bills, beside their amount. One choice of the line says what it is: the
 * agreed total of the record, an extra on top of it, never billed, or billed
 * only once something has happened. A line without a mark is ordinary, and a
 * button without these rules bills as it always did: nothing is worked out from
 * a name, an amount or a place in a list.
 */
import { z } from 'zod';

import { shareCents } from './bill-share.js';

export type BillWait =
  /** Everything the record booked, itself or by a line, went out and is back. */
  | { readonly kind: 'back' }
  /** The record a link names, or every one that names this record, is in one of
   * these stages; and there is one. */
  | {
      readonly kind: 'linked';
      readonly relationId: string;
      readonly stateIds: readonly string[];
    };

export interface BillMarks {
  /** A choice of the billed line. */
  readonly fieldId: string;
  /** The agreed total: it stands for everything the record bills. */
  readonly agreed?: readonly string[] | undefined;
  /** Agreed on top of that total. */
  readonly extra?: readonly string[] | undefined;
  readonly never?: readonly string[] | undefined;
  readonly waits?:
    | readonly { readonly optionId: string; readonly until: BillWait }[]
    | undefined;
}

export interface BillDifference {
  /** Two amounts of the line: what it was to cost, and what it did cost. */
  readonly expectedFieldId: string;
  readonly actualFieldId: string;
  /** Charged on top of the difference. */
  readonly percent: string;
}

/** An amount of the record, or of the one it belongs to by `relationId`. */
export interface BillDeposit {
  readonly relationId?: string | undefined;
  readonly fieldId: string;
}

export interface BillRules {
  readonly marks?: BillMarks | undefined;
  readonly difference?: BillDifference | undefined;
  readonly deposit?: BillDeposit | undefined;
  /** Of a button that bills in shares: up to which percent a press bills that
   * nobody typed one for, as an action with this step does. */
  readonly upTo?: string | undefined;
}

export const BILL_RULE_PERCENT = /^(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?$/u;

export function billRulesSchema(id: z.ZodType<string>) {
  const options = z.array(id).min(1).max(12).optional();
  return z
    .strictObject({
      marks: z
        .strictObject({
          fieldId: id,
          agreed: options,
          extra: options,
          never: options,
          waits: z
            .array(
              z.strictObject({
                optionId: id,
                until: z.discriminatedUnion('kind', [
                  z.strictObject({ kind: z.literal('back') }),
                  z.strictObject({
                    kind: z.literal('linked'),
                    relationId: id,
                    stateIds: z.array(id).min(1).max(12),
                  }),
                ]),
              }),
            )
            .min(1)
            .max(12)
            .optional(),
        })
        .optional(),
      difference: z
        .strictObject({
          expectedFieldId: id,
          actualFieldId: id,
          percent: z.string().regex(BILL_RULE_PERCENT),
        })
        .optional(),
      deposit: z
        .strictObject({ relationId: id.optional(), fieldId: id })
        .optional(),
      upTo: z.string().regex(BILL_RULE_PERCENT).optional(),
    })
    .refine(
      ({ marks, difference, deposit, upTo }) =>
        !!(marks ?? difference ?? deposit ?? upTo),
      'A rule says something.',
    );
}

export type LineMark =
  | { readonly kind: 'ordinary' | 'agreed' | 'extra' | 'never' }
  | { readonly kind: 'waits'; readonly until: BillWait };

export function lineMark(
  marks: BillMarks | undefined,
  option: string | null | undefined,
): LineMark {
  if (marks && option) {
    for (const kind of ['agreed', 'extra', 'never'] as const)
      if (marks[kind]?.includes(option)) return { kind };
    const waits = marks.waits?.find((one) => one.optionId === option);
    if (waits) return { kind: 'waits', until: waits.until };
  }
  return { kind: 'ordinary' };
}

/** The options that mark an agreed total, or none. */
export const agreedOptions = (rules: BillRules | undefined) =>
  rules?.marks?.agreed ?? [];

const HUNDRED = 10_000n;
/** An amount in cents with so many percent on top, half a cent to even. */
export function withPercent(minor: bigint, percent: string): bigint {
  const [whole = '0', part = ''] = percent.split('.');
  const rate = HUNDRED + BigInt(whole) * 100n + BigInt(part.padEnd(2, '0'));
  const product = minor * rate;
  const floor = product / HUNDRED;
  const twice = 2n * (product % HUNDRED);
  return twice > HUNDRED || (twice === HUNDRED && floor % 2n === 1n)
    ? floor + 1n
    : floor;
}

/**
 * What is charged on because a cost came in at another amount, over all bills
 * of the line: each of the two prices is rounded once, so the difference is
 * exactly what separates them. Null where one of them is not known yet.
 */
export function differenceOwed(
  expected: bigint | null | undefined,
  actual: bigint | null | undefined,
  percent: string,
): bigint | null {
  return expected == null || actual == null || expected < 0n || actual < 0n
    ? null
    : withPercent(actual, percent) - withPercent(expected, percent);
}

/** What the difference line says on the customer's bill, in at most `length`
 * characters: that it came in higher, never what it cost or what is charged on
 * top. The press tells the staff the rest. */
export function differenceText(name: string, length: number): string {
  const why = 'came in higher than expected';
  const room = length - why.length - 2;
  if (name.length <= room) return `${name}: ${why}`;
  return room > 8
    ? `${[...name].slice(0, room - 1).join('').trimEnd()}…: ${why}`
    : why.slice(0, length);
}

export interface DepositLine {
  readonly id: string;
  /** What is agreed for it; nothing at or below zero takes a part. */
  readonly agreedMinor: bigint;
  /** The part its bills were made with; it stays. */
  readonly fixedMinor: bigint | null;
}

/**
 * The part of a deposit that belongs to each line, in the order of the lines:
 * its share of what is agreed for those that are open, and the last one takes
 * the rest, so the parts are together exactly the deposit. A line that is on a
 * bill keeps the part that bill was made with. Null where a part would be below
 * zero or above the line: the deposit no longer fits what is agreed.
 */
export function depositParts(
  depositMinor: bigint,
  lines: readonly DepositLine[],
): ReadonlyMap<string, bigint> | null {
  const parts = new Map<string, bigint>();
  const open = lines.filter(
    (line) => line.fixedMinor === null && line.agreedMinor > 0n,
  );
  let left = depositMinor;
  for (const { id, fixedMinor } of lines)
    if (fixedMinor !== null) {
      parts.set(id, fixedMinor);
      left -= fixedMinor;
    }
  if (left < 0n) return null;
  const rest = left;
  const agreed = open.reduce((sum, one) => sum + one.agreedMinor, 0n);
  // Counted up to each line, so no part drifts by the cents before it.
  let upTo = 0n;
  let given = 0n;
  for (const [at, { id, agreedMinor }] of open.entries()) {
    upTo += agreedMinor;
    const until =
      at === open.length - 1
        ? rest
        : (2n * rest * upTo + agreed) / (2n * agreed);
    const part = until - given;
    given = until;
    if (part > agreedMinor) return null;
    parts.set(id, part);
  }
  return !open.length && left > 0n ? null : parts;
}

/** That part of a deposit that a share of the line takes, as a deposit agreed
 * on the line itself is taken (`nextShare`). */
export const depositOfShare = shareCents;

export const BILL_RULE_WORDS = Object.freeze({
  never: (line: string): string => `${line} is marked as never billed.`,
  covered: (line: string, total: string): string =>
    `${line} is covered by “${total}” and is not billed beside it.`,
  /** The whole button of a record with an agreed total. */
  allCovered: (record: string, total: string): string =>
    `${record} has an agreed total (“${total}”), which stands for its work, so nothing else is billed.`,
  allCoveredPlain:
    'This record has an agreed total, which stands for its work, so nothing else is billed.',
  waits: (line: string, amount: string | null, until: string): string =>
    `${line}${amount ? ` (${amount})` : ''} waits: it is billed once ${until}.`,
  back: 'everything booked here has gone out and is back',
  linked: (type: string, stages: string): string =>
    `the ${type} it waits for is ${stages}`,
  /** Work it covers was billed before the total was agreed. */
  billedBefore: (total: string, bills: string): string =>
    `“${total}” stands for everything on this record, and a part of that is billed on ${bills} already. Void ${bills} first, or credit it in full; then press again.`,
  billedBeforePlain:
    'The agreed total of this record stands for everything on it, and a part of that is billed already. Void that bill first, or credit it in full; then press again.',
  more: (line: string, amount: string): string =>
    `${line} came in higher than expected: ${amount} more is billed, as a line of its own.`,
  less: (line: string, amount: string): string =>
    `${line} came in lower than expected, which makes ${amount} less. No bill is changed by it: credit it by hand if the customer is to have it back.`,
  depositMoved: (record: string): string =>
    `The deposit of ${record} no longer fits what is agreed: its bills already take more than their part, or it is more than all lines together. Correct the deposit, or void a bill of it.`,
  /** Issue: what stands beside an agreed total that covers it. */
  issueCovered: (line: string, record: string, total: string): string =>
    `${line} cannot be issued: ${record} has an agreed total since (“${total}”), which stands for its work. Press the button that billed it to take it off this draft, then issue the rest.`,
});

/** The sentence of a button that has nothing to do because a total covers it. */
export const COVERED_SENTENCE =
  /^(?:Nothing was drafted\. )?[^\n]+ has an agreed total[^\n]*, which stands for its work, so nothing else is billed\.$/u;
