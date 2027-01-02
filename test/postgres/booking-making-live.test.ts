// postgres-suite: postgres-641 (estimate 140 s)
/**
 * PICK-1 on PostgreSQL: how a booking is made is chosen, changed and taken off
 * while the app is used, by one customer and for it alone; what was booked before
 * stays as it was made. And a length is counted by the calendar of the business.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { choose } from '../helpers/booking-making-designs.js';
import {
  at,
  bookedOf,
  boxesIn,
  desk,
  rawHold,
} from '../helpers/booking-making-world.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import { slotMakingMember } from '../../packages/customization/src/index.js';
import { bookingDesign, books, slotOf } from '../helpers/config-booking.js';
import { entity, type } from '../helpers/config-made-up.js';
import { withConfigWorld } from '../helpers/config-world.js';

const HOUR = 3_600_000;
const SAME = 'custom_watch_lamp_hold';
test(
  'a live app, and the customer beside it',
  { timeout: 900_000 },
  async (t) => {
    const types = [type('Lamp'), type('Watch')];
    const bare = bookingDesign(types);
    const role = books('watch', 'lamp') as (design: Row) => unknown;
    const design = bookingDesign([...types, role]);
    await withConfigWorld('making-live', bare, hireRelease(bare), async (w) => {
      await w.publish(role(bare));
      const lamp = (await w.world.create('custom_lamp', { name: 'L-1' }))
        .recordId;
      const { user, host, port, database } = w.pool.options;
      const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
      const beside = await startComposedApplication({
        compiledApplication: hireRelease(design) as never,
        databaseUrl,
        tenantSlug: 'making-beside',
        port: 0,
      });
      try {
        const other = worldOver(beside.runtime, '');
        const theirs = (await other.create('custom_lamp', { name: 'L-9' }))
          .recordId;
        const typed = { kind: 'time', start: at('09:00'), end: at('12:00') };
        const asked = [
          `${SAME}_resource`,
          `${SAME}_when:end`,
          `${SAME}_when:start`,
        ];
        const first = await desk(w.world, 'watch');
        assert.deepEqual(boxesIn(await first.open(false)).sort(), asked);
        // The directly granted SQL entry must enforce the same released choice.
        const raw = (recordId: string, interval: Record<string, unknown>) =>
          rawHold(w.pool, w.world, 'watch', recordId, lamp, false, interval);
        await t.test('legacy Hold refuses an unchosen length', async () => {
          // Keep this record and resource apart from the normal booking below.
          // If the writer wrongly accepts the length, the later cases still
          // run and the wrongly held resource cannot change their results.
          const legacyLamp = (
            await w.world.create('custom_lamp', { name: 'L-legacy' })
          ).recordId;
          const legacy = await desk(w.world, 'watch');
          await assert.rejects(
            rawHold(
              w.pool,
              w.world,
              'watch',
              legacy.recordId,
              legacyLamp,
              false,
              {
                kind: 'time',
                start: at('09:00'),
                length: { count: 2, unit: 'hours' },
              },
            ),
            /booking\.notAskedHere/u,
            'PICK-1 legacy SQL Hold took an unchosen length',
          );
          assert.deepEqual(await bookedOf(w.pool, legacy.recordId), []);
        });
        const before = await first.press(false, {
          resourceId: lamp,
          quantity: '1',
          interval: typed,
        });
        assert.equal(before.code, null);

        await t.test('chosen on a live app: only the new boxes', async () => {
          await w.publish(
            choose('watch', {
              begins: 'now',
              length: { count: 2, unit: 'days' },
            })(design),
          );
          const next = await desk(w.world, 'watch');
          const html = await next.open(false);
          assert.deepEqual(boxesIn(html), [`${SAME}_resource`]);
          assert.match(html, /It begins right away and lasts 2 days\./u);
          const given = await next.press(false, {
            resourceId: lamp,
            quantity: '1',
            interval: typed,
          });
          assert.match(String(given.code), /booking\.notAskedHere/u);
          await assert.rejects(
            raw(next.recordId, {
              kind: 'time',
              start: at('10:00'),
              length: { count: 2, unit: 'days' },
            }),
            /booking\.notAskedHere/u,
            'PICK-1 SQL Hold ignored its right-away choice',
          );
          assert.deepEqual(await bookedOf(w.pool, next.recordId), []);
          // The same lack of permission says the same thing whether the
          // company's choice would admit the supplied interval or not.
          const stranger = randomUUID();
          for (const interval of [
            { kind: 'now', length: { count: 2, unit: 'days' } },
            {
              kind: 'time',
              start: at('10:00'),
              length: { count: 3, unit: 'days' },
            },
          ]) {
            await assert.rejects(
              rawHold(
                w.pool,
                w.world,
                'watch',
                next.recordId,
                lamp,
                false,
                interval,
                '1',
                stranger,
              ),
              /booking\.endpointUnavailable/u,
            );
            assert.deepEqual(await bookedOf(w.pool, next.recordId), []);
          }
          // What was held before is confirmed as it was made.
          const [old] = await bookedOf(w.pool, first.recordId);
          const firm = await first.press(
            false,
            { bookingId: old!.bookingId, bookingRevision: old!.revision },
            undefined,
            'confirm',
          );
          assert.equal(firm.code, null);
          const [now] = await bookedOf(w.pool, first.recordId);
          assert.equal(now!.state, 'confirmed');
          assert.deepEqual([now!.start, now!.end], [old!.start, old!.end]);
          const made = await next.press(false, { resourceId: lamp });
          assert.equal(made.code, null);
        });

        await t.test('the customer beside it is asked as ever', async () => {
          const d = await desk(other, 'watch');
          assert.deepEqual(boxesIn(await d.open(false)).sort(), asked);
          assert.match(
            String((await d.press(false, { resourceId: theirs })).code),
            /booking\.invalid/u,
          );
          const said = await d.press(false, {
            resourceId: theirs,
            quantity: '1',
            interval: typed,
          });
          assert.equal(said.code, null);
          const [booked] = await bookedOf(w.pool, d.recordId);
          assert.deepEqual(booked!.entered, typed);
          // Nor does one reach the lamp of the other.
          assert.match(
            String(
              (
                await (
                  await desk(other, 'watch')
                ).press(false, {
                  resourceId: lamp,
                  quantity: '1',
                  interval: typed,
                })
              ).code,
            ),
            /booking\.endpointUnavailable/u,
          );
        });

        await t.test(
          'changed to a length alone: days by the calendar, hours as they pass',
          async () => {
            // A business whose clocks change, which the one of these tests no longer does.
            await trusted(
              w.pool,
              ['SET LOCAL session_replication_role = replica', []],
              [
                `UPDATE platform.business_calendar_versions SET time_zone='America/New_York'
              WHERE tenant_id=current_setting('north_star.tenant_id')::uuid`,
                [],
              ],
            );
            for (const [length, hours] of [
              [{ count: 3, unit: 'days' }, 71],
              [{ count: 72, unit: 'hours' }, 72],
              [{ count: 366, unit: 'days' }, 366 * 24],
            ] as const) {
              await w.publish(choose('watch', { length })(design));
              const d = await desk(w.world, 'watch');
              for (const interval of [
                { kind: 'time', start: at('10:00'), end: at('12:00') },
                {
                  kind: 'time',
                  start: at('10:00'),
                  length: { count: length.count + 1, unit: length.unit },
                },
              ]) {
                await assert.rejects(
                  raw(d.recordId, interval),
                  /booking\.notAskedHere/u,
                  'PICK-1 SQL Hold ignored its selected length',
                );
                assert.deepEqual(await bookedOf(w.pool, d.recordId), []);
              }
              // An actual caller cannot name the engine's internal markers.
              // The valid kind-now and chosen length object are distinct.
              for (const interval of [
                { kind: 'time', start: 'now' },
                { start: 'now' },
                { kind: 'time', start: 'now', startOffsetSeconds: -18_000 },
                { kind: 'bogus', start: 'now' },
                { kind: 'date', start: 'now' },
              ]) {
                const refused = await d.press(false, {
                  resourceId: lamp,
                  interval,
                });
                assert.equal(refused.code, 'booking.oneStartHere');
                assert.deepEqual(await bookedOf(w.pool, d.recordId), []);
              }
              const handTypedLength = await d.press(false, {
                resourceId: lamp,
                interval: {
                  kind: 'time',
                  start: at('10:00', '2031-03-07'),
                  end: 'length',
                },
              });
              assert.equal(handTypedLength.code, 'booking.notAskedHere');
              assert.deepEqual(await bookedOf(w.pool, d.recordId), []);
              if (length.unit === 'hours') {
                // A fixed hourly length starts at one instant. Refuse an
                // ambiguous start at the actual gateway, without holding goods.
                for (const interval of [
                  { kind: 'date', start: '2031-03-07' },
                  { kind: 'now', start: at('10:00', '2031-03-07') },
                ]) {
                  const refused = await d.press(false, {
                    resourceId: lamp,
                    interval,
                  });
                  assert.equal(refused.code, 'booking.oneStartHere');
                  assert.deepEqual(await bookedOf(w.pool, d.recordId), []);
                }
              }
              // The clocks go on in the night of 9 March 2031.
              const said = await d.press(false, {
                resourceId: lamp,
                interval: { start: at('10:00', '2031-03-07') },
              });
              assert.equal(said.code, null);
              const [booked] = await bookedOf(w.pool, d.recordId);
              assert.equal(
                (booked!.end.getTime() - booked!.start.getTime()) / HOUR,
                hours,
                JSON.stringify(length),
              );
              // Until when it is booked is told as of one that was typed.
              const [told] = await trusted(w.pool, [
                `SELECT north_star_internal.booking_move_open($1,$2,$3,'','',false,$1,$4,'{}')->'booked' AS all`,
                [randomUUID(), entity('lamp'), lamp, COMPANY],
              ]);
              const { start, end } = (told as { all: Row[] }).all.find(
                (one) => one.recordId === d.recordId,
              )!;
              assert.equal(start, at('10:00', '2031-03-07'));
              assert.equal(
                end,
                length.unit === 'hours'
                  ? at('11:00', '2031-03-10')
                  : at(
                      '10:00',
                      length.count === 3 ? '2031-03-10' : '2032-03-07',
                    ),
              );
              const gone = await d.press(
                false,
                {
                  bookingId: booked!.bookingId,
                  bookingRevision: booked!.revision,
                  reason: null,
                },
                undefined,
                'cancel',
              );
              assert.equal(gone.code, null);
            }
          },
        );

        await t.test('taken off: everything is asked again', async () => {
          const d = await desk(w.world, 'watch');
          const held = await d.press(false, {
            resourceId: lamp,
            interval: { start: at('10:00', '2032-06-07') },
          });
          assert.equal(held.code, null);
          await w.publish(slotMakingMember(slotOf('watch', 'lamp'), null));
          const next = await desk(w.world, 'watch');
          assert.deepEqual(boxesIn(await next.open(false)).sort(), asked);
          assert.match(
            String(
              (
                await next.press(false, {
                  resourceId: lamp,
                  quantity: '1',
                  interval: {
                    start: at('10:00'),
                    kind: 'time',
                    length: { count: 3, unit: 'days' },
                  },
                })
              ).code,
            ),
            /booking\.notAskedHere/u,
          );
          // One that was made with a length goes on: it is confirmed as before.
          const [one] = await bookedOf(w.pool, d.recordId);
          const firm = await d.press(
            false,
            { bookingId: one!.bookingId, bookingRevision: one!.revision },
            undefined,
            'confirm',
          );
          assert.equal(firm.code, null);
        });
      } finally {
        await beside.close();
      }
    });
  },
);

/** The first customer's own database session; two of them are in this database. */
async function trusted(
  pool: pg.Pool,
  ...statements: readonly (readonly [string, readonly unknown[]])[]
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rowCount } = await client.query(
      `SELECT set_config('north_star.tenant_id',p.tenant_id::text,true),
              set_config('north_star.environment_id',p.environment_id::text,true)
         FROM platform.active_release_pointers p JOIN platform.tenants t ON t.id=p.tenant_id
        WHERE t.slug='making-live'`,
    );
    assert.equal(rowCount, 1);
    let last: Row[] = [];
    for (const [sql, values] of statements)
      last = (await client.query<Row>(sql, [...values])).rows;
    await client.query('COMMIT');
    return last;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
