/**
 * STAGE-BILLS-1: what the owner of a bill button says about the lines it
 * bills, beside their amount. One choice of the line says what it is: the
 * agreed total of the record, an extra on top of it, never billed, or billed
 * only once something has happened. A line without a mark is ordinary, and a
 * button without these rules bills as it always did: nothing is worked out from
 * a name, an amount or a place in a list.
 */
import { z } from 'zod';
import { readMinor } from './money-text.js';
import { workedLinesSchema, type WorkedLine } from './worked-line.js';

export type BillWait =
  /** Something was booked, by the record or a line of it, and none of it is
   * held, confirmed or out any more, whatever way it ended. */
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
  /** A second fact, beside extra or ordinary: when it is billed. */
  readonly waits?:
    | readonly { readonly optionId: string; readonly until: BillWait }[]
    | undefined;
}

export interface BillDifference {
  /** Two amounts of the line: what it was to cost, and what it did cost. */
  readonly expectedFieldId: string;
  readonly actualFieldId: string;
  /** LAST-RULES-1: where nobody typed what it did cost, it is what suppliers
   * billed for the line of an order this link joins it to, whichever of the two
   * names the other. What such a line is stands under "Ordered cost". */
  readonly bought?: { readonly relationId: string } | undefined;
  /** Charged on top of a cost: the line's own amount is made with it too. */
  readonly percent: string;
  /** The owner's words for it on the bill, after the line's own. */
  readonly words?: string | undefined;
}

/** An amount of the record, or of the one it belongs to by `relationId`. */
export interface BillDeposit {
  readonly relationId?: string | undefined;
  readonly fieldId: string;
  /** Of another record: the field its currency stands in, compared at a press. */
  readonly currencyFieldId?: string | undefined;
}

export interface BillRules {
  readonly marks?: BillMarks | undefined;
  readonly difference?: BillDifference | undefined;
  readonly deposit?: BillDeposit | undefined;
  /** Of a button that bills in shares: up to which percent an action bills that
   * leads to this stage, where nobody types one. */
  readonly upTo?:
    | readonly { readonly stateId: string; readonly percent: string }[]
    | undefined;
  /** TIME-PRICE-1: lines worked out from the other lines of the same draft,
   * whichever button of the record put those there. */
  readonly workedOut?: readonly WorkedLine[] | undefined;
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
          bought: z.strictObject({ relationId: id }).optional(),
          percent: z.string().regex(BILL_RULE_PERCENT),
          words: z.string().trim().min(1).max(40).optional(),
        })
        .optional(),
      deposit: z
        .strictObject({
          relationId: id.optional(),
          fieldId: id,
          currencyFieldId: id.optional(),
        })
        .optional(),
      upTo: z
        .array(
          z.strictObject({
            stateId: id,
            percent: z.string().regex(BILL_RULE_PERCENT),
          }),
        )
        .min(1)
        .max(12)
        .optional(),
      workedOut: workedLinesSchema(id).optional(),
    })
    .refine(
      ({ marks, difference, deposit, upTo, workedOut }) =>
        !!(marks ?? difference ?? deposit ?? upTo ?? workedOut),
      'A rule says something.',
    );
}

export interface LineMark {
  readonly kind: 'ordinary' | 'agreed' | 'extra' | 'never';
  /** It is billed only once this has happened. */
  readonly until?: BillWait;
}

export function lineMark(
  marks: BillMarks | undefined,
  option: string | null | undefined,
): LineMark {
  if (!marks || !option) return { kind: 'ordinary' };
  const kind =
    (['agreed', 'extra', 'never'] as const).find((one) =>
      marks[one]?.includes(option),
    ) ?? 'ordinary';
  const until = marks.waits?.find((one) => one.optionId === option)?.until;
  return { kind, ...(until && { until }) };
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

export const DIFFERENCE_WORDS = 'difference';
/** What the difference line says on the customer's bill, in at most `length`
 * characters: the owner's words, never what it cost or what is charged on top. */
export function differenceText(
  name: string,
  length: number,
  words = DIFFERENCE_WORDS,
): string {
  const room = length - words.length - 2;
  if (name.length <= room) return `${name}, ${words}`;
  return room > 8
    ? `${[...name]
        .slice(0, room - 1)
        .join('')
        .trimEnd()}…, ${words}`
    : words.slice(0, length);
}

/** An agreed amount in cents. Empty is nothing agreed; what cannot be read in
 * cents stops the press, for counted as nothing it would leave a deposit out. */
export const agreedMinor = (value: string | null | undefined): bigint => {
  const text = value?.trim() ?? '';
  if (text === '') return 0n;
  const cents = readMinor(text, 2);
  if (cents === null) throw new Error('bill rules: not an amount in cents');
  return cents;
};

export interface DepositLine {
  readonly id: string;
  /** What is agreed for it; nothing at or below zero takes a part. */
  readonly agreedMinor: bigint;
  /** The part its bills were made with; it stays. */
  readonly fixedMinor: bigint | null;
}

/**
 * The part of a deposit that belongs to each line: its share of what is agreed
 * for the lines that are open, down to the cent, and the last of them takes the
 * rest. A line that is on a bill keeps the part that bill was made with, so the
 * parts together are never more than the deposit. Whoever asks puts the lines
 * it bills now first: the last one billed then takes the odd cents. `left`:
 * what no line can take any more, below zero when bills took more than there is.
 */
export function depositParts(
  depositMinor: bigint,
  lines: readonly DepositLine[],
): { readonly parts: ReadonlyMap<string, bigint>; readonly left: bigint } {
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
  const rest = left > 0n ? left : 0n;
  const agreed = open.reduce((sum, one) => sum + one.agreedMinor, 0n);
  for (const [at, { id, agreedMinor }] of open.entries()) {
    const share = at === open.length - 1 ? left : (rest * agreedMinor) / agreed;
    const part = share < 0n ? 0n : share > agreedMinor ? agreedMinor : share;
    parts.set(id, part);
    left -= part;
  }
  return { parts, left };
}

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
  back: 'nothing booked here is planned or out any more',
  neverBooked: (line: string): string =>
    `${line} was to wait until what is booked here is back. Nothing was ever booked, so it is billed with the rest.`,
  linked: (type: string, stages: string): string =>
    `the ${type} it waits for is ${stages}`,
  /** None is linked, or only ones that were called off. */
  linkedNone: (type: string, stages: string): string =>
    `there is a ${type} for it that is ${stages} (there is none now)`,
  totalEmpty: (line: string): string =>
    `${line} is the agreed total, and it has no amount yet, so nothing of this record is billed. Fill the amount in.`,
  twoTotals: (names: readonly string[]): string =>
    `${names.map((name) => `“${name}”`).join(' and ')} are both marked as the agreed total of one record, and only one can be. Mark what was agreed later as an extra on top.`,
  /** Work it covers was billed before the total was agreed. */
  billedBefore: (total: string, bills: string): string =>
    `“${total}” stands for everything on this record, and a part of that is billed on ${bills} already. Void ${bills} first, or credit it in full; then press again.`,
  billedBeforePlain:
    'The agreed total of this record stands for everything on it, and a part of that is billed already. Void that bill first, or credit it in full; then press again.',
  more: (line: string, amount: string): string =>
    `${line} came in higher than expected: ${amount} more is billed, as a line of its own.`,
  less: (line: string, amount: string): string =>
    `${line} came in lower than expected, which makes ${amount} less. No bill is changed by it: credit it by hand if the customer is to have it back.`,
  byHand: (line: string): string =>
    `${line} came in at another cost, but its amount is not the price of the cost that was expected. Look at it by hand: nothing more is billed for it.`,
  /** LAST-RULES-1: the next five tell no figure. */
  typedWins: (line: string): string =>
    `${line}: what a person typed as its cost counts here, not what the supplier billed. Empty that field to go by the supplier’s bill.`,
  shared: (line: string): string =>
    `${line} is linked to something ordered that another line is linked to as well, and nothing says how its bill is divided. Type what each of them did cost: nothing more is billed for it until then.`,
  otherCurrency: (line: string): string =>
    `${line} was billed by its supplier in another currency. Type what it did cost: nothing more is billed for it until then.`,
  otherUnit: (line: string): string =>
    `${line} was ordered by quantity, and the order and a supplier’s bill for it do not both say one in the same unit, so what is still to come is not known. Type what it did cost: nothing more is billed for it until then.`,
  mayCome: (line: string): string =>
    `${line}: a supplier’s bill for it says no quantity in the unit of the order, so more of it may still come.`,
  /** Told only to who may read suppliers' papers: this one is a cost. */
  toCome: (line: string, amount: string): string =>
    `${line}: ${amount} of it is still to come, at the order’s price.`,
  /** Charged on by a supplier's bill that was taken back since. */
  billTakenBack: (line: string, amount: string): string =>
    `${line} has no supplier’s bill any more, which makes ${amount} less. No bill is changed by it: credit it by hand if the customer is to have it back.`,
  passedOver: (line: string): string =>
    `A supplier’s bill for what ${line} is linked to is a cost of another record, so it is not counted here.`,
  /** The line is agreed as one total since. */
  agreedSince: (line: string, amount: string): string =>
    `${line} is agreed as one total now, and that does not grow, which makes ${amount} less. No bill is changed by it: credit it by hand if the customer is to have it back.`,
  /** A credit of the customer's opened it again. */
  billedAgain: (line: string, amount: string): string =>
    `${line}: ${amount} of what was billed more for it was credited to the customer since, so it counts as not billed.`,
  billTakenBackPlain:
    'A supplier’s bill was taken back after a difference was charged on because of it.',
  depositLeft: (record: string, amount: string): string =>
    `${amount} of the deposit of ${record} belongs to no bill: every part of the work is billed. Give it back, or use it on another bill.`,
  depositCurrency: (record: string, currency: string): string =>
    `The deposit of ${record} is kept in ${currency}, and this bill is in another currency, so no part of it is worked out.`,
  depositOver: (record: string, amount: string): string =>
    `The bills of ${record} already take ${amount} more than its deposit. Correct the deposit, or void a bill of it.`,
  /** A button in shares, pressed by an action, for a stage without a percent. */
  noPercent: (button: string): string =>
    `“${button}” bills nothing here: nobody said up to which percent this stage bills. Press it by itself and type one.`,
  /** Issue: what stands beside an agreed total that covers it. */
  issueCovered: (line: string, record: string, total: string): string =>
    `${line} cannot be issued: ${record} has an agreed total since (“${total}”), which stands for its work. Press the button that billed it to take it off, or remove this draft; the total is billed by itself.`,
});

/** The sentence of a button that has nothing to do because a total covers it. */
export const COVERED_SENTENCE =
  /^(?:Nothing was drafted\. )?[^\n]+ has an agreed total[^\n]*, which stands for its work, so nothing else is billed\.$/u;
