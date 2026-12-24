// postgres-suite: postgres-309 (estimate 240 s)
/**
 * HIRE-RIGHT-1, as a person meets it, on hires of pumps that are stock: a
 * hand-over typed late on the record's own page and who had the pump since; a
 * stage that lets a booking for later stand, added in Customize to a company
 * that runs, taken back and added again; one press twice; another record's
 * booking.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  bookingRuleTargets,
  draftResourceStatusChange,
} from '../../packages/customization/src/booking-rules.js';
import { COMPANY } from '../agent/agent-world.js';
import { pageOf } from '../helpers/booking-edges-world.js';
import type { World } from '../helpers/booking-slot-ui-world.js';
import { later } from '../helpers/proof-hire-price.js';
import {
  HIRE,
  PUMP,
  refusal,
  stocked,
  STOCK_STEPS,
} from '../helpers/proof-hire-stock.js';
import {
  at,
  entity,
  N,
  when,
  withProofWorld,
  words,
} from '../helpers/proof-world.js';
import type { Step } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const stage = (local: string) => `${N}state.${PUMP}_${local}`;
/** The stages that stop a booking, with or without one that passes. */
const stages = (passes: boolean): Step => ({
  name: passes ? 'In repair can be booked for later' : 'In repair stops all',
  draft: (authored) => {
    const targets = bookingRuleTargets(authored as never);
    const block = targets.blocks.find(
      (t) => t.resourceEntity === entity(PUMP),
    )!;
    const { predicate } = block.current as { predicate: Row };
    return {
      kind: 'changeSet',
      patches: draftResourceStatusChange(targets, entity(PUMP), {
        fieldId: String(predicate.fieldId),
        values: predicate.values as [string, ...string[]],
        ...(passes && { later: [stage('in_repair')] }),
      }),
    } as never;
  },
});

test(
  'late hand-overs and bookings for later',
  { timeout: 900_000 },
  async (t) => {
    await withProofWorld(
      'hire-right',
      [...STOCK_STEPS, stages(false)],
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
        const y = await stocked(w, {
          since: new Date(at(day(-6))).toISOString(),
        });
        const holder = await y.hire(alder, day(-6), day(-5));
        await w.publish(HIRE, holder.id, 'Hire rate', {
          day: '90',
          week: '330',
          fourWeek: '840',
        });
        const booked = async (
          customer: string,
          pump: string,
          from: number,
          to: number,
          of = y,
        ) => {
          await w.clock(day(-6, '10:00'));
          const one = await of.booked(customer, pump, day(from), day(to));
          await w.clock(Date.now());
          return one;
        };
        const page = (id: string, type = HIRE) =>
          pageOf(w.world as unknown as World, type, id);
        const note = `${N}input.${HIRE}_pump_start_reason`;
        /** Opened, typed, reviewed and confirmed, as a person does it. */
        const handOver = async (id: string, civil: string) => {
          const task = page(id);
          await task.post('pump_start');
          const review = await task.post('pump_start', {
            taskStage: 'prepare',
            bookingWhen: civil,
            [note]: 'Written down later',
          });
          const prepared = /name="preparedId" value="([^"]+)"/u.exec(
            review,
          )?.[1];
          return {
            review: words(review),
            answer: prepared
              ? words(
                  await task.post('pump_start', {
                    taskStage: 'confirm',
                    preparedId: prepared,
                  }),
                )
              : '',
          };
        };

        await t.test(
          'a hand-over typed after the agreed end is recorded on the page, before and after the clock settled it',
          async () => {
            for (const settled of [false, true]) {
              // Pumps of its own each time: none is booked in its own past.
              const set = settled
                ? await stocked(w, {
                    code: '-S',
                    since: new Date(at(day(-6))).toISOString(),
                  })
                : y;
              const one = await booked(alder, set.p1, -4, -3, set);
              if (settled) {
                await w.pool.query('SELECT platform.booking_sweep_due(128)');
                const { rows } = await w.pool.query<{ state: string }>(
                  'SELECT state FROM platform.booking_commitments WHERE booking_id=$1',
                  [one.booking()!.bookingId],
                );
                assert.deepEqual(rows, [{ state: 'noShow' }]);
              }
              const { review, answer } = await handOver(
                one.id,
                day(-4, settled ? '15:00' : '09:00'),
              );
              assert.match(review, /Handed over on /u);
              assert.doesNotMatch(answer, /changed since you opened it/u);
              assert.equal(await set.pieces(), '2/1');
              const actions = words(await page(one.id).actions());
              assert.ok(!actions.includes('Hand over Pump'), actions);
              // Every step after it takes the booking as any other.
              const { rows } = await w.pool.query<{ revision: number }>(
                'SELECT revision::int FROM platform.booking_commitments WHERE booking_id=$1',
                [one.booking()!.bookingId],
              );
              const back = await w.world.runtime.entry
                .run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) =>
                    w.world.runtime.operationGateway.previewUnitStock(
                      view,
                      `${N}operation.${HIRE}_pump_return`,
                      one.id,
                      one.booking()!.bookingId,
                      COMPANY,
                    ),
                )
                .catch(() => null);
              await w.press(
                `${HIRE}_pump_return`,
                await w.onRecord(HIRE, one.id, {
                  bookingId: one.booking()!.bookingId,
                  bookingRevision: rows[0]!.revision,
                  effectiveAt: new Date(at(day(-2))).toISOString(),
                  reason: 'Written down later',
                  ...(back?.arguments ?? {}),
                }),
              );
              assert.equal(await set.pieces(), '3/0');
              assert.equal(await one.generate(), 'succeeded');
              assert.deepEqual(await one.amounts(), ['180.00']);
              assert.equal(await one.generate(), 'succeeded');
              assert.deepEqual(await one.amounts(), ['180.00']);
            }
          },
        );

        await t.test(
          'who had the pump since is named, and nothing is changed',
          async () => {
            const one = await booked(alder, y.p2, -5, -4);
            const next = await booked(birk, y.p2, -3, 3);
            await next.out(new Date(at(day(-3))).toISOString());
            const before = await y.pieces();
            const { answer } = await handOver(one.id, day(-5));
            assert.match(
              answer,
              /P-2 was with another booking, or kept for one, since that time \(out .* by Hires Hire from .*\)\. Nothing was changed\./u,
            );
            assert.equal(await y.pieces(), before);
          },
        );

        await t.test(
          'the same press twice is one hand-over; another record’s booking is none',
          async () => {
            const one = await booked(alder, y.p3, -5, -4);
            const other = await y.hire(birk, day(-5), day(-4));
            await other.move('agree');
            const of = one.booking()!;
            const reviewed = await w.world.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                w.world.runtime.operationGateway.previewUnitStock(
                  view,
                  `${N}operation.${HIRE}_pump_start`,
                  one.id,
                  of.bookingId,
                  COMPANY,
                ),
            );
            const args = {
              bookingId: of.bookingId,
              bookingRevision: of.revision,
              effectiveAt: new Date(at(day(-5))).toISOString(),
              reason: 'Written down later',
              ...reviewed!.arguments,
            };
            assert.match(
              await refusal(
                w.press(
                  `${HIRE}_pump_start`,
                  await w.onRecord(HIRE, other.id, args),
                ),
              ),
              /booking\.endpointUnavailable/u,
            );
            const before = await y.pieces();
            const input = await w.onRecord(HIRE, one.id, args);
            const idempotencyKey = randomUUID();
            const press = () =>
              w.world.invoke(`${HIRE}_pump_start`, input as never, {
                idempotencyKey,
              });
            const [first, again] = [await press(), await press()];
            assert.deepEqual(again.capabilityResult, first.capabilityResult);
            const [at0, out0] = before.split('/').map(Number);
            assert.equal(
              await y.pieces(),
              `${String(at0! - 1)}/${String(out0! + 1)}`,
            );
          },
        );

        await t.test(
          'booked for later while in repair: only once the owner says so, not after it is taken back, and again',
          async () => {
            const z = await stocked(w, { code: '-R' });
            const hold = async (from: number, to: number) => {
              const one = await z.hire(alder, day(from), day(to));
              await one.move('agree');
              return { one, said: await refusal(one.hold(z.p1)) };
            };
            await w.move(PUMP, z.p1, 'send_to_repair');
            assert.match((await hold(7, 8)).said, /booking\.resourceBlocked/u);

            await w.ship([stages(true)]);
            const { one, said } = await hold(7, 8);
            assert.equal(said, 'done');
            await one.confirm();
            // The unit's own page says who waits, before the yes.
            await w.move(PUMP, z.p1, 'back_in_service');
            const unit = await fetch(w.urlOf(PUMP, z.p1), {
              method: 'POST',
              headers: {
                cookie: 'northstar-demo-actor=manager',
                origin: w.urlOf(PUMP, z.p1).origin,
              },
              body: new URLSearchParams({
                operationId: `${N}operation.${PUMP}_action_send_to_repair`,
                recordId: z.p1,
                expectedRevision: String(
                  (await w.world.read(PUMP, z.p1)).revision,
                ),
              }),
            });
            assert.match(
              words(await unit.text()),
              /P-1-R is booked: Hires Hire from .*, confirmed, .*You can still confirm\./u,
            );
            await w.move(PUMP, z.p1, 'send_to_repair');

            // An older design: nothing new for later, and what was booked stays.
            assert.equal((await w.service.rollback()).status, 'rolledBack');
            assert.match(
              (await hold(10, 11)).said,
              /booking\.resourceBlocked/u,
            );
            await w.clock(day(7));
            assert.match(await refusal(one.out()), /booking\.resourceBlocked/u);
            await w.move(PUMP, z.p1, 'back_in_service');
            await one.out();
            assert.equal(await z.pieces(), '2/1');
          },
        );

        await t.test(
          'the dates of a hire are its booking’s on its form too',
          async () => {
            await w.clock(day(-6, '10:00'));
            const z = await stocked(w, {
              code: '-F',
              since: new Date(at(day(-6))).toISOString(),
            });
            const one = await z.hire(alder, day(2), day(4));
            await one.move('agree');
            const form = async () => {
              const url = w.urlOf(HIRE, one.id);
              url.searchParams.set('surface', `${N}surface.${HIRE}_form`);
              return (
                await fetch(url, {
                  headers: { cookie: 'northstar-demo-actor=manager' },
                })
              ).text();
            };
            const field = `${N}field.${HIRE}_ends_at`;
            assert.ok((await form()).includes(field), 'the form has its end');
            await one.hold(z.p1);
            const kept = await form();
            assert.match(kept, /data-booked-dates/u);
            assert.doesNotMatch(kept, new RegExp(`name="[^"]*${field}`, 'u'));
            await one.cancel();
            await w.edit(HIRE, one.id, { ends_at: when(day(5)) });
          },
        );
      },
    );
  },
);
