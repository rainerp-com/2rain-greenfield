// postgres-suite: postgres-729 (estimate 300 s)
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
  LOADER_RULE,
  REPAIRER,
  REPORT,
  RULED_HIRES,
  VISIT,
  YARD,
} from '../helpers/step-required-design.js';

test(
  'deliveries, repair visits and a rule on a loader go live with a required link, and each step works',
  { timeout: 900_000 },
  () =>
    // Every step is live once the world is open: the check passed. It is one
    // test, so that a go-live that is refused is one plain failure.
    withProofWorld(
      'step-required',
      [...HIRER, ...REPAIRER, RULED_HIRES],
      async (w) => {
        const rows = async (table: string) =>
          Number(
            (
              await w.pool.query<{ n: string }>(
                `SELECT count(*)::text AS n FROM platform.${table}`,
              )
            ).rows[0]!.n,
          );
        // The check booked nothing, ran no step and left no record.
        assert.equal(await rows('booking_commitments'), 0);
        assert.equal(await rows('linked_step_runs'), 0);
        for (const type of [HIRE, YARD, DELIVERY, VISIT, JOB])
          assert.equal(
            (await w.world.list(`${N}query.${type}_list`)).length,
            0,
            type,
          );

        const yard = await w.create(YARD, { name: 'North', places: '4' });
        const hire = await w.create(
          HIRE,
          {
            name: 'Hire 1',
            currency: 'CAD',
            starts_at: when('2031-03-04T08:00'),
            ends_at: when('2031-03-06T08:00'),
          },
          { customer: await w.party('Birch Farm'), yard },
        );
        const run = (type: string, name: string) =>
          w.create(type, { name }, { hire });

        // A hand-over waits for a booking, and then for a person: the ordinary
        // press, without the page's review, does nothing.
        const early = await run(DELIVERY, 'Run 1');
        await assert.rejects(
          w.move(DELIVERY, early, 'delivered'),
          /refused at the review/u,
        );
        assert.notEqual(
          await w.tried(
            `${DELIVERY}_action_delivered`,
            await w.onRecord(DELIVERY, early),
          ),
          'succeeded',
        );
        assert.equal(await w.state(DELIVERY, early), 'to_do');

        // Delivered hands the machine over, Collected takes it back.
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
        const collection = await run(COLLECTION, 'Run 3');
        await w.move(COLLECTION, collection, 'collected');
        assert.equal(await booking(), 'returned');
        assert.equal(await w.state(DELIVERY, delivery), 'done');
        assert.equal(await w.state(COLLECTION, collection), 'done');

        // One visit writes its job up, another finishes it.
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

        // Hires are live now, so the check may read their bookings and has to
        // read “no booking”; the rule's move comes to no yes there. It asks
        // for the time then: the test's own clock is put away meanwhile.
        await w.pool.query(
          'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() $$',
        );
        await w.ship(LATER_STEPS);
        await w.ship([LOADER_RULE]);
        await assert.rejects(
          w.move(LATER, await run(LATER, 'Run 4'), 'delivered_late'),
          /refused at the review: .*"outcome":"noBooking"/u,
        );
      },
    ),
);
