// postgres-suite: postgres-860 (estimate 120 s)
/**
 * OUTSIDE-1 with CANCELLED-CHARGES-1 on PostgreSQL: a record that was
 * cancelled and never went out comes to 0.00, and it and each of its lines say
 * that it was cancelled: 0.00 is never told without a word. The bill says the
 * same amount. No design can cancel one line alone (the compiler refuses the
 * mark there), so the lines are those of a cancelled record.
 * Racks and loans are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import {
  cancelledWorld,
  design,
  LOANS,
  RACKS,
} from '../helpers/cancelled-charges.js';
import { publishedEarlier } from '../helpers/hire-invoices.js';
import { pressFollowed } from '../helpers/press-followed.js';
import {
  askedPrice,
  partsOf,
  told,
  totalOf,
} from '../helpers/price-of-time-reads.js';
import { controls, DAY, withHires, words } from '../helpers/rate-hires.js';

const NS = 'northstar.app:';
/** Stages of its own, one of which is cancelled by the mark of its action. */
const stages = {
  kind: 'declareLifecycle',
  entity: `${NS}entity.${LOANS.local}`,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Called off' }],
  transitions: [
    { label: 'Call off', from: 'Open', to: 'Called off', cancels: true },
  ],
} as unknown as CustomizationPatch;

test(
  'OUTSIDE-1: the price of the time of what was cancelled',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'price-of-time-cancelled',
      [LOANS],
      false,
      async (w) => {
        const f = await cancelledWorld(w, [RACKS]);
        const ask = async (local: string, recordId: string) =>
          told(
            await askedPrice(w.app.runtime, local, {
              recordId,
              revision: Number((await w.world.read(local, recordId)).revision),
            }),
          );
        const callOff = async (local: string, recordId: string) =>
          pressFollowed(
            w.app.runtime,
            `${NS}operation.${local}_action_call_off`,
            {
              recordId,
              expectedRevision: (await w.world.read(local, recordId)).revision,
            },
          );
        await t.test(
          'a record with its two lines, before its start',
          async () => {
            const places: string[] = [];
            const rack = await f.rack(async (id) => {
              for (const until of ['2026-05-07T10:00', '2026-05-09T10:00'])
                places.push(
                  (await f.place(id, '2026-05-04T10:00', until)).recordId,
                );
              await f.placePrice(places[0]!, '100');
            });
            await rack.elapsed(-DAY);
            await rack.act('take');
            const both = await ask(RACKS.local, rack.recordId);
            assert.equal(totalOf(both), 'CAD 800.00');
            assert.deepEqual(partsOf(both), [
              'Place 1: CAD 300.00',
              'Place 2: CAD 500.00',
            ]);
            assert.deepEqual(
              both.parts.map(({ said }) => said),
              [[], []],
            );
            await rack.act('strike_off');
            const none = await ask(RACKS.local, rack.recordId);
            assert.equal(totalOf(none), 'CAD 0.00');
            assert.deepEqual(partsOf(none), [
              'Place 1: CAD 0.00',
              'Place 2: CAD 0.00',
            ]);
            for (const { said } of none.parts)
              assert.deepEqual(said, ['It was cancelled.']);
            await f.press(rack);
            for (const recordId of places)
              assert.deepEqual(await f.stands({ recordId }), {});
            await rack.act('take_up_again');
            assert.deepEqual(await ask(RACKS.local, rack.recordId), {
              ...both,
              said: (await ask(RACKS.local, rack.recordId)).said,
            });
          },
        );

        await t.test(
          'by its use, called off after its agreed start and never out: 0.00, as its bill',
          async () => {
            const on = await w.hire(LOANS, '2026-05-04T10:00', 3);
            const shown = await w.review(on, ['100']);
            const yes = await on.post(
              controls(shown.html, 'confirmationGrant'),
            );
            assert.equal(yes.status, 303, words(yes.html));
            await publishedEarlier(w);
            const before = await ask(LOANS.local, on.recordId);
            assert.equal(totalOf(before), 'CAD 300.00', JSON.stringify(before));
            await on.elapsed(DAY);
            await callOff(LOANS.local, on.recordId);
            await on.elapsed(2 * DAY);
            const price = await ask(LOANS.local, on.recordId);
            assert.equal(totalOf(price), 'CAD 0.00');
            assert.deepEqual(
              price.parts.map(({ said }) => said),
              [['It was cancelled.']],
            );
            await f.press(on);
            assert.deepEqual(await f.stands(on), {});
          },
        );
      },
      {
        onTestClock: true,
        more: [...design([RACKS]), stages],
      },
    );
  },
);
