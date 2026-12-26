/**
 * HOLDS-HOME-1: what still leans on the built-in sales and purchase orders.
 * The two modules, and all that names them, are taken out of the shipped
 * application; the holds stay. Then the steps of the three-in-one company are
 * tried on what is left. EVERY list below MAY ONLY BECOME SHORTER: a packet
 * that cuts a wire takes its line off, and nothing may be added. The modules
 * can be removed when all are empty.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customPermissionBindings,
} from '../../packages/customization/src/index.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { tryStepsOn } from '../helpers/three-in-one-setup.js';
import { withoutBuiltInOrders } from '../helpers/without-built-in-orders.js';

const NS = 'northstar.app:';

/** Pages and reads of other modules that go with the orders. */
const GOES_WITH_THEM: readonly string[] = [];

/** Parts of the holds themselves that name orders, mended by the experiment. */
const HOLDS_NAME_ORDERS = [
  // The list adds what was shipped of each hold.
  'query.reservation_list',
  // The holds' own pages stand under Sales orders.
  'surface.reservation_balance_detail',
  'surface.reservation_balance_list',
  'surface.reservation_detail',
  'surface.reservation_form',
  'surface.reservation_list',
];

/** What an owner asks for that no step above uses. Each of them once failed
 * without the orders and works now, so none may come to lean on them again. */
const CHANGES_THAT_WORK: Readonly<Record<string, unknown>> = {
  // PRICES-HOME-1: the finder and its pickers are the catalog's.
  'Lines priced from the price lists': {
    kind: 'addRecordType',
    label: 'Priced sheets',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
    pricedLines: { label: 'Entries', quantityLabel: 'Count' },
  },
};

const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
const without = withoutBuiltInOrders(shipped);

/** Exactly the written list: a line that is no longer true comes off. */
function exactly(found: readonly string[], written: readonly string[]) {
  const wrote = new Set(written);
  assert.deepEqual(
    found.filter((one) => !wrote.has(one)),
    [],
    'something new leans on the built-in orders: cut that wire, do not add a line',
  );
  const still = new Set(found);
  assert.deepEqual(
    written.filter((one) => !still.has(one)),
    [],
    'this no longer leans on the built-in orders: take the line off the list',
  );
}

test('HOLDS-HOME-1: what goes with the built-in orders is on the written list', () => {
  exactly(
    without.cut,
    GOES_WITH_THEM.map((id) => NS + id),
  );
  exactly(
    without.mended,
    HOLDS_NAME_ORDERS.map((id) => NS + id),
  );
});

test('HOLDS-HOME-1: every step of a company works without the built-in orders, and it compiles', () => {
  const { authored, failed } = tryStepsOn(without.authored);
  // COST-HOME-1 took the last wire of the steps off this list.
  assert.deepEqual(failed, [], 'a step leans on the built-in orders again');
  const compiled = compileRental(
    authored as never,
    customPermissionBindings(authored),
  );
  assert.equal(
    compiled.status,
    'compiled',
    compiled.status === 'compiled' ? '' : JSON.stringify(compiled.diagnostics),
  );
});

test('HOLDS-HOME-1: a change that no longer needs the orders works with and without them', () => {
  const change = Object.values(CHANGES_THAT_WORK).map((one) =>
    CustomizationPatchSchema.parse(one),
  );
  for (const app of [shipped, without.authored]) {
    const tried = applyCustomizationPatches(app, change, undefined, true);
    assert.equal(tried.status, 'applied', JSON.stringify(tried));
    const { authored } = tried as unknown as { authored: typeof shipped };
    assert.equal(
      compileRental(authored as never, customPermissionBindings(authored))
        .status,
      'compiled',
    );
  }
});

for (const module of ['sales', 'purchasing'] as const)
  test(`HOLDS-HOME-1: without the ${module} module alone every step works and the company compiles`, () => {
    const { authored, failed } = tryStepsOn(
      withoutBuiltInOrders(shipped, [module]).authored,
    );
    assert.deepEqual(failed, [], `a step leans on the ${module} module again`);
    const compiled = compileRental(
      authored as never,
      customPermissionBindings(authored),
    );
    assert.equal(
      compiled.status,
      'compiled',
      compiled.status === 'compiled'
        ? ''
        : JSON.stringify(compiled.diagnostics),
    );
  });
