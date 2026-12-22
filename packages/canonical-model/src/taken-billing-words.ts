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
