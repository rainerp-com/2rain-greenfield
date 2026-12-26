// postgres-suite: postgres-730 (estimate 300 s)
/**
 * ROLE-LINE-1, by clicking: a storeman whose role was published live and given
 * by the owner's signed decision, which names one company. Seeing the names of
 * the shared lists alone they correct the quantity of an arrival, and are not
 * told what a job is still owed; with the boxes of the lists they type a whole
 * arrival, receive it, and read what the job is owed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { giveRole } from '../helpers/owner-clicks-repair.js';
import { repairPeople } from '../helpers/three-in-one-repair.js';
import {
  buy,
  buyTogether,
  invitePerson,
  newJob,
  setUpCompany,
  stockOf,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import {
  role,
  STEPS,
  TECHNICIAN_ROLE,
  threeInOneInitial,
} from '../helpers/three-in-one-setup.js';

const may = (type: string, ...what: readonly string[]) =>
  what.map((one) => `northstar.app:permission.${type}_${one}`);
const written = ['read', 'create', 'update'];
const PLAIN = {
  name: 'Storeman',
  permissions: [
    ...TECHNICIAN_ROLE.permissions,
    'Put work lines back on Jobs',
    'Jobs work lines return read',
    ...may('custom_purchase_orders', ...written, 'action_open'),
    ...may('custom_purchase_orders_lines', ...written),
    ...may(
      'custom_goods_receipts',
      ...written,
      'action_mark_ready',
      'action_receive_stock',
    ),
    ...may('custom_goods_receipts_lines', ...written),
    'party read',
  ],
  sharedNames: true,
} as const;
const TICKED = {
  name: 'Storeman with the lists',
  permissions: PLAIN.permissions,
  ticks: ['customers', 'items', 'locations'],
} as const;

test('a storeman of one company types an arrival, and the lists are a choice of their own', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, page, mark } = shop;
      const company = await setUpCompany(shop, ['job', 'jobBack']);
      const contact = await repairPeople(o, true);
      const job = await newJob(o, {
        name: 'Job 1',
        customer: 'Customer A',
        parts: '3',
        charge: '45',
      });
      await buyTogether(
        o,
        'Lot 1',
        [{ item: 'Seal kit', quantity: '10', cost: '20.00' }],
        undefined,
        true,
      );
      const arrival = o.address();
      mark('company, job and a drafted arrival');
      const storeman = await invitePerson(shop, {
        name: 'Sam Store',
        role: PLAIN.name,
        company,
        contact,
      });

      await storeman.visit(job.address);
      assert.match(
        await storeman.text(),
        /Work lines taken and still owed Not shown to you\./u,
      );
      await storeman.visit(arrival);
      await storeman.press('Edit');
      await storeman.fill('Line 1 received', '2');
      await storeman.press('Save draft');
      assert.doesNotMatch(await storeman.text(), /positive quantity|refused/iu);
      await o.visit(arrival);
      assert.match(await o.text(), /Goods of Lot 1 .*\b2\b/u);
      mark('corrected without a box');

      const staffId = (
        await f.pool.query<{ id: string }>(
          "SELECT principal_id AS id FROM platform.staff_accounts WHERE display_name = 'Sam Store'",
        )
      ).rows[0]!.id;
      await shop.unwatched(async () => {
        await giveRole(page, f, {
          staffId,
          person: 'Sam Store',
          company,
          role: TICKED.name,
        });
        await o.home();
      });
      mark('role with the boxes given');

      await storeman.visit(job.address);
      assert.match(
        await storeman.text(),
        /Work lines taken and still owed .*Seal kit.* EA 3 0 0 3/u,
      );
      await buy(storeman, {
        name: 'Lot 2',
        item: 'Seal kit',
        quantity: '2',
        cost: '20.00',
      });
      assert.equal((await stockOf(o, 'Seal kit')).onHand, '2');
      mark('arrival typed and received');
    },
    {
      worker: true,
      initial: () => threeInOneInitial([...STEPS, role(PLAIN), role(TICKED)]),
    },
  );
});
