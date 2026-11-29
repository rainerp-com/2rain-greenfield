// BOOKING-2: the availability read over the BOOKING-1 writer fixture. Every
// claim is made through the real writer; the read is the released routine.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';

const fixtureId = (label: string) =>
  createHash('md5')
    .update(label)
    .digest('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
const tenant = fixtureId('tenant'),
  environment = fixtureId('env'),
  principal = fixtureId('staff'),
  release = fixtureId('release');
const owner = (n: number) => fixtureId('owner' + String(n));
const resource = (n: number) => fixtureId('resource' + String(n));
const company0 = fixtureId('company0');
const local = (time: string, day = '11') => ({
  kind: 'time',
  start: `2030-02-${day}T` + time.slice(0, 5),
  end: `2030-02-${day}T` + time.slice(6),
});
const hold = (n: number, r: number, time: string, quantity = '1') => ({
  recordId: owner(n),
  expectedOwnerRevision: 1,
  resourceId: resource(r),
  expectedRevision: 0,
  quantity,
  interval: local(time),
});
interface Result {
  bookingId: string;
  revision: number;
  state: string;
  refused?: string;
  deadline: string;
}
interface Answer {
  schemaVersion: string;
  asOf: string;
  quantity: string;
  resources: {
    recordId: string;
    kind: string;
    available: string;
    fits: boolean;
    shortfall: boolean;
    segments: { start: string; end: string; remaining: string }[];
  }[];
}
// 09:00-11:00 America/Denver on 2030-02-11.
const MORNING = ['2030-02-11T16:00:00Z', '2030-02-11T18:00:00Z'] as const;

test('booking availability', async (t) => {
  await withEphemeralPostgres('booking-availability', async ({ pool }) => {
    const admin = await pool.connect(),
      left = await pool.connect(),
      reader = await pool.connect(),
      issuer = await pool.connect();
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
      // A company0-owned bookable record beside company1's resource 52.
      await admin.query(
        'UPDATE north_star_module.test_booking_resources SET legal_entity_id=$1 WHERE record_id=$2',
        [company0, resource(53)],
      );
      await issuer.query('SET ROLE north_star_approval_issuer');
      const policy =
        'northstar.current-policy/' +
        String(
          (
            await admin.query(
              'SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1',
              [tenant],
            )
          ).rows[0]!.policy_version,
        );
      const requests = new Map<PoolClient, string>();
      const as = async (client: PoolClient, who: string) => {
        const requestId = randomUUID();
        requests.set(client, requestId);
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('north_star.request_id',$4,false)",
          [tenant, environment, who, requestId],
        );
      };
      for (const client of [left, reader]) {
        await client.query('SET ROLE north_star_runtime');
        await as(client, principal);
      }
      const call = async (
        verb: string,
        args: object,
        kind = 'unit',
      ): Promise<Result> => {
        const action =
          'example.booking:operation.' + verb.toLowerCase() + '_' + kind;
        const key = randomUUID();
        let grantId: string | null = null;
        if (!['hold', 'holdTracked'].includes(verb)) {
          grantId = randomUUID();
          await issuer.query(
            'SELECT platform.attest_booking_approval($1,$2,$3,$4,$4,$5,$6,$7,$8,$9,$10)',
            [
              grantId,
              tenant,
              environment,
              principal,
              release,
              1,
              action,
              key,
              args,
              'UI',
            ],
          );
        }
        const { rows } = await left.query<{ result: Result }>(
          'SELECT platform.booking_apply($1,$6,$2,$3,$4,$5) AS result',
          [
            release,
            action,
            key,
            args,
            {
              executionPrincipal: { kind: 'HUMAN', principalId: principal },
              requestId: requests.get(left),
              channel: 'UI',
              policyVersion: policy,
              approvalGrantId: grantId,
            },
            1,
          ],
        );
        const result = rows[0]!.result;
        assert.ok(!result.refused, result.refused);
        return result;
      };
      const terms = (n: number, b: Result) => ({
        recordId: owner(n),
        expectedOwnerRevision: 1,
        bookingId: b.bookingId,
        expectedRevision: b.revision,
      });
      const time = (instant: string) =>
        admin.query('UPDATE public.booking_test_clock SET instant=$1', [
          instant,
        ]);
      const available = async (
        ids: number[],
        window: readonly [string, string] = MORNING,
        quantity: string | null = null,
        client = left,
      ) =>
        (
          await client.query<{ a: Answer }>(
            'SELECT platform.booking_availability($1,$2,$3,$4::uuid[],$5,$6,$7) AS a',
            [
              release,
              1,
              'example.booking:query.availability',
              ids.map(resource),
              window[0],
              window[1],
              quantity,
            ],
          )
        ).rows[0]!.a;
      const only = async (n: number, window?: readonly [string, string]) =>
        (await available([n], window)).resources[0]!;

      await t.test(
        'a pool of three with two committed in the window returns one, and a hold counts as taken',
        async () => {
          await call(
            'setCapacity',
            {
              recordId: resource(60),
              expectedOwnerRevision: 1,
              resourceId: resource(60),
              quantity: '3',
              reason: 'three units',
              expectedRevision: 0,
            },
            'pool',
          );
          assert.equal(
            (await only(60)).available,
            '3.00',
            'the pool ignored its dated capacity',
          );
          for (const n of [10, 12])
            await call(
              'confirm',
              terms(n, await call('hold', hold(n, 60, '09:00-11:00'), 'pool')),
              'pool',
            );
          const pool = (await available([60], MORNING, '1')).resources[0]!;
          assert.equal(pool.kind, 'pool');
          assert.equal(
            pool.available,
            '1.00',
            'the pool reported committed units as free',
          );
          assert.equal(pool.fits, true);
          assert.equal(
            (await available([60], MORNING, '2')).resources[0]!.fits,
            false,
          );
          // An unconfirmed hold on the second hour is taken for that hour only.
          const held = await call('hold', hold(14, 60, '10:00-11:00'), 'pool');
          const partly = await only(60);
          assert.equal(
            partly.available,
            '0.00',
            'a live hold was read as free',
          );
          assert.deepEqual(
            partly.segments.map((s) => s.remaining),
            ['1.00', '0.00'],
          );
          assert.equal(partly.segments[1]!.start, '2030-02-11T17:00:00+00:00');
          await call('cancel', terms(14, held), 'pool');
          assert.equal(
            (await only(60)).available,
            '1.00',
            'a cancelled hold still took capacity',
          );
        },
      );

      await t.test(
        'of three units with two committed, only the third is free, and a cancelled commitment frees its unit',
        async () => {
          // A claim outside the window registers the third unit and blocks nothing.
          await call('hold', hold(24, 63, '13:00-14:00'));
          const committed: Result[] = [];
          for (const [n, r] of [
            [20, 61],
            [22, 62],
          ] as const)
            committed.push(
              await call(
                'confirm',
                terms(n, await call('hold', hold(n, r, '09:00-11:00'))),
              ),
            );
          const answer = await available([61, 62, 63]);
          assert.deepEqual(
            answer.resources.filter((r) => r.fits).map((r) => r.recordId),
            [resource(63)],
          );
          assert.deepEqual(
            answer.resources.map((r) => r.recordId),
            [61, 62, 63].map(resource).sort(),
          );
          // An adjacent window is free: [start, end) leaves 11:00 open.
          assert.equal(
            (await only(61, ['2030-02-11T18:00:00Z', '2030-02-11T19:00:00Z']))
              .fits,
            true,
          );
          await call('cancel', terms(22, committed[1]!));
          assert.equal(
            (await only(62)).fits,
            true,
            'a cancelled commitment still took its unit',
          );
        },
      );

      await t.test(
        'two companies in one tenant: the answer is anonymous and another company cannot read it',
        async () => {
          // company0's owner books company0's resource.
          const booked = await call('hold', hold(2, 53, '09:00-11:00'));
          const answer = await available([53]);
          assert.equal(
            answer.resources[0]!.fits,
            false,
            'a held company record was read as free',
          );
          const text = JSON.stringify(answer);
          for (const secret of [booked.bookingId, owner(2), company0])
            assert.equal(
              text.includes(secret),
              false,
              'the answer leaked ' + secret,
            );
          // A company0 dispatcher sees the same busy answer.
          await as(reader, fixtureId('ordinary'));
          assert.equal(
            (await available([53], MORNING, null, reader)).resources[0]!.fits,
            false,
          );
          // It holds the resource read tenant-wide but availability only in company0.
          await assert.rejects(
            available([52], MORNING, null, reader),
            /booking\.endpointUnavailable/,
            'a company0 reader saw company1 availability',
          );
          // A company1-only reader is refused company0's record, alone or among its own.
          await as(reader, fixtureId('scoped'));
          // Its own never-booked record: one type declares unit and pool, so
          // an unregistered record errs toward busy.
          const own = (await available([52], MORNING, null, reader))
            .resources[0]!;
          assert.deepEqual(
            [own.kind, own.available, own.fits],
            [null, '0', false],
          );
          await assert.rejects(
            available([53], MORNING, null, reader),
            /booking\.endpointUnavailable/,
            'a company1 reader saw company0 availability',
          );
          await assert.rejects(
            available([52, 53], MORNING, null, reader),
            /booking\.endpointUnavailable/,
          );
          // A reader holding neither read is refused.
          await as(reader, fixtureId('archiver'));
          await assert.rejects(
            available([53], MORNING, null, reader),
            /booking\.endpointUnavailable/,
          );
          await as(reader, principal);
        },
      );

      await t.test(
        'a hold expires at its deadline even before the sweeper runs',
        async () => {
          const held = await call('hold', hold(30, 66, '09:00-11:00'));
          const deadline = new Date(held.deadline);
          await time(new Date(deadline.getTime() - 1).toISOString());
          assert.equal(
            (await only(66)).fits,
            false,
            'a live hold before its deadline was read as free',
          );
          await time(deadline.toISOString());
          assert.equal(
            (await only(66)).fits,
            true,
            'a hold at its deadline was still read as taken',
          );
          assert.equal(
            (await available([66])).asOf,
            '2030-02-10T18:15:00+00:00',
          );
        },
      );

      await t.test(
        'overdue possession stays taken after its planned end',
        async () => {
          await time('2030-02-11T15:00Z');
          const held = await call('holdTracked', hold(40, 64, '10:00-11:00'));
          const confirmed = await call('confirm', terms(40, held));
          await time('2030-02-11T17:00Z');
          assert.equal(
            (await call('start', terms(40, confirmed))).state,
            'inUse',
          );
          await time('2030-02-11T18:30Z');
          const later = await only(64, [
            '2030-02-11T19:00:00Z',
            '2030-02-11T20:00:00Z',
          ]);
          assert.equal(later.fits, false, 'an overdue unit was read as free');
          assert.equal(later.available, '0');
        },
      );

      await t.test(
        'the read refuses an unbounded or malformed request',
        async () => {
          await assert.rejects(
            available([61], ['2030-02-11T18:00:00Z', '2030-02-11T18:00:00Z']),
            /booking\.invalidAvailabilityWindow/,
          );
          await assert.rejects(
            available([61], ['2030-01-01T00:00:00Z', '2031-03-01T00:00:00Z']),
            /booking\.invalidAvailabilityWindow/,
          );
          await assert.rejects(
            available([61, 61]),
            /booking\.invalidAvailabilityWindow/,
          );
          await assert.rejects(
            left.query(
              'SELECT platform.booking_availability($1,$2,$3,$4::uuid[],$5,$6,NULL)',
              [
                release,
                1,
                'example.booking:query.usage',
                [resource(61)],
                ...MORNING,
              ],
            ),
            /booking\.endpointUnavailable/,
          );
        },
      );

      await t.test(
        'class demand shares the unit diaries and dispatchers serialize on the last member',
        async () => {
          await admin.query(
            await readFile(
              'test/fixtures/booking-class-reservation.sql',
              'utf8',
            ),
          );
          const classId = resource(70);
          const unitNumbers = [71, 72, 73];
          const unitIds = unitNumbers.map(resource);
          const tomorrow = ['2030-02-12T16:00Z', '2030-02-12T18:00Z'] as const;
          const claim = (
            n: number,
            r = 70,
            quantity = '1',
            hours = '09:00-11:00',
          ) =>
            call(
              'hold',
              { ...hold(n, r, hours, quantity), interval: local(hours, '12') },
              r === 70 ? 'pool' : 'unit',
            );
          // The probe reuses the released quantity writer and its two stored endpoints.
          // Give the class a real company so the BOOKING-2 read exercises company grants.
          await admin.query(
            'UPDATE north_star_module.test_booking_resources SET legal_entity_id=$1 WHERE record_id=ANY($2::uuid[])',
            [company0, [classId, ...unitIds]],
          );
          const capacity = await call(
            'setCapacity',
            {
              recordId: classId,
              expectedOwnerRevision: 1,
              resourceId: classId,
              expectedRevision: 0,
              quantity: '3',
              reason: 'three registered members',
            },
            'pool',
          );
          assert.equal(capacity.revision, 1);
          const {
            rows: [diary],
          } = await admin.query<{ resource_key: string }>(
            'SELECT resource_key FROM platform.booking_resources WHERE record_id=$1',
            [classId],
          );
          const classKey = diary!.resource_key;
          // Use record IDs as the three diary keys so a returned pin identifies its member.
          await admin.query(
            `WITH units AS (
            INSERT INTO platform.booking_resources(tenant_id,environment_id,resource_key,entity_id,company_id,record_id,kind,unit,quantity_scale)
              SELECT tenant_id,environment_id,record_id,'example.booking:entity.asset',legal_entity_id,record_id,'unit','each',0
                FROM north_star_module.test_booking_resources WHERE record_id=ANY($2::uuid[]) RETURNING resource_key)
            INSERT INTO booking_class_probe.members SELECT $1,resource_key FROM units`,
            [classKey, unitIds],
          );
          await as(admin, principal);
          const free = async () =>
            (
              await admin.query<{ remaining: number }>(
                "SELECT booking_class_probe.availability($1,1,'example.booking:query.availability',$2,tstzrange($3,$4,'[)')) AS remaining",
                [release, classKey, ...tomorrow],
              )
            ).rows[0]!.remaining;
          assert.equal(await free(), 3);
          await as(admin, fixtureId('scoped'));
          await assert.rejects(free(), /booking\.endpointUnavailable/u);
          await as(admin, principal);
          const first = await claim(50);
          const second = await claim(54);
          assert.equal(
            await free(),
            1,
            'unassigned class places were reported free',
          );
          await claim(56, 71);
          assert.equal(
            await free(),
            0,
            'direct and anonymous demand did not share capacity',
          );
          await assert.rejects(claim(58, 72), /booking\.classCapacityTaken/u);
          await assert.rejects(claim(58), /booking\.classCapacityTaken/u);

          const assign = async (
            client: PoolClient,
            fact: Result,
            unit?: string,
          ) =>
            (
              await client.query<{ chosen: string }>(
                'SELECT booking_class_probe.assign($1,$2,$3) AS chosen',
                [fact.bookingId, fact.revision, unit ?? null],
              )
            ).rows[0]!.chosen;
          await assert.rejects(
            assign(admin, first, unitIds[0]),
            /booking\.classUnitTaken/u,
          );
          await assert.rejects(
            assign(reader, first),
            /permission denied for schema booking_class_probe/u,
          );
          // Only fixture-owner sessions may exercise the unpublished assignment transition.
          await reader.query('RESET ROLE');
          const readerPid = (
            await reader.query<{ pid: number }>(
              'SELECT pg_backend_pid() AS pid',
            )
          ).rows[0]!.pid;
          // Take the winner's locks in a transaction. Observe the other backend actually
          // waiting, commit, then check both the loser's diagnostic and the persisted pins.
          const race = async (
            winner: Result,
            loser: Result,
            requested: string | undefined,
            diagnostic: RegExp,
          ) => {
            await admin.query('BEGIN');
            let contender:
              Promise<{ chosen?: string; error?: unknown }> | undefined;
            let finished = false;
            try {
              const chosen = await assign(admin, winner, requested);
              contender = assign(reader, loser, chosen)
                .then(
                  (value) => ({ chosen: value }),
                  (error: unknown) => ({ error }),
                )
                .finally(() => {
                  finished = true;
                });
              const deadline = performance.now() + 10000;
              let waiting = false;
              while (!finished && !waiting && performance.now() < deadline) {
                waiting = (
                  await admin.query<{ waiting: boolean }>(
                    'SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS waiting',
                    [readerPid],
                  )
                ).rows[0]!.waiting;
                if (!waiting)
                  await new Promise((resolve) => setTimeout(resolve, 10));
              }
              await admin.query('COMMIT');
              const other = await contender;
              assert.ok(
                waiting,
                'dispatchers did not serialize on the member diaries',
              );
              assert.match(String(other.error), diagnostic);
              return chosen;
            } finally {
              await admin.query('ROLLBACK');
              await contender;
            }
          };
          // Different claims request the same free member. An unassigned alternative
          // remains for the losing claim. The second race has just one place and unit left.
          const assigned = await race(
            first,
            second,
            undefined,
            /booking\.classUnitTaken/u,
          );
          assert.ok(unitIds.slice(1).includes(assigned));
          assert.equal(
            await free(),
            0,
            'assignment charged the same demand twice',
          );
          const last = unitIds.find(
            (id) => id !== unitIds[0] && id !== assigned,
          )!;
          assert.equal(
            await race(second, second, last, /booking\.staleRevision/u),
            last,
          );
          const pins = (
            await admin.query<{ booking_id: string; unit_key: string }>(
              'SELECT booking_id,unit_key FROM booking_class_probe.pins',
            )
          ).rows;
          assert.deepEqual(
            new Map(pins.map((p) => [p.booking_id, p.unit_key])),
            new Map([
              [first.bookingId, assigned],
              [second.bookingId, last],
            ]),
          );
          assert.equal(pins.length, 2);
          assert.equal(await free(), 0);

          // No single extra unit can cover 12–14. A is taken throughout and
          // the two others are taken on opposite halves. Every instant has one free.
          await claim(60, 71, '1', '12:00-14:00');
          await claim(62, 72, '1', '12:00-13:00');
          await claim(64, 73, '1', '13:00-14:00');
          await assert.rejects(
            claim(66, 70, '1', '12:00-14:00'),
            /booking\.classCapacityTaken/u,
          );
          // One quantity-three claim blocks a later direct writer on any member.
          await claim(68, 70, '3', '14:00-15:00');
          await assert.rejects(
            claim(74, 73, '1', '14:00-15:00'),
            /booking\.classCapacityTaken/u,
          );
        },
      );
    } finally {
      issuer.release();
      reader.release();
      left.release();
      admin.release();
    }
  });
});
