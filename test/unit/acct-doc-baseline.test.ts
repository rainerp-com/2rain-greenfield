import assert from 'node:assert/strict';
import test from 'node:test';

import {
  chargeAmounts,
  formatCents,
  lineAmounts,
  parseExact,
  taxOn,
} from '../../packages/postgres-provider/src/commercial-amounts.js';
import {
  BILL_BASELINE,
  DIMES_BASELINE,
  INTENDED_DIFFERENCES,
  LEGACY_TAX_CODE,
  SALE_BASELINE,
  SUCCESSOR_TARGET,
  VOID_BASELINE,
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
/** `taxOn` (the engine's half-up rule) at a whole percentage, as money. */
const taxAt = (amount: string, percent: string) =>
  formatCents(taxOn(cents(amount), parseExact(percent)!));
const negate = (amount: string) => formatCents(-cents(amount));
/** The X35 components of the legacy combined code. */
const GST = '5';
const PST = '7';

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
  assert.equal(
    SALE_BASELINE.creditAfter.on_order,
    '0.00',
    'nothing left on order once fully invoiced',
  );
  assert.equal(SALE_BASELINE.toInvoiceAfter, '0');
  // Margin is before charges and tax: 210.00 revenue less 4 x 25.00 cost.
  const units = SALE_BASELINE.lines.reduce(
    (total, line) => total + Number(line.quantity),
    0,
  );
  assert.equal(String(units), SALE_BASELINE.stock.quantity);
  const costOfGoods = formatCents(
    BigInt(units) * cents(`${SALE_BASELINE.stock.unitCost}.00`),
  );
  const figures = {
    cost_of_goods: `CAD ${costOfGoods}`,
    cost_coverage: 'Fully valued',
    product_margin: `CAD ${formatCents(cents(SALE_BASELINE.invoice.subtotal) - cents(costOfGoods))}`,
  };
  assert.deepEqual(SALE_BASELINE.cost, { invoice: figures, order: figures });
});

test('ACCT-DOC-BASELINE void: 56.00 bill on three equal portions, voided to a zero balance, nothing billed, landed back to cost', () => {
  assertLines(VOID_BASELINE.lines);
  const freight = chargeAmounts(
    VOID_BASELINE.freight.amount,
    VOID_BASELINE.freight.taxRatePercent,
  );
  assert.ok(freight);
  assert.deepEqual(
    [formatCents(freight.amountCents), formatCents(freight.taxCents)],
    [VOID_BASELINE.freight.amount, VOID_BASELINE.freight.tax],
  );
  assertDocument(
    VOID_BASELINE.bill,
    VOID_BASELINE.lines,
    VOID_BASELINE.freight.amount,
    VOID_BASELINE.freight.tax,
  );
  // Void keeps the figures, clears the balance.
  assert.deepEqual(VOID_BASELINE.afterVoid, {
    ...VOID_BASELINE.bill,
    state: 'void',
    balance: '0.00',
  });
  assert.deepEqual(
    VOID_BASELINE.matchAfterVoid,
    VOID_BASELINE.lines.map((line) => ({
      received: line.quantity,
      billed: '0',
      toBill: line.quantity,
      match: 'Received, not billed',
    })),
  );
  for (const line of VOID_BASELINE.lines)
    assert.equal(line.unitPrice, VOID_BASELINE.receiptUnitCost);
  // Three equal portions: none takes the remainder cent on display, so the
  // shown values add to one cent more than goods plus freight.
  const shown = VOID_BASELINE.landedWhileBilled.map((portion) =>
    cents(portion.inventory_value.replace(/^CAD /u, '')),
  );
  assert.equal(new Set(shown).size, 1);
  assert.equal(
    formatCents(shown.reduce((total, value) => total + value, 0n)),
    formatCents(
      cents(VOID_BASELINE.bill.subtotal) +
        cents(VOID_BASELINE.bill.charges) +
        1n,
    ),
  );
  assert.deepEqual(
    VOID_BASELINE.landedAfterVoid.map((portion) => portion.inventory_value),
    VOID_BASELINE.lines.map((line) => `CAD ${line.amount}`),
  );
});

test('ACCT-DOC-BASELINE fields the PostgreSQL test only feeds in: the 12% code, Net 30, states, refusal codes', () => {
  assert.deepEqual(LEGACY_TAX_CODE, {
    code: 'GST-PST-BC',
    name: 'GST 5% + BC PST 7%',
    ratePercent: '12',
  });
  assert.equal(LEGACY_TAX_CODE.ratePercent, String(Number(GST) + Number(PST)));
  for (const line of [
    ...SALE_BASELINE.lines,
    ...BILL_BASELINE.lines,
    ...VOID_BASELINE.lines,
  ])
    assert.equal(line.taxRatePercent, LEGACY_TAX_CODE.ratePercent);
  for (const freight of [BILL_BASELINE.freight, VOID_BASELINE.freight])
    assert.equal(freight.taxRatePercent, LEGACY_TAX_CODE.ratePercent);
  assert.equal(SALE_BASELINE.dueAfterDays, 30);
  assert.equal(BILL_BASELINE.dueAfterDays, 30);
  assert.deepEqual(
    [SALE_BASELINE.creditAtRelease.status, SALE_BASELINE.creditAfter.status],
    ['No limit', 'No limit'],
  );
  assert.deepEqual(
    [
      SALE_BASELINE.payment.state,
      SALE_BASELINE.credit.state,
      BILL_BASELINE.payment.state,
    ],
    ['posted', 'posted', 'posted'],
  );
  assert.deepEqual(
    [
      SALE_BASELINE.refusedPayment.code,
      BILL_BASELINE.refusedSupplierTotal.code,
      BILL_BASELINE.refusedPayment.code,
    ],
    [
      'RECEIVABLES_AMOUNT_EXCEEDS_BALANCE',
      'PAYABLES_SUPPLIER_TOTAL_MISMATCH',
      'PAYABLES_AMOUNT_EXCEEDS_BALANCE',
    ],
  );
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
  // The refused supplier total is one cent under the posted total.
  assert.equal(
    formatCents(
      cents(BILL_BASELINE.supplierTotal) -
        cents(BILL_BASELINE.refusedSupplierTotal.stated),
    ),
    '0.01',
  );
  assert.equal(
    formatCents(
      cents(BILL_BASELINE.refusedPayment.amount) -
        cents(BILL_BASELINE.afterPayment.balance),
    ),
    '0.01',
  );
  assert.equal(
    BILL_BASELINE.afterPayment.paid_amount,
    BILL_BASELINE.payment.amount,
  );
  // Received at the order price; every line fully received and billed.
  for (const line of BILL_BASELINE.lines)
    assert.equal(line.unitPrice, BILL_BASELINE.receiptUnitCost);
  assert.deepEqual(
    BILL_BASELINE.matchAfterBill,
    BILL_BASELINE.lines.map((line) => ({
      received: line.quantity,
      billed: line.quantity,
      toBill: '0',
      match: 'Matched',
    })),
  );
  assert.deepEqual(
    BILL_BASELINE.landed.map((portion) => portion.on_hand),
    BILL_BASELINE.lines.map((line) => line.quantity),
  );
  // Landed value itself (and where a remainder cent lands) is pinned against
  // the engine only, by the PostgreSQL test; it is not re-derived here.
  assert.equal(BILL_BASELINE.booksRowsWritten, 0);
});

test('ACCT-DOC-BASELINE against the X35 successor: every component derived with taxOn, every journal leg tied to its component, every difference named', () => {
  const sale = SUCCESSOR_TARGET.sale;
  const subtotal = SALE_BASELINE.invoice.subtotal;
  // Components: 5% and 7% of the 210.00 subtotal, each rounded once.
  assert.equal(sale.gst, taxAt(subtotal, GST));
  assert.equal(sale.pst, taxAt(subtotal, PST));
  assert.equal(sum([sale.gst, sale.pst]), SALE_BASELINE.invoice.tax);
  assert.equal(sale.total, sum([subtotal, sale.gst, sale.pst]));
  assert.equal(sale.total, SALE_BASELINE.invoice.total);
  // Each journal leg is its component; no other account is touched.
  assert.deepEqual(sale.journal, {
    '1100': sale.total,
    '4000': negate(subtotal),
    '2100': negate(sale.gst),
    '2110': negate(sale.pst),
  });
  assert.equal(sum(Object.values(sale.journal)), '0.00');
  // The credit names 20.00 of original lines and takes 5% and 7% of it.
  assert.equal(sale.credit.gst, taxAt(sale.credit.net, GST));
  assert.equal(sale.credit.pst, taxAt(sale.credit.net, PST));
  assert.equal(
    sum([sale.credit.net, sale.credit.gst, sale.credit.pst]),
    SALE_BASELINE.credit.amount,
  );
  assert.equal(sale.open, SALE_BASELINE.afterCredit.balance);
  assert.equal(
    sale.open,
    formatCents(
      cents(sale.total) -
        cents(SALE_BASELINE.payment.amount) -
        cents(SALE_BASELINE.credit.amount),
    ),
  );

  // The dimes: 5% once on the 0.30 document, half up -> 0.02 (legacy 0.03).
  const dimes = SUCCESSOR_TARGET.dimes;
  assert.equal(dimes.tax, taxAt(DIMES_BASELINE.invoice.subtotal, GST));
  assert.equal(dimes.tax, '0.02');
  assert.equal(dimes.total, sum([DIMES_BASELINE.invoice.subtotal, dimes.tax]));
  assert.notEqual(dimes.tax, DIMES_BASELINE.invoice.tax);
  assert.equal(
    formatCents(cents(DIMES_BASELINE.invoice.total) - cents(dimes.total)),
    '0.01',
  );

  // The bill: 5% recoverable GST and 7% PST on goods plus freight (120.00);
  // the PST is cost, so expense carries 120.00 + PST and 1300 carries GST.
  const bill = SUCCESSOR_TARGET.bill;
  const taxable = sum([
    BILL_BASELINE.bill.subtotal,
    BILL_BASELINE.bill.charges,
  ]);
  assert.equal(taxable, '120.00');
  assert.equal(bill.recoverableGst, taxAt(taxable, GST));
  assert.equal(bill.nonRecoverablePst, taxAt(taxable, PST));
  assert.equal(
    sum([bill.recoverableGst, bill.nonRecoverablePst]),
    BILL_BASELINE.bill.tax,
  );
  assert.equal(
    bill.total,
    sum([taxable, bill.recoverableGst, bill.nonRecoverablePst]),
  );
  assert.equal(bill.total, BILL_BASELINE.bill.total);
  assert.deepEqual(bill.journal, {
    '6000': sum([taxable, bill.nonRecoverablePst]),
    '1300': bill.recoverableGst,
    '2000': negate(bill.total),
  });
  assert.equal(sum(Object.values(bill.journal)), '0.00');
  assert.equal(bill.balanceAfterPayment, BILL_BASELINE.afterPayment.balance);
  assert.deepEqual(
    bill.landed.map((value) => `CAD ${value}`),
    BILL_BASELINE.landed.map((portion) => portion.inventory_value),
  );

  // All six named differences, and nothing unnamed.
  const named = [
    'books',
    'tax split',
    'rounding',
    'credit',
    'numbering',
    'invoice line tax',
  ];
  assert.deepEqual(
    INTENDED_DIFFERENCES.map((entry) => entry.split(':')[0]),
    named,
  );
});
