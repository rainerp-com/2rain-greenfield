/**
 * LIST-LOOK-1: the word for one of a made-up type, and the short names a
 * starter gives its views.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { newRecordLabel } from '../../apps/web/src/component-registry.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  starterNames,
} from '../../packages/customization/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { company, shippedDesign } from '../helpers/starter-rounds.js';

type Row = Record<string, unknown>;
const made = (more: Row) => {
  const parsed = parseCustomizationPatch({
    kind: 'addRecordType',
    label: 'Kiln loads',
    fields: [{ label: 'Name', type: 'text', required: true }],
    ...more,
  });
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  const applied = applyCustomizationPatches(
    shippedDesign(),
    [parsed.patch],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored as Row;
};
const says = (design: Row, local: string) => {
  // Compiled, a page that says nothing of it is active.
  const surfaces = (design.surfaces as Row[]).map((one) => ({
    lifecycle: 'active',
    ...one,
  })) as unknown as Parameters<typeof newRecordLabel>[1];
  const form = surfaces.find(
    ({ surfaceId }) => surfaceId === `northstar.app:surface.${local}_form`,
  )!;
  return newRecordLabel(form, surfaces);
};

test('a button that makes one uses the word for one, and guesses none', () => {
  assert.equal(says(made({}), 'custom_kiln_loads'), 'New: Kiln loads');
  const named = made({ one: 'Kiln load' });
  assert.equal(says(named, 'custom_kiln_loads'), 'New kiln load');
  // The type, its list and every ID stay as its name says; its form alone differs.
  const { surfaces, ...rest } = named;
  const { surfaces: before, ...plain } = made({});
  assert.deepEqual(rest, plain);
  assert.deepEqual(
    (surfaces as Row[])
      .filter(
        (one, i) =>
          JSON.stringify(one) !== JSON.stringify((before as Row[])[i]),
      )
      .map(({ label }) => label),
    ['Kiln load form'],
  );
  // What we ship has a word for one in its forms.
  assert.equal(says(shippedDesign(), 'item'), 'New item');
});

const ORDERS = 'northstar.app:surface.custom_sales_orders_list';
const listOf = (design: Row) =>
  (design.surfaces as Row[]).find((one) => one.surfaceId === ORDERS)!.list as {
    views: Row[];
    columns: { columnId: string }[];
  };
const cards = (design: Row) =>
  (design.surfaces as Row[]).flatMap(
    (one) => (one.launcher as { metrics?: Row[] } | undefined)?.metrics ?? [],
  );
const shop = () => {
  const one = company(DISTRIBUTION_STARTER);
  const take = (...ids: readonly string[]) => {
    const set = one.draft(
      ids.map((id) => ({
        step: id,
        ...starterNames(
          DISTRIBUTION_STARTER.steps.find((step) => step.id === id)!,
        ),
      })),
    );
    assert.ok('change' in set, JSON.stringify(set));
    one.put(set.change);
  };
  take('purchase-orders');
  take('goods-receipts');
  take('sales-orders');
  take('supplier-bills');
  return { ...one, take };
};
const view = (design: Row, label: string, stage: string) => ({
  kind: 'saveListView',
  surface: ORDERS,
  label,
  columns: listOf(design).columns.map(({ columnId }) => columnId),
  sort: [],
  filters: [
    {
      field: 'northstar.app:derived_state_field.machine.custom_sales_orders',
      value: `northstar.app:state.custom_sales_orders_${stage}`,
    },
  ],
});
const after = (first?: readonly [string, string]) => {
  const one = shop();
  if (first) one.put(view(one.design(), ...first));
  one.take('today');
  assert.equal(one.state('today'), 'live');
  const { views } = listOf(one.design());
  const card = cards(one.design()).find(
    ({ label }) => label === 'Open: Sales orders',
  )!;
  return {
    views: views.map(({ label }) => label).filter((label) => label !== 'All'),
    counts: views.find(({ viewId }) => viewId === card.view)?.label,
  };
};

test('a view is called shortly above its list; its number on Today says whose it is', () => {
  assert.deepEqual(after(), { views: ['Open'], counts: 'Open' });
  // The view of before stays as it is, and so does one that shows the same.
  assert.deepEqual(after(['Open: Sales orders', 'open']), {
    views: ['Open: Sales orders'],
    counts: 'Open: Sales orders',
  });
  assert.deepEqual(after(['Open', 'open']), {
    views: ['Open'],
    counts: 'Open',
  });
  // A company's own view of that name shows something else: never counted as ours.
  assert.deepEqual(after(['Open', 'draft']), {
    views: ['Open', 'Open: Sales orders'],
    counts: 'Open: Sales orders',
  });
});
