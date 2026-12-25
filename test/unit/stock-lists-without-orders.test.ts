/**
 * HOLDS-HOME-1: Stock by item and the Buying worklist where the application
 * has no built-in orders. What they would count is left out, never shown as 0;
 * the orders an owner builds then count beside nothing else.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  applyCustomizationPatches,
  draftLinkedDocument,
  parseCustomizationPatch,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  composedListSpecs,
  ITEM_BUYING_LIST,
  ITEM_STOCK_LIST,
} from '../../packages/domain/src/app/list-declarations.js';
import { withoutBuiltInOrders } from '../helpers/without-built-in-orders.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const { authored } = withoutBuiltInOrders(shipped);

const listOf = (app: Row, local: string) =>
  (app.surfaces as Row[]).find((s) => s.surfaceId === `${NS}:surface.${local}`)!
    .list as {
    columns: { label: string }[];
    figures: {
      sums: { figureId: string }[];
      totals: { figureId: string; plus: Row[]; minus: Row[] }[];
      latest?: unknown[];
    };
  };
const labels = (app: Row, local: string) =>
  listOf(app, local).columns.map((c) => c.label);
const total = (app: Row, local: string, name: string) => {
  const found = listOf(app, local).figures.totals.find((t) =>
    t.figureId.endsWith(`.${local}_${name}`),
  );
  const names = (operands: Row[]) =>
    operands.map((o) => String(o.figure).split(`.${local}_`)[1]);
  return found && { plus: names(found.plus), minus: names(found.minus) };
};
/** Orders that count, drafted as the Builder's form drafts them. */
const withDocument = (
  app: Row,
  label: string,
  stock: 'supply' | 'demandAndTake',
) => {
  const parsed = parseCustomizationPatch(
    draftLinkedDocument(app, `${NS}:entity.location`, label, 'exactDecimal', {
      linesLabel: 'Entries',
      valueLabel: 'Count',
      headerReference: { label: 'Contact', target: `${NS}:entity.party` },
      reference: { label: 'Product', target: `${NS}:entity.item` },
      stock,
    }),
  );
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  const applied = applyCustomizationPatches(
    app,
    [preparePatchForRecording(parsed.patch)],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored as Row;
};

test('HOLDS-HOME-1: with the built-in orders both lists are declared as before', () => {
  const all = new Set((shipped.queries as Row[]).map((q) => String(q.queryId)));
  for (const local of [ITEM_STOCK_LIST, ITEM_BUYING_LIST])
    assert.deepEqual(
      composedListSpecs(NS, all)[local],
      composedListSpecs(NS)[local],
    );
});

test('HOLDS-HOME-1: a figure whose orders are not there is left out with its column', () => {
  assert.deepEqual(labels(authored, ITEM_STOCK_LIST), [
    'SKU',
    'Item',
    'Unit',
    'On hand',
    'Usable',
    'Reserved',
    'Available',
    'Projected',
    'Reorder point',
    'Status',
  ]);
  assert.deepEqual(labels(authored, ITEM_BUYING_LIST), [
    'SKU',
    'Item',
    'Unit',
    'Usable',
    'Available',
    'Projected',
    'Reorder point',
    'Reorder up to',
    'Suggested (reorder up to less projected)',
  ]);
  for (const local of [ITEM_STOCK_LIST, ITEM_BUYING_LIST]) {
    assert.deepEqual(total(authored, local, 'projected'), {
      plus: ['usable'],
      minus: [],
    });
    assert.equal(listOf(authored, local).figures.latest, undefined);
  }
});

test('HOLDS-HOME-1: the orders an owner builds count alone, whichever comes first', () => {
  const bought = withDocument(authored, 'Purchases', 'supply');
  const sold = withDocument(authored, 'Sales', 'demandAndTake');
  const both = [
    withDocument(bought, 'Sales', 'demandAndTake'),
    withDocument(sold, 'Purchases', 'supply'),
  ];
  for (const local of [ITEM_STOCK_LIST, ITEM_BUYING_LIST]) {
    assert.deepEqual(total(bought, local, 'projected'), {
      plus: ['usable', 'on_order'],
      minus: [],
    });
    assert.ok(!labels(bought, local).includes('Committed'));
    assert.deepEqual(total(sold, local, 'projected'), {
      plus: ['usable'],
      minus: ['committed'],
    });
    assert.ok(!labels(sold, local).includes('On order'));
    for (const app of both) {
      assert.deepEqual(total(app, local, 'projected'), {
        plus: ['usable', 'on_order'],
        minus: ['committed'],
      });
      assert.equal(total(app, local, 'on_order')!.plus.length, 1);
      assert.equal(total(app, local, 'committed')!.plus.length, 1);
      const shown = labels(app, local);
      assert.deepEqual(
        shown.slice(shown.indexOf('Available'), shown.indexOf('Projected') + 1),
        ['Available', 'On order', 'Committed', 'Projected'],
      );
    }
  }
});
