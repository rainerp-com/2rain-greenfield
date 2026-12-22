import { roundHalfAwayFromZero } from '../../../packages/canonical-model/src/line-totals.js';
import type { ChargeSourceValues } from '../../../packages/canonical-model/src/record-members.js';
import {
  decimalDisplayCoefficient,
  decimalDisplayText,
} from '../../../packages/canonical-model/src/calculated-display.js';

// A reading aid for the saved lines already in view. Never prorate a
// journal, apply a tolerance or imply that another bill has been checked.
export function savedChargeDifferences({
  charge,
  receipt,
  order,
  otherQuantities = [],
  issuedElsewhere = [],
}: ChargeSourceValues): string[] {
  const messages: string[] = [];
  const read = (value: string, scale: number) =>
    decimalDisplayCoefficient(value, {
      precision: 38,
      scale,
      currency: null,
      unit: null,
    });
  // These editable lines have a stored amount at scale two, no discount
  // and no tax. Check their own arithmetic even if receipt units differ.
  if (charge.amount !== undefined) {
    const amount = read(charge.amount, 2);
    const quantity = read(charge.quantity, 9);
    const price = read(charge.price, 18);
    if (amount !== null && quantity !== null && price !== null) {
      const expected = roundHalfAwayFromZero(
        { coefficient: quantity * price, scale: 9 + 18 },
        2,
      );
      if (expected !== amount)
        messages.push(
          `The saved amount is ${charge.currency} ${decimalDisplayText(amount, 2)}. Quantity times unit price gives ${charge.currency} ${decimalDisplayText(expected, 2)}.`,
        );
    }
  }
  if (charge.unit !== receipt.unit)
    return [
      ...messages,
      'The units differ. Check both lines before comparing them.',
    ];
  if (charge.currency !== receipt.currency) {
    messages.push(
      'The currencies differ. Check both lines before comparing prices.',
    );
  } else {
    const billed = read(charge.price, 18);
    const received = read(receipt.price, 18);
    if (billed !== null && received !== null && billed !== received) {
      const more = billed > received;
      const difference = decimalDisplayText(
        more ? billed - received : received - billed,
        18,
      );
      messages.push(
        'The charge is ' +
          charge.currency +
          ' ' +
          difference +
          (more ? ' higher' : ' lower') +
          ' per unit than the receipt.',
      );
    }
  }
  // OWNER-PURCHASE-2: goods received at another price than was ordered.
  if (
    order.price !== undefined &&
    order.currency === receipt.currency &&
    order.unit === receipt.unit
  ) {
    const ordered = read(order.price, 18);
    const cost = read(receipt.price, 18);
    if (ordered !== null && cost !== null && ordered !== cost)
      messages.push(
        'The receipt is ' +
          receipt.currency +
          ' ' +
          decimalDisplayText(
            cost > ordered ? cost - ordered : ordered - cost,
            18,
          ) +
          (cost > ordered ? ' higher' : ' lower') +
          ' per unit than the original request.',
      );
  }
  const received = read(receipt.quantity, 9);
  if (received === null || received < 0n) return messages;
  let total = 0n;
  for (const value of [charge.quantity, ...otherQuantities]) {
    const quantity = read(value, 9);
    if (quantity === null || quantity < 0n) return messages;
    total += quantity;
  }
  if (total > received) {
    messages.push(
      'Visible charge lines total ' +
        decimalDisplayText(total, 9) +
        ' ' +
        charge.unit +
        ' for this receipt line, ' +
        decimalDisplayText(total - received, 9) +
        ' ' +
        charge.unit +
        ' above its saved quantity.',
    );
  }
  // OWNER-PURCHASE-2: the same arrival billed twice.
  let issued = 0n;
  for (const other of issuedElsewhere) {
    const quantity = read(other.quantity, 9);
    if (quantity === null || quantity < 0n) return messages;
    issued += quantity;
  }
  if (issued > 0n) {
    const left = received > issued ? received - issued : 0n;
    messages.push(
      'Already billed on ' +
        [...new Set(issuedElsewhere.map((other) => other.number))].join(', ') +
        ': ' +
        decimalDisplayText(issued, 9) +
        ' ' +
        charge.unit +
        ' of this receipt line. ' +
        decimalDisplayText(left, 9) +
        ' ' +
        charge.unit +
        ' left to bill.',
    );
  }
  return messages;
}

/**
 * OWNER-PURCHASE-2: a bill that takes less of a receipt line than is still
 * unbilled. Issuing bills received stock whole, so the refusal says so.
 */
export function unbilledRemainder({
  charge,
  receipt,
  otherQuantities = [],
  issuedElsewhere = [],
}: ChargeSourceValues): string | null {
  if (charge.unit !== receipt.unit) return null;
  const sum = (values: readonly string[]) =>
    values.reduce<bigint | null>((total, value) => {
      const quantity = decimalDisplayCoefficient(value, {
        precision: 38,
        scale: 9,
        currency: null,
        unit: null,
      });
      return total === null || quantity === null ? null : total + quantity;
    }, 0n);
  const received = sum([receipt.quantity]);
  const issued = sum(issuedElsewhere.map((other) => other.quantity));
  const billed = sum([charge.quantity, ...otherQuantities]);
  if (received === null || issued === null || billed === null) return null;
  const left = received - issued;
  return left > 0n && billed < left
    ? 'This bill takes ' +
        decimalDisplayText(billed, 9) +
        ' ' +
        charge.unit +
        ' of this receipt line. A bill must take all ' +
        decimalDisplayText(left, 9) +
        ' ' +
        charge.unit +
        ' still unbilled.'
    : null;
}
