/**
 * TIME-PRICE-1: a line of a bill that is worked out from its other lines: a
 * percentage of some kinds of line, or an amount for each hour they bill. What
 * the owner says of it stands beside the other rules of a bill button
 * (`BillRules.workedOut`); the words and the arithmetic stand here.
 *
 * It counts the lines that stand on the SAME draft for the same record, so all
 * of them are in the one currency of that draft, and never another worked-out
 * line. Pure: `worked-lines.ts` reads the lines and writes the draft.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';

import { canonicalize } from './canonicalize.js';
import { centsText } from './money-text.js';
import { durationWords, rateWords } from './time-billing.js';

/** One kind of line that counts. */
export type WorkedOf =
  | {
      /** Lines of a list of the record, billed at an amount, in shares or by
       * what they took from stock. */
      readonly kind: 'lines';
      readonly relationId: string;
      /** Only those with one of these answers in this choice of theirs. */
      readonly only?:
        | { readonly fieldId: string; readonly optionIds: readonly string[] }
        | undefined;
      /** For an amount an hour: the number of the line that says its hours. */
      readonly hoursFieldId?: string | undefined;
    }
  /** The clocked time of the record, at the hours it is billed for. */
  | { readonly kind: 'time' };

export interface WorkedLine {
  /** Kept with every line it made; never shown. */
  readonly id: string;
  /** What the customer reads: "Small materials". */
  readonly name: string;
  readonly amount: {
    readonly kind: 'percent' | 'perHour';
    /** The percentage, or the amount of money for one hour. */
    readonly value: { readonly number: string } | { readonly fieldId: string };
  };
  readonly of: readonly WorkedOf[];
  /** None where the record has a line with one of these answers: a person
   * typed that kind of line, so it is not worked out beside it. */
  readonly unless?:
    | {
        readonly relationId: string;
        readonly fieldId: string;
        readonly optionIds: readonly string[];
      }
    | undefined;
  /** A text of the bill's line: receives the name and what it was made of. */
  readonly describeFieldId: string;
  readonly role?: { readonly roleId: string } | undefined;
  readonly taxCode?:
    | { readonly code: string }
    | { readonly fieldId: string }
    | { readonly kind: string }
    | undefined;
}

export const MOST_WORKED_LINES = 4;
/** The shortest text that holds a name and the figures. */
export const WORKED_TEXT_MINIMUM = 80;
export const WORKED_NUMBER = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,4})?$/u;

export function workedLinesSchema(id: z.ZodType<string>) {
  const choice = {
    fieldId: id,
    optionIds: z.array(id).min(1).max(50),
  };
  return z
    .array(
      z.strictObject({
        id: z
          .string()
          .regex(/^[a-z][a-z0-9_]*$/u)
          .max(40),
        name: z.string().trim().min(1).max(40),
        amount: z.strictObject({
          kind: z.enum(['percent', 'perHour']),
          value: z.union([
            z.strictObject({ number: z.string().regex(WORKED_NUMBER) }),
            z.strictObject({ fieldId: id }),
          ]),
        }),
        of: z
          .array(
            z.discriminatedUnion('kind', [
              z.strictObject({
                kind: z.literal('lines'),
                relationId: id,
                only: z.strictObject(choice).optional(),
                hoursFieldId: id.optional(),
              }),
              z.strictObject({ kind: z.literal('time') }),
            ]),
          )
          .min(1)
          .max(8),
        unless: z.strictObject({ relationId: id, ...choice }).optional(),
        describeFieldId: id,
        role: z.strictObject({ roleId: id }).optional(),
        taxCode: z
          .union([
            z.strictObject({ code: z.string().min(1).max(64) }),
            z.strictObject({ fieldId: id }),
            z.strictObject({ kind: z.string().min(1).max(120) }),
          ])
          .optional(),
      }),
    )
    .min(1)
    .max(MOST_WORKED_LINES);
}

/** One line that counts, as it stands on the draft. */
export interface CountedLine {
  readonly lineId: string;
  readonly cents: bigint;
  /** The time it bills, in millionths of a second; null where nothing says it. */
  readonly micros: bigint | null;
}

const halfToEven = (over: bigint, under: bigint): bigint => {
  const whole = over / under;
  const twice = 2n * (over % under);
  return twice > under || (twice === under && whole % 2n === 1n)
    ? whole + 1n
    : whole;
};
/** A plain number that is not below zero, exactly, or null. */
function exact(
  value: string,
): { readonly n: bigint; readonly d: bigint } | null {
  const match = /^(\d{1,18})(?:\.(\d{1,18}))?$/u.exec(value.trim());
  if (!match) return null;
  const fraction = match[2] ?? '';
  return {
    n: BigInt(match[1]! + fraction),
    d: 10n ** BigInt(fraction.length),
  };
}

/**
 * What the line comes to, rounded ONCE, half a cent to even, over everything it
 * counts: 6 % of 500.00 is 30.00, 2.50 for each of 8 hours is 20.00. Lines
 * below zero take off what they are; below nothing it is nothing. Null: the
 * number is none.
 */
export function workedCents(
  kind: WorkedLine['amount']['kind'],
  value: string,
  counted: readonly Pick<CountedLine, 'cents' | 'micros'>[],
): bigint | null {
  const rate = exact(value);
  if (!rate) return null;
  const sum = counted.reduce(
    (all, line) =>
      all + (kind === 'percent' ? line.cents : (line.micros ?? 0n)),
    0n,
  );
  if (sum <= 0n) return 0n;
  return kind === 'percent'
    ? halfToEven(sum * rate.n, 100n * rate.d)
    : halfToEven(sum * rate.n * 100n, 3_600_000_000n * rate.d);
}

/** "Small materials, 6 % of 500.00", "Small materials, 8 h at 2.50 an hour". */
export function workedText(
  line: Pick<WorkedLine, 'name' | 'amount'>,
  value: string,
  counted: readonly Pick<CountedLine, 'cents' | 'micros'>[],
  most: number,
): string {
  const figures =
    line.amount.kind === 'percent'
      ? `${value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')} % of ${centsText(counted.reduce((all, { cents }) => all + cents, 0n))}`
      : `${durationWords(Number(counted.reduce((all, { micros }) => all + (micros ?? 0n), 0n) / 1_000_000n))} at ${rateWords(value)} an hour`;
  const room = most - figures.length - 2;
  const name = [...line.name];
  return `${name.length > room ? `${name.slice(0, room - 1).join('')}…` : line.name}, ${figures}`;
}

/** What a line keeps of how it was made (`sources[0].worked`). */
export interface WorkedMade {
  readonly id: string;
  readonly name: string;
  readonly kind: WorkedLine['amount']['kind'];
  readonly value: string;
  /** Each line it counted, with its cents or the millionths of a second it bills. */
  readonly of: Readonly<Record<string, string>>;
  readonly cents: string;
}

/** Whether a drafted line still is what the rule makes now. */
export const workedDigest = (
  line: WorkedLine,
  made: WorkedMade,
  text: string,
  taxCode: string | null,
): string =>
  createHash('sha256')
    .update(canonicalize({ line, made, text, taxCode } as never))
    .digest('hex');

/** The supply key of one worked-out line: one for each rule on each draft. */
export const workedSupplyKey = (
  entityId: string,
  recordId: string,
  workedId: string,
  documentId: string,
): string =>
  JSON.stringify(['$worked', entityId, recordId, workedId, documentId]);
/** All of one record, also those of a rule nobody says any more. */
export const workedSupplyPrefix = (
  entityId: string,
  recordId: string,
): string => `${JSON.stringify(['$worked', entityId, recordId]).slice(0, -1)},`;
export const isWorkedKey = (supplyKey: string): boolean =>
  supplyKey.startsWith('["$worked",');

/**
 * What has to be credited of a worked-out line, all credits together, once
 * `credited` of the lines it was made of is taken back: what it came to less
 * what it would have come to without that. So the last part takes the odd
 * cent, and all of them give back all of it. For an amount an hour, a part of
 * a line takes back that part of its hours.
 */
export function workedCreditDue(
  made: WorkedMade,
  /** What each line was billed at, and what credits took back of it. */
  lines: ReadonlyMap<
    string,
    { readonly billed: bigint; readonly credited: bigint }
  >,
): bigint {
  const rate = exact(made.value);
  if (!rate) return 0n;
  // Every part as a fraction over one denominator: no rounding on the way.
  let left = { n: 0n, d: 1n };
  let any = false;
  for (const [lineId, said] of Object.entries(made.of)) {
    const line = lines.get(lineId);
    const whole = BigInt(said);
    const billed = line?.billed ?? 0n;
    const credited =
      !line || line.credited <= 0n
        ? 0n
        : line.credited > billed
          ? billed
          : line.credited;
    if (credited > 0n) any = true;
    const part =
      billed > 0n
        ? { n: whole * (billed - credited), d: billed }
        : { n: whole, d: 1n };
    left = { n: left.n * part.d + part.n * left.d, d: left.d * part.d };
  }
  if (!any) return 0n;
  const stays =
    left.n <= 0n
      ? 0n
      : made.kind === 'percent'
        ? halfToEven(left.n * rate.n, left.d * 100n * rate.d)
        : halfToEven(left.n * rate.n * 100n, left.d * 3_600_000_000n * rate.d);
  const due = BigInt(made.cents) - stays;
  return due > 0n ? due : 0n;
}

export const WORKED_WORDS = Object.freeze({
  /** Issue: the lines it was made of are others now, or it is missing. */
  moved: (name: string, button: string): string =>
    `“${name}” on this draft is worked out from its other lines, and they, or what is said about it, changed since. Press “${button}” again, then issue it.`,
  /** Issue: nobody says that rule any more. */
  dropped: (name: string): string =>
    `“${name}” on this draft was worked out by a rule that is not there any more. Take the line off the draft, or press the button that bills this again, then issue it.`,
  /** A credit that takes back lines and not what was worked out from them. */
  creditLeft: (parts: readonly string[]): string =>
    `Lines this credit takes back were counted for another line of the invoice, so its part goes back with them: ${parts.join(' and ')}. Add ${parts.length === 1 ? 'a line' : 'lines'} for that to this credit, each naming its invoice line, then issue it.`,
  creditLeftPlain:
    'Lines this credit takes back were counted for another line of the invoice, and its part is not on this credit. Ask someone who may read the invoice.',
  creditBack: (name: string): string => `${name}: its part of the lines above`,
  hours: (name: string): string =>
    `“${name}” counts hours, and a line of this bill does not say its hours, so that line is not counted.`,
  value: (name: string, field: string): string =>
    `“${name}” was not worked out: “${field}” of this record is empty or no number of 0 or more.`,
  noTax: (name: string): string =>
    `“${name}” was not worked out: this record has no tax code from the tax catalog for it.`,
  made: (text: string, amount: string): string => `${text}: ${amount}.`,
  gone: (name: string): string =>
    `“${name}” was taken off the draft: nothing it is worked out from stands there now.`,
  typed: (name: string): string =>
    `“${name}” is not worked out: this record has a line of that kind that a person typed.`,
});
