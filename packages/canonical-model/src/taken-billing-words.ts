import { billableCents } from './document-generation.js';

/**
 * BILL-TAKEN-1: what a person is told about a line that is billed by what was
 * taken from stock. One text for the review before the press (read through
 * the person's own rights) and for the press itself, so both say the same.
 */
export interface TakenBillLine {
  /** The line in a sentence: "Line 1 · Seal kit", or "Seal kit on Order 1". */
  readonly name: string;
  readonly ordered: string | null;
  readonly price: string | null;
  /** The line total a person typed; the price per unit is what is billed. */
  readonly total: string | null;
}

const blank = (value: string | null) => value === null || value.trim() === '';

/** Trailing zeros off a stored decimal, for a sentence. */
export const plainDecimal = (value: string) =>
  value.includes('.') ? value.replace(/\.?0+$/u, '') : value;

/** "35.00" from 3500. */
export const centsText = (cents: bigint) => {
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
};

const whole = (line: TakenBillLine) =>
  blank(line.ordered) || blank(line.price)
    ? undefined
    : billableCents(line.ordered!, line.price!);
const typed = (line: TakenBillLine) =>
  blank(line.total) ? undefined : billableCents(line.total!, '1');

/** A typed total that is not quantity times price: both amounts, or null. */
export function typedTotalSentence(line: TakenBillLine): string | null {
  const [a, b] = [whole(line), typed(line)];
  return a === undefined || b === undefined || a === b
    ? null
    : `${line.name}: ${plainDecimal(line.ordered!)} at ${plainDecimal(line.price!)} is ${centsText(a)}, not the ${centsText(b)} typed on the line; the price per unit is what is billed.`;
}

/** A line that never takes stock is named: this button never bills it. */
export function notFromStockSentence(line: TakenBillLine): string {
  const amount = typed(line) ?? whole(line);
  return `${line.name}${amount === undefined ? '' : `, ${centsText(amount)},`} does not come from stock and is not billed by this button.`;
}

/** Some goods are billed and no longer out: a bill or a draft is too high. */
export function billedMoreThanOutSentence(
  name: string,
  billed: string,
  out: string,
  unit: string | null,
): string {
  const of = unit ? ` ${unit}` : '';
  return `${name}: ${plainDecimal(billed)}${of} billed by button, but only ${plainDecimal(out)}${of} still out, because goods came back. A draft bill is corrected by pressing the billing button again; an issued one must be voided.`;
}

/** A bill with lines a person typed: they name no slip. */
export interface HandTypedBill {
  /** Null while it is a draft. */
  readonly number: string | null;
  /** It names the very record that is billed. */
  readonly linked: boolean;
  /** What its typed lines come to. */
  readonly cents: bigint;
}

const NAMED_BILLS = 3;

/**
 * Said before the press and by it, never refused: a typed line may charge for
 * the same goods, and nothing stored can tell. Bills that name the record
 * come first; a long list is counted, not cut off in silence.
 */
export function handTypedSentences(
  record: string,
  found: {
    readonly bills: readonly HandTypedBill[];
    readonly complete: boolean;
  },
): readonly string[] {
  const said = (bills: readonly HandTypedBill[], whose: string) => {
    if (!bills.length) return [];
    const names = bills
      .slice(0, NAMED_BILLS)
      .map(
        (bill) =>
          `${bill.number ?? 'a draft bill'} (${centsText(bill.cents)} typed by hand)`,
      );
    const more = bills.length - names.length;
    if (more) names.push(`${String(more)} more`);
    const list =
      names.length > 1
        ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`
        : names[0]!;
    return [
      `Check ${list} ${whose} before you issue the new draft: this button cannot tell what a typed line charges for, and the same goods could be billed twice.`,
    ];
  };
  return [
    ...said(
      found.bills.filter((bill) => bill.linked),
      `for ${record}`,
    ),
    ...said(
      found.bills.filter((bill) => !bill.linked),
      `of the same customer`,
    ),
    ...(found.complete
      ? []
      : [
          'This customer has more bills than could be read here; older ones were not checked for lines typed by hand.',
        ]),
  ];
}
