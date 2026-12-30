"use strict";
/**
 * ACCT-DOC-BASELINE: the figures the built-in Sales and Purchasing money engine
 * (the settlement executor: `packages/postgres-provider/src/settlement-capability-executor.ts`
 * with its receivables and payables specs) produces today for the two X35
 * journeys -- the 235.20 sale and the 134.40 bill -- pinned to the cent.
 *
 * This is the predecessor half of X35's predecessor/successor comparison
 * (ACCT-DOC-POSTING design read, amendment 17). ACCT-DOC-RECEIVABLES and
 * ACCT-DOC-PAYABLES import it: every figure they reproduce must equal the one
 * here, and every one that moves must be named in `INTENDED_DIFFERENCES`.
 *
 * Which test pins what: `test/postgres/acct-doc-baseline.test.ts` drives the
 * shipped release through the governed operations and compares every observed
 * figure in SALE_BASELINE, DIMES_BASELINE, BILL_BASELINE and VOID_BASELINE with
 * what the engine stored and read back. `test/unit/acct-doc-baseline.test.ts`
 * re-derives the amounts with the engine's pure rules (`commercial-amounts.ts`),
 * ties every SUCCESSOR_TARGET figure to `taxOn` and to its journal leg, and pins
 * the fields the PostgreSQL test only feeds in (tax code rate, receipt cost,
 * refusal codes, Net 30, the six named differences). Amounts are strings with
 * two decimals. Nothing here may change while the legacy engine is the one that
 * runs.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.INTENDED_DIFFERENCES = exports.SUCCESSOR_TARGET = exports.VOID_BASELINE = exports.BILL_BASELINE = exports.DIMES_BASELINE = exports.SALE_BASELINE = exports.UNTOUCHED_BOOKS_TABLES = exports.LEGACY_TAX_CODE = void 0;
/** The legacy combined tax code: one percentage, GST 5% + BC PST 7% (seed.ts). */
exports.LEGACY_TAX_CODE = Object.freeze({
    code: 'GST-PST-BC',
    name: 'GST 5% + BC PST 7%',
    ratePercent: '12',
});
/** The ledger, open-item and document-tax tables the legacy engine never writes. */
exports.UNTOUCHED_BOOKS_TABLES = Object.freeze([
    'platform.ledger_entries',
    'platform.ledger_lines',
    'platform.ledger_balances',
    'platform.ledger_entry_counters',
    'platform.open_item_post_dispositions',
    'platform.open_item_issued_numbers',
    'platform.open_item_number_counters',
    'platform.open_item_supplied_lines',
    'platform.open_item_credited_claims',
    'platform.open_item_approval_grants',
    'platform.document_tax_assessments',
    'platform.document_tax_lines',
    'platform.document_tax_line_components',
    'platform.document_tax_component_totals',
    'platform.document_tax_withdrawals',
]);
const doc = (state, figures) => Object.freeze({ state, ...figures });
/**
 * The sale. Ship 2 units at 50.00 less 10%, one at 80.00 and one at 40.00, all
 * at the combined 12%; no charges. Invoice, receive 100.00, credit 22.40.
 */
exports.SALE_BASELINE = Object.freeze({
    lines: Object.freeze([
        {
            quantity: '2',
            unitPrice: '50',
            discountPercent: '10',
            taxRatePercent: '12',
            amount: '90.00',
            tax: '10.80',
        },
        {
            quantity: '1',
            unitPrice: '80',
            discountPercent: null,
            taxRatePercent: '12',
            amount: '80.00',
            tax: '9.60',
        },
        {
            quantity: '1',
            unitPrice: '40',
            discountPercent: null,
            taxRatePercent: '12',
            amount: '40.00',
            tax: '4.80',
        },
    ]),
    /** The customer's credit position once the order is released, nothing shipped. */
    creditAtRelease: Object.freeze({
        open_balance: '0.00',
        on_order: '235.20',
        status: 'No limit',
    }),
    invoice: doc('open', {
        subtotal: '210.00',
        charges: '0.00',
        tax: '25.20',
        total: '235.20',
        paid_amount: '0.00',
        credited_amount: '0.00',
        balance: '235.20',
    }),
    /** Due date minus invoice date under the order's Net 30. */
    dueAfterDays: 30,
    payment: Object.freeze({ amount: '100.00', state: 'posted' }),
    afterPayment: doc('partially_paid', {
        subtotal: '210.00',
        charges: '0.00',
        tax: '25.20',
        total: '235.20',
        paid_amount: '100.00',
        credited_amount: '0.00',
        balance: '135.20',
    }),
    /** Legacy credit: one amount, no lines, no tax split. */
    credit: Object.freeze({ amount: '22.40', state: 'posted' }),
    afterCredit: doc('partially_paid', {
        subtotal: '210.00',
        charges: '0.00',
        tax: '25.20',
        total: '235.20',
        paid_amount: '100.00',
        credited_amount: '22.40',
        balance: '112.80',
    }),
    /** Paid plus credited: what has been applied against the invoice. */
    applied: '122.40',
    refusedPayment: Object.freeze({
        amount: '112.81',
        code: 'RECEIVABLES_AMOUNT_EXCEEDS_BALANCE',
    }),
    /** The customer's credit position after the journey (party page). */
    creditAfter: Object.freeze({
        open_balance: '112.80',
        on_order: '0.00',
        status: 'No limit',
    }),
    /** The sold item's stock: received beforehand at a known unit cost, no bill. */
    stock: Object.freeze({ quantity: '4', unitCost: '25' }),
    /**
     * Cost of goods and product margin (before charges and tax) on the posted
     * invoice and on its order, read right after the invoice posts (X35:48
     * keeps invoice margin through the switch).
     */
    cost: Object.freeze({
        invoice: Object.freeze({
            cost_of_goods: 'CAD 100.00',
            cost_coverage: 'Fully valued',
            product_margin: 'CAD 110.00',
        }),
        order: Object.freeze({
            cost_of_goods: 'CAD 100.00',
            cost_coverage: 'Fully valued',
            product_margin: 'CAD 110.00',
        }),
    }),
    /** What the order still offers to invoice afterwards (quantity). */
    toInvoiceAfter: '0',
    /** Journal entries, dispositions and tax rows written: none. */
    booksRowsWritten: 0,
});
/**
 * Three CAD 0.10 lines at 5%: the legacy engine rounds tax per line, so 0.03
 * tax and a 0.33 total. X35's component rule gives 0.02 and 0.32 on a new
 * document (an intended difference, below).
 */
exports.DIMES_BASELINE = Object.freeze({
    lines: Object.freeze([0, 1, 2].map(() => Object.freeze({
        quantity: '1',
        unitPrice: '0.1',
        discountPercent: null,
        taxRatePercent: '5',
        amount: '0.10',
        tax: '0.01',
    }))),
    invoice: doc('open', {
        subtotal: '0.30',
        charges: '0.00',
        tax: '0.03',
        total: '0.33',
        paid_amount: '0.00',
        credited_amount: '0.00',
        balance: '0.33',
    }),
});
/**
 * The bill. Two order lines of one fresh item each, received at a known cost of
 * 10.00: 8 units and 2 units; 20.00 freight on the order; everything at the
 * combined 12%. One bill (the charges go on the first bill), pay 50.00.
 */
exports.BILL_BASELINE = Object.freeze({
    lines: Object.freeze([
        {
            quantity: '8',
            unitPrice: '10',
            discountPercent: null,
            taxRatePercent: '12',
            amount: '80.00',
            tax: '9.60',
        },
        {
            quantity: '2',
            unitPrice: '10',
            discountPercent: null,
            taxRatePercent: '12',
            amount: '20.00',
            tax: '2.40',
        },
    ]),
    freight: Object.freeze({
        amount: '20.00',
        taxRatePercent: '12',
        tax: '2.40',
    }),
    receiptUnitCost: '10',
    /** The supplier's stated total, compared to the cent before posting. */
    supplierTotal: '134.40',
    refusedSupplierTotal: Object.freeze({
        stated: '134.39',
        code: 'PAYABLES_SUPPLIER_TOTAL_MISMATCH',
    }),
    bill: doc('open', {
        subtotal: '100.00',
        charges: '20.00',
        tax: '14.40',
        total: '134.40',
        paid_amount: '0.00',
        credited_amount: '0.00',
        balance: '134.40',
    }),
    dueAfterDays: 30,
    /** Each order line's three-way match after the bill. */
    matchAfterBill: Object.freeze([
        { received: '8', billed: '8', toBill: '0', match: 'Matched' },
        { received: '2', billed: '2', toBill: '0', match: 'Matched' },
    ]),
    payment: Object.freeze({ amount: '50.00', state: 'posted' }),
    afterPayment: doc('partially_paid', {
        subtotal: '100.00',
        charges: '20.00',
        tax: '14.40',
        total: '134.40',
        paid_amount: '50.00',
        credited_amount: '0.00',
        balance: '84.40',
    }),
    refusedPayment: Object.freeze({
        amount: '84.41',
        code: 'PAYABLES_AMOUNT_EXCEEDS_BALANCE',
    }),
    /**
     * Landed value per receipt portion: the pretax 20.00 freight allocated by
     * actual receipt value, 80 to 20 (ADR-0067). Unchanged by the payment.
     */
    landed: Object.freeze([
        {
            on_hand: '8',
            inventory_value: 'CAD 96.00',
            average_cost: 'CAD 12',
        },
        {
            on_hand: '2',
            inventory_value: 'CAD 24.00',
            average_cost: 'CAD 12',
        },
    ]),
    booksRowsWritten: 0,
});
/**
 * A separate unsettled bill, voided (X35's payables journey: "void a separate
 * unsettled bill and inspect valuation"). Three fresh items, one unit each at a
 * known 10.00, 20.00 freight at the combined 12%: the freight splits in three
 * equal portions with a remainder, so where the odd cent lands is pinned while
 * the bill is live; voiding it removes the freight from landed value.
 */
exports.VOID_BASELINE = Object.freeze({
    lines: Object.freeze([0, 1, 2].map(() => Object.freeze({
        quantity: '1',
        unitPrice: '10',
        discountPercent: null,
        taxRatePercent: '12',
        amount: '10.00',
        tax: '1.20',
    }))),
    freight: Object.freeze({
        amount: '20.00',
        taxRatePercent: '12',
        tax: '2.40',
    }),
    receiptUnitCost: '10',
    bill: doc('open', {
        subtotal: '30.00',
        charges: '20.00',
        tax: '6.00',
        total: '56.00',
        paid_amount: '0.00',
        credited_amount: '0.00',
        balance: '56.00',
    }),
    /**
     * While the bill is live each portion carries a third of 20.00 at exact
     * rational precision; each item's value rounds only when displayed, so all
     * three show 16.67 (the displayed portions add to 50.01, not 50.00) and no
     * portion takes the remainder cent (ADR-0067: rounds only when displayed).
     */
    landedWhileBilled: Object.freeze([0, 1, 2].map(() => Object.freeze({
        on_hand: '1',
        inventory_value: 'CAD 16.67',
        average_cost: 'CAD 16.666667',
    }))),
    afterVoid: doc('void', {
        subtotal: '30.00',
        charges: '20.00',
        tax: '6.00',
        total: '56.00',
        paid_amount: '0.00',
        credited_amount: '0.00',
        balance: '0.00',
    }),
    matchAfterVoid: Object.freeze([0, 1, 2].map(() => Object.freeze({
        received: '1',
        billed: '0',
        toBill: '1',
        match: 'Received, not billed',
    }))),
    landedAfterVoid: Object.freeze([0, 1, 2].map(() => Object.freeze({
        on_hand: '1',
        inventory_value: 'CAD 10.00',
        average_cost: 'CAD 10',
    }))),
});
/**
 * What the successor (X35 on the open-item core) must produce for the same
 * journeys, for the side-by-side comparison. Source: X35 at d93e125cc, "Tax,
 * ledger and two reproducible money checks".
 */
exports.SUCCESSOR_TARGET = Object.freeze({
    sale: Object.freeze({
        total: '235.20',
        gst: '10.50',
        pst: '14.70',
        journal: Object.freeze({
            '1100': '235.20',
            '4000': '-210.00',
            '2100': '-10.50',
            '2110': '-14.70',
        }),
        credit: Object.freeze({ net: '20.00', gst: '1.00', pst: '1.40' }),
        open: '112.80',
    }),
    dimes: Object.freeze({ tax: '0.02', total: '0.32' }),
    bill: Object.freeze({
        total: '134.40',
        recoverableGst: '6.00',
        nonRecoverablePst: '8.40',
        journal: Object.freeze({
            '6000': '128.40',
            '1300': '6.00',
            '2000': '-134.40',
        }),
        balanceAfterPayment: '84.40',
        landed: Object.freeze(['96.00', '24.00']),
    }),
});
/**
 * Every place the successor is meant to differ from this baseline. A switch-over
 * that moves any other pinned figure has a regression, not a difference.
 */
exports.INTENDED_DIFFERENCES = Object.freeze([
    'books: the legacy engine writes no journal entry, disposition or document-tax row; the successor writes one entry per issue/payment/credit',
    'tax split: legacy stores one combined 12% per line (sale 25.20, bill 14.40); the successor stores GST and PST components (10.50 + 14.70; 6.00 recoverable + 8.40 in cost) with the same document totals',
    'rounding: legacy rounds tax per line (three 0.10 lines at 5% -> 0.03, total 0.33); the successor rounds once per tax per document (0.02, total 0.32) on new documents only',
    'credit: legacy credit is one amount (22.40) with no lines or tax; the successor credit names its original lines (20.00 net + 1.00 GST + 1.40 PST)',
    'numbering: legacy numbers at post (INV-/PAY-/CM-, bill at post); the successor numbers at issue',
    'invoice line tax: legacy line tax is the per-line figure (10.80, 9.60, 4.80); successor printed line tax may differ by a cent from the per-document component total',
]);
