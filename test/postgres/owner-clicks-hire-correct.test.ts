// postgres-suite: postgres-319 (estimate 260 s)
/**
 * HIRE-CORRECT-1, clicked by the owner alone from a blank company, under the
 * rules of owner-clicks-rental.test.ts. The owner ticks two boxes in the form
 * that makes a booking record and puts it live. A booking then ends a day later
 * than was agreed, and its record with it. The tool is handed over by mistake:
 * one button takes that back, with a reason, and it is handed over again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clickBooking,
  clickCustomer,
  clickTool,
  CUSTOMER,
  JOURNEY_LIMIT,
  UNIT,
  VISIT,
  visitClicks,
  visitCompany,
  wall,
} from '../helpers/owner-clicks-contract.js';
import { BOOKED_RECORD_DESIGN } from '../helpers/owner-clicks-rental-designs.js';

const DESIGN = {
  ...BOOKED_RECORD_DESIGN,
  entry: 'Visit',
  name: 'Tool',
  title: 'Tool and Visit: new record types and 7 more changes',
  fields: [
    ['Booking record name', 'Visit'],
    ['Customer record type', 'Party'],
    ['Customer link name', 'Customer'],
    ['Name of what is booked', 'Tool'],
  ],
  ticks: [
    'The dates of a booking can be changed on its page, longer or shorter',
    'A hand-over or return that was recorded wrongly can be put right on its page',
  ],
  says: [
    'A person can change the dates of the Tool booked for “Tool” on a Visit, longer or shorter',
    'It uses the right “Correct Visit hand-overs and returns”, which exists already and now changes what is billed; no new right is made.',
  ],
} as const;

test(
  'an owner alone makes a booking longer, and takes a hand-over back that never happened',
  JOURNEY_LIMIT,
  async (t) => {
    await visitCompany(t, { designs: [DESIGN] }, async ({ o, mark }) => {
      const { open, task } = visitClicks(o);
      await clickCustomer(o);
      await clickTool(o);
      const [ends, later] = [wall(2 * 24 * 60), wall(3 * 24 * 60)];
      await o.sidebar('Visit');
      await o.press('New');
      await o.fill('Name', VISIT);
      await o.fill('Currency', 'CAD');
      await o.fill('Customer', CUSTOMER);
      await o.fill('Starts at', wall(-10));
      await o.fill('Ends at', ends);
      await o.press('Save');
      const opens = await clickBooking(o);
      mark('booked');

      const longer = await task('Change dates of Tool', [['End', later]]);
      assert.ok(
        longer.includes(
          `“Ends at” of this Visit changes with it, to ${later.replace('T', ' ')}.`,
        ),
        longer,
      );
      mark('longer');

      await opens();
      await task('Hand over Tool');
      const never = await task('Tool: it never happened', [
        ['Reason', 'The wrong one was pressed'],
      ]);
      for (const words of [
        `The hand-over of ${UNIT} on `,
        'never happened. No use of it is left on this Visit.',
        `${UNIT} can be handed over later`,
      ])
        assert.ok(never.includes(words), `${words} is not in: ${never}`);
      await open();
      assert.ok(await o.offers('Hand over Tool'), 'it cannot go out again');
      assert.ok(
        !(await o.offers('Tool: it never happened')),
        'nothing is left to take back',
      );
      await task('Hand over Tool');
      await open();
      assert.ok(await o.offers('Return Tool'));
      mark('taken back, and out again');
    });
  },
);
