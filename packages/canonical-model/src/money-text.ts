import { withoutTrailing } from './linear-text.js';

/**
 * An exact decimal shown as money: grouped digits and at least two decimals.
 * Never rounded -- a stored price of 12.345 reads 12.345 -- and anything that
 * is not a plain decimal string is shown as it is.
 */
export function moneyText(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match) return value;
  const [, sign, whole, fraction = ''] = match;
  const grouped = whole!.replace(/\B(?=(\d{3})+(?!\d))/gu, ',');
  return `${sign}${grouped}.${fraction.replace(/0+$/u, '').padEnd(2, '0')}`;
}

/**
 * Whole minor units as plain text with exactly `places` decimals: 1250 at 2 is
 * 12.50, -5 is -0.05, and at 0 places there is no point. Not grouped: this is
 * the text that is stored, compared and sent on.
 */
export function minorText(minor: bigint, places: number): string {
  const digits = (minor < 0n ? -minor : minor)
    .toString()
    .padStart(places + 1, '0');
  const at = digits.length - places;
  return `${minor < 0n ? '-' : ''}${digits.slice(0, at)}${places ? `.${digits.slice(at)}` : ''}`;
}

/** Cents as plain text: 12.50, -0.05. */
export const centsText = (cents: bigint): string => minorText(cents, 2);

/** Whole units without zeros at the end, as a person writes a quantity: 1.25, 3. */
export function trimmedText(units: bigint, places: number): string {
  const text = minorText(units, places);
  return places ? withoutTrailing(withoutTrailing(text, '0'), '.') : text;
}

/**
 * Exact decimal text as whole minor units. Null for what is no plain decimal
 * and for an amount finer than `places`: it is never rounded, and never read
 * as zero. The caller says what an empty value means.
 */
export function readMinor(text: string, places: number): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(text);
  if (!match) return null;
  const [, sign, whole, fraction = ''] = match;
  if (/[^0]/u.test(fraction.slice(places))) return null;
  const value = BigInt(whole! + fraction.slice(0, places).padEnd(places, '0'));
  return sign ? -value : value;
}

/** Digits in groups, the decimals as they were written: 1,234 and 1,234.5. */
export function groupedText(value: string): string {
  const match = /^(-?\d+)(\.\d+)?$/u.exec(value);
  if (!match) return value;
  return `${match[1]!.replace(/\B(?=(\d{3})+(?!\d))/gu, ',')}${match[2] ?? ''}`;
}
