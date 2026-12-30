"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const inventory_landed_cost_js_1 = require("../../packages/postgres-provider/src/inventory-landed-cost.js");
const inventory_shipment_cost_js_1 = require("../../packages/postgres-provider/src/inventory-shipment-cost.js");
const inventory_valuation_js_1 = require("../../packages/postgres-provider/src/inventory-valuation.js");
const movement = (id, quantity, extra = {}) => ({
    id,
    quantity,
    item: 'item',
    unit: 'EA',
    sourceType: 'goodsReceipt',
    sourceId: id,
    sourceLine: id,
    role: 'receipt',
    reversal: null,
    effectiveAt: `2026-09-30T10:00:0${id}.000Z`,
    recordedAt: `2026-09-30T10:00:0${id}.000Z`,
    ...extra,
});
const costs = (entries) => new Map(entries.map(([id, cost, currency = 'CAD']) => [
    JSON.stringify([id, id]),
    {
        item: 'item',
        unit: 'EA',
        known: cost !== null,
        unitCost: cost,
        currency: cost === null ? null : currency,
    },
]));
(0, node_test_1.default)('landed charges use actual billed receipt value, conserving exact fractional fees across items', () => {
    const rows = [movement('1', '10'), movement('2', '10', { item: 'other' })];
    const actual = costs([
        ['1', '5'],
        ['2', '15'],
    ]);
    actual.set(JSON.stringify(['2', '2']), {
        ...actual.get(JSON.stringify(['2', '2'])),
        item: 'other',
    });
    const sources = new Map([
        ['1', { orderLine: 'a', item: 'item', unit: 'EA' }],
        ['2', { orderLine: 'b', item: 'other', unit: 'EA' }],
    ]);
    const lines = [
        { bill: 'bill', orderLine: 'a', item: 'item', unit: 'EA', quantity: '10' },
        { bill: 'bill', orderLine: 'b', item: 'other', unit: 'EA', quantity: '10' },
    ];
    const original = structuredClone({ rows, actual, sources, lines });
    const bill = {
        id: 'bill',
        date: '2026-09-30',
        currency: 'CAD',
        charges: '20',
        live: true,
    };
    const allocation = (0, inventory_landed_cost_js_1.allocateLandedCharges)(rows, actual, sources, [bill], lines);
    strict_1.default.equal(allocation.invalidItems.size, 0);
    strict_1.default.deepEqual([...allocation.grossCharges.values()], [
        { n: 5n, d: 1n },
        { n: 15n, d: 1n },
    ]);
    const replay = (0, inventory_valuation_js_1.replayInventoryValue)(rows, actual, allocation.grossCharges);
    strict_1.default.equal((0, inventory_valuation_js_1.itemCostFigures)(replay.items.get('item')).inventory_value, 'CAD 55.00');
    strict_1.default.equal((0, inventory_valuation_js_1.itemCostFigures)(replay.items.get('other')).average_cost, 'CAD 16.5');
    const penny = (0, inventory_landed_cost_js_1.allocateLandedCharges)(rows, actual, sources, [{ ...bill, charges: '0.01' }], lines);
    strict_1.default.deepEqual([...penny.grossCharges.values()], [
        { n: 1n, d: 400n },
        { n: 3n, d: 400n },
    ]);
    strict_1.default.deepEqual({ rows, actual, sources, lines }, original);
    const incomplete = new Map(actual);
    incomplete.set(JSON.stringify(['1', '1']), {
        item: 'item',
        unit: 'EA',
        known: false,
        unitCost: null,
        currency: null,
    });
    const withheld = (0, inventory_landed_cost_js_1.allocateLandedCharges)(rows, incomplete, sources, [bill], lines);
    strict_1.default.equal(withheld.grossCharges.size, 0);
    strict_1.default.deepEqual([...withheld.invalidItems.keys()], ['item', 'other']);
});
(0, node_test_1.default)('net receipt corrections retain exactly the allocated fee and re-derive previously shipped relief', () => {
    const rows = [
        movement('1', '10'),
        movement('2', '-2', { sourceType: 'shipment', role: 'shipment' }),
        movement('3', '-5', { reversal: '1' }),
    ];
    const actual = costs([['1', '5']]);
    const allocation = (0, inventory_landed_cost_js_1.allocateLandedCharges)(rows, actual, new Map([['1', { orderLine: 'a', item: 'item', unit: 'EA' }]]), [
        {
            id: 'bill',
            date: '2026-09-30',
            currency: 'CAD',
            charges: '5',
            live: true,
        },
    ], [{ bill: 'bill', orderLine: 'a', item: 'item', unit: 'EA', quantity: '5' }]);
    strict_1.default.deepEqual(allocation.grossCharges.get('1'), { n: 10n, d: 1n });
    const replay = (0, inventory_valuation_js_1.replayInventoryValue)(rows, actual, allocation.grossCharges);
    strict_1.default.equal((0, inventory_valuation_js_1.itemCostFigures)(replay.items.get('item')).inventory_value, 'CAD 18.00');
    strict_1.default.equal((0, inventory_valuation_js_1.display)(replay.effects.get('2').pools.get('CAD').value, 2), '-12.00');
    strict_1.default.equal((0, inventory_valuation_js_1.display)(replay.effects.get('3').pools.get('CAD').value, 2), '-30.00');
});
(0, node_test_1.default)('uncovered, absent, foreign or zero receipt bases withhold allocation; zero-charge bills consume only provenance', () => {
    const rows = [movement('1', '10'), movement('2', '10')];
    const sources = new Map(rows.map((m) => [
        m.sourceLine,
        { orderLine: 'a', item: 'item', unit: 'EA' },
    ]));
    const bill = {
        id: 'bill',
        date: '2026-09-30',
        currency: 'CAD',
        charges: '5',
        live: true,
    };
    const line = {
        bill: 'bill',
        orderLine: 'a',
        item: 'item',
        unit: 'EA',
        quantity: '10',
    };
    for (const [actual, quantity, reason] of [
        [
            costs([
                ['1', null],
                ['2', '15'],
            ]),
            '10',
            'absent',
        ],
        [
            costs([
                ['1', '5', 'USD'],
                ['2', '15'],
            ]),
            '10',
            'currency',
        ],
        [
            costs([
                ['1', '0'],
                ['2', '15'],
            ]),
            '10',
            'zero',
        ],
        [
            costs([
                ['1', '5'],
                ['2', '15'],
            ]),
            '21',
            'uncovered',
        ],
    ]) {
        const result = (0, inventory_landed_cost_js_1.allocateLandedCharges)(rows, actual, sources, [bill], [{ ...line, quantity }]);
        strict_1.default.equal(result.grossCharges.size, 0);
        strict_1.default.match(result.invalidItems.get('item'), new RegExp(reason, 'u'));
    }
    const actual = costs([
        ['1', '5'],
        ['2', '15'],
    ]);
    const result = (0, inventory_landed_cost_js_1.allocateLandedCharges)(rows, actual, sources, [
        { ...bill, id: 'first', date: '2026-09-29', charges: '0' },
        bill,
        { ...bill, id: 'draft', live: false },
    ], [
        { ...line, bill: 'first' },
        { ...line, quantity: '5' },
        { ...line, bill: 'draft' },
    ]);
    strict_1.default.equal(result.grossCharges.has('1'), false);
    strict_1.default.deepEqual(result.grossCharges.get('2'), { n: 5n, d: 1n });
    const remaining = (0, inventory_valuation_js_1.itemCostFigures)({
        ...(0, inventory_valuation_js_1.replayInventoryValue)(rows, actual).items.get('item'),
        landedComplete: false,
        landedCoverage: 'Unstated: receipt cost is absent',
    });
    strict_1.default.equal(remaining.average_cost, null);
    strict_1.default.equal(remaining.inventory_value, null);
    strict_1.default.equal(remaining.unvalued_quantity, '0');
    strict_1.default.match(remaining.landed_cost_coverage, /Unstated/u);
});
(0, node_test_1.default)('shipment relief and compensation use original cost; partial live invoices share net line cost and never overclaim it', () => {
    const rows = [
        movement('1', '10'),
        movement('2', '-4', {
            sourceType: 'shipment',
            role: 'shipment',
            sourceId: 'ship',
        }),
        movement('3', '10'),
        movement('4', '2', {
            sourceType: 'shipment',
            role: 'shipment',
            sourceId: 'return',
            reversal: '2',
        }),
    ];
    const replay = (0, inventory_valuation_js_1.replayInventoryValue)(rows, costs([
        ['1', '5'],
        ['3', '15'],
    ]));
    const sources = new Map([
        [
            '2',
            {
                shipment: 'ship',
                orderLine: 'line',
                item: 'item',
                unit: 'EA',
                posted: true,
            },
        ],
        [
            '4',
            {
                shipment: 'return',
                orderLine: 'line',
                item: 'item',
                unit: 'EA',
                posted: true,
            },
        ],
    ]);
    const orders = new Map([
        [
            'line',
            {
                order: 'order',
                item: 'item',
                unit: 'EA',
                unitPrice: '25',
                discountPercent: '10',
            },
        ],
    ]);
    const derived = (0, inventory_shipment_cost_js_1.deriveShipmentCosts)(rows, replay, sources, orders);
    strict_1.default.equal((0, inventory_shipment_cost_js_1.relievedCostFigures)(derived.shipmentLines.get('2')).cost_of_goods, 'CAD 20.00');
    strict_1.default.equal((0, inventory_shipment_cost_js_1.relievedCostFigures)(derived.shipments.get('return')).cost_of_goods, 'CAD -10.00');
    const order = derived.orders.get('order');
    strict_1.default.equal((0, inventory_shipment_cost_js_1.relievedCostFigures)(order).cost_of_goods, 'CAD 10.00');
    strict_1.default.equal((0, inventory_shipment_cost_js_1.productMargin)(order, 'CAD', (0, inventory_shipment_cost_js_1.shippedProductRevenue)('order', orders, derived.orderLines)), 'CAD 35.00');
    const billed = (0, inventory_shipment_cost_js_1.deriveInvoiceCosts)([
        { id: 'void', date: '0', live: false },
        { id: 'b', date: '1', live: true },
        { id: 'a', date: '1', live: true },
        { id: 'c', date: '2', live: true },
    ], [
        { invoice: 'void', orderLine: 'line', quantity: '99', amount: '990' },
        ...['a', 'b', 'c'].map((invoice) => ({
            invoice,
            orderLine: 'line',
            quantity: '1',
            amount: '25',
        })),
    ], derived.orderLines);
    for (const id of ['a', 'b']) {
        const invoice = billed.get(id);
        strict_1.default.equal((0, inventory_shipment_cost_js_1.relievedCostFigures)(invoice.cost).cost_of_goods, 'CAD 5.00');
        strict_1.default.equal((0, inventory_shipment_cost_js_1.productMargin)(invoice.cost, 'CAD', invoice.revenue), 'CAD 20.00');
    }
    strict_1.default.equal(billed.has('void'), false);
    strict_1.default.equal((0, inventory_shipment_cost_js_1.relievedCostFigures)(billed.get('c').cost).cost_of_goods, null);
    strict_1.default.match(billed.get('c').coverage, /billed above net shipped/u);
    strict_1.default.throws(() => (0, inventory_shipment_cost_js_1.deriveShipmentCosts)(rows, replay, new Map(), orders), /lineage/u);
});
(0, node_test_1.default)('shipment costs expose unknown quantities and currencies, withholding margin rather than guessing or converting', () => {
    const rows = [
        movement('1', '2'),
        movement('2', '2'),
        movement('3', '2'),
        movement('4', '-3', {
            sourceType: 'shipment',
            role: 'shipment',
            sourceId: 'ship',
        }),
    ];
    const derived = (0, inventory_shipment_cost_js_1.deriveShipmentCosts)(rows, (0, inventory_valuation_js_1.replayInventoryValue)(rows, costs([
        ['1', '10'],
        ['2', '20', 'USD'],
        ['3', null],
    ])), new Map([
        [
            '4',
            {
                shipment: 'ship',
                orderLine: 'line',
                item: 'item',
                unit: 'EA',
                posted: true,
            },
        ],
    ]), new Map([
        [
            'line',
            {
                order: 'order',
                item: 'item',
                unit: 'EA',
                unitPrice: '25',
                discountPercent: null,
            },
        ],
    ]));
    const cost = derived.orders.get('order');
    strict_1.default.deepEqual((0, inventory_shipment_cost_js_1.relievedCostFigures)(cost), {
        cost_of_goods: 'CAD 10.00 · USD 20.00',
        cost_unvalued_quantity: '1',
        cost_coverage: 'Unvalued quantity',
    });
    strict_1.default.equal((0, inventory_shipment_cost_js_1.productMargin)(cost, 'CAD', { n: 75n, d: 1n }), null);
    const fullyKnown = { ...cost, unvalued: { n: 0n, d: 1n } };
    strict_1.default.equal((0, inventory_shipment_cost_js_1.productMargin)(fullyKnown, 'CAD', { n: 75n, d: 1n }), null);
    strict_1.default.equal((0, inventory_shipment_cost_js_1.relievedCostFigures)(fullyKnown).cost_coverage, 'Multiple cost currencies');
});
(0, node_test_1.default)('known zero shipment cost permits margin; an absent live invoice line and incomplete coverage state no cost', () => {
    const rows = [
        movement('1', '2'),
        movement('2', '-1', {
            sourceType: 'shipment',
            role: 'shipment',
            sourceId: 'ship',
        }),
    ];
    const derived = (0, inventory_shipment_cost_js_1.deriveShipmentCosts)(rows, (0, inventory_valuation_js_1.replayInventoryValue)(rows, costs([['1', '0']])), new Map([
        [
            '2',
            {
                shipment: 'ship',
                orderLine: 'line',
                item: 'item',
                unit: 'EA',
                posted: true,
            },
        ],
    ]), new Map([
        [
            'line',
            {
                order: 'order',
                item: 'item',
                unit: 'EA',
                unitPrice: '25',
                discountPercent: null,
            },
        ],
    ]));
    const cost = derived.orders.get('order');
    strict_1.default.equal((0, inventory_shipment_cost_js_1.productMargin)(cost, 'CAD', { n: 25n, d: 1n }), 'CAD 25.00');
    strict_1.default.equal((0, inventory_shipment_cost_js_1.productMargin)({ ...cost, complete: false }, 'CAD', { n: 25n, d: 1n }), null);
    const absent = (0, inventory_shipment_cost_js_1.deriveInvoiceCosts)([{ id: 'invoice', date: '1', live: true }], [], derived.orderLines).get('invoice');
    strict_1.default.equal((0, inventory_shipment_cost_js_1.relievedCostFigures)(absent.cost).cost_of_goods, null);
    strict_1.default.match(absent.coverage, /lines are absent/u);
});
(0, node_test_1.default)('moving average uses remaining stock and exact effective ordering; inputs are never changed', () => {
    const rows = [
        movement('1', '10'),
        movement('2', '-4', { sourceType: 'shipment', role: 'shipment' }),
        movement('3', '2'),
    ];
    const original = structuredClone(rows);
    const replay = (0, inventory_valuation_js_1.replayInventoryValue)([...rows].reverse(), costs([
        ['1', '5'],
        ['3', '9'],
    ]));
    strict_1.default.deepEqual((0, inventory_valuation_js_1.itemCostFigures)(replay.items.get('item')), {
        on_hand: '8',
        average_cost: 'CAD 6',
        inventory_value: 'CAD 48.00',
        unvalued_quantity: '0',
        landed_cost_coverage: 'No billed charges',
    });
    strict_1.default.equal((0, inventory_valuation_js_1.display)(replay.effects.get('2').pools.get('CAD').value, 2), '-20.00');
    strict_1.default.deepEqual(rows, original);
});
(0, node_test_1.default)('unknown costs remain unvalued and each currency has its own average and proportional relief', () => {
    const rows = [
        movement('1', '2'),
        movement('2', '2'),
        movement('3', '2'),
        movement('4', '-3', { sourceType: 'shipment', role: 'shipment' }),
    ];
    const replay = (0, inventory_valuation_js_1.replayInventoryValue)(rows, costs([
        ['1', '10'],
        ['2', '20', 'USD'],
        ['3', null],
    ]));
    strict_1.default.deepEqual((0, inventory_valuation_js_1.itemCostFigures)(replay.items.get('item')), {
        on_hand: '3',
        average_cost: 'CAD 10 · USD 20',
        inventory_value: 'CAD 10.00 · USD 20.00',
        unvalued_quantity: '1',
        landed_cost_coverage: 'No billed charges',
    });
    strict_1.default.equal((0, inventory_valuation_js_1.display)(replay.effects.get('4').unvalued, 18, true), '-1');
    strict_1.default.equal(replay.effects.get('4').pools.size, 2);
});
(0, node_test_1.default)('opening stock is unvalued, known zero is costed; repeating fractions do not round in replay', () => {
    const replay = (0, inventory_valuation_js_1.replayInventoryValue)([
        movement('1', '1', { sourceType: 'opening', role: 'adjustment' }),
        movement('2', '2'),
        movement('3', '-1', { sourceType: 'shipment', role: 'shipment' }),
    ], costs([['2', '0']]));
    strict_1.default.equal((0, inventory_valuation_js_1.display)(replay.items.get('item').unvalued, 18, true), '0.666666666666666667');
    strict_1.default.equal((0, inventory_valuation_js_1.itemCostFigures)(replay.items.get('item')).inventory_value, 'CAD 0.00');
    const repeating = (0, inventory_valuation_js_1.replayInventoryValue)([
        movement('1', '1'),
        movement('2', '2'),
        movement('3', '-1', { sourceType: 'shipment', role: 'shipment' }),
    ], costs([
        ['1', '1'],
        ['2', '2'],
    ]));
    const pool = repeating.items.get('item').pools.get('CAD');
    strict_1.default.deepEqual((0, inventory_valuation_js_1.divide)(pool.value, pool.quantity), { n: 5n, d: 3n });
});
(0, node_test_1.default)('compensation restores original relief after the average changed; paired transfers preserve cost', () => {
    const rows = [
        movement('1', '10'),
        movement('2', '-4', { sourceType: 'shipment', role: 'shipment' }),
        movement('3', '2'),
        movement('4', '2', {
            sourceType: 'shipment',
            role: 'shipment',
            reversal: '2',
        }),
        movement('5', '-2', {
            sourceType: 'transfer',
            role: 'transfer',
            sourceId: 'transfer',
            sourceLine: 'line:out',
        }),
        movement('6', '2', {
            sourceType: 'transfer',
            role: 'transfer',
            sourceId: 'transfer',
            sourceLine: 'line:in',
        }),
    ];
    const replay = (0, inventory_valuation_js_1.replayInventoryValue)(rows, costs([
        ['1', '5'],
        ['3', '9'],
    ]));
    strict_1.default.deepEqual((0, inventory_valuation_js_1.itemCostFigures)(replay.items.get('item')), {
        on_hand: '10',
        average_cost: 'CAD 5.8',
        inventory_value: 'CAD 58.00',
        unvalued_quantity: '0',
        landed_cost_coverage: 'No billed charges',
    });
    strict_1.default.equal((0, inventory_valuation_js_1.display)(replay.effects.get('4').pools.get('CAD').value, 2), '10.00');
    strict_1.default.throws(() => (0, inventory_valuation_js_1.replayInventoryValue)(rows.slice(0, -1), new Map()), /Incomplete valuation transfer/u);
    for (const sourceLine of ['different:in', 'line:out', 'line'])
        strict_1.default.throws(() => (0, inventory_valuation_js_1.replayInventoryValue)(rows.map((row) => (row.id === '6' ? { ...row, sourceLine } : row)), new Map()), /Incomplete valuation transfer/u);
});
(0, node_test_1.default)('receipt compensation with residual value at zero quantity withholds money instead of dropping value', () => {
    const replay = (0, inventory_valuation_js_1.replayInventoryValue)([
        movement('1', '10'),
        movement('2', '-5', { sourceType: 'shipment', role: 'shipment' }),
        movement('3', '5'),
        movement('4', '-10', { reversal: '1' }),
    ], costs([
        ['1', '5'],
        ['3', '10'],
    ]));
    const state = replay.items.get('item');
    strict_1.default.equal((0, inventory_valuation_js_1.display)(state.pools.get('CAD').value, 2), '25.00');
    strict_1.default.deepEqual((0, inventory_valuation_js_1.itemCostFigures)(state), {
        on_hand: '0',
        average_cost: null,
        inventory_value: null,
        unvalued_quantity: 'Unstated: incomplete cost coverage',
        landed_cost_coverage: 'No billed charges',
    });
});
(0, node_test_1.default)('missing or wrong compensation and mismatched receipt lineage refuse; negative coverage withholds money', () => {
    strict_1.default.throws(() => (0, inventory_valuation_js_1.replayInventoryValue)([movement('1', '1', { reversal: 'absent' })], new Map()), /Invalid valuation compensation/u);
    const wrong = costs([['1', '5']]);
    wrong.set(JSON.stringify(['1', '1']), {
        ...wrong.get(JSON.stringify(['1', '1'])),
        item: 'other',
    });
    strict_1.default.throws(() => (0, inventory_valuation_js_1.replayInventoryValue)([movement('1', '1')], wrong), /lineage mismatch/u);
    const replay = (0, inventory_valuation_js_1.replayInventoryValue)([
        movement('1', '-1', { sourceType: 'shipment', role: 'shipment' }),
        movement('2', '2'),
    ], costs([['2', '5']]));
    strict_1.default.equal((0, inventory_valuation_js_1.itemCostFigures)(replay.items.get('item')).inventory_value, null);
    strict_1.default.equal((0, inventory_valuation_js_1.itemCostFigures)(replay.items.get('item')).average_cost, null);
});
const document_stock_cost_js_1 = require("../../packages/postgres-provider/src/document-stock-cost.js");
const frozen_cost_book_js_1 = require("../../packages/postgres-provider/src/frozen-cost-book.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const bookInput = (history, receipts) => ({
    minorUnits: { CAD: 2, USD: 2, EUR: 2 },
    history,
    receipts,
    charges: new Map(),
    invalidItems: new Map(),
    facts: new Map(),
});
const issue = (id, quantity) => movement(id, quantity, { role: 'issue', sourceType: 'documentStock' });
function freeze(input, m) {
    const c = (0, document_stock_cost_js_1.freezeStockCosts)(input, [m])[m.sourceLine];
    input.history.push(m);
    input.facts.set(m.id, c);
    return c;
}
const fresh = (id, quantity = '1') => movement(id, quantity, {
    sourceType: 'documentStock',
    sourceId: 'delivery',
    role: 'receive',
});
const price = (unitCost, currency = 'CAD') => ({ unitCost, currency });
(0, node_test_1.default)('actual receipt cost covers the next stock issue without an order estimate', () => {
    const b = bookInput([], new Map());
    const line = fresh('1', '5');
    const prices = new Map([['1', price('4.00')]]);
    const received = (0, document_stock_cost_js_1.freezeReceiptCosts)(b, [line], prices)['1'];
    strict_1.default.deepEqual(received, {
        disposition: 'complete',
        coverageReason: null,
        unvaluedQuantityDelta: { n: '0', d: '1' },
        components: [
            {
                currency: 'CAD',
                minorScale: 2,
                minorDelta: '2000',
                coveredQuantityDelta: { n: '5', d: '1' },
                unitCost: { n: '4', d: '1' },
                valueDelta: { n: '20', d: '1' },
            },
        ],
    }, 'the receipt lost its actual cost or quantity');
    b.history.push(line);
    b.facts.set(line.id, received);
    prices.set('1', price('9.00'));
    const next = freeze(b, issue('2', '-2'));
    strict_1.default.deepEqual([next.disposition, next.components[0]?.minorDelta], ['complete', '-800'], 'the issue ignored the frozen receipt value');
    strict_1.default.equal(freeze(b, issue('3', '-3')).components[0]?.minorDelta, '-1200');
});
(0, node_test_1.default)('fresh receipt costs round once per currency with a stable line tie and known zero', () => {
    const b = bookInput([], new Map());
    b.minorUnits = { CAD: 2, JPY: 0 };
    const rows = ['1', '2', '3', '4', '5'].map((id) => fresh(id));
    const prices = new Map([
        ['1', price('0.005')],
        ['2', price('0.005')],
        ['3', price('0.008')],
        ['4', price('2.50', 'JPY')],
        ['5', price('0')],
    ]);
    const result = (0, document_stock_cost_js_1.freezeReceiptCosts)(b, [...rows].reverse(), prices);
    strict_1.default.deepEqual(result, (0, document_stock_cost_js_1.freezeReceiptCosts)(b, rows, prices));
    strict_1.default.deepEqual(rows.map((row) => result[row.sourceLine].components[0]?.minorDelta), ['1', '0', '1', '3', '0'], 'the receipt allocated the wrong residual cent');
    strict_1.default.deepEqual(result['2'].components[0]?.valueDelta, { n: '1', d: '200' }, 'rounding replaced the exact receipt value');
    strict_1.default.equal(result['5'].disposition, 'complete', 'a known zero lost coverage');
});
(0, node_test_1.default)('actual receipt quantities and prices must match one fresh document exactly', () => {
    const b = bookInput([], new Map());
    const line = fresh('1');
    const prices = new Map([['1', price('4')]]);
    const invalid = { code: 'INVENTORY_POSTING_INPUT_INVALID' };
    for (const [problem, change] of [
        ['zero quantity', { quantity: '0' }],
        ['negative quantity', { quantity: '-1' }],
        ['reversal', { reversal: 'old' }],
        ['another effect', { role: 'issue' }],
        ['another source', { sourceType: 'goodsReceipt' }],
    ])
        strict_1.default.throws(() => (0, document_stock_cost_js_1.freezeReceiptCosts)(b, [{ ...line, ...change }], prices), invalid, 'receipt accepted ' + problem);
    for (const amount of ['-0.01', '', '1e3', '0.0000000000000000001'])
        strict_1.default.throws(() => (0, document_stock_cost_js_1.freezeReceiptCosts)(b, [line], new Map([['1', price(amount)]])), invalid, 'receipt accepted an invalid unit cost');
    strict_1.default.throws(() => (0, document_stock_cost_js_1.freezeReceiptCosts)(b, [line], new Map([['1', price('0', 'XYZ')]])), { code: 'INVENTORY_DOCUMENT_COST_CURRENCY' }, 'receipt accepted unknown currency');
    const pair = new Map([...prices, ['2', price('1')]]);
    strict_1.default.throws(() => (0, document_stock_cost_js_1.freezeReceiptCosts)(b, [line], pair), invalid, 'receipt accepted extra prices');
    strict_1.default.throws(() => (0, document_stock_cost_js_1.freezeReceiptCosts)(b, [fresh('2')], prices), invalid, 'receipt used another line price');
    for (const [problem, change] of [
        ['duplicate source line', { sourceLine: '1' }],
        ['duplicate movement', { id: line.id }],
        ['mixed documents', { sourceId: 'other' }],
    ])
        strict_1.default.throws(() => (0, document_stock_cost_js_1.freezeReceiptCosts)(b, [line, { ...fresh('2'), ...change }], pair), invalid, 'receipt accepted ' + problem);
});
(0, node_test_1.default)('valued stock cannot sort before a booked movement of the item', () => {
    const b = bookInput([movement('1', '10'), movement('2', '10')], costs([
        ['1', '8'],
        ['2', '12'],
    ]));
    freeze(b, issue('5', '-10'));
    strict_1.default.throws(() => freeze(b, issue('4', '-10')), { code: 'INVENTORY_DOCUMENT_COST_ORDER' }, 'backdated stock changed booked relief');
    strict_1.default.throws(() => (0, document_stock_cost_js_1.freezeReceiptCosts)(b, [fresh('4')], new Map([['4', price('3')]])), { code: 'INVENTORY_DOCUMENT_COST_ORDER' }, 'a priced receipt moved before a frozen issue');
});
(0, node_test_1.default)('missing cost preserves uncovered quantity and a known zero stays complete', () => {
    const b = bookInput([movement('1', '8'), movement('2', '2')], costs([
        ['1', '8'],
        ['2', null],
    ]));
    const partial = freeze(b, issue('3', '-5'));
    strict_1.default.deepEqual([
        partial.disposition,
        partial.components[0]?.minorDelta,
        partial.unvaluedQuantityDelta,
    ], ['partial', '-3200', { n: '-1', d: '1' }], 'uncovered stock was booked as zero');
    const absent = freeze(bookInput([movement('1', '2')], costs([['1', null]])), issue('2', '-1'));
    strict_1.default.deepEqual([absent.disposition, absent.components], ['unknown', []]);
    const free = freeze(bookInput([movement('1', '2')], costs([['1', '0']])), issue('2', '-1'));
    strict_1.default.deepEqual([free.disposition, free.components[0]?.minorDelta], ['complete', '0']);
    const mixed = bookInput([fresh('1', '2')], new Map());
    const priced = { ...fresh('2', '8'), sourceId: 'priced' };
    const receipt = (0, document_stock_cost_js_1.freezeReceiptCosts)(mixed, [priced], new Map([['2', price('8')]]));
    mixed.history.push(priced);
    mixed.facts.set(priced.id, receipt['2']);
    strict_1.default.deepEqual(freeze(mixed, issue('3', '-5')), partial, 'fresh receipt pricing hid uncovered quantity');
});
(0, node_test_1.default)('full monetary return mirrors stored relief after the average changes', () => {
    const b = bookInput([movement('1', '10')], costs([
        ['1', '8'],
        ['3', '16'],
    ]));
    const original = freeze(b, issue('2', '-5'));
    b.history.push(movement('3', '10'));
    const returned = freeze(b, {
        ...issue('4', '5'),
        reversal: '2',
        role: 'return',
    });
    strict_1.default.deepEqual([original.components[0]?.minorDelta, returned.components[0]?.minorDelta], ['-4000', '4000'], 'return repriced the stored relief');
});
(0, node_test_1.default)('RETURN-PART-1: each part takes the cents due so far less the cents already back', () => {
    // [cost of one unit, zero-cost units beside it, put back, cents]
    for (const [paid, free, parts, cents] of [
        ['10', '2', ['1', '1', '1'], '333 334 333'],
        ['0.01', '2', ['1', '1', '1'], '0 1 0'],
        ['10', '6', ['2', '3', '2'], '286 428 286'],
        ['0.05', '1', ['1', '1'], '3 2'],
    ]) {
        const b = bookInput([movement('1', '1'), movement('2', free)], costs([
            ['1', paid],
            ['2', '0'],
        ]));
        const out = String(1 + Number(free));
        freeze(b, issue('3', '-' + out));
        const back = parts.map((quantity, index) => freeze(b, {
            ...issue(String(4 + index), quantity),
            reversal: '3',
            role: 'return',
        }));
        strict_1.default.equal(back.map((c) => c.components[0]?.minorDelta).join(' '), cents, `${parts.join(' + ')} of ${out} for ${paid}`);
        strict_1.default.equal(back[0].components[0].coveredQuantityDelta.n, parts[0]);
    }
});
(0, node_test_1.default)('the last unit exhausts the book cents actually left after earlier issues', () => {
    const b = bookInput([movement('1', '1'), movement('2', '2')], costs([
        ['1', '0.01'],
        ['2', '0'],
    ]));
    const deltas = ['3', '4', '5'].map((id) => {
        try {
            return freeze(b, issue(id, '-1')).components[0]?.minorDelta;
        }
        catch (error) {
            // The shared allocator rejects a fractional residual before writing a
            // cost. Distinguish that last-unit refusal from an unrelated failure.
            if (id === '5' &&
                error instanceof Error &&
                'code' in error &&
                error.code === 'INVENTORY_DOCUMENT_COST_POOL_INVALID')
                strict_1.default.fail('zero stock retained book value: final unit refused with ' +
                    error.message);
            throw error;
        }
    });
    strict_1.default.deepEqual(deltas, ['0', '-1', '0'], 'zero stock retained book value');
    const lines = [fresh('1'), fresh('2')];
    const same = bookInput([], new Map());
    const values = (0, document_stock_cost_js_1.freezeReceiptCosts)(same, lines, new Map([
        ['1', price('0.005')],
        ['2', price('0.005')],
    ]));
    same.history.push(...lines);
    same.facts = new Map(Object.entries(values));
    strict_1.default.equal(freeze(same, issue('3', '-2')).components[0]?.minorDelta, '-1', 'receipt cent did not follow the last unit');
});
(0, node_test_1.default)('multi-line relief allocates a rounding cent by stable line ID per currency', () => {
    const b = bookInput([movement('1', '2'), movement('2', '2')], costs([
        ['1', '0.015'],
        ['2', '0.025', 'USD'],
    ]));
    const m = issue('3', '-2');
    const res = (0, document_stock_cost_js_1.freezeStockCosts)(b, [
        { ...m, sourceLine: 'b' },
        { ...m, id: '4', sourceLine: 'a' },
    ]);
    strict_1.default.deepEqual(res.a.components.map((c) => c.minorDelta), ['-2', '-3']);
    strict_1.default.deepEqual(res.b.components.map((c) => c.minorDelta), ['-1', '-2']);
});
(0, node_test_1.default)('a poisoned pool stays held and cannot accept a valued mirror', () => {
    const b = bookInput([movement('1', '10'), movement('2', '10')], costs([
        ['1', '8'],
        ['2', '12'],
        ['5', '12'],
    ]));
    freeze(b, issue('3', '-10'));
    b.history.push(movement('4', '-10', { reversal: '2' }), movement('5', '10'));
    strict_1.default.throws(() => freeze(b, { ...issue('6', '10'), role: 'return', reversal: '3' }), { code: 'INVENTORY_DOCUMENT_COST_POOL_INVALID' });
    const held = freeze(b, issue('6', '-1'));
    strict_1.default.deepEqual([held.disposition, held.coverageReason, held.components], ['unknown', 'invalid cost pool', []]);
});
(0, node_test_1.default)('book cost uses the ledger currency exponent and refuses an unregistered currency', () => {
    const b = bookInput([movement('1', '2')], costs([['1', '5.125', 'EUR']]));
    b.minorUnits = { EUR: 3 };
    strict_1.default.equal(freeze(b, issue('2', '-1')).components[0]?.minorDelta, '-5125');
    const missing = bookInput([movement('1', '2')], costs([['1', '5', 'XYZ']]));
    strict_1.default.throws(() => freeze(missing, issue('2', '-1')), {
        code: 'INVENTORY_DOCUMENT_COST_CURRENCY',
    });
});
// Captured before the allocation swap at df33533f1. Compare complete frozen
// payloads, including exact fractions, coverage reasons and currency ordering.
(0, node_test_1.default)('document relief preserves pre-swap frozen facts across open and exhausted pools', () => {
    const cases = [];
    for (const unitCost of [
        '0',
        '0.005',
        '0.015',
        '3.25',
        '17.008',
        '999999999999999.999',
    ]) {
        for (const otherCost of ['0.025', '0', '1.001']) {
            for (const currency of ['CAD', 'USD']) {
                for (const quantity of ['-0.5', '-1', '-2', '-3']) {
                    const prices = costs([
                        ['1', unitCost],
                        ['2', otherCost, currency],
                        ['3', '0.015'],
                    ]);
                    const third = JSON.stringify(['3', '3']);
                    prices.set(third, { ...prices.get(third), item: 'other' });
                    const b = bookInput([
                        movement('1', '2'),
                        movement('2', '2'),
                        movement('3', '2', { item: 'other' }),
                    ], prices);
                    const document = [
                        { ...issue('4', '-1'), sourceLine: 'z' },
                        { ...issue('5', quantity), sourceLine: 'b' },
                        { ...issue('6', '-1'), sourceLine: 'a', item: 'other' },
                    ];
                    const frozen = (0, document_stock_cost_js_1.freezeStockCosts)(b, document);
                    strict_1.default.deepEqual((0, document_stock_cost_js_1.freezeStockCosts)(b, [...document].reverse()), frozen);
                    cases.push(frozen);
                }
            }
        }
    }
    strict_1.default.equal(cases.length, 144);
    strict_1.default.equal((0, node_crypto_1.createHash)('sha256').update(JSON.stringify(cases)).digest('hex'), 'ec9d5a3ddf36fe7abece817f0890e0f5154efa0324cbf2e42b7fda474deb48ef', 'allocation changed a frozen fact');
});
(0, node_test_1.default)('stock issues reserve the last cent for an exhausted item before sharing the remaining cents', () => {
    // The first two lines exhaust a one-cent pool at 0.5 cents each.
    // Two lines at 0.6 cents each draw from a different three-cent pool.
    const prices = costs([
        ['1', '0.005'],
        ['2', '0.006'],
    ]);
    const other = JSON.stringify(['2', '2']);
    prices.set(other, { ...prices.get(other), item: 'other' });
    const input = bookInput([movement('1', '2'), movement('2', '5', { item: 'other' })], prices);
    const result = (0, document_stock_cost_js_1.freezeStockCosts)(input, [
        issue('3', '-1'),
        issue('4', '-1'),
        { ...issue('5', '-1'), item: 'other' },
        { ...issue('6', '-1'), item: 'other' },
    ]);
    strict_1.default.deepEqual(['3', '4', '5', '6'].map((id) => result[id].components[0]?.minorDelta), ['-1', '0', '-1', '0'], 'open stock took the last cent of an exhausted item');
});
(0, node_test_1.default)('OWNER-DISTRIBUTION-1: the value page reads the posted costs, so a returned slip is back at the cost it left at', () => {
    const b = bookInput([], new Map());
    const post = (m, unitCost) => {
        if (!unitCost) {
            freeze(b, m);
            return;
        }
        const prices = new Map([[m.sourceLine, price(unitCost)]]);
        const cost = (0, document_stock_cost_js_1.freezeReceiptCosts)(b, [m], prices)[m.sourceLine];
        b.history.push(m);
        b.facts.set(m.id, cost);
    };
    const shown = () => {
        const { inventory_value, average_cost, on_hand, unvalued_quantity } = (0, inventory_valuation_js_1.itemCostFigures)((0, inventory_valuation_js_1.replayInventoryValue)(b.history, b.receipts, b.charges, (0, document_stock_cost_js_1.frozenCostBook)(b.facts, b.minorUnits)).items.get('item'));
        return [on_hand, inventory_value, average_cost, unvalued_quantity];
    };
    post({ ...fresh('1'), quantity: '4' }, '2.5');
    post({ ...fresh('2'), quantity: '3' }, '3.25');
    strict_1.default.deepEqual(shown(), ['7', 'CAD 19.75', 'CAD 2.821429', '0']);
    post(issue('3', '-7'));
    strict_1.default.deepEqual(shown(), ['0', '0.00', null, '0']);
    post({ ...fresh('4'), quantity: '5' }, '3.1');
    post(issue('5', '-3'));
    strict_1.default.deepEqual(shown(), ['2', 'CAD 6.20', 'CAD 3.1', '0']);
    post({ ...issue('6', '7'), reversal: '3', role: 'return' });
    strict_1.default.deepEqual(shown(), ['9', 'CAD 25.95', 'CAD 2.883333', '0'], 'the returned slip is not shown at the cost it left at');
    const posted = [...b.facts.values()].reduce((sum, cost) => sum + cost.components.reduce((s, c) => s + BigInt(c.minorDelta), 0n), 0n);
    strict_1.default.equal(posted, 2595n, 'the page and the posted cents disagree');
});
(0, node_test_1.default)('OWNER-DISTRIBUTION-1: a receipt dated before booked stock is refused in words, not as a missing permission', () => {
    const b = bookInput([movement('1', '10')], costs([['1', '8']]));
    freeze(b, issue('5', '-10'));
    let refusal;
    try {
        (0, document_stock_cost_js_1.freezeReceiptCosts)({ ...b, history: [...b.history, movement('9', '1')] }, [fresh('4')], new Map([['4', price('3')]]));
    }
    catch (error) {
        refusal = error;
    }
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(refusal), 'Stock of this item has already moved at a later date and time, and its cost is fixed. Enter a date and time after that, then try again.', 'the refusal has no plain sentence');
});
/** Ten received at CAD 8 on a built-in receipt, its cost stored when it was
 * posted, with CAD 10 of charges on its live supplier bill. */
function chargedReceipt() {
    const receipt = movement('1', '10');
    const rational = (n) => ({ n, d: '1' });
    return {
        history: [receipt],
        receipts: costs([['1', '8']]),
        charges: new Map([['1', { n: 10n, d: 1n }]]),
        book: {
            facts: {
                '1': {
                    disposition: 'complete',
                    coverageReason: null,
                    unvaluedQuantityDelta: rational('0'),
                    components: [
                        {
                            currency: 'CAD',
                            minorScale: 2,
                            coveredQuantityDelta: rational('10'),
                            unitCost: rational('8'),
                            valueDelta: rational('80'),
                            minorDelta: '8000',
                        },
                    ],
                },
            },
            withheld: [],
            minorUnits: { CAD: 2 },
        },
    };
}
(0, node_test_1.default)('OWNER-DISTRIBUTION-1: a receipt with a posted cost keeps the ledger value, and the page says its bill charges are not in it', () => {
    const { history, receipts, charges, book } = chargedReceipt();
    const stated = (frozen) => [
        (0, inventory_valuation_js_1.itemCostFigures)((0, inventory_valuation_js_1.replayInventoryValue)(history, receipts, charges, frozen).items.get('item')).inventory_value,
        (0, inventory_valuation_js_1.landedCoverageSentence)('item', history, charges, frozen),
    ];
    strict_1.default.deepEqual(stated(), [
        'CAD 90.00',
        'Allocated by actual receipt value',
    ]);
    strict_1.default.deepEqual(stated((0, frozen_cost_book_js_1.readableCostBook)(book, history)), [
        'CAD 80.00',
        'Freight and other bill charges are not included: the receipts have a posted cost',
    ], 'the sentence claims charges the value does not hold');
    // One receipt before stock accounting was on, one after it.
    history.push(movement('2', '10'));
    receipts.set(JSON.stringify(['2', '2']), {
        ...receipts.get(JSON.stringify(['1', '1'])),
    });
    charges.set('2', { n: 5n, d: 1n });
    strict_1.default.deepEqual(stated((0, frozen_cost_book_js_1.readableCostBook)(book, history)), [
        'CAD 165.00',
        'Freight and other bill charges are included only for receipts without a posted cost',
    ]);
});
(0, node_test_1.default)('OWNER-DISTRIBUTION-1: an item with one withheld cost is stated from none of its stored costs, and other items keep theirs', () => {
    const { history, receipts, charges, book } = chargedReceipt();
    const readable = { ...fresh('2', '4') };
    const hidden = { ...fresh('3', '4') };
    const other = { ...fresh('4', '4'), item: 'other' };
    history.push(readable, hidden, other);
    const lot = {
        ...book.facts['1'],
        components: [
            {
                ...book.facts['1'].components[0],
                coveredQuantityDelta: { n: '4', d: '1' },
                minorDelta: '1000',
            },
        ],
    };
    const facts = { ...book.facts, '2': lot, '4': lot };
    const frozen = (0, frozen_cost_book_js_1.readableCostBook)({ ...book, facts, withheld: ['3'] }, history);
    const items = (0, inventory_valuation_js_1.replayInventoryValue)(history, receipts, charges, frozen).items;
    const shown = (item) => {
        const f = (0, inventory_valuation_js_1.itemCostFigures)(items.get(item));
        return [f.inventory_value, f.unvalued_quantity];
    };
    // The built-in receipt is again stated from its own lines, charges included.
    strict_1.default.deepEqual(shown('item'), ['CAD 90.00', '8'], 'a stored cost was shown beside a withheld one');
    strict_1.default.equal((0, inventory_valuation_js_1.landedCoverageSentence)('item', history, charges, frozen), 'Allocated by actual receipt value');
    strict_1.default.deepEqual(shown('other'), ['CAD 10.00', '0']);
});
/** A company with stored costs: every value is in cents (`frozenCostBook`). */
const centsBook = () => (0, document_stock_cost_js_1.frozenCostBook)(new Map(), { CAD: 2 });
const itemValue = (rows, actual, book = centsBook()) => {
    const { items, effects } = (0, inventory_valuation_js_1.replayInventoryValue)(rows, actual, new Map(), book);
    const figures = (0, inventory_valuation_js_1.itemCostFigures)(items.get('item'));
    return {
        stated: [figures.on_hand, figures.inventory_value],
        left: rows
            .filter((row) => row.reversal)
            .map((row) => (0, inventory_valuation_js_1.display)(effects.get(row.id).pools.get('CAD').value, 2)),
    };
};
(0, node_test_1.default)('SUPPLIER-RETURN-1: parts sent back add up to the cent, whatever else is on hand', () => {
    const back = (id, role = 'supplier_return', quantity = '-1') => movement(id, quantity, { role, reversal: '1' });
    const three = [movement('1', '3'), back('3'), back('4'), back('5')];
    const alone = itemValue(three, costs([['1', '3.3333']]));
    strict_1.default.deepEqual(alone.stated, ['0', '0.00'], 'a cent was left on goods that all went back');
    strict_1.default.deepEqual(alone.left, ['-3.33', '-3.34', '-3.33']);
    strict_1.default.deepEqual(itemValue([movement('1', '3'), movement('2', '5'), ...three.slice(1)], costs([
        ['1', '3.3333'],
        ['2', '4'],
    ])).stated, ['5', 'CAD 20.00'], 'a cent was left on goods that all went back');
    // A correction is part of what is already back, in any order.
    strict_1.default.deepEqual(itemValue([
        movement('1', '3'),
        back('3', 'receipt'),
        back('4'),
        back('5', 'receipt'),
    ], costs([['1', '3.3333']])).stated, ['0', '0.00']);
    // The whole receipt at once is its exact opposite.
    strict_1.default.deepEqual(itemValue([movement('1', '3'), back('3', 'supplier_return', '-3')], costs([['1', '3.3333']])).left, ['-10.00']);
});
(0, node_test_1.default)('what is left of a later cost follows takes, returns, goods sent back and a merge', () => {
    const at = (id, quantity, more = {}) => movement(id, quantity, {
        sourceType: 'documentStock',
        sourceId: `document-${id}`,
        role: 'issue',
        ...more,
    });
    const cents = new Map();
    const later = (moves) => {
        const effects = new Map([...cents].map(([id, value]) => [
            id,
            {
                quantity: (0, inventory_valuation_js_1.fraction)(0n),
                unvalued: (0, inventory_valuation_js_1.fraction)(0n),
                pools: new Map([
                    ['CAD', { quantity: (0, inventory_valuation_js_1.fraction)(0n), value: (0, inventory_valuation_js_1.fraction)(value, 100n) }],
                ]),
            },
        ]));
        const held = (0, inventory_valuation_js_1.laterCostHeld)(moves, effects);
        return (item) => (0, inventory_valuation_js_1.laterCostWords)(held.get(item));
    };
    const added = at('2', '0', { sourceType: 'stockCost', role: 'cost' });
    cents.set('2', 1200n);
    const moves = [at('1', '10', { role: 'receive' }), added, at('3', '-2')];
    // 12.00 on ten, two gone: 9.60.
    strict_1.default.equal(later(moves)('item'), 'CAD 9.60');
    // Three go back to the supplier: all of it is on the five that stay.
    const sent = [...moves, at('4', '-3', { role: 'x', reversal: '1' })];
    strict_1.default.equal(later(sent)('item'), 'CAD 9.60');
    // One of the two comes back with its 1.20.
    const back = [...sent, at('5', '1', { role: 'return', reversal: '3' })];
    strict_1.default.equal(later(back)('item'), 'CAD 10.80');
    // A merge takes all of it along, whichever line of the document reads first.
    const merged = [
        ...back,
        at('6', '6', { sourceId: 'merge', item: 'kept', role: 'mergeIn' }),
        at('7', '-6', { sourceId: 'merge', role: 'mergeOut' }),
    ];
    strict_1.default.equal(later(merged)('item'), null);
    strict_1.default.equal(later(merged)('kept'), 'CAD 10.80');
    // An undone cost is nothing.
    cents.set('8', -1200n);
    strict_1.default.equal(later([
        at('1', '10', { role: 'receive' }),
        added,
        at('8', '0', { sourceType: 'stockCost', role: 'cost' }),
    ])('item'), null);
});
