import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billsAsOrdered,
  chosenSlipQuantity,
  closedAfterEdit,
  closedByReturn,
  lineStockFigures,
  lineStockPosition,
  stillOutOf,
} from '../../packages/canonical-model/src/line-stock.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { linePositionWords } from '../../apps/web/src/line-position.js';
import {
  compileInSandbox,
  customizationTargets,
  draftLineStock,
  draftLinkedDocument,
  draftRecordAdditions,
  lineStockSentence,
  lineStockTargets,
  matchesLinkedDocument,
  preparePatchForRecording,
  recordAdditionOffers,
  renderReleaseDiff,
  savedRecordAdditions,
  type LinkedDocumentChoice,
} from '../../packages/customization/src/index.js';
import {
  acknowledgement,
  applyChainWithArrivals as applyChain,
  baseWithArrivals as base,
  hostChange,
  lineStockMember,
  NS,
  parse,
  serializeRelease,
  tip,
  type Authored,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const PARTS = { noun: 'parts' };
const RETURN = 'custom_repair_order_lines_stock_return';
const rows = (a: Authored, key: string) => (a[key] ?? []) as Row[];
const operation = (a: Authored, local: string) =>
  rows(a, 'operations').find(
    (o) => o.operationId === `${NS}:operation.custom_${local}`,
  )!;
const authored = (chain: readonly unknown[]): Authored => {
  const result = applyChain(chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? '' : result),
  );
  return (result as { authored: Authored }).authored;
};
const postingOf = (a: Authored) =>
  operation(a, 'repair_order_lines_stock_return_put_back')
    .documentPosting as Row;

test('RETURN-PART-2: a new design and one its owner upgrades put back parts alike', () => {
  const fresh = authored([
    hostChange(),
    lineStockMember(PARTS, { partReturns: true }),
  ]);
  const before = authored([hostChange(), lineStockMember(PARTS)]);
  const upgraded = authored([
    hostChange(),
    lineStockMember(PARTS),
    lineStockMember(PARTS, { partReturns: true }),
  ]);
  assert.equal(postingOf(before).bindingVersion, 'documentStock/v3');
  assert.equal(postingOf(before).lines, undefined);
  for (const design of [fresh, upgraded]) {
    const posting = postingOf(design);
    assert.equal(posting.bindingVersion, 'documentStock/v7');
    assert.deepEqual(posting.lines, {
      entity: `${NS}:entity.${RETURN}_lines`,
      relation: `${NS}:relation.${RETURN}_lines_parent`,
      originalLine: `${NS}:relation.${RETURN}_lines_slip_line`,
      quantity: `${NS}:field.${RETURN}_lines_quantity`,
      place: `${NS}:relation.${RETURN}_lines_put_in`,
    });
  }
  assert.deepEqual(
    JSON.parse(JSON.stringify(upgraded)),
    JSON.parse(JSON.stringify(fresh)),
    'an upgraded design differs from a new one',
  );
});

test('RETURN-PART-2: a published design changes only by its owner’s own change', () => {
  const chain = [hostChange(), lineStockMember(PARTS)];
  const published = authored(chain);
  // Any other change leaves its returns whole.
  const later = authored([
    ...chain,
    {
      kind: 'addField',
      entity: `${NS}:entity.custom_repair_order`,
      field: { label: 'Remark', type: 'text' },
    },
  ]);
  assert.deepEqual(postingOf(later), postingOf(published));
  assert.equal(postingOf(later).bindingVersion, 'documentStock/v3');
  // Asking for anything else with it, or twice, is refused.
  for (const [what, extra] of [
    ['a hold', { hold: { on: [`${NS}:operation.x`] } }],
    ['another costing', { costing: 'withCost' }],
    ['a cost link', { costObjectLink: 'record' }],
  ] as const)
    assert.equal(
      applyChain([
        ...chain,
        lineStockMember(PARTS, { partReturns: true, ...extra }),
      ]).status,
      'refused',
      `${what} came along with the upgrade`,
    );
  const twice = applyChain([
    ...chain,
    lineStockMember(PARTS, { partReturns: true }),
    lineStockMember(PARTS, { partReturns: true }),
  ]);
  assert.match(JSON.stringify(twice), /can already be put back/u);
});

test('RETURN-PART-2: both compile, through the ordinary customization compiler', async () => {
  for (const chain of [
    [hostChange(), lineStockMember(PARTS, { partReturns: true })],
    [
      hostChange(),
      lineStockMember(PARTS),
      lineStockMember(PARTS, { partReturns: true }),
    ],
  ]) {
    const result = await compileInSandbox({
      acknowledgement: acknowledgement(),
      base: base(),
      chain: chain.map(parse).map((patch) => preparePatchForRecording(patch)),
      tip: serializeRelease(tip()),
    });
    assert.equal(
      result.status,
      'compiled',
      JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 1500),
    );
  }
});

const line = (quantity: string) => ({
  lineId: 'l1',
  lineNumber: 1,
  itemId: 'i1',
  item: 'Kit',
  baseUnit: 'EA',
  lineUnit: null,
  limit: null,
  stocked: true,
  direct: false,
  quantity,
});
const slip = (returnedQuantity: string, notAgain?: string) => ({
  slipId: 's1',
  slipName: 'A/1',
  slipState: 'taken' as const,
  returned: false,
  returnedQuantity,
  ...(notAgain !== undefined && { notAgain }),
  hostLineId: 'l1',
  itemId: 'i1',
  quantity: '7',
});

test('RETURN-PART-2: what is not sent again is no longer owed; the ordered quantity stays', () => {
  const owed = (quantity: string, back: string, notAgain?: string) => {
    const [figure] = lineStockFigures([line(quantity)], [slip(back, notAgain)]);
    return [
      figure!.ordered,
      figure!.taken,
      figure!.putBack,
      figure!.notAgain,
      figure!.owed,
      figure!.next,
    ];
  };
  assert.deepEqual(owed('7', '3'), ['7', '7', '3', undefined, '3', '3']);
  assert.deepEqual(owed('7', '3', '2'), ['7', '7', '3', '2', '1', '1']);
  assert.deepEqual(owed('7', '3', '3'), ['7', '7', '3', '3', '0', '0']);
  assert.deepEqual(owed('10', '3', '2'), ['10', '7', '3', '2', '4', '4']);
  // The order lowered by a person afterwards asks for nothing back.
  assert.deepEqual(owed('5', '3', '3'), ['5', '7', '3', '3', '0', '0']);
  // Goods out beyond the order are still to put back.
  assert.equal(owed('3', '2', '2')[4], '-2');
  assert.equal(
    lineStockPosition([line('7')], [slip('3', '3')]).settled,
    true,
    'an order whose rest is not sent again is settled',
  );
});

const ORDER = `${NS}:entity.custom_order`;
const orderChoice = (over: Partial<LinkedDocumentChoice> = {}) => ({
  linesLabel: 'Goods',
  valueLabel: 'Quantity',
  headerReference: { target: `${NS}:entity.party`, label: 'Customer' },
  reference: { target: `${NS}:entity.item`, label: 'Product' },
  stock: 'demandAndTakeWithCost' as const,
  ...over,
});
const order = (over: Partial<LinkedDocumentChoice> = {}, on = base()) =>
  draftLinkedDocument(
    on,
    `${NS}:entity.location`,
    'Order',
    'exactDecimal',
    orderChoice(over),
  );
const recorded = (change: unknown) => preparePatchForRecording(parse(change));
const said = (from: Authored, to: Authored) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: from as never,
    to: to as never,
    storage: [],
  }).lines.join('\n');

test('RETURN-PART-2: "New record with lines" offers it, and the reviewer’s rebuild keeps the choice', () => {
  const whole = recorded(order());
  const parts = recorded(order({ partReturns: true }));
  assert.ok(matchesLinkedDocument(base(), whole));
  assert.ok(
    matchesLinkedDocument(base(), parts),
    'a design with part returns can be drafted and never approved',
  );
  assert.notDeepEqual(parts, whole);
  const posting = rows(authored([parts]), 'operations').find(
    (o) => (o.documentPosting as Row | undefined)?.effect === 'return',
  )!.documentPosting as Row;
  assert.equal(posting.bindingVersion, 'documentStock/v7');
  assert.equal(posting.costing, 'movingAverage');
  // Only a record whose lines take stock has slips to put back.
  assert.equal(order({ stock: 'demand', partReturns: true }), null);
  assert.match(
    said(base(), authored([parts])),
    /Put back asks how many of each line come back, never more than is still out/u,
  );
});

test('RETURN-PART-2: "Add to" offers it on a type in use, rebuilds it, and says what it means', () => {
  const live = authored([recorded(order({ stockLimitLabel: 'Most' }))]);
  const offers = recordAdditionOffers(live, ORDER)!;
  assert.deepEqual(offers.partReturns, { state: 'offered' });
  for (const boxes of [
    { partReturns: true },
    { partReturns: true, recordCost: true },
  ] as const) {
    const change = recorded(draftRecordAdditions(live, ORDER, boxes));
    assert.deepEqual(
      savedRecordAdditions(live, change)?.boxes,
      boxes,
      'the upgrade can be drafted and never approved',
    );
    const next = applyChain([change], live);
    assert.ok(next.status === 'applied', JSON.stringify(next));
    assert.deepEqual(recordAdditionOffers(next.authored, ORDER)!.partReturns, {
      state: 'present',
    });
    const text = said(live, next.authored as Authored);
    assert.match(
      text,
      /From now on part of a slip of a "Order" can come back/u,
    );
    assert.match(text, /it stops when this goes live/u);
  }
  // Not on a type whose lines take no stock.
  const idle = authored([hostChange()]);
  assert.equal(
    recordAdditionOffers(idle, `${NS}:entity.custom_repair_order`)!.partReturns,
    undefined,
  );
});

test('RETURN-PART-2: the form and the assistant draft the same choice, one addition at a time', () => {
  // The company's own purchases take stock too; this is about the repairs.
  const repairs = (of: Authored) =>
    lineStockTargets(of).filter(
      ({ recordType }) => recordType === `${NS}:entity.custom_repair_order`,
    );
  const [fresh] = repairs(authored([hostChange()]));
  const choice = {
    kind: 'declareLineStock',
    lineTable: fresh!.lines,
    item: fresh!.items[0]!.id,
    quantity: fresh!.quantities.find((q) => q.label === 'Qty')!.id,
    location: { on: fresh!.locations[0]!.on, link: fresh!.locations[0]!.id },
  };
  assert.equal(draftLineStock([fresh!], choice).partReturns, undefined);
  assert.equal(
    draftLineStock([fresh!], { ...choice, partReturns: true }).partReturns,
    true,
  );
  const live = authored([hostChange(), lineStockMember(PARTS)]);
  const targets = repairs(live);
  assert.deepEqual(
    targets.map((t) => t.adds),
    ['partReturns'],
  );
  const again = { ...choice, costing: 'quantityOnly', partReturns: true };
  assert.equal(
    applyChain([draftLineStock(targets, again)], live).status,
    'applied',
  );
  assert.match(
    lineStockSentence(targets[0]!),
    /already take stock, and a slip comes back whole/u,
  );
  for (const other of [
    choice,
    { ...again, noun: 'kits' },
    { ...again, costing: 'withCost' },
    { ...again, takeIn: ['x'] },
  ])
    assert.throws(
      () => draftLineStock(targets, other),
      /only lets part of a slip come back/u,
    );
});

test('RETURN-PART-2: no more comes back than is still out, after what is back already', () => {
  const taken = { quantity: '7', returned: false, returnedQuantity: '3' };
  const typed = (quantity: string) =>
    chosenSlipQuantity(quantity, {
      owed: stillOutOf(taken),
      limit: null,
      scale: 2,
      back: true,
    });
  assert.deepEqual(typed('4'), { quantity: '4' });
  assert.deepEqual(
    typed('5'),
    { problem: 'only 4 is still out, not 5.' },
    'more can come back than is still out',
  );
  assert.equal(stillOutOf({ ...taken, returned: true }), '0');
  assert.deepEqual(typed('0.001'), { problem: 'enter at most 2 decimals.' });
});

test('RETURN-PART-2: "No" closes only what was owed, in every order of steps', () => {
  // The model beside it keeps no closed quantity: it follows what the order
  // still asks for, as a person would on paper. `owed` below zero: too many out.
  const steps = [
    ['order', 1n],
    ['order', 2n],
    ['order', -1n],
    ['order', -2n],
    ['no', 1n],
    ['no', 2n],
    ['yes', 1n],
    ['take', 0n],
  ] as const;
  let visited = 0;
  const walk = (
    s: { ordered: bigint; out: bigint; closed: bigint; owed: bigint },
    path: readonly string[],
  ) => {
    assert.equal(
      s.ordered - s.out - s.closed,
      s.owed,
      `after ${path.join(', ')}`,
    );
    assert.ok(s.closed >= 0n);
    visited += 1;
    if (path.length === 6) return;
    for (const [kind, by] of steps) {
      const next = { ...s };
      if (kind === 'order') {
        if (s.ordered + by < 0n) continue;
        next.ordered += by;
        next.closed = closedAfterEdit(s.closed, next.ordered, s.out);
        // A raise counts in full. A lowering first takes what is still owed,
        // then what was closed, and only then asks for goods back.
        next.owed =
          by > 0n || s.owed + by >= 0n
            ? s.owed + by
            : s.owed > 0n || s.closed > 0n
              ? s.owed + by + s.closed >= 0n
                ? 0n
                : s.owed + by + s.closed
              : s.owed + by;
      } else if (kind === 'take') {
        if (s.owed <= 0n) continue;
        next.out += s.owed;
        next.owed = 0n;
      } else {
        if (s.out < by) continue;
        next.out -= by;
        const open = next.ordered - next.out - s.closed;
        if (kind === 'no') next.closed += closedByReturn(by, open);
        // Sent again: all that came back. Not: nothing more than before, and
        // goods that were too many are simply no longer out.
        next.owed =
          kind === 'yes'
            ? s.owed + by
            : s.owed + by < 0n
              ? s.owed + by
              : s.owed > 0n
                ? s.owed
                : 0n;
      }
      walk(next, [...path, `${kind} ${by.toString()}`]);
    }
  };
  walk({ ordered: 7n, out: 7n, closed: 0n, owed: 0n }, ['7 taken of 7']);
  assert.ok(visited > 25_000, String(visited));
});

test('RETURN-PART-2: the order page says that a button bills what is ordered, only where that is so', () => {
  const words = (figure: object, more: object = {}) =>
    linePositionWords({
      takeOperationId: 'take',
      noun: 'parts',
      status: 'ready',
      waiting: null,
      strays: false,
      lines: [
        {
          lineId: 'l1',
          lineNumber: 1,
          item: 'Kit',
          unit: 'EA',
          ordered: '7',
          taken: '7',
          putBack: '2',
          owed: '0',
          next: '0',
          limit: null,
          ...figure,
        },
      ],
      ...more,
    })!.notes;
  const button = { billsAsOrdered: 'Bill lines' };
  const sentence = billsAsOrdered('Bill lines');
  assert.ok(words({ notAgain: '2' }, button).includes(sentence));
  assert.ok(!words({ notAgain: '2' }).includes(sentence), 'no such button');
  assert.ok(!words({}, button).includes(sentence), 'the goods are owed again');
  assert.ok(
    !words({ notAgain: '2', onBill: true }, button).includes(sentence),
    'the line is billed already; the page says so',
  );
});

test('RETURN-PART-2: Customize says why a used change is not rolled back, instead of the button', async () => {
  const page = async (rollback: object) => {
    const service = {
      status: () =>
        Promise.resolve({
          activeChain: [],
          activeFence: 1,
          upgrades: [],
          upgradeRefusal: null,
          activeReleaseId: 'r',
          patches: [],
          ...rollback,
        }),
      targets: () => Promise.resolve(customizationTargets(base() as never)),
    } as unknown as CustomizeScreenService;
    return JSON.stringify(
      await renderCustomizeScreen(service, 'http://local/?customize', null),
    );
  };
  const button = /Roll back the latest change/u;
  const offered = await page({ rollbackAvailable: true });
  assert.match(offered, button);
  assert.doesNotMatch(offered, /data-rollback-refused/u);
  const refused = await page({
    rollbackAvailable: false,
    rollbackRefused: 'This change can no longer be rolled back. <1 return>',
  });
  assert.match(refused, /can no longer be rolled back\. &lt;1 return&gt;/u);
  assert.doesNotMatch(refused, button);
});
