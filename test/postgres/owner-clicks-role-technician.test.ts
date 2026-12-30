// postgres-suite: postgres-432 (estimate 300 s)
/**
 * ROLE-CHOICES-1, by clicking: a technician whose role reads no receipt, order
 * or bill is stopped at the parts. The owner gives the same role with three
 * boxes: it sees items and locations and takes stock without seeing its cost.
 * Then the technician takes the parts onto the job and puts them back, and no
 * page they were sent holds what they cost: not the review, the slip, its
 * history or its print. The role is changed back: the open page takes nothing
 * more. (Ticking the boxes by clicking: owner-clicks-role-boxes.)
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import type { Page } from '@playwright/test';
import { netByRole } from '../helpers/from-blank-journey.js';
import { giveRole } from '../helpers/owner-clicks-repair.js';
import { everythingSent } from '../helpers/role-choices-journey.js';
import { repairPeople } from '../helpers/three-in-one-repair.js';
import {
  buy,
  invitePerson,
  newJob,
  setUpCompany,
  stockOf,
  task,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import {
  role,
  STEPS,
  TECHNICIAN_ROLE,
  threeInOneInitial,
} from '../helpers/three-in-one-setup.js';

const COST_READS =
  /^(?:inventory_movement|goods_receipt|purchase_order|vendor_bill)/u;
const PLAIN = {
  name: TECHNICIAN_ROLE.name,
  permissions: [
    ...TECHNICIAN_ROLE.permissions.filter(
      (label) =>
        !COST_READS.test(label) && !/^(?:item|location) read$/u.test(label),
    ),
    'Put work lines back on Jobs',
    'Jobs work lines return read',
  ],
};
const TICKED = {
  name: 'Parts technician',
  permissions: PLAIN.permissions,
  ticks: ['items', 'locations', 'takeStock'],
} as const;
/** Three at 21.37, and one of them. */
const AMOUNTS = /21\.37|64\.11/u;

test('a technician takes parts and puts them back, and never sees what they cost', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, page, mark } = shop;
      const company = await setUpCompany(shop, ['job', 'jobBack']);
      const contact = await repairPeople(o, true);
      await buy(o, {
        name: 'Lot 1',
        item: 'Seal kit',
        quantity: '10',
        cost: '21.37',
      });
      const job = await newJob(o, {
        name: 'Job 1',
        customer: 'Customer A',
        parts: '3',
        charge: '45',
      });
      mark('company, parts and job');
      let sent: string[] = [];
      let staffPage!: Page;
      const technician = await invitePerson(shop, {
        name: 'Terry Tech',
        role: PLAIN.name,
        company,
        contact,
        onPage: (theirs) => {
          staffPage = theirs;
          sent = everythingSent(theirs);
        },
      });
      await technician.home();
      const nothingOfCost = () => {
        assert.ok(sent.length > 0);
        for (const html of sent)
          assert.doesNotMatch(html, AMOUNTS, 'a cost was sent');
      };

      const before = async (when: string) => {
        await technician.visit(job.address);
        const text = await technician.text();
        assert.match(text, /not shown to you/u, when);
        assert.doesNotMatch(text, /Seal kit|North depot/u, when);
      };
      await before('without a tick');

      const staffId = (
        await f.pool.query<{ id: string }>(
          "SELECT principal_id AS id FROM platform.staff_accounts WHERE display_name = 'Terry Tech'",
        )
      ).rows[0]!.id;
      const give = (name: string) =>
        shop.unwatched(async () => {
          await giveRole(page, f, {
            staffId,
            person: 'Terry Tech',
            company,
            role: name,
          });
          await o.home();
        });
      await give(TICKED.name);
      mark('role with the boxes given');

      await technician.visit(job.address);
      assert.match(await technician.text(), /Seal kit/u);
      await task(technician, 'Take work lines from stock');
      await technician.press('Open work lines slip');
      const slip = technician.address();
      await technician.press('Take from stock');
      const review = await technician.preview();
      assert.deepEqual(review.rows[0]?.slice(0, 3), [
        'Seal kit (PART-AX19)',
        'North depot (NORTH)',
        '3',
      ]);
      assert.equal(review.rows[0]?.at(-1), 'Recorded, not shown to you');
      await technician.press('Confirm Take from stock');
      assert.match(await technician.text(), /Take from stock complete\./u);
      assert.deepEqual(await stockOf(o, 'Seal kit'), {
        onHand: '7',
        owed: '0',
        value: 'CAD 149.59',
      });
      nothingOfCost();
      mark('taken');

      await technician.visit(slip);
      await task(technician, 'Prepare return');
      await technician.press('Open return');
      await technician.press('Put back in stock');
      assert.equal(
        (await technician.preview()).rows[0]?.at(-1),
        'Recorded, not shown to you',
      );
      await technician.press('Confirm Put back in stock');
      assert.match(await technician.text(), /Put back in stock complete\./u);
      assert.deepEqual(await stockOf(o, 'Seal kit'), {
        onHand: '10',
        owed: '3',
        value: 'CAD 213.70',
      });
      assert.deepEqual(await netByRole(f), {
        accrued_liability: '-21370',
        cost_of_sales: '0',
        inventory_asset: '21370',
      });
      mark('put back');

      // Everywhere else they may go: the item, the job, the slip.
      await technician.sidebar('Items');
      await technician.open('PART-AX19');
      assert.match(await technician.text(), /Standard cost.*not shown to you/u);
      await technician.visit(job.address);
      await technician.visit(slip);
      await staffPage.goto(`${slip}&print=document`);
      nothingOfCost();

      // The boxes are gone while the next slip lies open for the press.
      await technician.visit(job.address);
      await task(technician, 'Take work lines from stock');
      // The job shows two slips now: the first, taken, and this one.
      const first = new URL(slip).searchParams.get('record')!;
      const links = staffPage.getByRole('link', {
        name: 'Open work lines slip',
      });
      const next = (
        await links.evaluateAll((all) =>
          all.map((link) => (link as HTMLAnchorElement).href),
        )
      ).filter((href) => new URL(href).searchParams.get('record') !== first);
      assert.equal(next.length, 1);
      await technician.visit(next[0]!);
      await technician.press('Take from stock');
      await technician.preview();
      await give(PLAIN.name);
      await technician.pressRefused('Confirm Take from stock');
      assert.equal((await stockOf(o, 'Seal kit')).onHand, '10');
      nothingOfCost();
      mark('taken away');
    },
    {
      worker: true,
      initial: () =>
        threeInOneInitial([
          ...STEPS.map((step) =>
            step.name === `Staff role ${PLAIN.name}` ? role(PLAIN) : step,
          ),
          role(TICKED),
        ]),
    },
  );
});
