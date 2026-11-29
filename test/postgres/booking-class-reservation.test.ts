// G19-CLASS-RESERVATION: reserve N places of a class now, name the units later. Every
// claim, pin, membership edit and outage goes through the released writer
// (platform.booking_apply); every read is the released availability routine.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { bookingServiceUse } from '../../packages/canonical-model/src/booking.js';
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
  staff = fixtureId('staff'),
  release = fixtureId('release');
const owner = (n: number) => fixtureId('owner' + String(n));
const resource = (n: number) => fixtureId('resource' + String(n));
const company0 = fixtureId('company0'),
  company1 = fixtureId('company1');
// Local America/Denver wall time on 2030-02-<day>.
const local = (time: string, day = '12') => ({
  kind: 'time',
  start: `2030-02-${day}T` + time.slice(0, 5),
  end: `2030-02-${day}T` + time.slice(6),
});
const utc = (time: string, day = '12') =>
  [
    `2030-02-${day}T${String(Number(time.slice(0, 2)) + 7).padStart(2, '0')}:${time.slice(3, 5)}Z`,
    `2030-02-${day}T${String(Number(time.slice(6, 8)) + 7).padStart(2, '0')}:${time.slice(9, 11)}Z`,
  ] as const;
interface Result {
  bookingId: string;
  revision: number;
  state: string;
  refused?: string;
  placeId?: string;
  unitId?: string;
  shortPlaces?: number;
}
interface Entry {
  recordId: string;
  kind: string;
  available: string;
  fits: boolean;
  conflict?: boolean;
  limit?: boolean;
  rotating?: boolean;
  classMember?: boolean;
  freeUnits?: { start: string; end: string; free: string }[];
}

// Each scenario runs alone on its own database, so a control's red names one test.
const run = async (only: string): Promise<void> => {
  await withEphemeralPostgres('booking-class', async ({ pool }) => {
    const admin = await pool.connect(),
      left = await pool.connect(),
      right = await pool.connect(),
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
      for (const client of [left, right]) {
        await client.query('SET ROLE north_star_runtime');
        await as(client, staff);
      }
      let who = staff;
      // One released command. Every verb except a hold carries an exact approval.
      const apply = async (
        verb: string,
        args: object,
        kind = 'class',
        client = left,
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
              who,
              release,
              1,
              action,
              key,
              args,
              'UI',
            ],
          );
        }
        const { rows } = await client.query<{ result: Result }>(
          'SELECT platform.booking_apply($1,$6,$2,$3,$4,$5) AS result',
          [
            release,
            action,
            key,
            args,
            {
              executionPrincipal: { kind: 'HUMAN', principalId: who },
              requestId: requests.get(client),
              channel: 'UI',
              policyVersion: policy,
              approvalGrantId: grantId,
            },
            1,
          ],
        );
        return rows[0]!.result;
      };
      const ok = async (
        verb: string,
        args: object,
        kind = 'class',
        client = left,
      ) => {
        const result = await apply(verb, args, kind, client);
        assert.ok(!result.refused, `${verb}: ${String(result.refused)}`);
        return result;
      };
      const hold = (n: number, r: number, time: string, quantity = '1') => ({
        recordId: owner(n),
        expectedOwnerRevision: 1,
        resourceId: resource(r),
        expectedRevision: 0,
        quantity,
        interval: local(time),
      });
      const terms = (n: number, b: Result) => ({
        recordId: owner(n),
        expectedOwnerRevision: 1,
        bookingId: b.bookingId,
        expectedRevision: b.revision,
      });
      const assign = (n: number, b: Result, unit?: number, from?: number) => ({
        ...terms(n, b),
        ...(unit === undefined ? {} : { resourceId: resource(unit) }),
        ...(from === undefined ? {} : { fromResourceId: resource(from) }),
        reason: 'dispatch',
      });
      const revisions = new Map<number, number>();
      const member = async (verb: string, cls: number, unit: number) => {
        const result = await apply(verb, {
          recordId: resource(cls),
          expectedOwnerRevision: 1,
          resourceId: resource(unit),
          expectedRevision: revisions.get(cls) ?? 0,
          reason: 'fleet change',
        });
        if (!result.refused) revisions.set(cls, (revisions.get(cls) ?? 0) + 1);
        return result;
      };
      const read = async (
        ids: number[],
        window: readonly [string, string],
        client = left,
      ) =>
        (
          await client.query<{
            a: { schemaVersion: string; resources: Entry[] };
          }>(
            'SELECT platform.booking_availability($1,1,$2,$3::uuid[],$4,$5,NULL) AS a',
            [
              release,
              'example.booking:query.availability',
              ids.map(resource),
              ...window,
            ],
          )
        ).rows[0]!.a;
      const one = async (r: number, window: readonly [string, string]) =>
        (await read([r], window)).resources[0]!;
      const places = async (claim: string) =>
        (
          await admin.query<{
            booking_id: string;
            record_id: string;
            kind: string;
            state: string;
          }>(
            `SELECT p.booking_id,d.record_id,p.kind,p.state FROM platform.booking_commitments p
               JOIN platform.booking_resources d USING (resource_key) WHERE p.parent_id=$1 ORDER BY p.booking_id`,
            [claim],
          )
        ).rows;
      const clock = (instant: string) =>
        admin.query('UPDATE public.booking_test_clock SET instant=$1', [
          instant,
        ]);
      const MORNING = utc('09:00-11:00');

      if (
        only ===
        'class places consume member capacity once, and a pinned unit is taken on its own diary'
      )
        await (async () => {
          for (const unit of [71, 72, 73])
            assert.ok(!(await member('addMember', 70, unit)).refused);
          const fresh = await read([70], MORNING);
          assert.equal(fresh.schemaVersion, 'booking.availability/v2');
          assert.equal(fresh.resources[0]!.kind, 'class');
          assert.equal(fresh.resources[0]!.available, '3');
          const claim = await ok('hold', hold(2, 70, '09:00-11:00', '2'));
          assert.equal(
            (await one(70, MORNING)).available,
            '1',
            'unnamed class places were reported free',
          );
          // A direct booking of a member shares the same capacity.
          await ok('hold', hold(4, 71, '09:00-11:00'), 'unit');
          assert.equal((await one(70, MORNING)).available, '0');
          // F6: C's own diary is empty, but the class needs it.
          const c = await one(73, MORNING);
          assert.equal(c.classMember, true);
          assert.equal(c.fits, false, 'a member the class needs read as free');
          assert.equal(
            (await apply('hold', hold(6, 72, '09:00-11:00'), 'unit')).refused,
            'booking.classCapacityTaken',
            'direct and anonymous demand did not share capacity',
          );
          assert.equal(
            (await apply('hold', hold(8, 70, '09:00-11:00'))).refused,
            'booking.classCapacityTaken',
          );
          // A taken unit cannot be named; an automatic pick names a free member.
          assert.equal(
            (await apply('assignUnit', assign(2, claim, 71))).refused,
            'booking.classUnitTaken',
          );
          const pinned = await ok('assignUnit', assign(2, claim));
          assert.ok([resource(72), resource(73)].includes(pinned.unitId!));
          const [pin] = await places(claim.bookingId);
          assert.equal(pin!.kind, 'unit');
          assert.equal(pin!.record_id, pinned.unitId);
          assert.equal(pin!.booking_id, pinned.placeId);
          assert.equal(
            (await one(70, MORNING)).available,
            '0',
            'assignment charged the same demand twice',
          );
          // F1: the pinned unit's own diary shows it taken.
          const pinnedNumber = pinned.unitId === resource(72) ? 72 : 73;
          assert.equal((await one(pinnedNumber, MORNING)).available, '0');
          // A place is moved only by the class commands.
          assert.equal(
            (
              await apply(
                'cancel',
                {
                  recordId: owner(2),
                  expectedOwnerRevision: 1,
                  bookingId: pinned.placeId,
                  expectedRevision: pinned.revision,
                  reason: 'bypass',
                },
                'unit',
              )
            ).refused,
            'booking.classPlaceOperationRequired',
            'a unit command released a class place',
          );
          const confirmed = await ok('confirm', terms(2, pinned));
          assert.equal((await places(claim.bookingId))[0]!.state, 'confirmed');
          // Owner usage and billing read one booking of quantity two.
          const { rows } = await left.query<{ usage: unknown }>(
            'SELECT platform.booking_owner_usage($1,1,$2,$3,$4,$5,NULL,NULL,128) AS usage',
            [
              release,
              'example.booking:query.usage',
              owner(2),
              '2030-02-12T00:00Z',
              '2030-02-13T00:00Z',
            ],
          );
          const usage = rows[0]!.usage as {
            bookings: { bookingId: string; quantity: string }[];
          };
          assert.deepEqual(
            usage.bookings.map((b) => [b.bookingId, b.quantity]),
            [[claim.bookingId, '2']],
            'owner usage counted a class place as its own booking',
          );
          assert.equal(bookingServiceUse(usage).engagements.length, 1);
          // F2: an unpinned member the class still needs cannot leave or be archived.
          const free = pinnedNumber === 72 ? 73 : 72;
          assert.equal(
            (await member('removeMember', 70, free)).refused,
            'booking.classCapacityTaken',
          );
          await admin.query('SET ROLE north_star_module_runtime');
          try {
            await admin.query(
              "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
              [tenant, environment, staff],
            );
            await assert.rejects(
              admin.query(
                'SELECT north_star_internal.require_record_archivable($1,$2)',
                ['example.booking:entity.asset', resource(free)],
              ),
              /booking\.classMemberActive/u,
              'an unpinned member was archived under a promise',
            );
          } finally {
            await admin.query('RESET ROLE');
          }
          // Cancelling the claim releases its place; the member may then leave.
          await ok('cancel', { ...terms(2, confirmed), reason: 'done' });
          assert.equal((await places(claim.bookingId))[0]!.state, 'cancelled');
          assert.ok(!(await member('removeMember', 70, free)).refused);
        })();

      if (
        only ===
        'company rule: a class picks and counts only members the owner may use'
      )
        await (async () => {
          // A shared class with one member in each company of the same tenant.
          await admin.query(
            'UPDATE north_star_module.test_booking_resources SET legal_entity_id=$1 WHERE record_id=$2',
            [company0, resource(41)],
          );
          await admin.query(
            'UPDATE north_star_module.test_booking_resources SET legal_entity_id=$1 WHERE record_id=$2',
            [company1, resource(42)],
          );
          for (const unit of [41, 42])
            assert.ok(!(await member('addMember', 40, unit)).refused);
          // A company0-scoped dispatcher, booking for company0 owners.
          who = fixtureId('ordinary');
          await as(left, who);
          try {
            const first = await ok('hold', hold(10, 40, '09:00-11:00'));
            const pick = await ok('assignUnit', assign(10, first));
            assert.equal(
              pick.unitId,
              resource(41),
              "an automatic pick handed another company's unit",
            );
            assert.equal(
              (await apply('hold', hold(12, 40, '09:00-11:00'))).refused,
              'booking.classCapacityTaken',
              "another company's member was counted as capacity",
            );
            const second = await ok('hold', hold(14, 40, '13:00-14:00'));
            // The released writer's company rule refuses the other company's unit by name.
            await assert.rejects(
              apply('assignUnit', assign(14, second, 42)),
              /booking\.endpointUnavailable/u,
            );
          } finally {
            who = staff;
            await as(left, who);
          }
          // A company1 owner may use company1's member.
          assert.ok(
            !(await apply('hold', hold(11, 40, '09:00-11:00'))).refused,
          );
        })();

      if (
        only ===
        'an outage records, releases the places on its unit and marks the unhomed one short'
      )
        await (async () => {
          for (const unit of [31, 32, 33])
            assert.ok(!(await member('addMember', 30, unit)).refused);
          const claims: Result[] = [];
          for (const [n, unit] of [
            [20, 31],
            [22, 32],
            [24, 33],
          ] as const) {
            const claim = await ok('hold', hold(n, 30, '09:00-11:00'));
            claims.push(await ok('assignUnit', assign(n, claim, unit)));
          }
          const outage = await ok('recordOutage', {
            recordId: owner(26),
            expectedOwnerRevision: 1,
            resourceId: resource(32),
            expectedRevision: 0,
            interval: local('08:00-12:00'),
            reason: 'hydraulic leak',
          });
          assert.equal(outage.state, 'confirmed');
          assert.equal(
            outage.shortPlaces,
            1,
            'an unhomed place was not marked short',
          );
          assert.equal(
            (await places(claims[1]!.bookingId))[0]!.state,
            'cancelled',
          );
          const answer = await one(30, MORNING);
          assert.equal(answer.available, '0');
          assert.equal(
            answer.conflict,
            true,
            'a short promise read as healthy',
          );
          // A fourth member re-admits the short place by assignment.
          assert.ok(!(await member('addMember', 30, 34)).refused);
          const { rows } = await admin.query<{ revision: number }>(
            'SELECT revision FROM platform.booking_commitments WHERE booking_id=$1',
            [claims[1]!.bookingId],
          );
          const readmitted = await ok(
            'assignUnit',
            assign(22, { ...claims[1]!, revision: rows[0]!.revision }, 34),
          );
          assert.equal(readmitted.shortPlaces, 0);
          assert.equal((await one(30, MORNING)).conflict, false);
        })();

      if (
        only ===
        'admission closes the component over places and reports rotating segments'
      )
        await (async () => {
          for (const unit of [53, 54])
            assert.ok(!(await member('addMember', 50, unit)).refused);
          await ok('hold', hold(30, 53, '09:00-10:00'), 'unit');
          await ok('hold', hold(32, 54, '12:00-13:00'), 'unit');
          await ok('hold', hold(34, 50, '09:00-11:00'));
          await ok('hold', hold(36, 50, '10:00-12:00'));
          // Every instant 11-13 shows at most two of two taken, yet no unit serves 11-13.
          assert.equal(
            (await apply('hold', hold(38, 50, '11:00-13:00'))).refused,
            'booking.classCapacityTaken',
            'a per-instant count promised a unit nobody can deliver',
          );
          // A 12-14 busy, B 12-13, C 13-14: one free member in each half, none throughout.
          for (const unit of [56, 57, 58])
            assert.ok(!(await member('addMember', 55, unit)).refused);
          await ok('hold', hold(40, 56, '12:00-14:00'), 'unit');
          await ok('hold', hold(42, 57, '12:00-13:00'), 'unit');
          await ok('hold', hold(44, 58, '13:00-14:00'), 'unit');
          const rotating = await one(55, utc('12:00-14:00'));
          assert.equal(rotating.available, '0');
          assert.equal(rotating.rotating, true);
          assert.deepEqual(
            rotating.freeUnits!.map((s) => s.free),
            ['1'],
          );
        })();

      if (
        only ===
        'two dispatchers serialize on the class row; a due claim releases its places'
      )
        await (async () => {
          for (const unit of [61, 62])
            assert.ok(!(await member('addMember', 60, unit)).refused);
          const a = await ok('hold', hold(50, 60, '15:00-16:00'));
          const b = await ok('hold', hold(52, 60, '15:00-16:00'));
          const rightPid = (
            await right.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
          ).rows[0]!.pid;
          await left.query('BEGIN');
          let contender: Promise<Result | Error> | undefined;
          try {
            await ok('assignUnit', assign(50, a, 61));
            contender = apply(
              'assignUnit',
              assign(52, b, 61),
              'class',
              right,
            ).catch((error: unknown) => error as Error);
            const deadline = performance.now() + 10000;
            let waiting = false;
            while (!waiting && performance.now() < deadline) {
              waiting = (
                await admin.query<{ waiting: boolean }>(
                  'SELECT cardinality(pg_blocking_pids($1))>0 AS waiting',
                  [rightPid],
                )
              ).rows[0]!.waiting;
              if (!waiting) await new Promise((r) => setTimeout(r, 10));
            }
            assert.ok(
              waiting,
              'dispatchers did not serialize on the class row',
            );
            await left.query('COMMIT');
          } finally {
            await left.query('ROLLBACK');
          }
          const lost = await contender!;
          assert.equal((lost as Result).refused, 'booking.classUnitTaken');
          assert.equal((await places(a.bookingId)).length, 1);
          assert.equal((await places(b.bookingId)).length, 0);
          // The hold lapses: the next writer on the member expires the claim and its place.
          await clock('2030-02-10T19:00Z');
          await ok('hold', hold(54, 61, '15:00-16:00'), 'unit');
          assert.equal((await places(a.bookingId))[0]!.state, 'cancelled');
        })();
      if (
        only ===
        'a named place moves, releases, hands over and returns with its claim, and a plain shortfall is proven'
      )
        await (async () => {
          for (const unit of [46, 47, 48])
            assert.ok(!(await member('addMember', 45, unit)).refused);
          const claim = await ok(
            'holdTracked',
            hold(60, 45, '09:00-11:00', '2'),
          );
          let at = await ok('assignUnit', assign(60, claim, 46));
          // Move the place from 46 to 47, then release it.
          at = await ok('assignUnit', assign(60, at, 47, 46));
          assert.equal(at.unitId, resource(47));
          assert.deepEqual(
            (await places(claim.bookingId)).map((p) => p.state).sort(),
            ['cancelled', 'hold'],
          );
          at = await ok('releaseUnit', {
            ...terms(60, at),
            resourceId: resource(47),
            reason: 'reassign',
          });
          assert.equal(
            (await places(claim.bookingId)).filter(
              (p) => p.state !== 'cancelled',
            ).length,
            0,
            'a released place stayed on its unit',
          );
          at = await ok('assignUnit', assign(60, at, 46));
          at = await ok('assignUnit', assign(60, at, 48));
          // Lengthening the claim carries its named units with it.
          at = await ok('changeInterval', {
            ...terms(60, at),
            interval: local('09:00-12:00'),
          });
          assert.equal(
            (await apply('hold', hold(62, 46, '11:00-12:00'), 'unit')).refused,
            'booking.noLongerAvailable',
            'a lengthened claim left its named unit free',
          );
          at = await ok('confirm', terms(60, at));
          // Hand over both named units at 09:30 and take them back at 10:30.
          await clock('2030-02-12T16:30Z');
          at = await ok('start', terms(60, at));
          assert.deepEqual(
            (await places(claim.bookingId))
              .filter((p) => p.state !== 'cancelled')
              .map((p) => p.state),
            ['inUse', 'inUse'],
          );
          await clock('2030-02-12T17:30Z');
          at = await ok('return', { ...terms(60, at), reason: 'back' });
          assert.equal(at.state, 'returned');
          const { rows } = await left.query<{ usage: unknown }>(
            'SELECT platform.booking_owner_usage($1,1,$2,$3,$4,$5,NULL,NULL,128) AS usage',
            [
              release,
              'example.booking:query.usage',
              owner(60),
              '2030-02-12T00:00Z',
              '2030-02-13T00:00Z',
            ],
          );
          const snapshot = bookingServiceUse(rows[0]!.usage);
          assert.equal(snapshot.engagements.length, 1);
          assert.deepEqual(
            snapshot.engagements[0]!.legs.map((l) => l.quantity),
            ['2'],
            'a class handover was billed per named unit',
          );
          // Nine interchangeable members: the tenth place is proven missing, not a search limit.
          const nine = [1, 2, 3, 4, 5, 6, 7, 8, 9];
          for (const unit of nine)
            assert.ok(!(await member('addMember', 20, unit)).refused);
          await ok('hold', hold(64, 20, '13:00-14:00', '5'));
          const answer = await one(20, utc('13:00-14:00'));
          assert.equal(
            answer.available,
            '4',
            'unnamed places were read as free in a large class',
          );
          assert.equal(answer.limit, false);
          assert.equal(
            (await apply('hold', hold(66, 20, '13:00-14:00', '5'))).refused,
            'booking.classCapacityTaken',
          );
        })();
    } finally {
      issuer.release();
      right.release();
      left.release();
      admin.release();
    }
  });
};

for (const name of [
  'class places consume member capacity once, and a pinned unit is taken on its own diary',
  'company rule: a class picks and counts only members the owner may use',
  'an outage records, releases the places on its unit and marks the unhomed one short',
  'admission closes the component over places and reports rotating segments',
  'two dispatchers serialize on the class row; a due claim releases its places',
  'a named place moves, releases, hands over and returns with its claim, and a plain shortfall is proven',
])
  test(name, () => run(name));
