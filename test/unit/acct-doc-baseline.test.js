"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const commercial_amounts_js_1 = require("../../packages/postgres-provider/src/commercial-amounts.js");
const acct_doc_baseline_js_1 = require("../helpers/acct-doc-baseline.js");
const cents = (amount) => {
    const match = /^(-?)(\d+)\.(\d\d)$/u.exec(amount);
    strict_1.default.ok(match, `not a two-decimal amount: ${amount}`);
    const value = BigInt(match[2]) * 100n + BigInt(match[3]);
    return match[1] ? -value : value;
};
const sum = (values) => (0, commercial_amounts_js_1.formatCents)(values.reduce((total, value) => total + cents(value), 0n));
/** `taxOn` (the engine's half-up rule) at a whole percentage, as money. */
const taxAt = (amount, percent) => (0, commercial_amounts_js_1.formatCents)((0, commercial_amounts_js_1.taxOn)(cents(amount), (0, commercial_amounts_js_1.parseExact)(percent)));
const negate = (amount) => (0, commercial_amounts_js_1.formatCents)(-cents(amount));
/** The X35 components of the legacy combined code. */
const GST = '5';
const PST = '7';
/** Each pinned line is what the legacy per-line rule computes. */
function assertLines(lines) {
    for (const line of lines) {
        const amounts = (0, commercial_amounts_js_1.lineAmounts)({
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            discountPercent: line.discountPercent,
            taxRatePercent: line.taxRatePercent,
        });
        strict_1.default.ok(amounts);
        strict_1.default.deepEqual([(0, commercial_amounts_js_1.formatCents)(amounts.amountCents), (0, commercial_amounts_js_1.formatCents)(amounts.taxCents)], [line.amount, line.tax]);
    }
}
/** A document's figures add up the way the legacy engine adds them. */
function assertDocument(document, lines, chargeAmount, chargeTax) {
    strict_1.default.equal(document.subtotal, sum(lines.map((line) => line.amount)));
    strict_1.default.equal(document.charges, chargeAmount);
    strict_1.default.equal(document.tax, sum([...lines.map((line) => line.tax), chargeTax]));
    strict_1.default.equal(document.total, sum([document.subtotal, document.charges, document.tax]));
    strict_1.default.equal((0, commercial_amounts_js_1.formatCents)(cents(document.total) -
        cents(document.paid_amount) -
        cents(document.credited_amount)), document.balance);
}
(0, node_test_1.default)('ACCT-DOC-BASELINE sale: the legacy per-line 12% rule gives 90.00/80.00/40.00, tax 10.80/9.60/4.80, total 235.20, open 112.80 after 100.00 paid and 22.40 credited', () => {
    assertLines(acct_doc_baseline_js_1.SALE_BASELINE.lines);
    assertDocument(acct_doc_baseline_js_1.SALE_BASELINE.invoice, acct_doc_baseline_js_1.SALE_BASELINE.lines, '0.00', '0.00');
    assertDocument(acct_doc_baseline_js_1.SALE_BASELINE.afterPayment, acct_doc_baseline_js_1.SALE_BASELINE.lines, '0.00', '0.00');
    assertDocument(acct_doc_baseline_js_1.SALE_BASELINE.afterCredit, acct_doc_baseline_js_1.SALE_BASELINE.lines, '0.00', '0.00');
    strict_1.default.equal(acct_doc_baseline_js_1.SALE_BASELINE.afterPayment.paid_amount, acct_doc_baseline_js_1.SALE_BASELINE.payment.amount);
    strict_1.default.equal(acct_doc_baseline_js_1.SALE_BASELINE.afterCredit.credited_amount, acct_doc_baseline_js_1.SALE_BASELINE.credit.amount);
    strict_1.default.equal(acct_doc_baseline_js_1.SALE_BASELINE.applied, sum([acct_doc_baseline_js_1.SALE_BASELINE.payment.amount, acct_doc_baseline_js_1.SALE_BASELINE.credit.amount]));
    // The refused payment is one cent over the open balance.
    strict_1.default.equal((0, commercial_amounts_js_1.formatCents)(cents(acct_doc_baseline_js_1.SALE_BASELINE.refusedPayment.amount) -
        cents(acct_doc_baseline_js_1.SALE_BASELINE.afterCredit.balance)), '0.01');
    strict_1.default.equal(acct_doc_baseline_js_1.SALE_BASELINE.creditAtRelease.on_order, acct_doc_baseline_js_1.SALE_BASELINE.invoice.total);
    strict_1.default.equal(acct_doc_baseline_js_1.SALE_BASELINE.creditAfter.open_balance, acct_doc_baseline_js_1.SALE_BASELINE.afterCredit.balance);
    strict_1.default.equal(acct_doc_baseline_js_1.SALE_BASELINE.booksRowsWritten, 0);
    strict_1.default.equal(acct_doc_baseline_js_1.SALE_BASELINE.creditAfter.on_order, '0.00', 'nothing left on order once fully invoiced');
    strict_1.default.equal(acct_doc_baseline_js_1.SALE_BASELINE.toInvoiceAfter, '0');
    // Margin is before charges and tax: 210.00 revenue less 4 x 25.00 cost.
    const units = acct_doc_baseline_js_1.SALE_BASELINE.lines.reduce((total, line) => total + Number(line.quantity), 0);
    strict_1.default.equal(String(units), acct_doc_baseline_js_1.SALE_BASELINE.stock.quantity);
    const costOfGoods = (0, commercial_amounts_js_1.formatCents)(BigInt(units) * cents(`${acct_doc_baseline_js_1.SALE_BASELINE.stock.unitCost}.00`));
    const figures = {
        cost_of_goods: `CAD ${costOfGoods}`,
        cost_coverage: 'Fully valued',
        product_margin: `CAD ${(0, commercial_amounts_js_1.formatCents)(cents(acct_doc_baseline_js_1.SALE_BASELINE.invoice.subtotal) - cents(costOfGoods))}`,
    };
    strict_1.default.deepEqual(acct_doc_baseline_js_1.SALE_BASELINE.cost, { invoice: figures, order: figures });
});
(0, node_test_1.default)('ACCT-DOC-BASELINE void: 56.00 bill on three equal portions, voided to a zero balance, nothing billed, landed back to cost', () => {
    assertLines(acct_doc_baseline_js_1.VOID_BASELINE.lines);
    const freight = (0, commercial_amounts_js_1.chargeAmounts)(acct_doc_baseline_js_1.VOID_BASELINE.freight.amount, acct_doc_baseline_js_1.VOID_BASELINE.freight.taxRatePercent);
    strict_1.default.ok(freight);
    strict_1.default.deepEqual([(0, commercial_amounts_js_1.formatCents)(freight.amountCents), (0, commercial_amounts_js_1.formatCents)(freight.taxCents)], [acct_doc_baseline_js_1.VOID_BASELINE.freight.amount, acct_doc_baseline_js_1.VOID_BASELINE.freight.tax]);
    assertDocument(acct_doc_baseline_js_1.VOID_BASELINE.bill, acct_doc_baseline_js_1.VOID_BASELINE.lines, acct_doc_baseline_js_1.VOID_BASELINE.freight.amount, acct_doc_baseline_js_1.VOID_BASELINE.freight.tax);
    // Void keeps the figures, clears the balance.
    strict_1.default.deepEqual(acct_doc_baseline_js_1.VOID_BASELINE.afterVoid, {
        ...acct_doc_baseline_js_1.VOID_BASELINE.bill,
        state: 'void',
        balance: '0.00',
    });
    strict_1.default.deepEqual(acct_doc_baseline_js_1.VOID_BASELINE.matchAfterVoid, acct_doc_baseline_js_1.VOID_BASELINE.lines.map((line) => ({
        received: line.quantity,
        billed: '0',
        toBill: line.quantity,
        match: 'Received, not billed',
    })));
    for (const line of acct_doc_baseline_js_1.VOID_BASELINE.lines)
        strict_1.default.equal(line.unitPrice, acct_doc_baseline_js_1.VOID_BASELINE.receiptUnitCost);
    // Three equal portions: none takes the remainder cent on display, so the
    // shown values add to one cent more than goods plus freight.
    const shown = acct_doc_baseline_js_1.VOID_BASELINE.landedWhileBilled.map((portion) => cents(portion.inventory_value.replace(/^CAD /u, '')));
    strict_1.default.equal(new Set(shown).size, 1);
    strict_1.default.equal((0, commercial_amounts_js_1.formatCents)(shown.reduce((total, value) => total + value, 0n)), (0, commercial_amounts_js_1.formatCents)(cents(acct_doc_baseline_js_1.VOID_BASELINE.bill.subtotal) +
        cents(acct_doc_baseline_js_1.VOID_BASELINE.bill.charges) +
        1n));
    strict_1.default.deepEqual(acct_doc_baseline_js_1.VOID_BASELINE.landedAfterVoid.map((portion) => portion.inventory_value), acct_doc_baseline_js_1.VOID_BASELINE.lines.map((line) => `CAD ${line.amount}`));
});
(0, node_test_1.default)('ACCT-DOC-BASELINE fields the PostgreSQL test only feeds in: the 12% code, Net 30, states, refusal codes', () => {
    strict_1.default.deepEqual(acct_doc_baseline_js_1.LEGACY_TAX_CODE, {
        code: 'GST-PST-BC',
        name: 'GST 5% + BC PST 7%',
        ratePercent: '12',
    });
    strict_1.default.equal(acct_doc_baseline_js_1.LEGACY_TAX_CODE.ratePercent, String(Number(GST) + Number(PST)));
    for (const line of [
        ...acct_doc_baseline_js_1.SALE_BASELINE.lines,
        ...acct_doc_baseline_js_1.BILL_BASELINE.lines,
        ...acct_doc_baseline_js_1.VOID_BASELINE.lines,
    ])
        strict_1.default.equal(line.taxRatePercent, acct_doc_baseline_js_1.LEGACY_TAX_CODE.ratePercent);
    for (const freight of [acct_doc_baseline_js_1.BILL_BASELINE.freight, acct_doc_baseline_js_1.VOID_BASELINE.freight])
        strict_1.default.equal(freight.taxRatePercent, acct_doc_baseline_js_1.LEGACY_TAX_CODE.ratePercent);
    strict_1.default.equal(acct_doc_baseline_js_1.SALE_BASELINE.dueAfterDays, 30);
    strict_1.default.equal(acct_doc_baseline_js_1.BILL_BASELINE.dueAfterDays, 30);
    strict_1.default.deepEqual([acct_doc_baseline_js_1.SALE_BASELINE.creditAtRelease.status, acct_doc_baseline_js_1.SALE_BASELINE.creditAfter.status], ['No limit', 'No limit']);
    strict_1.default.deepEqual([
        acct_doc_baseline_js_1.SALE_BASELINE.payment.state,
        acct_doc_baseline_js_1.SALE_BASELINE.credit.state,
        acct_doc_baseline_js_1.BILL_BASELINE.payment.state,
    ], ['posted', 'posted', 'posted']);
    strict_1.default.deepEqual([
        acct_doc_baseline_js_1.SALE_BASELINE.refusedPayment.code,
        acct_doc_baseline_js_1.BILL_BASELINE.refusedSupplierTotal.code,
        acct_doc_baseline_js_1.BILL_BASELINE.refusedPayment.code,
    ], [
        'RECEIVABLES_AMOUNT_EXCEEDS_BALANCE',
        'PAYABLES_SUPPLIER_TOTAL_MISMATCH',
        'PAYABLES_AMOUNT_EXCEEDS_BALANCE',
    ]);
});
(0, node_test_1.default)('ACCT-DOC-BASELINE dimes: three 0.10 lines at 5% round per line to 0.03 tax, 0.33 total', () => {
    assertLines(acct_doc_baseline_js_1.DIMES_BASELINE.lines);
    assertDocument(acct_doc_baseline_js_1.DIMES_BASELINE.invoice, acct_doc_baseline_js_1.DIMES_BASELINE.lines, '0.00', '0.00');
});
(0, node_test_1.default)('ACCT-DOC-BASELINE bill: goods 100.00 + freight 20.00 at the combined 12% give tax 14.40, total 134.40, 84.40 after paying 50.00; landed 96.00/24.00', () => {
    assertLines(acct_doc_baseline_js_1.BILL_BASELINE.lines);
    const freight = (0, commercial_amounts_js_1.chargeAmounts)(acct_doc_baseline_js_1.BILL_BASELINE.freight.amount, acct_doc_baseline_js_1.BILL_BASELINE.freight.taxRatePercent);
    strict_1.default.ok(freight);
    strict_1.default.deepEqual([(0, commercial_amounts_js_1.formatCents)(freight.amountCents), (0, commercial_amounts_js_1.formatCents)(freight.taxCents)], [acct_doc_baseline_js_1.BILL_BASELINE.freight.amount, acct_doc_baseline_js_1.BILL_BASELINE.freight.tax]);
    for (const document of [acct_doc_baseline_js_1.BILL_BASELINE.bill, acct_doc_baseline_js_1.BILL_BASELINE.afterPayment])
        assertDocument(document, acct_doc_baseline_js_1.BILL_BASELINE.lines, acct_doc_baseline_js_1.BILL_BASELINE.freight.amount, acct_doc_baseline_js_1.BILL_BASELINE.freight.tax);
    strict_1.default.equal(acct_doc_baseline_js_1.BILL_BASELINE.supplierTotal, acct_doc_baseline_js_1.BILL_BASELINE.bill.total);
    // The refused supplier total is one cent under the posted total.
    strict_1.default.equal((0, commercial_amounts_js_1.formatCents)(cents(acct_doc_baseline_js_1.BILL_BASELINE.supplierTotal) -
        cents(acct_doc_baseline_js_1.BILL_BASELINE.refusedSupplierTotal.stated)), '0.01');
    strict_1.default.equal((0, commercial_amounts_js_1.formatCents)(cents(acct_doc_baseline_js_1.BILL_BASELINE.refusedPayment.amount) -
        cents(acct_doc_baseline_js_1.BILL_BASELINE.afterPayment.balance)), '0.01');
    strict_1.default.equal(acct_doc_baseline_js_1.BILL_BASELINE.afterPayment.paid_amount, acct_doc_baseline_js_1.BILL_BASELINE.payment.amount);
    // Received at the order price; every line fully received and billed.
    for (const line of acct_doc_baseline_js_1.BILL_BASELINE.lines)
        strict_1.default.equal(line.unitPrice, acct_doc_baseline_js_1.BILL_BASELINE.receiptUnitCost);
    strict_1.default.deepEqual(acct_doc_baseline_js_1.BILL_BASELINE.matchAfterBill, acct_doc_baseline_js_1.BILL_BASELINE.lines.map((line) => ({
        received: line.quantity,
        billed: line.quantity,
        toBill: '0',
        match: 'Matched',
    })));
    strict_1.default.deepEqual(acct_doc_baseline_js_1.BILL_BASELINE.landed.map((portion) => portion.on_hand), acct_doc_baseline_js_1.BILL_BASELINE.lines.map((line) => line.quantity));
    // Landed value itself (and where a remainder cent lands) is pinned against
    // the engine only, by the PostgreSQL test; it is not re-derived here.
    strict_1.default.equal(acct_doc_baseline_js_1.BILL_BASELINE.booksRowsWritten, 0);
});
(0, node_test_1.default)('ACCT-DOC-BASELINE against the X35 successor: every component derived with taxOn, every journal leg tied to its component, every difference named', () => {
    const sale = acct_doc_baseline_js_1.SUCCESSOR_TARGET.sale;
    const subtotal = acct_doc_baseline_js_1.SALE_BASELINE.invoice.subtotal;
    // Components: 5% and 7% of the 210.00 subtotal, each rounded once.
    strict_1.default.equal(sale.gst, taxAt(subtotal, GST));
    strict_1.default.equal(sale.pst, taxAt(subtotal, PST));
    strict_1.default.equal(sum([sale.gst, sale.pst]), acct_doc_baseline_js_1.SALE_BASELINE.invoice.tax);
    strict_1.default.equal(sale.total, sum([subtotal, sale.gst, sale.pst]));
    strict_1.default.equal(sale.total, acct_doc_baseline_js_1.SALE_BASELINE.invoice.total);
    // Each journal leg is its component; no other account is touched.
    strict_1.default.deepEqual(sale.journal, {
        '1100': sale.total,
        '4000': negate(subtotal),
        '2100': negate(sale.gst),
        '2110': negate(sale.pst),
    });
    strict_1.default.equal(sum(Object.values(sale.journal)), '0.00');
    // The credit names 20.00 of original lines and takes 5% and 7% of it.
    strict_1.default.equal(sale.credit.gst, taxAt(sale.credit.net, GST));
    strict_1.default.equal(sale.credit.pst, taxAt(sale.credit.net, PST));
    strict_1.default.equal(sum([sale.credit.net, sale.credit.gst, sale.credit.pst]), acct_doc_baseline_js_1.SALE_BASELINE.credit.amount);
    strict_1.default.equal(sale.open, acct_doc_baseline_js_1.SALE_BASELINE.afterCredit.balance);
    strict_1.default.equal(sale.open, (0, commercial_amounts_js_1.formatCents)(cents(sale.total) -
        cents(acct_doc_baseline_js_1.SALE_BASELINE.payment.amount) -
        cents(acct_doc_baseline_js_1.SALE_BASELINE.credit.amount)));
    // The dimes: 5% once on the 0.30 document, half up -> 0.02 (legacy 0.03).
    const dimes = acct_doc_baseline_js_1.SUCCESSOR_TARGET.dimes;
    strict_1.default.equal(dimes.tax, taxAt(acct_doc_baseline_js_1.DIMES_BASELINE.invoice.subtotal, GST));
    strict_1.default.equal(dimes.tax, '0.02');
    strict_1.default.equal(dimes.total, sum([acct_doc_baseline_js_1.DIMES_BASELINE.invoice.subtotal, dimes.tax]));
    strict_1.default.notEqual(dimes.tax, acct_doc_baseline_js_1.DIMES_BASELINE.invoice.tax);
    strict_1.default.equal((0, commercial_amounts_js_1.formatCents)(cents(acct_doc_baseline_js_1.DIMES_BASELINE.invoice.total) - cents(dimes.total)), '0.01');
    // The bill: 5% recoverable GST and 7% PST on goods plus freight (120.00);
    // the PST is cost, so expense carries 120.00 + PST and 1300 carries GST.
    const bill = acct_doc_baseline_js_1.SUCCESSOR_TARGET.bill;
    const taxable = sum([
        acct_doc_baseline_js_1.BILL_BASELINE.bill.subtotal,
        acct_doc_baseline_js_1.BILL_BASELINE.bill.charges,
    ]);
    strict_1.default.equal(taxable, '120.00');
    strict_1.default.equal(bill.recoverableGst, taxAt(taxable, GST));
    strict_1.default.equal(bill.nonRecoverablePst, taxAt(taxable, PST));
    strict_1.default.equal(sum([bill.recoverableGst, bill.nonRecoverablePst]), acct_doc_baseline_js_1.BILL_BASELINE.bill.tax);
    strict_1.default.equal(bill.total, sum([taxable, bill.recoverableGst, bill.nonRecoverablePst]));
    strict_1.default.equal(bill.total, acct_doc_baseline_js_1.BILL_BASELINE.bill.total);
    strict_1.default.deepEqual(bill.journal, {
        '6000': sum([taxable, bill.nonRecoverablePst]),
        '1300': bill.recoverableGst,
        '2000': negate(bill.total),
    });
    strict_1.default.equal(sum(Object.values(bill.journal)), '0.00');
    strict_1.default.equal(bill.balanceAfterPayment, acct_doc_baseline_js_1.BILL_BASELINE.afterPayment.balance);
    strict_1.default.deepEqual(bill.landed.map((value) => `CAD ${value}`), acct_doc_baseline_js_1.BILL_BASELINE.landed.map((portion) => portion.inventory_value));
    // All six named differences, and nothing unnamed.
    const named = [
        'books',
        'tax split',
        'rounding',
        'credit',
        'numbering',
        'invoice line tax',
    ];
    strict_1.default.deepEqual(acct_doc_baseline_js_1.INTENDED_DIFFERENCES.map((entry) => entry.split(':')[0]), named);
});
