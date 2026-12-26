/**
 * HOLDS-HOME-1: what still leans on the built-in sales and purchase orders.
 * The two modules, and all that names them, are taken out of the shipped
 * application; the holds stay. Then the steps of the three-in-one company are
 * tried on what is left. EVERY list below MAY ONLY BECOME SHORTER: a packet
 * that cuts a wire takes its line off, and nothing may be added. The modules
 * can be removed when all three are empty.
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
const GOES_WITH_THEM = [
  // The customer's page reads what the customer owes (CREDIT-LIMIT-1).
  'query.party_credit_get',
];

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

/** What an owner asks for that no step above uses, with the platform's words. */
const CHANGES_THAT_FAIL: Readonly<
  Record<string, { readonly change: unknown; readonly says: RegExp }>
> = {
  // The only price finder and its pickers are the sales order's
  // (PRICES-HOME-1).
  'Lines priced from the price lists': {
    change: {
      kind: 'addRecordType',
      label: 'Priced sheets',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
      pricedLines: { label: 'Entries', quantityLabel: 'Count' },
    },
    says: /one supplied catalog with dated prices/u,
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

test('HOLDS-HOME-1: a change on the list works on the shipped application and fails without the orders', () => {
  const tried = (app: Record<string, unknown>, change: unknown) =>
    applyCustomizationPatches(
      app,
      [CustomizationPatchSchema.parse(change)],
      undefined,
      true,
    );
  for (const [name, { change, says }] of Object.entries(CHANGES_THAT_FAIL)) {
    const whole = tried(shipped, change);
    assert.equal(whole.status, 'applied', JSON.stringify(whole));
    const left = tried(without.authored, change);
    assert.notEqual(
      left.status,
      'applied',
      `"${name}" no longer leans on the built-in orders: take it off the list`,
    );
    assert.match(JSON.stringify(left), says, name);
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
