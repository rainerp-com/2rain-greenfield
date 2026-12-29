import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { allocateLandedCharges } from '../../packages/postgres-provider/src/inventory-landed-cost.js';
import {
  deriveShipmentCosts,
  deriveInvoiceCosts,
  relievedCostFigures,
  productMargin,
  shippedProductRevenue,
} from '../../packages/postgres-provider/src/inventory-shipment-cost.js';
import {
  fraction,
  itemCostFigures,
  landedCoverageSentence,
  laterCostHeld,
  laterCostWords,
  replayInventoryValue,
  display,
  divide,
  type CostMovement,
  type ReceiptCost,
} from '../../packages/postgres-provider/src/inventory-valuation.js';

const movement = (
  id: string,
  quantity: string,
  extra: Partial<CostMovement> = {},
): CostMovement => ({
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
const costs = (entries: readonly [string, string | null, string?][]) =>
  new Map<string, ReceiptCost>(
    entries.map(([id, cost, currency = 'CAD']) => [
      JSON.stringify([id, id]),
      {
        item: 'item',
        unit: 'EA',
        known: cost !== null,
        unitCost: cost,
        currency: cost === null ? null : currency,
      },
    ]),
  );

test('landed charges use actual billed receipt value, conserving exact fractional fees across items', () => {
  const rows = [movement('1', '10'), movement('2', '10', { item: 'other' })];
  const actual = costs([
    ['1', '5'],
    ['2', '15'],
  ]);
  actual.set(JSON.stringify(['2', '2']), {
    ...actual.get(JSON.stringify(['2', '2']))!,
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
  const allocation = allocateLandedCharges(
    rows,
    actual,
    sources,
    [bill],
    lines,
  );
  assert.equal(allocation.invalidItems.size, 0);
  assert.deepEqual(
    [...allocation.grossCharges.values()],
    [
      { n: 5n, d: 1n },
      { n: 15n, d: 1n },
    ],
  );
  const replay = replayInventoryValue(rows, actual, allocation.grossCharges);
  assert.equal(
    itemCostFigures(replay.items.get('item')).inventory_value,
    'CAD 55.00',
  );
  assert.equal(
    itemCostFigures(replay.items.get('other')).average_cost,
    'CAD 16.5',
  );
  const penny = allocateLandedCharges(
    rows,
    actual,
    sources,
    [{ ...bill, charges: '0.01' }],
    lines,
  );
  assert.deepEqual(
    [...penny.grossCharges.values()],
    [
      { n: 1n, d: 400n },
      { n: 3n, d: 400n },
    ],
  );
  assert.deepEqual({ rows, actual, sources, lines }, original);
  const incomplete = new Map(actual);
  incomplete.set(JSON.stringify(['1', '1']), {
    item: 'item',
    unit: 'EA',
    known: false,
    unitCost: null,
    currency: null,
  });
  const withheld = allocateLandedCharges(
    rows,
    incomplete,
    sources,
    [bill],
    lines,
  );
  assert.equal(withheld.grossCharges.size, 0);
  assert.deepEqual([...withheld.invalidItems.keys()], ['item', 'other']);
});

test('net receipt corrections retain exactly the allocated fee and re-derive previously shipped relief', () => {
  const rows = [
    movement('1', '10'),
    movement('2', '-2', { sourceType: 'shipment', role: 'shipment' }),
    movement('3', '-5', { reversal: '1' }),
  ];
  const actual = costs([['1', '5']]);
  const allocation = allocateLandedCharges(
    rows,
    actual,
    new Map([['1', { orderLine: 'a', item: 'item', unit: 'EA' }]]),
    [
      {
        id: 'bill',
        date: '2026-09-30',
        currency: 'CAD',
        charges: '5',
        live: true,
      },
    ],
    [{ bill: 'bill', orderLine: 'a', item: 'item', unit: 'EA', quantity: '5' }],
  );
  assert.deepEqual(allocation.grossCharges.get('1'), { n: 10n, d: 1n });
  const replay = replayInventoryValue(rows, actual, allocation.grossCharges);
  assert.equal(
    itemCostFigures(replay.items.get('item')).inventory_value,
    'CAD 18.00',
  );
  assert.equal(
    display(replay.effects.get('2')!.pools.get('CAD')!.value, 2),
    '-12.00',
  );
  assert.equal(
    display(replay.effects.get('3')!.pools.get('CAD')!.value, 2),
    '-30.00',
  );
});

test('uncovered, absent, foreign or zero receipt bases withhold allocation; zero-charge bills consume only provenance', () => {
  const rows = [movement('1', '10'), movement('2', '10')];
  const sources = new Map(
    rows.map((m) => [
      m.sourceLine,
      { orderLine: 'a', item: 'item', unit: 'EA' },
    ]),
  );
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
  ] as const) {
    const result = allocateLandedCharges(
      rows,
      actual,
      sources,
      [bill],
      [{ ...line, quantity }],
    );
    assert.equal(result.grossCharges.size, 0);
    assert.match(result.invalidItems.get('item')!, new RegExp(reason, 'u'));
  }
  const actual = costs([
    ['1', '5'],
    ['2', '15'],
  ]);
  const result = allocateLandedCharges(
    rows,
    actual,
    sources,
    [
      { ...bill, id: 'first', date: '2026-09-29', charges: '0' },
      bill,
      { ...bill, id: 'draft', live: false },
    ],
    [
      { ...line, bill: 'first' },
      { ...line, quantity: '5' },
      { ...line, bill: 'draft' },
    ],
  );
  assert.equal(result.grossCharges.has('1'), false);
  assert.deepEqual(result.grossCharges.get('2'), { n: 5n, d: 1n });
  const remaining = itemCostFigures({
    ...replayInventoryValue(rows, actual).items.get('item')!,
    landedComplete: false,
    landedCoverage: 'Unstated: receipt cost is absent',
  });
  assert.equal(remaining.average_cost, null);
  assert.equal(remaining.inventory_value, null);
  assert.equal(remaining.unvalued_quantity, '0');
  assert.match(remaining.landed_cost_coverage!, /Unstated/u);
});

test('shipment relief and compensation use original cost; partial live invoices share net line cost and never overclaim it', () => {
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
  const replay = replayInventoryValue(
    rows,
    costs([
      ['1', '5'],
      ['3', '15'],
    ]),
  );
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
  const derived = deriveShipmentCosts(rows, replay, sources, orders);
  assert.equal(
    relievedCostFigures(derived.shipmentLines.get('2')!).cost_of_goods,
    'CAD 20.00',
  );
  assert.equal(
    relievedCostFigures(derived.shipments.get('return')!).cost_of_goods,
    'CAD -10.00',
  );
  const order = derived.orders.get('order')!;
  assert.equal(relievedCostFigures(order).cost_of_goods, 'CAD 10.00');
  assert.equal(
    productMargin(
      order,
      'CAD',
      shippedProductRevenue('order', orders, derived.orderLines),
    ),
    'CAD 35.00',
  );
  const billed = deriveInvoiceCosts(
    [
      { id: 'void', date: '0', live: false },
      { id: 'b', date: '1', live: true },
      { id: 'a', date: '1', live: true },
      { id: 'c', date: '2', live: true },
    ],
    [
      { invoice: 'void', orderLine: 'line', quantity: '99', amount: '990' },
      ...['a', 'b', 'c'].map((invoice) => ({
        invoice,
        orderLine: 'line',
        quantity: '1',
        amount: '25',
      })),
    ],
    derived.orderLines,
  );
  for (const id of ['a', 'b']) {
    const invoice = billed.get(id)!;
    assert.equal(relievedCostFigures(invoice.cost).cost_of_goods, 'CAD 5.00');
    assert.equal(
      productMargin(invoice.cost, 'CAD', invoice.revenue),
      'CAD 20.00',
    );
  }
  assert.equal(billed.has('void'), false);
  assert.equal(relievedCostFigures(billed.get('c')!.cost).cost_of_goods, null);
  assert.match(billed.get('c')!.coverage!, /billed above net shipped/u);
  assert.throws(
    () => deriveShipmentCosts(rows, replay, new Map(), orders),
    /lineage/u,
  );
});

test('shipment costs expose unknown quantities and currencies, withholding margin rather than guessing or converting', () => {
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
  const derived = deriveShipmentCosts(
    rows,
    replayInventoryValue(
      rows,
      costs([
        ['1', '10'],
        ['2', '20', 'USD'],
        ['3', null],
      ]),
    ),
    new Map([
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
    ]),
    new Map([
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
    ]),
  );
  const cost = derived.orders.get('order')!;
  assert.deepEqual(relievedCostFigures(cost), {
    cost_of_goods: 'CAD 10.00 · USD 20.00',
    cost_unvalued_quantity: '1',
    cost_coverage: 'Unvalued quantity',
  });
  assert.equal(productMargin(cost, 'CAD', { n: 75n, d: 1n }), null);
  const fullyKnown = { ...cost, unvalued: { n: 0n, d: 1n } };
  assert.equal(productMargin(fullyKnown, 'CAD', { n: 75n, d: 1n }), null);
  assert.equal(
    relievedCostFigures(fullyKnown).cost_coverage,
    'Multiple cost currencies',
  );
});

test('known zero shipment cost permits margin; an absent live invoice line and incomplete coverage state no cost', () => {
  const rows = [
    movement('1', '2'),
    movement('2', '-1', {
      sourceType: 'shipment',
      role: 'shipment',
      sourceId: 'ship',
    }),
  ];
  const derived = deriveShipmentCosts(
    rows,
    replayInventoryValue(rows, costs([['1', '0']])),
    new Map([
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
    ]),
    new Map([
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
    ]),
  );
  const cost = derived.orders.get('order')!;
  assert.equal(productMargin(cost, 'CAD', { n: 25n, d: 1n }), 'CAD 25.00');
  assert.equal(
    productMargin({ ...cost, complete: false }, 'CAD', { n: 25n, d: 1n }),
    null,
  );
  const absent = deriveInvoiceCosts(
    [{ id: 'invoice', date: '1', live: true }],
    [],
    derived.orderLines,
  ).get('invoice')!;
  assert.equal(relievedCostFigures(absent.cost).cost_of_goods, null);
  assert.match(absent.coverage!, /lines are absent/u);
});

test('moving average uses remaining stock and exact effective ordering; inputs are never changed', () => {
  const rows = [
    movement('1', '10'),
    movement('2', '-4', { sourceType: 'shipment', role: 'shipment' }),
    movement('3', '2'),
  ];
  const original = structuredClone(rows);
  const replay = replayInventoryValue(
    [...rows].reverse(),
    costs([
      ['1', '5'],
      ['3', '9'],
    ]),
  );
  assert.deepEqual(itemCostFigures(replay.items.get('item')), {
    on_hand: '8',
    average_cost: 'CAD 6',
    inventory_value: 'CAD 48.00',
    unvalued_quantity: '0',
    landed_cost_coverage: 'No billed charges',
  });
  assert.equal(
    display(replay.effects.get('2')!.pools.get('CAD')!.value, 2),
    '-20.00',
  );
  assert.deepEqual(rows, original);
});

test('unknown costs remain unvalued and each currency has its own average and proportional relief', () => {
  const rows = [
    movement('1', '2'),
    movement('2', '2'),
    movement('3', '2'),
    movement('4', '-3', { sourceType: 'shipment', role: 'shipment' }),
  ];
  const replay = replayInventoryValue(
    rows,
    costs([
      ['1', '10'],
      ['2', '20', 'USD'],
      ['3', null],
    ]),
  );
  assert.deepEqual(itemCostFigures(replay.items.get('item')), {
    on_hand: '3',
    average_cost: 'CAD 10 · USD 20',
    inventory_value: 'CAD 10.00 · USD 20.00',
    unvalued_quantity: '1',
    landed_cost_coverage: 'No billed charges',
  });
  assert.equal(display(replay.effects.get('4')!.unvalued, 18, true), '-1');
  assert.equal(replay.effects.get('4')!.pools.size, 2);
});

test('opening stock is unvalued, known zero is costed; repeating fractions do not round in replay', () => {
  const replay = replayInventoryValue(
    [
      movement('1', '1', { sourceType: 'opening', role: 'adjustment' }),
      movement('2', '2'),
      movement('3', '-1', { sourceType: 'shipment', role: 'shipment' }),
    ],
    costs([['2', '0']]),
  );
  assert.equal(
    display(replay.items.get('item')!.unvalued, 18, true),
    '0.666666666666666667',
  );
  assert.equal(
    itemCostFigures(replay.items.get('item')).inventory_value,
    'CAD 0.00',
  );
  const repeating = replayInventoryValue(
    [
      movement('1', '1'),
      movement('2', '2'),
      movement('3', '-1', { sourceType: 'shipment', role: 'shipment' }),
    ],
    costs([
      ['1', '1'],
      ['2', '2'],
    ]),
  );
  const pool = repeating.items.get('item')!.pools.get('CAD')!;
  assert.deepEqual(divide(pool.value, pool.quantity), { n: 5n, d: 3n });
});

test('compensation restores original relief after the average changed; paired transfers preserve cost', () => {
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
  const replay = replayInventoryValue(
    rows,
    costs([
      ['1', '5'],
      ['3', '9'],
    ]),
  );
  assert.deepEqual(itemCostFigures(replay.items.get('item')), {
    on_hand: '10',
    average_cost: 'CAD 5.8',
    inventory_value: 'CAD 58.00',
    unvalued_quantity: '0',
    landed_cost_coverage: 'No billed charges',
  });
  assert.equal(
    display(replay.effects.get('4')!.pools.get('CAD')!.value, 2),
    '10.00',
  );
  assert.throws(
    () => replayInventoryValue(rows.slice(0, -1), new Map()),
    /Incomplete valuation transfer/u,
  );
  for (const sourceLine of ['different:in', 'line:out', 'line'])
    assert.throws(
      () =>
        replayInventoryValue(
          rows.map((row) => (row.id === '6' ? { ...row, sourceLine } : row)),
          new Map(),
        ),
      /Incomplete valuation transfer/u,
    );
});

test('receipt compensation with residual value at zero quantity withholds money instead of dropping value', () => {
  const replay = replayInventoryValue(
    [
      movement('1', '10'),
      movement('2', '-5', { sourceType: 'shipment', role: 'shipment' }),
      movement('3', '5'),
      movement('4', '-10', { reversal: '1' }),
    ],
    costs([
      ['1', '5'],
      ['3', '10'],
    ]),
  );
  const state = replay.items.get('item')!;
  assert.equal(display(state.pools.get('CAD')!.value, 2), '25.00');
  assert.deepEqual(itemCostFigures(state), {
    on_hand: '0',
    average_cost: null,
    inventory_value: null,
    unvalued_quantity: 'Unstated: incomplete cost coverage',
    landed_cost_coverage: 'No billed charges',
  });
});

test('missing or wrong compensation and mismatched receipt lineage refuse; negative coverage withholds money', () => {
  assert.throws(
    () =>
      replayInventoryValue(
        [movement('1', '1', { reversal: 'absent' })],
        new Map(),
      ),
    /Invalid valuation compensation/u,
  );
  const wrong = costs([['1', '5']]);
  wrong.set(JSON.stringify(['1', '1']), {
    ...wrong.get(JSON.stringify(['1', '1']))!,
    item: 'other',
  });
  assert.throws(
    () => replayInventoryValue([movement('1', '1')], wrong),
    /lineage mismatch/u,
  );
  const replay = replayInventoryValue(
    [
      movement('1', '-1', { sourceType: 'shipment', role: 'shipment' }),
      movement('2', '2'),
    ],
    costs([['2', '5']]),
  );
  assert.equal(itemCostFigures(replay.items.get('item')).inventory_value, null);
  assert.equal(itemCostFigures(replay.items.get('item')).average_cost, null);
});

import {
  freezeReceiptCosts,
  freezeStockCosts,
  type BookInputs,
  frozenCostBook,
} from '../../packages/postgres-provider/src/document-stock-cost.js';
import { readableCostBook } from '../../packages/postgres-provider/src/frozen-cost-book.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
const bookInput = (
  history: CostMovement[],
  receipts: Map<string, ReceiptCost>,
): BookInputs => ({
  minorUnits: { CAD: 2, USD: 2, EUR: 2 },
  history,
  receipts,
  charges: new Map(),
  invalidItems: new Map(),
  facts: new Map(),
});
const issue = (id: string, quantity: string) =>
  movement(id, quantity, { role: 'issue', sourceType: 'documentStock' });
function freeze(input: BookInputs, m: CostMovement) {
  const c = freezeStockCosts(input, [m])[m.sourceLine]!;
  input.history.push(m);
  input.facts.set(m.id, c);
  return c;
}
const fresh = (id: string, quantity = '1') =>
  movement(id, quantity, {
    sourceType: 'documentStock',
    sourceId: 'delivery',
    role: 'receive',
  });
const price = (unitCost: string, currency = 'CAD') => ({ unitCost, currency });

test('actual receipt cost covers the next stock issue without an order estimate', () => {
  const b = bookInput([], new Map());
  const line = fresh('1', '5');
  const prices = new Map([['1', price('4.00')]]);
  const received = freezeReceiptCosts(b, [line], prices)['1']!;
  assert.deepEqual(
    received,
    {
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
    },
    'the receipt lost its actual cost or quantity',
  );
  b.history.push(line);
  b.facts.set(line.id, received);
  prices.set('1', price('9.00'));
  const next = freeze(b, issue('2', '-2'));
  assert.deepEqual(
    [next.disposition, next.components[0]?.minorDelta],
    ['complete', '-800'],
    'the issue ignored the frozen receipt value',
  );
  assert.equal(freeze(b, issue('3', '-3')).components[0]?.minorDelta, '-1200');
});

test('fresh receipt costs round once per currency with a stable line tie and known zero', () => {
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
  const result = freezeReceiptCosts(b, [...rows].reverse(), prices);
  assert.deepEqual(result, freezeReceiptCosts(b, rows, prices));
  assert.deepEqual(
    rows.map((row) => result[row.sourceLine]!.components[0]?.minorDelta),
    ['1', '0', '1', '3', '0'],
    'the receipt allocated the wrong residual cent',
  );
  assert.deepEqual(
    result['2']!.components[0]?.valueDelta,
    { n: '1', d: '200' },
    'rounding replaced the exact receipt value',
  );
  assert.equal(
    result['5']!.disposition,
    'complete',
    'a known zero lost coverage',
  );
});

test('actual receipt quantities and prices must match one fresh document exactly', () => {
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
  ] as const)
    assert.throws(
      () => freezeReceiptCosts(b, [{ ...line, ...change }], prices),
      invalid,
      'receipt accepted ' + problem,
    );
  for (const amount of ['-0.01', '', '1e3', '0.0000000000000000001'])
    assert.throws(
      () => freezeReceiptCosts(b, [line], new Map([['1', price(amount)]])),
      invalid,
      'receipt accepted an invalid unit cost',
    );
  assert.throws(
    () => freezeReceiptCosts(b, [line], new Map([['1', price('0', 'XYZ')]])),
    { code: 'INVENTORY_DOCUMENT_COST_CURRENCY' },
    'receipt accepted unknown currency',
  );
  const pair = new Map([...prices, ['2', price('1')] as const]);
  assert.throws(
    () => freezeReceiptCosts(b, [line], pair),
    invalid,
    'receipt accepted extra prices',
  );
  assert.throws(
    () => freezeReceiptCosts(b, [fresh('2')], prices),
    invalid,
    'receipt used another line price',
  );
  for (const [problem, change] of [
    ['duplicate source line', { sourceLine: '1' }],
    ['duplicate movement', { id: line.id }],
    ['mixed documents', { sourceId: 'other' }],
  ] as const)
    assert.throws(
      () => freezeReceiptCosts(b, [line, { ...fresh('2'), ...change }], pair),
      invalid,
      'receipt accepted ' + problem,
    );
});

test('valued stock cannot sort before a booked movement of the item', () => {
  const b = bookInput(
    [movement('1', '10'), movement('2', '10')],
    costs([
      ['1', '8'],
      ['2', '12'],
    ]),
  );
  freeze(b, issue('5', '-10'));
  assert.throws(
    () => freeze(b, issue('4', '-10')),
    { code: 'INVENTORY_DOCUMENT_COST_ORDER' },
    'backdated stock changed booked relief',
  );
  assert.throws(
    () => freezeReceiptCosts(b, [fresh('4')], new Map([['4', price('3')]])),
    { code: 'INVENTORY_DOCUMENT_COST_ORDER' },
    'a priced receipt moved before a frozen issue',
  );
});
test('missing cost preserves uncovered quantity and a known zero stays complete', () => {
  const b = bookInput(
    [movement('1', '8'), movement('2', '2')],
    costs([
      ['1', '8'],
      ['2', null],
    ]),
  );
  const partial = freeze(b, issue('3', '-5'));
  assert.deepEqual(
    [
      partial.disposition,
      partial.components[0]?.minorDelta,
      partial.unvaluedQuantityDelta,
    ],
    ['partial', '-3200', { n: '-1', d: '1' }],
    'uncovered stock was booked as zero',
  );
  const absent = freeze(
    bookInput([movement('1', '2')], costs([['1', null]])),
    issue('2', '-1'),
  );
  assert.deepEqual([absent.disposition, absent.components], ['unknown', []]);
  const free = freeze(
    bookInput([movement('1', '2')], costs([['1', '0']])),
    issue('2', '-1'),
  );
  assert.deepEqual(
    [free.disposition, free.components[0]?.minorDelta],
    ['complete', '0'],
  );
  const mixed = bookInput([fresh('1', '2')], new Map());
  const priced = { ...fresh('2', '8'), sourceId: 'priced' };
  const receipt = freezeReceiptCosts(
    mixed,
    [priced],
    new Map([['2', price('8')]]),
  );
  mixed.history.push(priced);
  mixed.facts.set(priced.id, receipt['2']!);
  assert.deepEqual(
    freeze(mixed, issue('3', '-5')),
    partial,
    'fresh receipt pricing hid uncovered quantity',
  );
});
test('full monetary return mirrors stored relief after the average changes', () => {
  const b = bookInput(
    [movement('1', '10')],
    costs([
      ['1', '8'],
      ['3', '16'],
    ]),
  );
  const original = freeze(b, issue('2', '-5'));
  b.history.push(movement('3', '10'));
  const returned = freeze(b, {
    ...issue('4', '5'),
    reversal: '2',
    role: 'return',
  });
  assert.deepEqual(
    [original.components[0]?.minorDelta, returned.components[0]?.minorDelta],
    ['-4000', '4000'],
    'return repriced the stored relief',
  );
});
test('RETURN-PART-1: each part takes the cents due so far less the cents already back', () => {
  // [cost of one unit, zero-cost units beside it, put back, cents]
  for (const [paid, free, parts, cents] of [
    ['10', '2', ['1', '1', '1'], '333 334 333'],
    ['0.01', '2', ['1', '1', '1'], '0 1 0'],
    ['10', '6', ['2', '3', '2'], '286 428 286'],
    ['0.05', '1', ['1', '1'], '3 2'],
  ] as const) {
    const b = bookInput(
      [movement('1', '1'), movement('2', free)],
      costs([
        ['1', paid],
        ['2', '0'],
      ]),
    );
    const out = String(1 + Number(free));
    freeze(b, issue('3', '-' + out));
    const back = parts.map((quantity, index) =>
      freeze(b, {
        ...issue(String(4 + index), quantity),
        reversal: '3',
        role: 'return',
      }),
    );
    assert.equal(
      back.map((c) => c.components[0]?.minorDelta).join(' '),
      cents,
      `${parts.join(' + ')} of ${out} for ${paid}`,
    );
    assert.equal(back[0]!.components[0]!.coveredQuantityDelta.n, parts[0]);
  }
});
test('the last unit exhausts the book cents actually left after earlier issues', () => {
  const b = bookInput(
    [movement('1', '1'), movement('2', '2')],
    costs([
      ['1', '0.01'],
      ['2', '0'],
    ]),
  );
  const deltas = ['3', '4', '5'].map((id) => {
    try {
      return freeze(b, issue(id, '-1')).components[0]?.minorDelta;
    } catch (error) {
      // The shared allocator rejects a fractional residual before writing a
      // cost. Distinguish that last-unit refusal from an unrelated failure.
      if (
        id === '5' &&
        error instanceof Error &&
        'code' in error &&
        error.code === 'INVENTORY_DOCUMENT_COST_POOL_INVALID'
      )
        assert.fail(
          'zero stock retained book value: final unit refused with ' +
            error.message,
        );
      throw error;
    }
  });
  assert.deepEqual(deltas, ['0', '-1', '0'], 'zero stock retained book value');
  const lines = [fresh('1'), fresh('2')];
  const same = bookInput([], new Map());
  const values = freezeReceiptCosts(
    same,
    lines,
    new Map([
      ['1', price('0.005')],
      ['2', price('0.005')],
    ]),
  );
  same.history.push(...lines);
  same.facts = new Map(Object.entries(values));
  assert.equal(
    freeze(same, issue('3', '-2')).components[0]?.minorDelta,
    '-1',
    'receipt cent did not follow the last unit',
  );
});
test('multi-line relief allocates a rounding cent by stable line ID per currency', () => {
  const b = bookInput(
    [movement('1', '2'), movement('2', '2')],
    costs([
      ['1', '0.015'],
      ['2', '0.025', 'USD'],
    ]),
  );
  const m = issue('3', '-2');
  const res = freezeStockCosts(b, [
    { ...m, sourceLine: 'b' },
    { ...m, id: '4', sourceLine: 'a' },
  ]);
  assert.deepEqual(
    res.a!.components.map((c) => c.minorDelta),
    ['-2', '-3'],
  );
  assert.deepEqual(
    res.b!.components.map((c) => c.minorDelta),
    ['-1', '-2'],
  );
});
test('a poisoned pool stays held and cannot accept a valued mirror', () => {
  const b = bookInput(
    [movement('1', '10'), movement('2', '10')],
    costs([
      ['1', '8'],
      ['2', '12'],
      ['5', '12'],
    ]),
  );
  freeze(b, issue('3', '-10'));
  b.history.push(movement('4', '-10', { reversal: '2' }), movement('5', '10'));
  assert.throws(
    () => freeze(b, { ...issue('6', '10'), role: 'return', reversal: '3' }),
    { code: 'INVENTORY_DOCUMENT_COST_POOL_INVALID' },
  );
  const held = freeze(b, issue('6', '-1'));
  assert.deepEqual(
    [held.disposition, held.coverageReason, held.components],
    ['unknown', 'invalid cost pool', []],
  );
});

test('book cost uses the ledger currency exponent and refuses an unregistered currency', () => {
  const b = bookInput([movement('1', '2')], costs([['1', '5.125', 'EUR']]));
  b.minorUnits = { EUR: 3 };
  assert.equal(freeze(b, issue('2', '-1')).components[0]?.minorDelta, '-5125');
  const missing = bookInput([movement('1', '2')], costs([['1', '5', 'XYZ']]));
  assert.throws(() => freeze(missing, issue('2', '-1')), {
    code: 'INVENTORY_DOCUMENT_COST_CURRENCY',
  });
});

// Captured before the allocation swap at df33533f1. Compare complete frozen
// payloads, including exact fractions, coverage reasons and currency ordering.
test('document relief preserves pre-swap frozen facts across open and exhausted pools', () => {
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
          prices.set(third, { ...prices.get(third)!, item: 'other' });
          const b = bookInput(
            [
              movement('1', '2'),
              movement('2', '2'),
              movement('3', '2', { item: 'other' }),
            ],
            prices,
          );
          const document = [
            { ...issue('4', '-1'), sourceLine: 'z' },
            { ...issue('5', quantity), sourceLine: 'b' },
            { ...issue('6', '-1'), sourceLine: 'a', item: 'other' },
          ];
          const frozen = freezeStockCosts(b, document);
          assert.deepEqual(
            freezeStockCosts(b, [...document].reverse()),
            frozen,
          );
          cases.push(frozen);
        }
      }
    }
  }
  assert.equal(cases.length, 144);
  assert.equal(
    createHash('sha256').update(JSON.stringify(cases)).digest('hex'),
    'ec9d5a3ddf36fe7abece817f0890e0f5154efa0324cbf2e42b7fda474deb48ef',
    'allocation changed a frozen fact',
  );
});
test('stock issues reserve the last cent for an exhausted item before sharing the remaining cents', () => {
  // The first two lines exhaust a one-cent pool at 0.5 cents each.
  // Two lines at 0.6 cents each draw from a different three-cent pool.
  const prices = costs([
    ['1', '0.005'],
    ['2', '0.006'],
  ]);
  const other = JSON.stringify(['2', '2']);
  prices.set(other, { ...prices.get(other)!, item: 'other' });
  const input = bookInput(
    [movement('1', '2'), movement('2', '5', { item: 'other' })],
    prices,
  );
  const result = freezeStockCosts(input, [
    issue('3', '-1'),
    issue('4', '-1'),
    { ...issue('5', '-1'), item: 'other' },
    { ...issue('6', '-1'), item: 'other' },
  ]);
  assert.deepEqual(
    ['3', '4', '5', '6'].map((id) => result[id]!.components[0]?.minorDelta),
    ['-1', '0', '-1', '0'],
    'open stock took the last cent of an exhausted item',
  );
});

test('OWNER-DISTRIBUTION-1: the value page reads the posted costs, so a returned slip is back at the cost it left at', () => {
  const b = bookInput([], new Map());
  const post = (m: CostMovement, unitCost?: string) => {
    if (!unitCost) {
      freeze(b, m);
      return;
    }
    const prices = new Map([[m.sourceLine, price(unitCost)]]);
    const cost = freezeReceiptCosts(b, [m], prices)[m.sourceLine]!;
    b.history.push(m);
    b.facts.set(m.id, cost);
  };
  const shown = () => {
    const { inventory_value, average_cost, on_hand, unvalued_quantity } =
      itemCostFigures(
        replayInventoryValue(
          b.history,
          b.receipts,
          b.charges,
          frozenCostBook(b.facts, b.minorUnits),
        ).items.get('item'),
      );
    return [on_hand, inventory_value, average_cost, unvalued_quantity];
  };
  post({ ...fresh('1'), quantity: '4' }, '2.5');
  post({ ...fresh('2'), quantity: '3' }, '3.25');
  assert.deepEqual(shown(), ['7', 'CAD 19.75', 'CAD 2.821429', '0']);
  post(issue('3', '-7'));
  assert.deepEqual(shown(), ['0', '0.00', null, '0']);
  post({ ...fresh('4'), quantity: '5' }, '3.1');
  post(issue('5', '-3'));
  assert.deepEqual(shown(), ['2', 'CAD 6.20', 'CAD 3.1', '0']);
  post({ ...issue('6', '7'), reversal: '3', role: 'return' });
  assert.deepEqual(
    shown(),
    ['9', 'CAD 25.95', 'CAD 2.883333', '0'],
    'the returned slip is not shown at the cost it left at',
  );
  const posted = [...b.facts.values()].reduce(
    (sum, cost) =>
      sum + cost.components.reduce((s, c) => s + BigInt(c.minorDelta), 0n),
    0n,
  );
  assert.equal(posted, 2595n, 'the page and the posted cents disagree');
});

test('OWNER-DISTRIBUTION-1: a receipt dated before booked stock is refused in words, not as a missing permission', () => {
  const b = bookInput([movement('1', '10')], costs([['1', '8']]));
  freeze(b, issue('5', '-10'));
  let refusal: unknown;
  try {
    freezeReceiptCosts(
      { ...b, history: [...b.history, movement('9', '1')] },
      [fresh('4')],
      new Map([['4', price('3')]]),
    );
  } catch (error) {
    refusal = error;
  }
  assert.equal(
    plainRefusalSentence(refusal),
    'Stock of this item has already moved at a later date and time, and its cost is fixed. Enter a date and time after that, then try again.',
    'the refusal has no plain sentence',
  );
});

/** Ten received at CAD 8 on a built-in receipt, its cost stored when it was
 * posted, with CAD 10 of charges on its live supplier bill. */
function chargedReceipt() {
  const receipt = movement('1', '10');
  const rational = (n: string) => ({ n, d: '1' });
  return {
    history: [receipt],
    receipts: costs([['1', '8']]),
    charges: new Map([['1', { n: 10n, d: 1n }]]),
    book: {
      facts: {
        '1': {
          disposition: 'complete' as const,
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
      withheld: [] as string[],
      minorUnits: { CAD: 2 },
    },
  };
}

test('OWNER-DISTRIBUTION-1: a receipt with a posted cost keeps the ledger value, and the page says its bill charges are not in it', () => {
  const { history, receipts, charges, book } = chargedReceipt();
  const stated = (frozen?: ReturnType<typeof readableCostBook>) => [
    itemCostFigures(
      replayInventoryValue(history, receipts, charges, frozen).items.get(
        'item',
      ),
    ).inventory_value,
    landedCoverageSentence('item', history, charges, frozen),
  ];
  assert.deepEqual(stated(), [
    'CAD 90.00',
    'Allocated by actual receipt value',
  ]);
  assert.deepEqual(
    stated(readableCostBook(book, history)),
    [
      'CAD 80.00',
      'Freight and other bill charges are not included: the receipts have a posted cost',
    ],
    'the sentence claims charges the value does not hold',
  );
  // One receipt before stock accounting was on, one after it.
  history.push(movement('2', '10'));
  receipts.set(JSON.stringify(['2', '2']), {
    ...receipts.get(JSON.stringify(['1', '1']))!,
  });
  charges.set('2', { n: 5n, d: 1n });
  assert.deepEqual(stated(readableCostBook(book, history)), [
    'CAD 165.00',
    'Freight and other bill charges are included only for receipts without a posted cost',
  ]);
});

test('OWNER-DISTRIBUTION-1: an item with one withheld cost is stated from none of its stored costs, and other items keep theirs', () => {
  const { history, receipts, charges, book } = chargedReceipt();
  const readable = { ...fresh('2', '4') };
  const hidden = { ...fresh('3', '4') };
  const other = { ...fresh('4', '4'), item: 'other' };
  history.push(readable, hidden, other);
  const lot = {
    ...book.facts['1'],
    components: [
      {
        ...book.facts['1'].components[0]!,
        coveredQuantityDelta: { n: '4', d: '1' },
        minorDelta: '1000',
      },
    ],
  };
  const facts = { ...book.facts, '2': lot, '4': lot };
  const frozen = readableCostBook({ ...book, facts, withheld: ['3'] }, history);
  const items = replayInventoryValue(history, receipts, charges, frozen).items;
  const shown = (item: string) => {
    const f = itemCostFigures(items.get(item));
    return [f.inventory_value, f.unvalued_quantity];
  };
  // The built-in receipt is again stated from its own lines, charges included.
  assert.deepEqual(
    shown('item'),
    ['CAD 90.00', '8'],
    'a stored cost was shown beside a withheld one',
  );
  assert.equal(
    landedCoverageSentence('item', history, charges, frozen),
    'Allocated by actual receipt value',
  );
  assert.deepEqual(shown('other'), ['CAD 10.00', '0']);
});

/** A company with stored costs: every value is in cents (`frozenCostBook`). */
const centsBook = () => frozenCostBook(new Map(), { CAD: 2 });
const itemValue = (
  rows: CostMovement[],
  actual: Map<string, ReceiptCost>,
  book = centsBook(),
) => {
  const { items, effects } = replayInventoryValue(
    rows,
    actual,
    new Map(),
    book,
  );
  const figures = itemCostFigures(items.get('item'));
  return {
    stated: [figures.on_hand, figures.inventory_value],
    left: rows
      .filter((row) => row.reversal)
      .map((row) => display(effects.get(row.id)!.pools.get('CAD')!.value, 2)),
  };
};

test('SUPPLIER-RETURN-1: parts sent back add up to the cent, whatever else is on hand', () => {
  const back = (id: string, role = 'supplier_return', quantity = '-1') =>
    movement(id, quantity, { role, reversal: '1' });
  const three = [movement('1', '3'), back('3'), back('4'), back('5')];
  const alone = itemValue(three, costs([['1', '3.3333']]));
  assert.deepEqual(
    alone.stated,
    ['0', '0.00'],
    'a cent was left on goods that all went back',
  );
  assert.deepEqual(alone.left, ['-3.33', '-3.34', '-3.33']);
  assert.deepEqual(
    itemValue(
      [movement('1', '3'), movement('2', '5'), ...three.slice(1)],
      costs([
        ['1', '3.3333'],
        ['2', '4'],
      ]),
    ).stated,
    ['5', 'CAD 20.00'],
    'a cent was left on goods that all went back',
  );
  // A correction is part of what is already back, in any order.
  assert.deepEqual(
    itemValue(
      [
        movement('1', '3'),
        back('3', 'receipt'),
        back('4'),
        back('5', 'receipt'),
      ],
      costs([['1', '3.3333']]),
    ).stated,
    ['0', '0.00'],
  );
  // The whole receipt at once is its exact opposite.
  assert.deepEqual(
    itemValue(
      [movement('1', '3'), back('3', 'supplier_return', '-3')],
      costs([['1', '3.3333']]),
    ).left,
    ['-10.00'],
  );
});

test('what is left of a later cost follows takes, returns, goods sent back and a merge', () => {
  const at = (id: string, quantity: string, more: Partial<CostMovement> = {}) =>
    movement(id, quantity, {
      sourceType: 'documentStock',
      sourceId: `document-${id}`,
      role: 'issue',
      ...more,
    });
  const cents = new Map<string, bigint>();
  const later = (moves: CostMovement[]) => {
    const effects = new Map(
      [...cents].map(([id, value]) => [
        id,
        {
          quantity: fraction(0n),
          unvalued: fraction(0n),
          pools: new Map([
            ['CAD', { quantity: fraction(0n), value: fraction(value, 100n) }],
          ]),
        },
      ]),
    );
    const held = laterCostHeld(moves, effects);
    return (item: string) => laterCostWords(held.get(item));
  };
  const added = at('2', '0', { sourceType: 'stockCost', role: 'cost' });
  cents.set('2', 1200n);
  const moves = [at('1', '10', { role: 'receive' }), added, at('3', '-2')];
  // 12.00 on ten, two gone: 9.60.
  assert.equal(later(moves)('item'), 'CAD 9.60');
  // Three go back to the supplier: all of it is on the five that stay.
  const sent = [...moves, at('4', '-3', { role: 'x', reversal: '1' })];
  assert.equal(later(sent)('item'), 'CAD 9.60');
  // One of the two comes back with its 1.20.
  const back = [...sent, at('5', '1', { role: 'return', reversal: '3' })];
  assert.equal(later(back)('item'), 'CAD 10.80');
  // A merge takes all of it along, whichever line of the document reads first.
  const merged = [
    ...back,
    at('6', '6', { sourceId: 'merge', item: 'kept', role: 'mergeIn' }),
    at('7', '-6', { sourceId: 'merge', role: 'mergeOut' }),
  ];
  assert.equal(later(merged)('item'), null);
  assert.equal(later(merged)('kept'), 'CAD 10.80');
  // An undone cost is nothing.
  cents.set('8', -1200n);
  assert.equal(
    later([
      at('1', '10', { role: 'receive' }),
      added,
      at('8', '0', { sourceType: 'stockCost', role: 'cost' }),
    ])('item'),
    null,
  );
});
