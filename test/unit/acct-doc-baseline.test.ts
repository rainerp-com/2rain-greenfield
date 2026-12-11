import assert from 'node:assert/strict';
import test from 'node:test';

import {
  chargeAmounts,
  formatCents,
  lineAmounts,
} from '../../packages/postgres-provider/src/commercial-amounts.js';
import {
  BILL_BASELINE,
  DIMES_BASELINE,
  INTENDED_DIFFERENCES,
  SALE_BASELINE,
  SUCCESSOR_TARGET,
  type BaselineDocument,
  type BaselineLine,
} from '../helpers/acct-doc-baseline.js';

const cents = (amount: string) => {
  const match = /^(-?)(\d+)\.(\d\d)$/u.exec(amount);
  assert.ok(match, `not a two-decimal amount: ${amount}`);
  const value = BigInt(match[2]!) * 100n + BigInt(match[3]!);
  return match[1] ? -value : value;
};
const sum = (values: readonly string[]) =>
  formatCents(values.reduce((total, value) => total + cents(value), 0n));

/** Each pinned line is what the legacy per-line rule computes. */
function assertLines(lines: readonly BaselineLine[]) {
  for (const line of lines) {
    const amounts = lineAmounts({
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      discountPercent: line.discountPercent,
      taxRatePercent: line.taxRatePercent,
    });
    assert.ok(amounts);
    assert.deepEqual(
      [formatCents(amounts.amountCents), formatCents(amounts.taxCents)],
      [line.amount, line.tax],
    );
  }
}

/** A document's figures add up the way the legacy engine adds them. */
function assertDocument(
  document: BaselineDocument,
  lines: readonly BaselineLine[],
  chargeAmount: string,
  chargeTax: string,
) {
  assert.equal(document.subtotal, sum(lines.map((line) => line.amount)));
  assert.equal(document.charges, chargeAmount);
  assert.equal(
    document.tax,
    sum([...lines.map((line) => line.tax), chargeTax]),
  );
  assert.equal(
    document.total,
    sum([document.subtotal, document.charges, document.tax]),
  );
  assert.equal(
    formatCents(
      cents(document.total) -
        cents(document.paid_amount) -
        cents(document.credited_amount),
    ),
    document.balance,
  );
}

test('ACCT-DOC-BASELINE sale: the legacy per-line 12% rule gives 90.00/80.00/40.00, tax 10.80/9.60/4.80, total 235.20, open 112.80 after 100.00 paid and 22.40 credited', () => {
  assertLines(SALE_BASELINE.lines);
  assertDocument(SALE_BASELINE.invoice, SALE_BASELINE.lines, '0.00', '0.00');
  assertDocument(
    SALE_BASELINE.afterPayment,
    SALE_BASELINE.lines,
    '0.00',
    '0.00',
  );
  assertDocument(
    SALE_BASELINE.afterCredit,
    SALE_BASELINE.lines,
    '0.00',
    '0.00',
  );
  assert.equal(
    SALE_BASELINE.afterPayment.paid_amount,
    SALE_BASELINE.payment.amount,
  );
  assert.equal(
    SALE_BASELINE.afterCredit.credited_amount,
    SALE_BASELINE.credit.amount,
  );
  assert.equal(
    SALE_BASELINE.applied,
    sum([SALE_BASELINE.payment.amount, SALE_BASELINE.credit.amount]),
  );
  // The refused payment is one cent over the open balance.
  assert.equal(
    formatCents(
      cents(SALE_BASELINE.refusedPayment.amount) -
        cents(SALE_BASELINE.afterCredit.balance),
    ),
    '0.01',
  );
  assert.equal(
    SALE_BASELINE.creditAtRelease.on_order,
    SALE_BASELINE.invoice.total,
  );
  assert.equal(
    SALE_BASELINE.creditAfter.open_balance,
    SALE_BASELINE.afterCredit.balance,
  );
  assert.equal(SALE_BASELINE.booksRowsWritten, 0);
});

test('ACCT-DOC-BASELINE dimes: three 0.10 lines at 5% round per line to 0.03 tax, 0.33 total', () => {
  assertLines(DIMES_BASELINE.lines);
  assertDocument(DIMES_BASELINE.invoice, DIMES_BASELINE.lines, '0.00', '0.00');
});

test('ACCT-DOC-BASELINE bill: goods 100.00 + freight 20.00 at the combined 12% give tax 14.40, total 134.40, 84.40 after paying 50.00; landed 96.00/24.00', () => {
  assertLines(BILL_BASELINE.lines);
  const freight = chargeAmounts(
    BILL_BASELINE.freight.amount,
    BILL_BASELINE.freight.taxRatePercent,
  );
  assert.ok(freight);
  assert.deepEqual(
    [formatCents(freight.amountCents), formatCents(freight.taxCents)],
    [BILL_BASELINE.freight.amount, BILL_BASELINE.freight.tax],
  );
  for (const document of [BILL_BASELINE.bill, BILL_BASELINE.afterPayment])
    assertDocument(
      document,
      BILL_BASELINE.lines,
      BILL_BASELINE.freight.amount,
      BILL_BASELINE.freight.tax,
    );
  assert.equal(BILL_BASELINE.supplierTotal, BILL_BASELINE.bill.total);
  assert.equal(
    formatCents(
      cents(BILL_BASELINE.refusedPayment.amount) -
        cents(BILL_BASELINE.afterPayment.balance),
    ),
    '0.01',
  );
  // Pretax freight allocated by receipt value: 20.00 × 80/100 and × 20/100.
  const basis = BILL_BASELINE.lines.map((line) => cents(line.amount));
  const whole = basis.reduce((total, value) => total + value, 0n);
  assert.deepEqual(
    BILL_BASELINE.landed.map((portion) => portion.inventory_value),
    basis.map(
      (value) =>
        `CAD ${formatCents(value + (cents(BILL_BASELINE.freight.amount) * value) / whole)}`,
    ),
  );
  assert.equal(BILL_BASELINE.booksRowsWritten, 0);
});

test('ACCT-DOC-BASELINE against the X35 successor: equal document totals and open balances, every difference named', () => {
  // Same gross, split into components.
  assert.equal(SUCCESSOR_TARGET.sale.total, SALE_BASELINE.invoice.total);
  assert.equal(
    sum([SUCCESSOR_TARGET.sale.gst, SUCCESSOR_TARGET.sale.pst]),
    SALE_BASELINE.invoice.tax,
  );
  assert.equal(SUCCESSOR_TARGET.sale.open, SALE_BASELINE.afterCredit.balance);
  assert.equal(
    sum(Object.values(SUCCESSOR_TARGET.sale.credit)),
    SALE_BASELINE.credit.amount,
  );
  assert.equal(sum(Object.values(SUCCESSOR_TARGET.sale.journal)), '0.00');
  assert.equal(SUCCESSOR_TARGET.bill.total, BILL_BASELINE.bill.total);
  assert.equal(
    sum([
      SUCCESSOR_TARGET.bill.recoverableGst,
      SUCCESSOR_TARGET.bill.nonRecoverablePst,
    ]),
    BILL_BASELINE.bill.tax,
  );
  assert.equal(
    SUCCESSOR_TARGET.bill.balanceAfterPayment,
    BILL_BASELINE.afterPayment.balance,
  );
  assert.equal(sum(Object.values(SUCCESSOR_TARGET.bill.journal)), '0.00');
  assert.deepEqual(
    SUCCESSOR_TARGET.bill.landed.map((value) => `CAD ${value}`),
    BILL_BASELINE.landed.map((portion) => portion.inventory_value),
  );
  // The one figure that moves: per-document rounding of the three dimes.
  assert.notEqual(SUCCESSOR_TARGET.dimes.tax, DIMES_BASELINE.invoice.tax);
  assert.equal(
    formatCents(
      cents(DIMES_BASELINE.invoice.total) - cents(SUCCESSOR_TARGET.dimes.total),
    ),
    '0.01',
  );
  for (const named of ['books', 'tax split', 'rounding', 'credit'])
    assert.ok(
      INTENDED_DIFFERENCES.some((entry) => entry.startsWith(`${named}:`)),
      named,
    );
});
