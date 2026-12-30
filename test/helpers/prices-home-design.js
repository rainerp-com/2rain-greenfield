"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tradeOrderChanges = exports.shippedAuthored = void 0;
/**
 * PRICES-HOME-1: a wholesaler's trade order priced from the catalog, with an
 * Amount a person states, and a button that bills it. Made of Customize changes on
 * any application; the names are a test case only.
 */
const node_fs_1 = require("node:fs");
const line_pricing_fixture_js_1 = require("./line-pricing-fixture.js");
const shippedAuthored = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
exports.shippedAuthored = shippedAuthored;
const line = (name) => (0, line_pricing_fixture_js_1.field)(`trade_order_lines_${name}`);
/** `invoice`: a type of customer invoice that is there already. */
const tradeOrderChanges = (invoice) => [
    (0, line_pricing_fixture_js_1.change)({
        kind: 'addRecordType',
        label: 'Trade order',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
        pricedLines: {
            label: 'Lines',
            quantityLabel: 'Pieces',
            fields: [
                {
                    label: 'Amount',
                    type: 'money',
                    currency: { kind: 'stored', fieldLabel: 'Currency' },
                },
            ],
        },
    }),
    (0, line_pricing_fixture_js_1.change)({
        kind: 'addLink',
        entity: (0, line_pricing_fixture_js_1.entity)('trade_order'),
        label: 'Account',
        target: line_pricing_fixture_js_1.party,
    }),
    (0, line_pricing_fixture_js_1.change)({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Bill',
        source: (0, line_pricing_fixture_js_1.entity)('trade_order'),
        target: {
            kind: 'bill',
            document: invoice,
            counterparty: (0, line_pricing_fixture_js_1.relation)('trade_order_account'),
            currency: { fieldId: (0, line_pricing_fixture_js_1.field)('trade_order_currency') },
            lines: {
                kind: 'relation',
                relation: (0, line_pricing_fixture_js_1.relation)('trade_order_lines_parent'),
                amount: line('amount'),
            },
            earned: { kind: 'pressDay' },
        },
    }),
];
exports.tradeOrderChanges = tradeOrderChanges;
