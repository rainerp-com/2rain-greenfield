// postgres-suite: postgres-351 (estimate 260 s)
/**
 * HIRE-CORRECT-1, clicked by the owner alone from a blank company, under the
 * rules of owner-clicks-rental.test.ts. Its application lets the dates of a
 * booking be changed and a hand-over be put right; the signed-in form offers
 * neither until each has a review of its own (BATCH-268). A booking ends a day
 * later than was agreed, and its record with it. The tool is handed over by mistake:
 * one button takes that back, with a reason, and it is handed over again.
 * Archive is refused on the record's own page while it is booked or out.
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
import { notOffered, withInstalled } from '../helpers/installed-design.js';
import { BOOKED_RECORD_DESIGN } from '../helpers/owner-clicks-rental-designs.js';
import { draftBookedRecord } from '../../packages/customization/src/index.js';

/** The form's own draft with the two choices a signed-in owner may not make. */
const VISITS = {
  name: 'Visits',
  draft: (authored: unknown) =>
    draftBookedRecord(authored, {
      label: 'Visit',
      customer: { target: 'northstar.app:entity.party', label: 'Customer' },
      booked: { newLabel: 'Tool' },
      dates: true,
      corrections: true,
    }),
};
const BOXES = [
  'The dates of a booking can be changed on its page',
  'A hand-over or return that was recorded wrongly can be put right on its page',
];

test(
  'an owner alone makes a booking longer, and takes a hand-over back that never happened',
  JOURNEY_LIMIT,
  async (t) => {
    await withInstalled([VISITS], (initial) =>
      visitCompany(t, { designs: [], initial }, async ({ o, mark }) => {
        await notOffered(o, BOOKED_RECORD_DESIGN.section, BOXES);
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

        // SMALL-FIXES-269: Archive is refused in words on the same page, with
        // the button that is the way out.
        const stays = async (why: string, wayOut: string) => {
          await open();
          await o.press('Archive');
          await o.pressRefused('Confirm Archive');
          const said = await o.text();
          assert.ok(said.includes(`${why} Nothing was changed.`), said);
          assert.equal(await o.heading(), VISIT, 'not the page of the record');
          assert.ok(
            await o.offers(wayOut),
            `the refused archive does not offer ${wayOut}`,
          );
        };
        await stays(
          'This record still has a booking. Cancel the booking first, then archive the record.',
          'Cancel Tool',
        );
        mark('not archived while booked');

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
        await stays(
          'What this record booked is still out. Return it first.',
          'Return Tool',
        );
        mark('not archived while out');
      }),
    );
  },
);
