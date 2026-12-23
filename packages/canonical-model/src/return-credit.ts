/**
 * RETURN-CREDIT-1: how much of one billed line a return gives back. Pure
 * arithmetic, the same for the page, the press and the check at Issue.
 * Quantities are `decimalUnits` (line-stock.ts), amounts are cents.
 */

/** What one credit note already takes back of one invoice line. */
export interface LineCreditTaken {
  /** What it says came back; null on a credit that states only an amount. */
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
 * How many of the line a credit stands for. One that states no quantity stands
 * for as many as its amount pays for to the cent, in steps of `step` (one unit
 * where only whole units were billed and came back); an amount that fits no
 * such number is money taken off, not goods.
 */
export function creditedQuantity(
  line: { readonly quantity: bigint; readonly cents: bigint },
  credit: LineCreditTaken,
  step: bigint,
): bigint {
  if (credit.quantity !== null) return credit.quantity;
  if (line.cents <= 0n || credit.cents <= 0n) return 0n;
  const steps =
    (2n * credit.cents * line.quantity + line.cents * step) /
    (2n * line.cents * step);
  const quantity = steps * step;
  const off = upTo(line.cents, line.quantity, quantity) - credit.cents;
  return quantity > 0n && off <= 1n && off >= -1n ? quantity : 0n;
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
 */
export function returnedCredits(
  moved: { readonly returned: bigint; readonly out: bigint },
  billed: readonly BilledLine[],
  step: bigint,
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
      (sum, credit) =>
        sum + creditedQuantity({ quantity, cents: line.cents }, credit, step),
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
