// postgres-suite: postgres-366 (estimate 325 s)
/**
 * PROOF-2, SCENARIOS-REPAIR.md S1 h, S18, S21, S34 and S36 as they are clicked:
 * the owner is told of an invoice typed by hand before the yes, and a
 * technician, signed in with a role of their own, works on the job but finds
 * no button that bills, reopens or cancels it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { Page } from '@playwright/test';

import { FILTER, openWorkshop, repairDay } from '../helpers/proof-repair.js';
import {
  STAFFED_STEPS,
  WORKSHOP_TECHNICIAN,
} from '../helpers/proof2-repair-staff.js';
import {
  invitePerson,
  move,
  newParty,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';

test(
  'repair jobs, clicked by an owner and a technician',
  {
    timeout: 1_500_000,
  },
  (t) =>
    withThreeInOne(
      t,
      async (shop) => {
        const { o } = shop;
        await openWorkshop(shop, [['Oil filter', '20', '7.5']]);
        // Before the day's work: signing in is counted by address and minute.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const company = o.record();
        await newParty(o, 'W-02', 'Toni Tech');
        await o.sidebar('Customers and suppliers');
        await o.open('Toni Tech');
        const contact = o.record();
        await o.taskWindow('Add role', { Role: 'Worker' });
        let theirs: Page | undefined;
        /** How many buttons or links say this on the technician's page, those
         * behind its "More" menu too. */
        const offered = (name: string) =>
          theirs!
            .locator('main')
            .locator('button, a')
            .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') })
            .count();
        const toni = await invitePerson(shop, {
          name: 'Toni Tech',
          role: WORKSHOP_TECHNICIAN.name,
          company,
          contact,
          onPage: (their) => (theirs = their),
        });
        const day = repairDay(shop, o, 'Pilot owner');
        const job = await day.job('Pump', [FILTER('3')]);
        const other = await day.job('Second', [FILTER('1')]);

        await t.test(
          'S1 h the review names the invoice typed by hand, before the yes',
          async () => {
            await day.take(job);
            const typed = await day.typed('Pump, by hand', '54.00');
            await o.visit(job);
            await o.press('Bill what was taken');
            await o.press('Review Bill what was taken');
            const review = await o.text();
            assert.match(
              review,
              new RegExp(
                `Check ${typed.number} .*typed by hand.* of the same customer before you issue`,
                'u',
              ),
            );
            assert.match(review, /Confirm Bill what was taken/u);
            assert.equal(await day.drafts(), 0, 'drafted before the yes');
          },
        );
        await t.test(
          'S21 a second clock is refused and says where the first one runs',
          async () => {
            await day.clockIn(job);
            await o.visit(other);
            await o.press('Clock in as Pilot owner');
            await o.press('Review Clock in as Pilot owner');
            await o.press('Confirm Clock in as Pilot owner');
            assert.match(
              await o.text(),
              /is clocked in to Pump since .*\. Clock out there first\./u,
            );
            await day.clockOut(job);
          },
        );
        await t.test(
          'S34, S36 a technician completes a job and finds no button that bills, reopens or cancels',
          async () => {
            await toni.visit(other);
            assert.equal(await offered('Complete'), 1);
            await move(toni, 'Complete');
            await toni.visit(other);
            for (const button of [
              'Reopen',
              'Cancel',
              'Close completed',
              'Bill what was taken',
              'Bill time',
              'Add a pay rate',
            ])
              assert.equal(await offered(button), 0, `${button} is offered`);
            await o.visit(other);
            await move(o, 'Reopen');
            assert.match(await o.text(), /Reopen complete\./u);
          },
        );
      },
      { worker: true, initial: () => threeInOneInitial(STAFFED_STEPS) },
    ),
);
