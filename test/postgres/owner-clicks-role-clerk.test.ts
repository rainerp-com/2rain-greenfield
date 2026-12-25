// postgres-suite: postgres-493 (estimate 190 s)
/**
 * ROLE-CHOICES-1, by clicking: a clerk whose role sees customers, items and
 * locations writes a hire from beginning to end, which `proof-hire-staff`
 * shows is refused without the boxes: the customer chosen, the pump booked,
 * handed over and returned, charged and closed. The clerk opens the item too,
 * and never sees what it costs.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { HIRE_CLERK } from '../helpers/proof-hire-staff.js';
import { everythingSent } from '../helpers/role-choices-journey.js';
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
import {
  role,
  STEPS,
  threeInOneInitial,
} from '../helpers/three-in-one-setup.js';
import { CHECK_STEPS } from '../helpers/proof-hire-stock.js';
import type { OwnerClicks } from '../helpers/owner-clicks.js';

/** What a pump costs: bought at, and typed on the item. */
const COSTS = /4,?321\.98|4,?876\.54/u;
const LISTS = [
  ['Customers and suppliers', 'Alder'],
  ['Items', 'Water pump'],
  ['Locations', 'North depot'],
] as const;

test('a clerk writes a hire from beginning to end and never sees what a pump costs', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { o } = shop;
      const company = await setUpCompany(shop, []);
      await newItem(o, { sku: 'PUMP', name: 'Water pump' });
      await o.sidebar('Items');
      await o.open('PUMP');
      const item = o.address();
      await o.press('Edit');
      await o.fill('Standard cost (CAD)', '4876.54');
      await o.press('Save');
      await newParty(o, 'S-01', 'Supplier A');
      await newParty(o, 'C-01', 'Alder');
      await buy(o, {
        name: 'Lot 1',
        item: 'Water pump',
        quantity: '3',
        cost: '4321.98',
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
      await create(o, 'Pumps', {
        Name: 'P-1',
        'Stock item': 'Water pump',
        'Kept at': 'North depot',
        'Out at': 'With customers',
      });
      // The rates are the owner's: published on a hire of their own.
      await create(o, 'Hires', {
        Name: 'Rates',
        Currency: 'CAD',
        Customer: 'Alder',
        'Starts at': wall(-60),
        'Ends at': wall(2 * 24 * 60),
      });
      await o.sidebar('Hires');
      await o.open('Rates');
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

      let sent: string[] = [];
      const clerk = await invitePerson(shop, {
        name: 'Casey Clerk',
        role: HIRE_CLERK.name,
        company,
        onPage: (page) => (sent = everythingSent(page)),
      });
      await clerk.home();
      for (const [list, shown] of LISTS) {
        await clerk.sidebar(list);
        const text = await clerk.text();
        assert.ok(text.includes(shown), `${list}: ${text}`);
        assert.doesNotMatch(text, /Access denied/u, list);
      }
      await clerk.visit(item);
      assert.match(
        await clerk.text(),
        /Standard cost \(CAD\).*not shown to you/u,
      );
      assert.ok(!(await clerk.offers('Edit')), 'a list box lets a clerk edit');
      shop.mark('clerk reads the lists');

      const until = wall(2 * 24 * 60);
      await create(clerk, 'Hires', {
        Name: 'Hire 1',
        Currency: 'CAD',
        Customer: 'Alder',
        'Starts at': wall(-60),
        'Ends at': until,
      });
      await clerk.sidebar('Hires');
      await clerk.open('Hire 1');
      const hire = clerk.address();
      assert.match(await clerk.text(), /Alder/u);
      await move(clerk, 'Agree');
      await bookingClockBack(shop, 1, async () => {
        await task(clerk, 'Hold Pump', {
          Start: wall(-30),
          End: until,
          'Which Pumps': 'P-1',
        });
        await task(clerk, 'Confirm Pump');
      });
      await clerk.visit(hire);
      assert.match(
        await task(clerk, 'Hand over Pump'),
        /Water pump.*North depot.*With customers/u,
      );
      await task(clerk, 'Return Pump');
      await clerk.visit(hire);
      assert.match(
        await task(clerk, 'Generate charges'),
        /Total CAD 90\.00\./u,
      );
      await clerk.visit(hire);
      await move(clerk, 'Close');
      shop.mark('hired, returned, charged and closed');

      assert.ok(sent.length > 10);
      for (const html of sent)
        assert.doesNotMatch(html, COSTS, 'the clerk was sent a cost');
      await o.visit(item);
      assert.match(await o.text(), /4,?876\.54/u, 'the owner sees it');
    },
    {
      worker: true,
      initial: () =>
        threeInOneInitial([
          ...STEPS.slice(0, 2),
          ...CHECK_STEPS,
          role({ ...HIRE_CLERK, ticks: ['customers', 'items', 'locations'] }),
        ]),
    },
  );
});
