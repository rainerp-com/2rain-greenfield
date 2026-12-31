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
import {
  companyDays,
  conditionSql,
} from '../../packages/postgres-provider/src/condition-sql.js';
import {
  calendarOfDay,
  calendarOfMoment,
  daySpans,
} from '../../packages/postgres-provider/src/day-spans.js';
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
      // What the pages, lists and reports ask of a moment is the same day.
      const [place, person, role, company] = Array.from({ length: 4 }, () =>
        randomUUID(),
      );
      for (const [sql, values] of [
        [
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'days')",
          [owner, place],
        ],
        [
          "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'reader')",
          [owner, place, role],
        ],
        [
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
          [owner, place, person, role, company],
        ],
      ] as const)
        await pool.query(sql, [...values]);
      const pages = await pool.connect();
      try {
        await pages.query('BEGIN');
        await pages.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
          [owner, place, person],
        );
        const spans = await daySpans(pages, company!);
        assert.equal(spans?.length, 2, what);
        const now = spans.find((one) => one.now)!;
        const of = calendarOfMoment('at', spans, '$2::text', '$3::time');
        const begin = calendarOfDay('day', spans, '$2::text', '$3::time');
        const days = await companyDays(pages, [company!]);
        const values: unknown[] = [];
        const asked = conditionSql(
          {
            kind: 'comparison',
            operator: 'lessThan',
            left: { kind: 'field', fieldId: 'at' },
            right: {
              kind: 'literal',
              scalar: { kind: 'date', value: '2026-03-12' },
            },
          } as unknown as Parameters<typeof conditionSql>[0],
          {
            column: () => ({ sql: 'at', as: 'moment' }),
            bind: (value) => `$${String(values.push(value))}`,
            days,
            refuse: (message) => assert.fail(message),
          },
        );
        await pages.query(
          `CREATE TEMP TABLE moments ON COMMIT DROP AS
             SELECT at, north_star_internal.inventory_business_period($1,at) AS day
               FROM generate_series('2026-03-01T00:00Z'::timestamptz,'2026-03-24T00:00Z','10 minutes') at`,
          [owner],
        );
        for (const [sql, given] of [
          [
            `SELECT at FROM moments WHERE ((at AT TIME ZONE ${of.zone})-${of.boundary})::date IS DISTINCT FROM day AND $1::uuid IS NOT NULL`,
            [owner, now.zone, now.boundary],
          ],
          [
            `SELECT day FROM (SELECT DISTINCT day FROM moments) m
              WHERE (day+${begin.boundary}) AT TIME ZONE ${begin.zone} IS DISTINCT FROM north_star_internal.booking_day_begins($1,day)`,
            [owner, now.zone, now.boundary],
          ],
          [
            `SELECT at FROM moments WHERE (${asked}) IS DISTINCT FROM (day<'2026-03-12')`,
            values,
          ],
        ] as const)
          assert.deepEqual(
            (await pages.query(sql, [...given])).rows,
            [],
            `${what}: a page puts a moment on another day than the books`,
          );
        await pages.query('ROLLBACK');
      } finally {
        pages.release();
      }
    }
  });
});

test('a change that would leave a day out, or bring one back, is no change', async () => {
  await withEphemeralPostgres('calendar-set-whole-day', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
    } finally {
      client.release();
    }
    const change = async (steps: readonly (readonly [string, string])[]) => {
      const [owner, place, person, role, company] = Array.from(
        { length: 5 },
        () => randomUUID(),
      );
      await pool.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
        owner,
        `whole-${owner!}`,
      ]);
      await pool.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'days')",
        [owner, place],
      );
      const [[zone, boundary], ...later] = steps as [
        readonly [string, string],
        ...(readonly [string, string])[],
      ];
      await seedBusinessCalendar(pool, {
        tenantId: owner!,
        timeZone: zone,
        boundary,
      });
      await pool.query(
        "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'owner')",
        [owner, place, role],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         VALUES ($1,$2,$3,'northstar.runtime:permission.ai_employee_manage','northstar.runtime:gateway.ai-employee')`,
        [owner, place, role],
      );
      await pool.query(
        'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES ($1,$2,gen_random_uuid(),$3,$4)',
        [owner, place, person, role],
      );
      const said: string[] = [];
      for (const [at, [next, begins]] of later.entries()) {
        const pages = await pool.connect();
        try {
          await pages.query('BEGIN');
          await pages.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
            [owner, place, person],
          );
          await pages.query(
            'SET LOCAL SESSION AUTHORIZATION north_star_runtime',
          );
          await pages.query(
            `SELECT platform.business_calendar_change($1,$2,$3,$4::time,((s->>'first')::date+5),(s->>'version')::integer)
               FROM platform.business_calendar_standing($1) s`,
            [company, randomUUID(), next, begins],
          );
          await pages.query('COMMIT');
          said.push(`${String(at + 2)}`);
        } catch (error) {
          await pages.query('ROLLBACK');
          said.push((error as Error).message);
        } finally {
          pages.release();
        }
      }
      return said;
    };
    // East and west by a whole day, as zone and hour together.
    assert.deepEqual(
      await change([
        ['America/Los_Angeles', '04:00'],
        ['Pacific/Auckland', '00:00'],
      ]),
      ['calendar.tooFarAtOnce'],
      'a day was left out',
    );
    assert.deepEqual(
      await change([
        ['Pacific/Auckland', '00:00'],
        ['America/Los_Angeles', '04:00'],
      ]),
      ['calendar.tooFarAtOnce'],
      'a day came back',
    );
    // By exactly a whole day: one day would stand twice, or not at all. Half an
    // hour less fits. Neither place changes its clocks.
    for (const [begins, said] of [
      ['11:30', 'calendar.tooFarAtOnce'],
      ['11:00', '2'],
    ] as const)
      assert.deepEqual(
        await change([
          ['Asia/Kolkata', '00:00'],
          ['America/Phoenix', begins],
        ]),
        [said],
        'a day stood twice',
      );
    assert.deepEqual(
      await change([
        ['America/Phoenix', '11:30'],
        ['Asia/Kolkata', '00:00'],
      ]),
      ['calendar.tooFarAtOnce'],
      'a day was passed over',
    );
    // In two steps, as the sentence says; and the farthest one that fits.
    assert.deepEqual(
      await change([
        ['Pacific/Auckland', '00:00'],
        ['America/Los_Angeles', '00:00'],
        ['America/Los_Angeles', '04:00'],
      ]),
      ['2', '3'],
    );
  });
});

test('a booking keeps the calendar it was made in, and the next one has the new', async () => {
  await withEphemeralPostgres('calendar-set-bookings', async ({ pool }) => {
    const admin = await pool.connect();
    const pages = await pool.connect();
    const issuer = await pool.connect();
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
      await issuer.query('SET ROLE north_star_approval_issuer');
      await pages.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('north_star.request_id',$4,false)",
        [tenant, environment, principal, requestId],
      );
      const call = async (verb: string, input: object) => {
        const action = `example.booking:operation.${verb}`;
        const key = randomUUID();
        const yes = randomUUID();
        if (!verb.startsWith('hold'))
          await issuer.query(
            "SELECT platform.attest_booking_approval($1,$2,$3,$4,$4,$5,1,$6,$7,$8,'UI')",
            [yes, tenant, environment, principal, release, action, key, input],
          );
        const { rows } = await pages.query<{
          result: { bookingId: string; refused?: string };
        }>('SELECT platform.booking_apply($1,1,$2,$3,$4,$5) AS result', [
          release,
          action,
          key,
          input,
          {
            executionPrincipal: { kind: 'HUMAN', principalId: principal },
            approvalGrantId: yes,
            requestId,
            channel: 'UI',
            policyVersion: `northstar.current-policy/${policy}`,
          },
        ]);
        assert.equal(rows[0]!.result.refused, undefined);
        return rows[0]!.result.bookingId;
      };
      const hold = async (at: string, n: number, day: string) => {
        await admin.query('UPDATE public.booking_test_clock SET instant=$1', [
          at,
        ]);
        return call('hold_unit', {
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
        });
      };
      const made = async (id: string) =>
        (
          await admin.query<{ zone: string; starts: Date }>(
            "SELECT calendar->>'zone' AS zone,lower(agreed_interval) AS starts FROM platform.booking_commitments WHERE booking_id=$1",
            [id],
          )
        ).rows[0]!;
      const old = await hold('2030-02-04T18:00Z', 1, '2030-02-11');
      const own = {
        recordId: fixtureId('owner1'),
        expectedOwnerRevision: 1,
        bookingId: old,
      };
      await call('confirm_unit', { ...own, expectedRevision: 1 });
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
      // Every page tells its hours in the zone of now, and they are typed so.
      await call('changeinterval_unit', {
        ...own,
        expectedRevision: 2,
        interval: {
          kind: 'time',
          start: '2030-02-11T18:00',
          end: '2030-02-11T20:00',
        },
      });
      const moved = await made(old);
      assert.deepEqual(
        [moved.zone, moved.starts.toISOString()],
        ['America/Denver', '2030-02-11T17:00:00.000Z'],
        'BATCH-303 moved to other hours than were typed',
      );
      // Whoever asks what the thing is booked for is told the hours of now, also of
      // one that was typed in the old zone and never moved.
      const told = async () =>
        (
          await issuer.query<{ booked: { start: string; end: string }[] }>(
            `SELECT north_star_internal.booking_move_open($1,entity_id,record_id,'','',false,$2,NULL,'{}')->'booked' AS booked
               FROM platform.booking_resources WHERE record_id=$3`,
            [release, principal, fixtureId('resource1')],
          )
        ).rows[0]!.booked.map(({ start, end }) => [start, end]);
      await issuer.query('RESET ROLE');
      await issuer.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
        [tenant, environment, principal],
      );
      assert.deepEqual((await told())[0], [
        '2030-02-11T18:00',
        '2030-02-11T20:00',
      ]);
      await admin.query(
        `UPDATE public.booking_test_clock SET instant='2030-02-04T18:00Z'`,
      );
      assert.deepEqual(
        (await told())[0],
        ['2030-02-11T10:00', '2030-02-11T12:00'],
        'BATCH-303 the hours of a booking are told in another zone than that of now',
      );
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
      issuer.release(true);
      pages.release();
      admin.release(true);
    }
  });
});
