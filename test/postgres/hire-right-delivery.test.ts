// postgres-suite: postgres-174 (estimate 395 s)
/**
 * HIRE-RIGHT-1 with DELIVER-UNIT-1 and PAUSE-RENT-1: a delivery written down
 * after the agreed end hands the pump over, the day it did not work is taken
 * off, and the rent is right to the cent. A delivery that is over for good
 * hands nothing over.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  draftSlotPause,
  slotPauseTargets,
} from '../../packages/customization/src/booking-slot-pause.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { jobsWorld } from '../helpers/delivered-unit-world.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import { later } from '../helpers/proof-hire-price.js';
import {
  deliveredHandsOver,
  HIRE,
  JOB,
  SLOT,
  stocked,
  STOCK_STEPS,
} from '../helpers/proof-hire-stock.js';
import { at, N, withProofWorld, type Json } from '../helpers/proof-world.js';

const downTime = {
  name: 'Down time of the pump on a hire',
  draft: (authored: Json) =>
    draftSlotPause(slotPauseTargets(authored), {
      action: 'recordDownTime',
      slotId: SLOT,
    }) as never,
};
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

test(
  'a delivery written down late, with down time, is charged to the cent',
  { timeout: 900_000 },
  async (t) => {
    await withProofWorld(
      'hire-right-delivery',
      [...STOCK_STEPS, deliveredHandsOver, downTime],
      async (w) => {
        await w.books();
        const alder = await w.party('Alder');
        const birk = await w.party('Birk');
        const today = later(
          new Date().toISOString().slice(0, 10) + 'T09:00',
          0,
        );
        const day = (n: number, time = '09:00') =>
          later(today, n).slice(0, 11) + time;
        const iso = (civil: string) => new Date(at(civil)).toISOString();
        const pauses = pauseSteps(w as never, { local: HIRE, tools: 'Pump' });
        const runs = jobsWorld(w.world, w.pool).runs;

        const stockOf = (code: string) =>
          stocked(w, { code, since: iso(day(-6, '08:00')) });
        const booked = async (
          y: Awaited<ReturnType<typeof stockOf>>,
          customer: string,
          from: number,
          to: number,
          pump = y.p1,
        ) => {
          await w.clock(day(-6, '08:00'));
          const one = await y.booked(customer, pump, day(from), day(to));
          await w.clock(Date.now());
          return one;
        };
        /** Delivered on the job's own page: reviewed for the time, confirmed. */
        const delivered = async (job: string, civil: string) => {
          const operationId = `${N}operation.${JOB}_action_delivered`;
          const { entry, operationGateway, operationMediation } =
            w.world.runtime;
          const prepared = await entry.run(manager, (view) =>
            operationGateway.prepareMoveReview(
              view,
              operationMediation.issueInvocation(view, 'UI'),
              operationId,
              job,
              COMPANY,
              undefined,
              undefined,
              { at: iso(civil), reason: 'Written down later' },
            ),
          );
          if (!prepared.grant) return prepared.review;
          const done = await entry.run(manager, (view) =>
            operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: prepared.input ?? null,
                idempotencyKey: randomUUID(),
                confirmationGrant: prepared.grant!,
              },
              operationMediation.issueInvocation(view, 'UI'),
            ),
          );
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return prepared.review;
        };
        const current = async (hire: string) =>
          (
            await w.pool.query<{ id: string; state: string; revision: number }>(
              `SELECT f.booking_id AS id, f.state, f.revision::int
                 FROM platform.booking_commitments f
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
                WHERE o.record_id=$1`,
              [hire],
            )
          ).rows;

        const holder = await booked(await stockOf('-H'), birk, -6, -5);
        await w.publish(HIRE, holder.id, 'Hire rate', {
          day: '90',
          week: '330',
          fourWeek: '840',
        });

        for (const settled of [false, true])
          await t.test(
            `out 3 days and 1 down: 180.00, ${settled ? 'after' : 'before'} the clock settled it`,
            async () => {
              const y = await stockOf(settled ? '-S' : '-N');
              const one = await booked(y, alder, -6, -2);
              if (settled)
                await w.pool.query('SELECT platform.booking_sweep_due(128)');
              assert.equal(
                (await current(one.id))[0]!.state,
                settled ? 'noShow' : 'confirmed',
              );
              const job = await w.create(
                JOB,
                { name: 'Bring it' },
                { hire: one.id },
              );
              await delivered(job, day(-6));
              assert.equal(await w.state(JOB, job), 'done');
              assert.equal(await y.pieces(), '2/1');
              assert.deepEqual(
                (await runs(one.id)).map((run) => run.outcome),
                ['handedOver'],
              );
              const on = { recordId: one.id } as never;
              await pauses.down(on, iso(day(-5)), iso(day(-4)));
              const [use] = await current(one.id);
              const back = await w.world.runtime.entry.run(manager, (view) =>
                w.world.runtime.operationGateway.previewUnitStock(
                  view,
                  `${N}operation.${HIRE}_pump_return`,
                  one.id,
                  use!.id,
                  COMPANY,
                ),
              );
              await w.press(
                `${HIRE}_pump_return`,
                await w.onRecord(HIRE, one.id, {
                  bookingId: use!.id,
                  bookingRevision: use!.revision,
                  effectiveAt: iso(day(-3)),
                  reason: 'Written down later',
                  ...back?.arguments,
                }),
              );
              assert.equal(await y.pieces(), '3/0');
              // Out 3 days at 90.00, one of them down.
              for (const press of [1, 2]) {
                assert.equal(await one.generate(), 'succeeded');
                assert.deepEqual(
                  await one.amounts(),
                  ['180.00'],
                  `press ${String(press)}`,
                );
              }
            },
          );

        await t.test(
          'the pump was with another customer since: nothing is handed over',
          async () => {
            const y = await stockOf('-A');
            const one = await booked(y, alder, -6, -5);
            const next = await booked(y, birk, -4, 3);
            await next.out(iso(day(-4)));
            const job = await w.create(
              JOB,
              { name: 'Bring it' },
              { hire: one.id },
            );
            const pieces = await y.pieces();
            const said = await delivered(job, day(-6)).then(
              (review) => JSON.stringify(review),
              (error: unknown) =>
                JSON.stringify((error as { details?: unknown }).details),
            );
            assert.match(said, /"engineCode":"booking\.capacityTaken"/u);
            assert.equal(await w.state(JOB, job), 'planned');
            assert.equal(await y.pieces(), pieces);
          },
        );
      },
    );
  },
);
