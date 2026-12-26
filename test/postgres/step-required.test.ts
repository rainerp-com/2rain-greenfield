// postgres-suite: postgres-729 (estimate 225 s)
/**
 * STEP-REQUIRED-1: an action that does a step on a record that must be named
 * goes live, whatever the step and however new the types; the record of the
 * finding is TASKS-RENTAL F2. What the check proves stays true afterwards: no
 * yes without the page's review.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { N, field } from '../helpers/proof-names.js';
import { when, withProofWorld } from '../helpers/proof-world.js';
import {
  COLLECTION,
  DELIVERY,
  HIRE,
  HIRER,
  JOB,
  LATER,
  LATER_STEPS,
  REPAIRER,
  REPORT,
  VISIT,
  YARD,
} from '../helpers/step-required-design.js';

test(
  'deliveries and repair visits go live with a required link, and each step works',
  { timeout: 900_000 },
  async (t) => {
    // Every step below is live once the world is open: the check passed.
    await withProofWorld(
      'step-required',
      [...HIRER, ...REPAIRER],
      async (w) => {
        const count = async (sql: string) =>
          Number((await w.pool.query<{ n: string }>(sql)).rows[0]!.n);
        /** The check asks for the time once it may read hires; the test's own
         * clock is put away while a change goes live. */
        const backToTheRealClock = () =>
          w.pool.query(
            'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() $$',
          );
        await t.test('the check booked nothing and left nothing', async () => {
          assert.equal(
            await count(
              'SELECT count(*)::text AS n FROM platform.booking_commitments',
            ),
            0,
          );
          assert.equal(
            await count(
              'SELECT count(*)::text AS n FROM platform.linked_step_runs',
            ),
            0,
          );
          for (const type of [HIRE, YARD, DELIVERY, VISIT, JOB])
            assert.equal(
              (await w.world.list(`${N}query.${type}_list`)).length,
              0,
              type,
            );
        });

        const customer = await w.party('Birch Farm');
        const yard = await w.create(YARD, { name: 'North', places: '4' });
        const hire = await w.create(
          HIRE,
          {
            name: 'Hire 1',
            currency: 'CAD',
            starts_at: when('2031-03-04T08:00'),
            ends_at: when('2031-03-06T08:00'),
          },
          { customer, yard },
        );
        const run = (type: string, name = 'Run 1') =>
          w.create(type, { name }, { hire });

        await t.test(
          'a hand-over waits for a booking, then for a person',
          async () => {
            const delivery = await run(DELIVERY);
            await assert.rejects(
              w.move(DELIVERY, delivery, 'delivered'),
              /refused at the review: .*"outcome":"noBooking"/u,
            );
            // The ordinary press, without the page's review, does nothing.
            assert.notEqual(
              await w.tried(
                `${DELIVERY}_action_delivered`,
                await w.onRecord(DELIVERY, delivery),
              ),
              'succeeded',
            );
            assert.equal(await w.state(DELIVERY, delivery), 'to_do');
          },
        );

        await t.test(
          'delivered hands the machine over, collected takes it back',
          async () => {
            await w.clock('2031-03-03T08:00');
            const machine = await w.create('custom_machines', { name: 'L-1' });
            const press = async (verb: string, args: Record<string, unknown>) =>
              (
                await w.press(
                  `${HIRE}_machines_${verb}`,
                  await w.onRecord(HIRE, hire, args),
                )
              ).capabilityResult as { bookingId: string; revision: number };
            const held = await press('hold', {
              resourceId: machine,
              quantity: '1',
              interval: {
                kind: 'time',
                start: '2031-03-04T08:00',
                end: '2031-03-06T08:00',
              },
            });
            await press('confirm', {
              bookingId: held.bookingId,
              bookingRevision: held.revision,
            });
            const booking = async () =>
              (
                await w.pool.query<{ state: string }>(
                  'SELECT state FROM platform.booking_commitments WHERE booking_id=$1',
                  [held.bookingId],
                )
              ).rows[0]!.state;
            await w.clock('2031-03-04T09:00');
            const delivery = await run(DELIVERY, 'Run 2');
            await w.move(DELIVERY, delivery, 'delivered');
            assert.equal(await booking(), 'inUse');
            await w.clock('2031-03-05T09:00');
            const collection = await run(COLLECTION);
            await w.move(COLLECTION, collection, 'collected');
            assert.equal(await booking(), 'returned');
            assert.equal(await w.state(DELIVERY, delivery), 'done');
            assert.equal(await w.state(COLLECTION, collection), 'done');
          },
        );

        await t.test(
          'a visit finishes its job, and another writes it up',
          async () => {
            const client = randomUUID();
            await w.press('custom_client_create', {
              recordId: client,
              values: { [field('custom_client_name')]: 'Alder Dairy' },
              relations: {},
            });
            const job = await w.create(
              JOB,
              { name: 'Pump 7', currency: 'CAD', po_number: 'PO-1' },
              { client },
            );
            const visit = (name: string) => w.create(VISIT, { name }, { job });
            await w.move(VISIT, await visit('Visit 1'), 'write_up');
            assert.equal(
              (await w.world.list(`${N}query.${REPORT}_list`)).length,
              1,
            );
            await w.move(VISIT, await visit('Visit 2'), 'finish_visit');
            assert.equal(await w.state(JOB, job), 'done');
          },
        );

        await t.test(
          'with a type that is live, the check reads “no booking” and passes',
          () =>
            backToTheRealClock().then(async () => {
              await w.ship(LATER_STEPS);
              const late = await run(LATER);
              await assert.rejects(
                w.move(LATER, late, 'delivered_late'),
                /refused at the review/u,
              );
            }),
        );
      },
    );
  },
);
