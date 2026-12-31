/**
 * Sums of what is ticked, exactly: over the rows of a list (`tick-actions.ts`)
 * and over the choices of a question (`ask-list.ts`).
 */
import { moneyText } from './money-text.js';

export interface Amount {
  readonly unit: string | null;
  readonly value: string;
  readonly money: boolean;
}
const SCALE = 12;
const scaled = (value: string): bigint | null => {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match || (match[3] ?? '').length > SCALE) return null;
  const digits = BigInt(match[2]! + (match[3] ?? '').padEnd(SCALE, '0'));
  return match[1] ? -digits : digits;
};
const plain = (sum: bigint): string => {
  const digits = (sum < 0n ? -sum : sum).toString().padStart(SCALE + 1, '0');
  const part = digits.slice(-SCALE).replace(/0+$/u, '');
  return `${sum < 0n ? '-' : ''}${digits.slice(0, -SCALE)}${part && `.${part}`}`;
};
export const amountWords = ({ unit, value, money }: Amount): string => {
  const shown = money ? moneyText(value) : value;
  return unit === null
    ? shown
    : money
      ? `${unit} ${shown}`
      : `${shown} ${unit}`;
};
/** One sum for each currency or unit; never one over two of them. */
export function tickTotals(amounts: readonly Amount[]): readonly Amount[] {
  const sums = new Map<string, { sum: bigint; of: Amount }>();
  for (const amount of amounts) {
    const value = scaled(amount.value);
    if (value === null) continue;
    const key = JSON.stringify([amount.unit, amount.money]);
    const before = sums.get(key);
    sums.set(key, { sum: (before?.sum ?? 0n) + value, of: amount });
  }
  return [...sums]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, { sum, of }]) => ({ ...of, value: plain(sum) }));
}
/** The sums in one line; nothing where there is nothing to add up. */
export const totalWords = (amounts: readonly Amount[]) =>
  tickTotals(amounts).map(amountWords).join(' and ');
