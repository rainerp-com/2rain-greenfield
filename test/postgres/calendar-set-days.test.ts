// postgres-suite: postgres-190 (estimate 20 s)
/**
 * CALENDAR-SET-1: what a second calendar of a business does to days. What was
 * dated keeps its day; stock and books name one day for one moment; a day has
 * one beginning; a booking goes by the calendar of the moment it was made.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type pg from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { reportHorizon } from '../../packages/postgres-provider/src/grouped-report.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const fixtureId = (label: string) =>
  createHash('md5')
    .update(label)
    .digest('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
const tenant = fixtureId('tenant');
const environment = fixtureId('env');
const principal = fixtureId('staff');
const release = fixtureId('release');

/** FIXTURE: one more calendar of the whole business, from the start of a day
 * of the one before it, whenever that day is. */
const later = (
  pool: pg.Pool | pg.PoolClient,
  owner: string,
  day: string,
  zone: string,
  boundary: string,
) =>
  pool.query(
    `INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary)
     SELECT v.tenant_id,v.calendar_id,v.version+1,($2::date+v.business_day_boundary) AT TIME ZONE v.time_zone,$3,$4
       FROM platform.business_calendar_versions v WHERE v.calendar_id=$1 ORDER BY v.version DESC LIMIT 1`,
    [owner, day, zone, boundary],
  );

test('a second calendar moves no day that was, and each day begins once', async () => {
  await withEphemeralPostgres('calendar-set-days', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
    } finally {
      client.release();
    }
    const steps = [
      // East, west, over the date line, a later start of the day, and back.
      ['America/Vancouver', '00:00', 'America/Toronto', '00:00'],
      ['America/Toronto', '00:00', 'America/Vancouver', '00:00'],
      ['America/Edmonton', '00:00', 'Pacific/Auckland', '04:00'],
      ['Pacific/Auckland', '04:00', 'Pacific/Honolulu', '00:00'],
      ['UTC', '06:00', 'UTC', '00:00'],
      ['Europe/Berlin', '00:00', 'Asia/Kolkata', '12:00'],
    ] as const;
    for (const [zone, boundary, next, nextBoundary] of steps) {
      const owner = randomUUID();
      const what = `${zone} ${boundary} to ${next} ${nextBoundary}`;
      await pool.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
        owner,
        `days-${owner}`,
      ]);
      await seedBusinessCalendar(pool, {
        tenantId: owner,
        timeZone: zone,
        boundary,
      });
      const days = `SELECT at::text, north_star_internal.inventory_business_period($1,at)::text AS stock,
          north_star_internal.business_day($1,NULL,NULL,at)::text AS books
        FROM generate_series('2026-03-01T00:00Z'::timestamptz,'2026-03-24T00:00Z','10 minutes') at ORDER BY at`;
      const read = async () =>
        (
          await pool.query<{ at: string; stock: string; books: string }>(days, [
            owner,
          ])
        ).rows;
      const before = await read();
      await later(pool, owner, '2026-03-12', next, nextBoundary);
      const after = await read();
      const begins = (
        await pool.query<{ at: string }>(
          'SELECT max(effective_from)::text AS at FROM platform.business_calendar_versions WHERE calendar_id=$1',
          [owner],
        )
      ).rows[0]!.at;
      assert.deepEqual(
        after.filter(({ at }) => at < begins),
        before.filter(({ at }) => at < begins),
        `${what}: a day before the change moved`,
      );
      assert.ok(after.some(({ stock }, at) => stock !== before[at]!.stock));
      for (const [at, { stock, books }] of after.entries()) {
        assert.equal(stock, books, `${what}: stock and books differ`);
        assert.ok(
          at === 0 || stock >= after[at - 1]!.stock,
          `${what}: a day came again after the next one`,
        );
      }
      // The first moment of each day is where the bookings say it begins.
      const wrong = await pool.query(
        `SELECT day::text, north_star_internal.booking_day_begins($1,day)::text AS said, min(at)::text AS first
           FROM (SELECT at, north_star_internal.inventory_business_period($1,at) AS day
                   FROM generate_series('2026-03-01T00:00Z'::timestamptz,'2026-03-24T00:00Z','30 minutes') at) x
          GROUP BY day HAVING min(at)>'2026-03-02T00:00Z' AND north_star_internal.booking_day_begins($1,day) IS DISTINCT FROM min(at)`,
        [owner],
      );
      assert.deepEqual(
        wrong.rows,
        [],
        `${what}: a day begins somewhere else than bookings say`,
      );
    }
  });
});

test('a booking keeps the calendar it was made in, and the next one has the new', async () => {
  await withEphemeralPostgres('calendar-set-bookings', async ({ pool }) => {
    const admin = await pool.connect();
    const pages = await pool.connect();
    try {
      await runMigrations(admin, await loadMigrations('db/migrations'));
      await admin.query(
        await readFile('test/fixtures/booking-commitments.sql', 'utf8'),
      );
      await seedBusinessCalendar(admin, {
        tenantId: tenant,
        timeZone: 'America/Denver',
        boundary: '08:00',
      });
      await later(admin, tenant, '2030-02-05', 'Europe/Berlin', '04:00');
      const requestId = randomUUID();
      const policy = (
        await admin.query<{ policy_version: string }>(
          'SELECT policy_version::text FROM platform.current_policy_epochs WHERE tenant_id=$1',
          [tenant],
        )
      ).rows[0]!.policy_version;
      await pages.query('SET ROLE north_star_runtime');
      await pages.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('north_star.request_id',$4,false)",
        [tenant, environment, principal, requestId],
      );
      const hold = async (at: string, n: number, day: string) => {
        await admin.query('UPDATE public.booking_test_clock SET instant=$1', [
          at,
        ]);
        const { rows } = await pages.query<{
          result: { bookingId: string; refused?: string };
        }>(
          'SELECT platform.booking_apply($1,1,$2,$3,$4,$5) AS result',
          [
            release,
            'example.booking:operation.hold_unit',
            randomUUID(),
            {
              recordId: fixtureId(`owner${String(n)}`),
              expectedOwnerRevision: 1,
              resourceId: fixtureId('resource1'),
              expectedRevision: 0,
              quantity: '1',
              interval: {
                kind: 'time',
                start: `${day}T09:00`,
                end: `${day}T11:00`,
              },
            },
            {
              executionPrincipal: { kind: 'HUMAN', principalId: principal },
              requestId,
              channel: 'UI',
              policyVersion: `northstar.current-policy/${policy}`,
            },
          ],
        );
        assert.equal(rows[0]!.result.refused, undefined);
        return rows[0]!.result.bookingId;
      };
      const made = async (id: string) =>
        (
          await admin.query<{ zone: string; starts: Date }>(
            "SELECT calendar->>'zone' AS zone,lower(agreed_interval) AS starts FROM platform.booking_commitments WHERE booking_id=$1",
            [id],
          )
        ).rows[0]!;
      const old = await hold('2030-02-04T18:00Z', 1, '2030-02-11');
      const first = await made(old);
      assert.deepEqual(
        [first.zone, first.starts.toISOString()],
        ['America/Denver', '2030-02-11T16:00:00.000Z'],
      );
      const next = await made(await hold('2030-02-06T18:00Z', 2, '2030-02-12'));
      assert.deepEqual(
        [next.zone, next.starts.toISOString()],
        ['Europe/Berlin', '2030-02-12T08:00:00.000Z'],
        'a booking after the change was made in the old time zone',
      );
      assert.deepEqual(await made(old), first, 'an older booking moved');
      // A report dates each moment by the calendar of that moment.
      const day = async (at: string) => {
        const { zone, businessDate } = await reportHorizon(
          pages,
          tenant,
          new Date(at),
        );
        return [zone, businessDate];
      };
      assert.deepEqual(await day('2030-02-04T14:00:00Z'), [
        'America/Denver',
        '2030-02-03',
      ]);
      assert.deepEqual(
        await day('2030-02-06T14:00:00Z'),
        ['Europe/Berlin', '2030-02-06'],
        'a report still reads the old calendar',
      );
    } finally {
      pages.release();
      admin.release(true);
    }
  });
});
