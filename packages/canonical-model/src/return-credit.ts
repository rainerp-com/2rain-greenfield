/**
 * RETURN-CREDIT-1: how much of one billed line a return gives back. Pure
 * arithmetic, the same for the page, the press and the check at Issue.
 * Quantities are `decimalUnits` (line-stock.ts), amounts are cents.
 */

/** What one credit note already takes back of one invoice line. */
export interface LineCreditTaken {
  /** What it says came back; null on a credit that states only an amount: that
   * is money, and settles no goods (`creditWithoutQuantityWords`). */
  readonly quantity: bigint | null;
  readonly cents: bigint;
  /** When it was issued, as text that sorts; empty for an open draft. */
  readonly issued?: string;
}

/** One invoice line that bills the record's line, the newest invoice first. */
export interface BilledLine {
  readonly lineId: string;
  readonly invoiceId: string;
  /** How many it billed; null when that is not known any more. */
  readonly quantity: bigint | null;
  readonly cents: bigint;
  /** Issued credits and open drafts, whichever way they were made. */
  readonly credits: readonly LineCreditTaken[];
}

export interface LineCreditDue {
  readonly lineId: string;
  readonly invoiceId: string;
  /** How many of it were credited before: the first of these is the next one. */
  readonly before: bigint;
  readonly quantity: bigint;
  readonly cents: bigint;
  /** What the goods were billed at. */
  readonly full: bigint;
}

/** The part of `cents` due for the first `part` of `whole`, half up, as
 * `stock_part_minor` counts it (0231): the last part takes exactly the rest. */
const upTo = (cents: bigint, whole: bigint, part: bigint) =>
  (2n * cents * part + whole) / (2n * whole);

/** The cents of `part` more after `before`, of a line that billed `whole`. */
export const partOfLine = (
  cents: bigint,
  whole: bigint,
  before: bigint,
  part: bigint,
) => upTo(cents, whole, before + part) - upTo(cents, whole, before);

/**
 * ONE MEANING of a credit without a quantity (ROUND-254, binding): money given
 * back whose goods nobody stated. Its amount is taken off a proposed credit
 * once, it settles no goods, and this sentence is the way out, the same
 * everywhere. JOIN (BILL-TAKEN-1 round 4): its function replaces this one.
 */
export const creditWithoutQuantityWords = (credit: {
  readonly number: string;
  readonly amount: string;
  readonly quantity: string;
}): string =>
  `${credit.number} took back ${credit.amount} without saying how many. If it was for these goods, void it and give it again with the quantity ${credit.quantity}. If it was only a price reduction, credit the ${credit.quantity} by quantity.`;

/** CN-2 is `lowered` by cents that CN-1 (`by`) had given back before it. */
export interface LoweredCredit<Credit> {
  readonly lowered: Credit;
  readonly by: Credit;
  readonly cents: bigint;
}

/**
 * Which credits by quantity took less than their goods were billed at because
 * an amount without a quantity stood on the record's line already, on
 * whichever of its invoices. An amount is used by the credits issued after it,
 * the oldest first, once. One cent is rounding, not a lowered credit.
 */
export function loweredCredits<Credit extends LineCreditTaken>(
  billed: readonly (Omit<BilledLine, 'credits'> & {
    readonly credits: readonly Credit[];
  })[],
): readonly LoweredCredit<Credit>[] {
  // An open draft comes after everything that is issued.
  const at = (credit: Credit) => credit.issued || '~';
  const inOrder = (left: Credit, right: Credit) =>
    at(left) < at(right) ? -1 : at(left) > at(right) ? 1 : 0;
  const open = billed
    .flatMap((line) => line.credits.filter((c) => c.quantity === null))
    .sort(inOrder)
    .map((credit) => ({ credit, left: credit.cents }));
  if (!open.length) return [];
  const short = billed.flatMap((line) => {
    let before = 0n;
    if (line.quantity === null || line.quantity <= 0n) return [];
    const whole = line.quantity;
    return line.credits
      .filter((c) => c.quantity !== null && c.quantity > 0n)
      .sort(inOrder)
      .map((credit) => {
        const upto = min(before + credit.quantity!, whole);
        const full =
          upTo(line.cents, whole, upto) - upTo(line.cents, whole, before);
        before = upto;
        return { credit, cents: full - credit.cents };
      });
  });
  const found: LoweredCredit<Credit>[] = [];
  for (const one of short.sort((a, b) => inOrder(a.credit, b.credit))) {
    if (one.cents <= 1n) continue;
    let need = one.cents;
    for (const amount of open) {
      if (at(amount.credit) >= at(one.credit)) continue;
      const cents = min(need, amount.left);
      if (cents <= 0n) continue;
      amount.left -= cents;
      need -= cents;
      found.push({ lowered: one.credit, by: amount.credit, cents });
    }
  }
  return found;
}

const min = (left: bigint, right: bigint) => (left < right ? left : right);
const above0 = (value: bigint) => (value > 0n ? value : 0n);

/**
 * What is still to credit of `returned`, on the newest invoice first and on
 * each at most what it billed less what was credited. What is `out` with the
 * customer now is never credited: goods that came back and were sent again
 * stand on the bill they were on (`outAgain`). `unbilled` is what came back
 * and no invoice line has room for; `unknown` that a billed quantity cannot be
 * told, and then nothing is worked out.
 *
 * Money is counted for the record's line as if its invoices were one: what all
 * its credits took above what the credited goods were billed at (`open`) is
 * taken off once, first on the invoice it stands on, then on the next one
 * proposed. No invoice line gives more than it has left.
 */
export function returnedCredits(
  moved: { readonly returned: bigint; readonly out: bigint },
  billed: readonly BilledLine[],
):
  | { readonly status: 'unknown' }
  | {
      readonly status: 'known';
      readonly due: readonly LineCreditDue[];
      readonly credited: bigint;
      readonly unbilled: bigint;
      readonly outAgain: bigint;
      /** What the credited goods were billed at, and what credits took. */
      readonly worth: bigint;
      readonly taken: bigint;
      /** Taken above that: it lowers what is proposed, once. */
      readonly open: bigint;
    } {
  if (billed.some((line) => line.quantity === null || line.quantity <= 0n))
    return { status: 'unknown' };
  const lines = billed.map((line) => {
    const quantity = line.quantity!;
    const before = line.credits.reduce(
      (sum, credit) => sum + (credit.quantity ?? 0n),
      0n,
    );
    return { ...line, quantity, before };
  });
  const credited = lines.reduce((sum, line) => sum + line.before, 0n);
  const room = lines.reduce(
    (sum, line) => sum + above0(line.quantity - line.before),
    0n,
  );
  const back = above0(moved.returned - credited);
  const onBill = min(back, room);
  let left = min(onBill, above0(room - moved.out));
  const outAgain = onBill - left;
  const parts = lines.map((line) => {
    const before = min(line.before, line.quantity);
    const quantity = min(left, line.quantity - before);
    left -= quantity;
    const taken = line.credits.reduce((sum, credit) => sum + credit.cents, 0n);
    const worth = upTo(line.cents, line.quantity, before);
    const full = partOfLine(line.cents, line.quantity, before, quantity);
    return {
      line,
      quantity,
      full,
      taken,
      worth,
      cents: full,
      room: above0(line.cents - taken),
    };
  });
  const total = (of: 'taken' | 'worth') =>
    parts.reduce((sum, part) => sum + part[of], 0n);
  const open = above0(total('taken') - total('worth'));
  // Money taken off before, for these goods or not, is never given twice.
  let lower = open;
  const lowered = (part: (typeof parts)[number], most: bigint) => {
    const cents = min(min(most, part.cents), lower);
    part.cents -= cents;
    lower -= cents;
  };
  for (const part of parts) lowered(part, above0(part.taken - part.worth));
  for (const part of parts) lowered(part, part.cents);
  // What one invoice line cannot give any more, another one of it does.
  let over = 0n;
  for (const part of parts) {
    const cents = min(part.cents, part.room);
    over += part.cents - cents;
    part.cents = cents;
  }
  for (const part of parts) {
    if (part.quantity <= 0n) continue;
    const cents = min(over, part.room - part.cents);
    part.cents += cents;
    over -= cents;
  }
  return {
    status: 'known',
    due: parts.flatMap(({ line, quantity, cents, full }) =>
      quantity > 0n
        ? [
            {
              lineId: line.lineId,
              invoiceId: line.invoiceId,
              before: line.before,
              quantity,
              cents,
              full,
            },
          ]
        : [],
    ),
    credited,
    unbilled: back - onBill,
    outAgain,
    worth: total('worth'),
    taken: total('taken'),
    open,
  };
}

/** What a page says and offers about crediting what came back of one record. */
export interface ReturnCreditOffer {
  readonly takeOperationId: string;
  readonly operationId: string;
  readonly label: string;
  /** The record the button is pressed on; its return's page names it too. */
  readonly entityId: string;
  readonly recordId: string;
  readonly recordName: string;
  readonly offered: boolean;
  readonly notes: readonly string[];
}
