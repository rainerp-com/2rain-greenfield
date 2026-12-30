"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-692 (estimate 220 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: a line that no person typed. A button that
 * makes an order from a quote takes the quote's price over, as it does today;
 * one the quote left empty is looked up. A ready-made list brings no price, so
 * each of its lines is looked up for the quantity it comes to.
 *
 * Quotes, orders and kits are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const line_prices_world_js_1 = require("../helpers/line-prices-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const QUOTES = 'custom_quotes';
const KITS = 'custom_kits';
const same = (from, to, names) => names.map((name) => ({
    from: (0, line_prices_fixture_js_1.field)(`${from}_${name}`),
    to: (0, line_prices_fixture_js_1.field)(`${to}_${name}`),
}));
const count = (label) => ({ label, type: 'decimal', scale: 2 });
const link = (of, to, label) => ({
    kind: 'addLink',
    entity: (0, line_prices_fixture_js_1.entity)(of),
    target: (0, line_prices_fixture_js_1.entity)(to),
    label,
    required: false,
});
const step = (name, patch) => ({ name, draft: () => patch });
const COPIES = [
    step('Quotes and kits', (0, line_prices_fixture_js_1.changeSet)([
        {
            kind: 'addRecordType',
            label: 'Quotes',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
                { label: 'Order date', type: 'date' },
            ],
        },
        {
            kind: 'addRecordType',
            label: 'Kits',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }, count('For')],
        },
        link(QUOTES, 'party', 'Customer'),
        link(line_prices_fixture_js_1.ORDERS, QUOTES, 'Quote'),
        link(line_prices_fixture_js_1.ORDERS, KITS, 'Kit'),
        { kind: 'addField', entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS), field: count('Sets') },
    ])),
    step('Their lines', (0, line_prices_fixture_js_1.changeSet)([
        {
            kind: 'addLineTable',
            entity: (0, line_prices_fixture_js_1.entity)(QUOTES),
            label: 'Lines',
            fields: [
                { label: 'What', type: 'text' },
                count('Quantity'),
                {
                    label: 'Price',
                    type: 'money',
                    currency: { kind: 'stored', fieldId: (0, line_prices_fixture_js_1.field)(`${QUOTES}_currency`) },
                },
            ],
        },
        {
            kind: 'addLineTable',
            entity: (0, line_prices_fixture_js_1.entity)(KITS),
            label: 'Lines',
            fields: [{ label: 'What', type: 'text' }, count('Quantity')],
        },
        link(`${QUOTES}_lines`, 'item', 'Item'),
        link(`${KITS}_lines`, 'item', 'Item'),
        {
            kind: 'declareLifecycle',
            entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS),
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Done', role: 'success' }],
            transitions: [{ label: 'Finish', from: 'Draft', to: 'Done' }],
        },
    ])),
    step('A quote makes an order', {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make order',
        source: (0, line_prices_fixture_js_1.entity)(QUOTES),
        target: {
            kind: 'create',
            entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS),
            backLink: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.ORDERS}_quote`),
            header: [
                ...same(QUOTES, line_prices_fixture_js_1.ORDERS, ['name', 'currency', 'order_date']),
                {
                    from: (0, line_prices_fixture_js_1.relation)(`${QUOTES}_customer`),
                    to: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.ORDERS}_customer`),
                },
            ],
            lines: {
                from: (0, line_prices_fixture_js_1.relation)(`${QUOTES}_lines_parent`),
                to: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.LINES}_parent`),
                map: [
                    ...same(`${QUOTES}_lines`, line_prices_fixture_js_1.LINES, ['what', 'quantity', 'price']),
                    {
                        from: (0, line_prices_fixture_js_1.relation)(`${QUOTES}_lines_item`),
                        to: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.LINES}_item`),
                    },
                ],
            },
            repeat: 'eachPress',
        },
    }),
    step('A kit fills an order', {
        kind: 'declareLineFill',
        schemaVersion: 'v6',
        recordType: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS),
        lines: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.LINES}_parent`),
        sourceLink: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.ORDERS}_kit`),
        sourceLines: (0, line_prices_fixture_js_1.relation)(`${KITS}_lines_parent`),
        quantity: (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.ORDERS}_sets`),
        batch: (0, line_prices_fixture_js_1.field)(`${KITS}_for`),
        map: [
            ...same(`${KITS}_lines`, line_prices_fixture_js_1.LINES, ['line_number', 'what']).map((one) => ({
                ...one,
                scaled: false,
            })),
            ...same(`${KITS}_lines`, line_prices_fixture_js_1.LINES, ['quantity']).map((one) => ({
                ...one,
                scaled: true,
            })),
            {
                from: (0, line_prices_fixture_js_1.relation)(`${KITS}_lines_item`),
                to: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.LINES}_item`),
                scaled: false,
            },
        ],
        states: [`northstar.app:state.${line_prices_fixture_js_1.ORDERS}_draft`],
    }),
];
(0, node_test_1.default)('lines that are copied start from a price too', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('line-prices-copies', [...line_prices_fixture_js_1.PRICE_SETUP, ...line_prices_fixture_js_1.PRICE_RULES, ...COPIES], async (w) => {
    const p = (0, line_prices_world_js_1.pricesWorld)(w);
    const [customer, bolt] = [await w.party('Plain'), await p.item('Bolt')];
    await p.priceList('A', {
        of: bolt,
        prices: [
            ['1', '10'],
            ['10', '9'],
        ],
        customers: [customer],
    });
    /** The dearest line first: a list has no order of its own. */
    const linesOf = async (order) => (await Promise.all((await w.linesOf(line_prices_fixture_js_1.ORDERS, order)).map(async (one) => p.shown(one.recordId)))).sort((a, b) => Number(b[0]) - Number(a[0]));
    await t.test('a quote: its price goes along, an empty one is found', async () => {
        const quote = await w.create(QUOTES, { name: 'Quote', currency: 'CAD', order_date: '2026-07-02' }, { customer });
        for (const [at, price] of [['1', '9.75'], ['2']])
            await w.create(`${QUOTES}_lines`, {
                line_number: at,
                quantity: '12',
                ...(price ? { price } : {}),
            }, { parent: quote, item: bolt });
        await w.press(`${QUOTES}_orders_generate`, await w.onRecord(QUOTES, quote));
        const orders = await w.world.list(`northstar.app:query.${line_prices_fixture_js_1.ORDERS}_list`);
        strict_1.default.equal(orders.length, 1);
        strict_1.default.deepEqual(await linesOf(orders[0].recordId), [
            ['9.75', '117.00', 'Typed over: Price list “A”, from 10'],
            ['9.00', '108.00', 'Price list “A”, from 10'],
        ]);
    });
    await t.test('a kit: 3 sets of 4 are 12 at 9.00', async () => {
        const kit = await w.create(KITS, { name: 'Kit', for: '1' });
        await w.create(`${KITS}_lines`, { line_number: '1', quantity: '4' }, { parent: kit, item: bolt });
        const made = await w.create(line_prices_fixture_js_1.ORDERS, {
            name: 'Kits',
            currency: 'CAD',
            order_date: '2026-07-02',
            sets: '3',
        }, { customer, kit });
        const preview = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.app.runtime.operationGateway.previewLineFill(view, `northstar.app:operation.${line_prices_fixture_js_1.ORDERS}_fill_kit`, made));
        await w.press(`${line_prices_fixture_js_1.ORDERS}_fill_kit`, preview.input);
        strict_1.default.deepEqual(await linesOf(made), [
            ['9.00', '108.00', 'Price list “A”, from 10'],
        ]);
    });
}));
