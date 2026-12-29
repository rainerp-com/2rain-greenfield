/**
 * BATCH-288: a quantity as the stock engine counts it, in whole parts of 10^-18.
 * It stood in the engine that ships goods, and every general reader had to name
 * that engine to compare two quantities.
 */
import { InventoryPostingError } from './inventory-posting-error.js';

export const QUANTITY_SCALE = 10n ** 18n;
export function exactQuantity(value: string): bigint {
  if (!/^-?(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/u.test(value))
    throw new InventoryPostingError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Quantity must be an exact decimal with at most 18 fractional digits',
      {},
    );
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  const result =
    (BigInt(whole!) * QUANTITY_SCALE + BigInt(fraction.padEnd(18, '0'))) *
    (value.startsWith('-') ? -1n : 1n);
  if (result <= -(10n ** 38n) || result >= 10n ** 38n)
    throw new InventoryPostingError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Quantity exceeds precision',
      {},
    );
  return result;
}
