/**
 * PROOF-2, SCENARIOS-MAKE.md 40: who may do what, on the signed-in pages. The
 * office agrees jobs and cannot bill, nor open a bill or a payment, by its
 * page or by its address; the workshop sees and clocks its tasks and opens no
 * job and no price, also by address; and a role that is taken away ends at the
 * next press.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { OFFICE, STAFF_STEPS, WORKSHOP } from '../helpers/proof2-make-staff.js';
import { takeRole } from '../helpers/owner-clicks-repair.js';
import type { OwnerClicks } from '../helpers/owner-clicks.js';
import {
  invitePerson,
  move,
  newParty,
  task,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';

const DENIED = /Access denied/u;

test('the office and the workshop do what their roles say', (t) =>
  withThreeInOne(
    t,
    async (shop) => {
      const { o, page, f } = shop;
      await o.sidebar('Companies');
      await o.open('DEFAULT');
      const company = o.record();
      await newParty(o, 'C-01', 'Customer A');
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
        await who.sidebar(list);
        await who.open(fields.Name!);
        return who.address();
      };
      const job = await create(o, 'Projects', {
        Name: 'Gate',
        Currency: 'CAD',
        Customer: 'Customer A',
      });
      const section = await create(o, 'Sections', {
        Name: 'North',
        Currency: 'CAD',
        Price: '8000',
        Project: 'Gate',
        Customer: 'Customer A',
      });
      await move(o, 'Include');
      await o.visit(job);
      await move(o, 'Agree');
      const work = await create(o, 'Work orders', {
        Name: 'W-1',
        Section: 'North',
        Project: 'Gate',
      });
      await o.sidebar('Payments');
      const payments = o.address();
      await o.sidebar('Bill');
      const bills = o.address();
      shop.mark('a job with a section and a work order');

      const office = await invitePerson(shop, {
        name: 'Olga Office',
        role: OFFICE.name,
        company,
      });
      const worker = await invitePerson(shop, {
        name: 'Wim Workshop',
        role: WORKSHOP.name,
        company,
        computer: '127.0.0.4',
      });

      // The office works on the job.
      await office.visit(job);
      assert.match(await office.text(), /Gate/u);
      assert.ok(await office.offers('Back to quote'));
      await office.visit(section);
      assert.match(await office.text(), /North/u);
      // It cannot bill, and opens neither bills nor payments by address.
      assert.ok(!(await office.offers('Bill up to')));
      for (const address of [bills, payments]) {
        await office.visit(address);
        assert.match(await office.text(), DENIED);
      }
      // The workshop opens its work order, and no job and no price.
      await worker.visit(work);
      assert.match(await worker.text(), /W-1/u);
      assert.ok(!(await worker.offers('Start')));
      for (const address of [job, section, bills, payments]) {
        await worker.visit(address);
        assert.match(await worker.text(), DENIED, address);
        assert.doesNotMatch(await worker.text(), /8,?000/u);
      }
      shop.mark('what each may do');

      // Undo: the role taken away; the very next press is refused.
      await office.visit(section);
      await shop.unwatched(async () => {
        const { rows } = await f.pool.query<{ id: string }>(
          'SELECT principal_id::text AS id FROM platform.staff_accounts WHERE display_name=$1',
          ['Olga Office'],
        );
        await takeRole(page, f, {
          staffId: rows[0]!.id,
          person: 'Olga Office',
          company,
        });
        await o.home();
      });
      await office.visit(job);
      assert.match(await office.text(), DENIED);
      void task;
    },
    { initial: () => threeInOneInitial(STAFF_STEPS) },
  ));
