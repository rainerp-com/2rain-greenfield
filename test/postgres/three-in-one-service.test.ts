// postgres-suite: postgres-279 (estimate 240 s)
/**
 * BOOKING-EDGES-1 on the configured company, clicked: two jobs hold one unit
 * and it comes back only when both let go; the list a rental books from says
 * so; the rental's hours come from its own dates and a later change is said;
 * sending the unit in while a customer waits warns; a job does not close while
 * its unit is in repair; and a code used already is named by its field.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  agreeRental,
  invitePerson,
  move,
  newFleetUnit,
  newItem,
  newJob,
  newParty,
  quoteRental,
  setUpCompany,
  task,
  wall,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { APPROVER_ROLE } from '../helpers/three-in-one-setup.js';

const UNIT = 'Loader 1';
const words = (civil: string) => civil.replace('T', ' ');

test('a unit two jobs hold waits for both, and a rental sees what it waits for', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { o, page, mark } = shop;
      const company = await setUpCompany(shop, []);
      await newItem(o, { sku: 'PART-AX19', name: 'Seal kit' });
      await newItem(o, { sku: 'LOADER', name: 'Compact loader' });
      for (const [number, name] of [
        ['C-01', 'Customer A'],
        ['O-01', 'Own fleet'],
      ] as const)
        await newParty(o, number, name);
      // C2: the same code again.
      await o.sidebar('Items');
      await o.press('New');
      for (const [label, value] of [
        ['SKU', 'LOADER'],
        ['Name', 'Another loader'],
        ['Base unit', 'EA'],
        ['Inventory policy', 'Stocked'],
      ] as const)
        await o.fill(label, value);
      await o.refused(() => o.press('Save'));
      assert.match(
        await o.text(),
        /"SKU" already has this value on another record, which may be archived\. Enter a different one\./u,
        'a used SKU gave no plain sentence',
      );
      await newFleetUnit(o, UNIT, 'Compact loader');
      const approver = await invitePerson(shop, {
        name: 'Alex Approver',
        role: APPROVER_ROLE.name,
        company,
      });
      await approver.home();
      mark('company, unit and approver');

      const service = async (name: string) =>
        (
          await newJob(o, {
            name,
            customer: 'Own fleet',
            parts: '1',
            charge: '0',
            unit: UNIT,
          })
        ).address;
      const [first, second] = [
        await service('Service 1'),
        await service('Service 2'),
      ];
      for (const job of [first, second]) {
        await o.visit(job);
        await move(o, 'Take unit in');
      }
      // N8: a job that has not taken it in does not close meanwhile.
      const third = await service('Service 3');
      await o.visit(third);
      await o.press('Close');
      await o.refused(() => o.press('Confirm Close'));
      assert.match(
        await o.text(),
        /Close is not possible now\. Fleet units Loader 1 is In repair, not Available\./u,
        'a job closed while its unit was in repair',
      );
      const dates = { starts: wall(2 * 24 * 60), ends: wall(4 * 24 * 60) };
      const rental = {
        name: 'Rental 1',
        address: await quoteRental(o, 'Rental 1', [dates.starts, dates.ends]),
      };
      await agreeRental(o, approver, rental);
      mark('two jobs hold the unit, a rental waits');

      // The first job lets go: the unit stays, and the page says why.
      await o.visit(first);
      await o.press('Return unit to service');
      assert.match(
        await o.text(),
        /Loader 1 stays In repair: Jobs Service 2 still holds it\./u,
        'the first job did not say another still holds the unit',
      );
      await o.press('Confirm Return unit to service');
      await o.sidebar('Fleet units');
      await o.open(UNIT);
      await o.press('Back in service');
      await o.refused(() => o.press('Confirm Back in service'));
      assert.match(
        await o.text(),
        /Loader 1 stays as it is: Jobs Service 2 still holds it\./u,
        'the unit came back by hand while a job holds it',
      );
      // N7: the rental's own list says it is not free.
      await o.visit(rental.address);
      await o.press('Hold Fleet unit');
      await o.fill(
        'Which Fleet units',
        `${UNIT} (not available: In repair now)`,
      );
      await o.visit(second);
      await move(o, 'Return unit to service');
      mark('both let go');

      // N3: nothing is typed; the hours are the order's.
      await o.visit(rental.address);
      const held = await task(o, 'Hold Fleet unit', {
        'Which Fleet units': UNIT,
      });
      assert.ok(held.includes(words(dates.starts)), held);
      assert.ok(held.includes(words(dates.ends)), held);
      await task(o, 'Confirm Fleet unit');
      const later = wall(5 * 24 * 60);
      await o.press('Edit');
      // The label also says what is stored, so it is found by its start.
      await page.getByLabel(/^Ends at/u).fill(later);
      await o.press('Save');
      await o.visit(rental.address);
      const shown = await o.text();
      assert.ok(
        shown.includes(
          `Fleet unit is booked for ${words(dates.starts)} to ${words(dates.ends)}, but this Rental orders says ${words(dates.starts)} to ${words(later)}. The booking was not moved.`,
        ),
        `the page did not say the dates differ: ${shown}`,
      );
      mark('booked for the order’s dates, then the dates changed');

      // N8: a customer waits, so sending it in says so, and still goes ahead.
      await o.sidebar('Fleet units');
      await o.open(UNIT);
      await o.press('Send to repair');
      assert.ok(
        (await o.text()).includes(
          `Loader 1 is booked: Rental orders Rental 1, confirmed, ${words(dates.starts)} to ${words(dates.ends)}. You can still confirm.`,
        ),
        `nobody said a customer waits: ${await o.text()}`,
      );
      await o.press('Confirm Send to repair');
      assert.match(await o.text(), /Send to repair complete\./u);
      mark('sent in with a warning');
    },
    { worker: true },
  );
});
