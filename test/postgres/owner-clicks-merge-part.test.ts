// postgres-suite: postgres-214 (estimate 190 s)
/**
 * MERGE-RECORDS-1, slice 1b, clicked: a company with stock accounting bought
 * one part under two numbers. The owner merges the duplicate on its page: the
 * open order refuses by name, then all its stock moves at its exact cost in
 * one posting, the books do not change by a cent, and the part that stayed is
 * sold out at the two lots' joint value.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import { stockMovements } from '../helpers/owner-clicks-journey.js';
import {
  buy,
  move,
  newItem,
  newParty,
  ownList,
  sell,
  setUpCompany,
  shipWhole,
  stockOf,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';

test('a duplicate part is merged with its stock and the books keep every cent', async (t) => {
  await withThreeInOne(t, async (shop) => {
    const { f, o, page, mark } = shop;
    await setUpCompany(shop, ['sale']);
    await newItem(o, { sku: 'KIT-1', name: 'Seal kit' });
    await newItem(o, { sku: 'KIT-1-OLD', name: 'Gasket set' });
    await newParty(o, 'S-01', 'Supplier A');
    await newParty(o, 'C-01', 'Customer A');
    await buy(o, {
      name: 'Lot 1',
      item: 'Seal kit',
      quantity: '7',
      cost: '2.1',
    });
    // 3 at 1.335 is CAD 4.005: the stored cost is a rounded cent.
    await buy(o, {
      name: 'Lot 2',
      item: 'Gasket set',
      quantity: '3',
      cost: '1.335',
    });
    const before = await trialBalance(o);
    const old = await stockOf(o, 'Gasket set');
    assert.equal(old.onHand, '3');
    mark('two lots bought');

    await o.sidebar('Items');
    await o.open('KIT-1-OLD');
    const part = o.address();
    await o.press('Merge duplicate');
    await o.fill('Search by name or code', 'KIT-1');
    await o.press('Search');
    await o.open('Seal kit');
    const blocked = await o.text();
    assert.match(blocked, /cannot be merged yet/u);
    assert.match(blocked, /Purchase orders: Lot 2/u);
    await ownList(o, 'Purchase orders');
    await o.open('Lot 2');
    await move(o, 'Close');

    await o.visit(part);
    await o.press('Merge duplicate');
    await o.open('Seal kit');
    const preview = await o.text();
    assert.match(
      preview,
      /All stock of .*Gasket set.* moves to .*Seal kit.*: 3 EA, worth CAD 4\.01\./u,
    );
    assert.match(preview, /This cannot be taken back/u);
    await o.press('Merge');
    assert.match(
      await o.text(),
      /was merged into .* Its stock moved with it\./u,
    );
    mark('merged');

    assert.deepEqual(await trialBalance(o), before);
    assert.deepEqual(await stockOf(o, 'Seal kit'), {
      onHand: '10',
      owed: '0',
      value: 'CAD 18.71',
    });
    assert.deepEqual(
      // The two sides of the merge share one instant.
      (await stockMovements(f))
        .map((one) => [one.quantity, one.value])
        .sort(([a], [b]) => Number(a) - Number(b)),
      [
        ['-3', '-4.01'],
        ['3', '4.01'],
        ['3', '4.01'],
        ['7', '14.7'],
      ],
    );
    // The old number finds the part that stayed.
    await o.visit(
      new URL(
        '/?surface=northstar.app:surface.item_list&q=KIT-1-OLD',
        page.url(),
      ).href,
    );
    assert.deepEqual(
      (await o.table()).rows.map((row) => row.includes('Seal kit')),
      [true],
    );

    // Selling all ten relieves both lots to the cent.
    const order = await sell(o, {
      name: 'Order 1',
      item: 'Seal kit',
      quantity: '10',
      price: '5',
    });
    await shipWhole(o, order);
    assert.deepEqual(await netByRole(f), {
      accrued_liability: '-1871',
      cost_of_sales: '1871',
      inventory_asset: '0',
    });
    // The stored costs and the journal agree, checked by the database's own
    // reconciliation, in the company the owner enrolled.
    const db = await f.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [f.realm.tenantId, f.realm.environmentId],
      );
      const { rows } = await db.query<{
        code: string;
        fact: string;
        difference: string;
      }>(
        'SELECT currency_code AS code,fact_minor::text AS fact,difference::text FROM north_star_internal.stock_books_reconcile($1)',
        [f.company],
      );
      assert.deepEqual(rows, [{ code: 'CAD', fact: '0', difference: '0' }]);
    } finally {
      await db.query('ROLLBACK');
      db.release();
    }
  });
});
