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
  /** What the goods were billed at, when earlier credits took some of it. */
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

const min = (left: bigint, right: bigint) => (left < right ? left : right);
const above0 = (value: bigint) => (value > 0n ? value : 0n);

/**
 * What is still to credit of `returned`, on the newest invoice first and on
 * each at most what it billed less what was credited. What is `out` with the
 * customer now is never credited: goods that came back and were sent again
 * stand on the bill they were on (`outAgain`). `unbilled` is what came back
 * and no invoice line has room for; `unknown` that a billed quantity cannot be
 * told, and then nothing is worked out.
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
  const due: LineCreditDue[] = [];
  for (const line of lines) {
    const quantity = min(left, above0(line.quantity - line.before));
    if (quantity <= 0n) continue;
    left -= quantity;
    const taken = line.credits.reduce((sum, credit) => sum + credit.cents, 0n);
    const full = partOfLine(line.cents, line.quantity, line.before, quantity);
    // Money taken off before, for these goods or not, is never given twice.
    const open =
      upTo(line.cents, line.quantity, line.before + quantity) - taken;
    due.push({
      lineId: line.lineId,
      invoiceId: line.invoiceId,
      before: line.before,
      quantity,
      cents: min(full, above0(open)),
      full,
    });
  }
  return { status: 'known', due, credited, unbilled: back - onBill, outAgain };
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
