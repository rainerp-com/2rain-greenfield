// postgres-suite: postgres-213 (estimate 230 s)
/**
 * GREEN-TAG-1, clicked: a rented unit comes back. The same confirmation puts
 * it out of booking and opens one check with the questions of its kind; the
 * check does not release it while a question that must pass is unanswered or
 * failed; ready, it is bookable again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buy,
  invitePerson,
  newFleetUnit,
  newItem,
  newParty,
  setUpCompany,
  task,
} from '../helpers/three-in-one.js';
import {
  KIND,
  newKind,
  openIn,
  rentOut,
  UNIT,
  unitIs,
  withReturnedUnits,
} from '../helpers/returned-unit.js';
import { APPROVER_ROLE } from '../helpers/three-in-one-setup.js';

test('a returned unit is checked before it can be booked again', async (t) => {
  await withReturnedUnits(t, async (shop) => {
    const { o, mark } = shop;
    const company = await setUpCompany(shop, []);
    await newItem(o, { sku: 'LOADER', name: 'Compact loader' });
    for (const [number, name] of [
      ['S-01', 'Supplier A'],
      ['C-01', 'Customer A'],
    ] as const)
      await newParty(o, number, name);
    await buy(o, {
      name: 'Lot 1',
      item: 'Compact loader',
      quantity: '1',
      cost: '5000',
    });
    await newKind(o);
    await newFleetUnit(o, UNIT, 'Compact loader', false, { Kind: KIND });
    const approver = await invitePerson(shop, {
      name: 'Alex Approver',
      role: APPROVER_ROLE.name,
      company,
    });
    await approver.home();
    mark('company, kind, unit and approver');
    const rental = await rentOut(shop, approver, 'Rental 1');
    mark('out');

    await o.visit(rental.address);
    const reviewed = await task(o, 'Return Fleet unit');
    console.log('REVIEW', reviewed);
    await unitIs(o, 'In repair');
    await openIn(o, 'Unit checks', 'Rental 1', 'Being checked');
    mark('back');
    console.log('CHECK', await o.text());
    console.log('TABLES', JSON.stringify(await o.tables()));
    console.log(
      'HTML',
      (await shop.page.locator('main').innerHTML())
        .replaceAll(/ (class|style|data-[a-z-]+)="[^"]*"/gu, '')
        .slice(0, 14000),
    );
    await o.press('Ready');
    console.log('READY', await o.text());
    assert.ok(false, 'explore');
  });
});
