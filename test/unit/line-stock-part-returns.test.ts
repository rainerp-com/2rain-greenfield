import assert from 'node:assert/strict';
import test from 'node:test';

import {
  lineStockFigures,
  lineStockPosition,
} from '../../packages/canonical-model/src/line-stock.js';
import {
  compileInSandbox,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  acknowledgement,
  applyChain,
  base,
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
    });
    assert.equal(
      (posting.roles as Row).returnTo,
      `${NS}:relation.${RETURN}_put_in`,
    );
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
