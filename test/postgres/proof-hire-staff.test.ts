// postgres-suite: postgres-492 (estimate 210 s)
/**
 * PROOF-1: SCENARIOS-HIRE.md S1, S14, S20, S28 and S29 on the signed-in pages,
 * done by ordinary staff: a clerk and a technician, each with the role the
 * owner would give (`proof-hire-staff.ts`), and by the owner only where one
 * of them is stopped. Every place where one is stopped is asserted in the
 * page's own words, so a cure turns this test over.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  HIRE_CLERK,
  PUMP_TECHNICIAN,
  STAFF_STEPS,
} from '../helpers/proof-hire-staff.js';
import {
  bookingClockBack,
  buy,
  daysAgo,
  invitePerson,
  move,
  newItem,
  newParty,
  setUpCompany,
  task,
  wall,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';
import type { OwnerClicks } from '../helpers/owner-clicks.js';

const DENIED =
  /Access denied Current policy does not allow this data to be shown\.|You may not open [^.]+\. Ask who gives out roles here\./u;
const NO_STOCK =
  /You cannot see the item or the places this moves stock between, so it cannot be confirmed here\. Ask whoever manages roles\./u;

test('a clerk and a technician do the hire, as far as they may', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { o } = shop;
      const company = await setUpCompany(shop, []);
      await newItem(o, { sku: 'PUMP', name: 'Water pump' });
      await newParty(o, 'S-01', 'Supplier A');
      await newParty(o, 'C-01', 'Alder');
      await buy(o, {
        name: 'Lot 1',
        item: 'Water pump',
        quantity: '3',
        cost: '4000',
        receivedAt: () => Promise.resolve(daysAgo(5)),
      });
      const create = async (
        who: OwnerClicks,
        list: string,
        fields: Readonly<Record<string, string>>,
      ) => {
        await who.sidebar(list);
        await who.press('New');
        for (const [label, value] of Object.entries(fields))
          await who.fill(label, value);
        await who.press('Save');
      };
      await create(o, 'Locations', {
        Code: 'OUT',
        Name: 'With customers',
        Type: 'Warehouse',
      });
      for (const name of ['P-1', 'P-2', 'P-3'])
        await create(o, 'Pumps', {
          Name: name,
          'Stock item': 'Water pump',
          'Kept at': 'North depot',
          'Out at': 'With customers',
        });
      const until = wall(2 * 24 * 60);
      // Stopped 1: only the owner can write the hire (see below).
      await create(o, 'Hires', {
        Name: 'Hire 1',
        Currency: 'CAD',
        Customer: 'Alder',
        'Starts at': wall(-60),
        'Ends at': until,
      });
      await o.sidebar('Hires');
      await o.open('Hire 1');
      const hire = o.address();
      await o.press('Show prices');
      for (const [unit, price] of [
        ['per day', '90'],
        ['per week', '330'],
        ['per 4 weeks (28 days)', '840'],
      ] as const)
        await o.fill(`Hire rate ${unit} (CAD)`, price);
      await o.fill('Hire rate applies from', '2026-01-01');
      await o.press('Review Hire rate price');
      await o.press('Confirm price');
      shop.mark('company');

      const clerk = await invitePerson(shop, {
        name: 'Casey Clerk',
        role: HIRE_CLERK.name,
        company,
      });
      await clerk.home();
      const technician = await invitePerson(shop, {
        name: 'Toni Technician',
        role: PUMP_TECHNICIAN.name,
        company,
        computer: '127.0.0.4',
      });
      await technician.home();
      shop.mark('clerk and technician');

      // "party read", "item read" and "location read" are in both roles.
      // The menu leaves out a list a person may not open (CLOSED-WORDS-1), so
      // each is opened by the address the owner has it at.
      for (const list of ['Customers and suppliers', 'Items', 'Locations']) {
        await o.sidebar(list);
        const address = o.address();
        for (const who of [clerk, technician]) {
          assert.equal(
            await who.hasSidebarEntry(list),
            false,
            `the menu names ${list}`,
          );
          // Answered as a refusal (422) or as a page that shows nothing.
          await who
            .refused(() => who.visit(address))
            .catch((error: Error) => {
              if (!/the step was not refused/u.test(error.message)) throw error;
            });
          assert.match(await who.text(), DENIED, `${list} can be read now`);
          await who.home();
        }
      }
      await clerk.sidebar('Hires');
      await clerk.press('New');
      assert.match(
        await clerk.text(),
        /Relation choices unavailable/u,
        'a clerk can choose a customer now',
      );
      await clerk.visit(hire);
      assert.match(await clerk.text(), /Customer not shown to you/u);

      // What a clerk can do: agree, book, charge.
      await move(clerk, 'Agree');
      await bookingClockBack(shop, 1, async () => {
        await task(clerk, 'Hold Pump', {
          Start: wall(-30),
          End: until,
          'Which Pumps': 'P-1',
        });
        await task(clerk, 'Confirm Pump');
      });
      // The hand-over is on the page, and stops at its last step.
      const stopped = async (label: string) => {
        await clerk.visit(hire);
        await clerk.press(label);
        await clerk.press('Review ' + label);
        assert.match(await clerk.text(), NO_STOCK, `${label} works now`);
        assert.ok(!(await clerk.offers('Confirm ' + label)));
      };
      await stopped('Hand over Pump');
      await o.visit(hire);
      await task(o, 'Hand over Pump');
      await stopped('Return Pump');
      await o.visit(hire);
      await task(o, 'Return Pump');
      shop.mark('out and back');

      await clerk.visit(hire);
      assert.match(
        await task(clerk, 'Generate charges'),
        /Total CAD 90\.00\./u,
      );
      await clerk.sidebar('Hire invoice');
      assert.match(await clerk.text(), /Customer is not shown to you/u);

      // The technician finishes the check the return opened; the pump is free.
      await technician.sidebar('Checks');
      await technician.openRow('Hire 1', 'Being checked');
      await move(technician, 'In order');
      await technician.sidebar('Pumps');
      assert.match(await technician.text(), /P-1 .*Available/u);
      // A clerk closes the hire.
      await clerk.visit(hire);
      await move(clerk, 'Close');
      shop.mark('billed, checked and closed');
    },
    { worker: true, initial: () => threeInOneInitial(STAFF_STEPS) },
  );
});
