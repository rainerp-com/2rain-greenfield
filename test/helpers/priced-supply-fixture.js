"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyTo = exports.supplyButtons = exports.billChoosing = exports.supplyTypes = exports.countedBill = exports.countedOrder = exports.ALL_COPIES = exports.RULE_COPIES = void 0;
exports.billOrder = billOrder;
exports.supplyAuthored = supplyAuthored;
exports.supplyApplication = supplyApplication;
const index_js_1 = require("../../packages/customization/src/index.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const line_pricing_fixture_js_1 = require("./line-pricing-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const without_line_numbers_js_1 = require("./without-line-numbers.js");
/**
 * PRICED-SUPPLY-1: orders whose lines Bill puts onto invoices, all made of
 * Customize changes (names are test cases only). `priced_order` prices its
 * own lines; `plain_order` keeps a typed Amount beside the same columns.
 * `priced_invoice` and `short_invoice` price their lines; `taxed_invoice` is
 * taxed with a typed Amount, `taxed_priced` is taxed and priced.
 */
const renamed = (value, from, to, label) => JSON.parse(JSON.stringify(value)
    .replaceAll(from, to)
    .replaceAll(from === 'priced_order' ? 'Priced order' : 'Priced invoice', label)
    .replaceAll('"PI"', JSON.stringify(to.replaceAll('_', '').slice(0, 7).toUpperCase())));
const invoice = (local, label, taxed) => (0, line_pricing_fixture_js_1.change)({
    kind: 'changeSet',
    patches: [
        ...renamed((0, line_pricing_fixture_js_1.pricedDocument)('priced_invoice'), 'priced_invoice', local, label),
        ...(taxed
            ? [
                {
                    kind: 'declareDocumentTax',
                    schemaVersion: 'v6',
                    entity: (0, line_pricing_fixture_js_1.entity)(local),
                },
            ]
            : []),
    ],
});
const priced = (local) => (0, line_pricing_fixture_js_1.change)(renamed((0, line_pricing_fixture_js_1.pricingChange)('priced_invoice'), 'priced_invoice', local, local));
exports.RULE_COPIES = ['percent_off', 'amount_off', 'no_charge'];
exports.ALL_COPIES = [
    'item',
    'quantity',
    'unit_price',
    ...exports.RULE_COPIES,
];
/** "Bill" from an order's lines onto an invoice, copying the named columns. */
function billOrder(order, document, copies = exports.ALL_COPIES, lines = {}) {
    const copy = copies.map((name) => ({
        from: (0, line_pricing_fixture_js_1.field)(`${order}_lines_${name}`),
        to: (0, line_pricing_fixture_js_1.field)(`${document}_lines_${name}`),
    }));
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: `Bill onto ${document.replaceAll('_', ' ')}`,
        source: (0, line_pricing_fixture_js_1.entity)(order),
        target: {
            kind: 'bill',
            document: (0, line_pricing_fixture_js_1.entity)(document),
            counterparty: (0, line_pricing_fixture_js_1.relation)(`${order}_account`),
            currency: { fieldId: (0, line_pricing_fixture_js_1.field)(`${order}_currency`) },
            lines: {
                kind: 'relation',
                relation: (0, line_pricing_fixture_js_1.relation)(`${order}_lines_parent`),
                amount: (0, line_pricing_fixture_js_1.field)(`${order}_lines_amount`),
                ...(copy.length && { copy }),
                ...lines,
            },
            earned: { kind: 'pressDay' },
        },
    };
}
/**
 * Orders whose discount column has another name than the invoice's.
 * `named_order` keeps a typed Amount and no rules, so nothing says that
 * “Rebate percent” is a discount. `mixed_order` has a second amount, Net,
 * worked out from the typed Amount less it: its own rules say so.
 */
const RENAMED = [
    ['named_order', 'Named order', []],
    ['mixed_order', 'Mixed order', ['Net']],
];
const otherNames = ([local, label, extra]) => (0, line_pricing_fixture_js_1.change)({
    kind: 'changeSet',
    patches: JSON.parse(JSON.stringify(renamed((0, line_pricing_fixture_js_1.pricedDocument)('priced_order'), 'priced_order', local, label))
        .replaceAll('Percent off', 'Rebate percent')
        .replace(/(\{"label":"Amount",[^{}]*\{[^{}]*\}\})/u, (amount) => [
        amount,
        ...extra.map((name) => amount.replace('"Amount"', `"${name}"`)),
    ].join(','))),
});
const net = () => {
    const at = (name) => (0, line_pricing_fixture_js_1.field)(`mixed_order_lines_${name}`);
    return (0, line_pricing_fixture_js_1.change)({
        ...(0, line_pricing_fixture_js_1.pricingChange)('priced_order'),
        entity: (0, line_pricing_fixture_js_1.entity)('mixed_order_lines'),
        value: {
            kind: 'derived',
            fieldId: at('net'),
            expression: { kind: 'field', fieldId: at('amount') },
            pricing: { percentOffFieldId: at('rebate_percent') },
        },
    });
};
/**
 * Orders with a buying side: a Cost less “Buying discount”, their only
 * pricing rule, beside a plain Amount for the customer. `cost_order` buys at
 * its own Buying price and has no other discount column; `both_order` buys at
 * a discount off the same Unit price and also has the customer's own
 * “Percent off”.
 */
const buyingOrder = (local, label, ownDiscount) => {
    const at = (name) => (0, line_pricing_fixture_js_1.field)(`${local}_lines_${name}`);
    const plain = '{"label":"Percent off","type":"decimal","scale":2}';
    const buying = plain.replace('Percent off', 'Buying discount');
    return [
        (0, line_pricing_fixture_js_1.change)({
            kind: 'changeSet',
            patches: JSON.parse(JSON.stringify(renamed((0, line_pricing_fixture_js_1.pricedDocument)('priced_order'), 'priced_order', local, label))
                .replace(plain, ownDiscount ? `${plain},${buying}` : buying)
                .replace(/(\{"label":"Amount",[^{}]*\{[^{}]*\}\})/u, (amount) => ['Amount', 'Buying price', 'Cost']
                .map((name) => amount.replace('"Amount"', `"${name}"`))
                .join(','))),
        }),
        (0, line_pricing_fixture_js_1.change)({
            ...(0, line_pricing_fixture_js_1.pricingChange)('priced_order'),
            entity: (0, line_pricing_fixture_js_1.entity)(`${local}_lines`),
            value: {
                kind: 'derived',
                fieldId: at('cost'),
                expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: { kind: 'field', fieldId: at('quantity') },
                    right: {
                        kind: 'field',
                        fieldId: at(ownDiscount ? 'unit_price' : 'buying_price'),
                    },
                },
                pricing: { percentOffFieldId: at('buying_discount') },
            },
        }),
    ];
};
/**
 * An order whose Amount is calculated (Quantity x Unit price) with no rules,
 * beside discount columns it does not take off, and its Bill button. Kept out
 * of `supplyTypes`: a test that needs it installs it beside them.
 */
const countedOrder = () => {
    const { value, ...rest } = (0, line_pricing_fixture_js_1.pricingChange)('priced_order');
    const plain = { ...value, pricing: undefined };
    return [
        (0, line_pricing_fixture_js_1.change)({
            kind: 'changeSet',
            patches: renamed((0, line_pricing_fixture_js_1.pricedDocument)('priced_order'), 'priced_order', 'counted_order', 'Counted order'),
        }),
        (0, line_pricing_fixture_js_1.change)(renamed({ ...rest, value: plain }, 'priced_order', 'counted_order', '')),
    ];
};
exports.countedOrder = countedOrder;
const countedBill = () => billOrder('counted_order', 'priced_invoice');
exports.countedBill = countedBill;
/** The record types, no Bill button yet. */
const supplyTypes = () => [
    ...buyingOrder('cost_order', 'Cost order', false),
    ...buyingOrder('both_order', 'Both order', true),
    ...RENAMED.map(otherNames),
    net(),
    ...(0, line_pricing_fixture_js_1.pricedChanges)(['priced_order', 'priced_invoice']),
    (0, line_pricing_fixture_js_1.change)({
        kind: 'changeSet',
        patches: renamed((0, line_pricing_fixture_js_1.pricedDocument)('priced_order'), 'priced_order', 'plain_order', 'Plain order'),
    }),
    invoice('short_invoice', 'Short invoice', false),
    priced('short_invoice'),
    invoice('taxed_invoice', 'Taxed invoice', true),
    invoice('taxed_priced', 'Taxed priced', true),
    priced('taxed_priced'),
];
exports.supplyTypes = supplyTypes;
const TAX = { taxCode: { code: 'TEST-GST' } };
const PRICE = ['item', 'quantity', 'unit_price'];
/** Bill naming one source discount for the invoice's “Percent off”. */
const billChoosing = (order, document, amount, discount) => billOrder(order, document, [], {
    amount: (0, line_pricing_fixture_js_1.field)(`${order}_lines_${amount}`),
    copy: [
        ...PRICE.map((name) => [name, name]),
        ...(discount === undefined ? [] : [[discount, 'percent_off']]),
    ].map(([from, to]) => ({
        from: (0, line_pricing_fixture_js_1.field)(`${order}_lines_${from}`),
        to: (0, line_pricing_fixture_js_1.field)(`${document}_lines_${to}`),
    })),
});
exports.billChoosing = billChoosing;
/** Every Bill button the PostgreSQL journey presses; each order on one type. */
const supplyButtons = () => [
    billOrder('priced_order', 'priced_invoice'),
    billOrder('plain_order', 'priced_invoice'),
    billOrder('priced_order', 'short_invoice', [
        'item',
        'quantity',
        'unit_price',
    ]),
    billOrder('priced_order', 'taxed_invoice', ['item'], TAX),
    billOrder('plain_order', 'taxed_priced', exports.ALL_COPIES, TAX),
    billOrder('named_order', 'priced_invoice', [
        'item',
        'quantity',
        'unit_price',
    ]),
    // Round 3: Net with its rebate, Amount without one; and on an order with
    // two discounts off one price, the customer's own and (wrong) our supplier's.
    (0, exports.billChoosing)('mixed_order', 'priced_invoice', 'net', 'rebate_percent'),
    (0, exports.billChoosing)('mixed_order', 'short_invoice', 'amount'),
    (0, exports.billChoosing)('both_order', 'priced_invoice', 'amount', 'percent_off'),
    (0, exports.billChoosing)('both_order', 'short_invoice', 'amount', 'buying_discount'),
    // Last, so the check of a change being saved is asked of it: MANY-MAKERS-1
    // refuses a new button onto a second type of invoice. The ones above stand
    // as buttons recorded before that rule, which stay.
    billOrder('cost_order', 'priced_invoice', [
        'item',
        'quantity',
        'unit_price',
        'amount_off',
        'no_charge',
    ]),
];
exports.supplyButtons = supplyButtons;
const applyTo = (on, members) => (0, index_js_1.applyCustomizationPatches)(on, members.map(line_pricing_fixture_js_1.change), undefined, true);
exports.applyTo = applyTo;
function supplyAuthored(members = (0, exports.supplyButtons)()) {
    const result = (0, exports.applyTo)(customization_fixture_js_1.firstPartyAuthored, [
        ...(0, exports.supplyTypes)(),
        ...members.map(line_pricing_fixture_js_1.change),
    ]);
    if (result.status !== 'applied')
        throw new Error(JSON.stringify(result));
    return result.authored;
}
/** `more`: other Customize changes installed beside the supply types. */
function supplyApplication(more = [], 
/** LOT-SERIAL-2: without its later reader rung, to measure this one's. */
numbers = true) {
    const made = supplyAuthored([...(0, exports.supplyButtons)(), ...more]);
    const authored = numbers ? made : (0, without_line_numbers_js_1.withoutNumberInputs)(made);
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored));
}
