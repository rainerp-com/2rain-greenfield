// postgres-suite: postgres-178 (estimate 12 s)
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  openStaffHousekeeping,
  staffHousekeeping,
} from '../../apps/api/src/staff-housekeeping.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const id = (label: string) =>
  createHash('md5')
    .update(label)
    .digest('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');

// SIGNIN-CARE-1: the pieces the staff worker runs when its deployment names
// them, on a database that holds two companies' environments. `''` is this
// deployment's own; `other-` is somebody else's in the same database.
test('named housekeeping works for its own environment, and one failure stops nothing else', async (t) => {
  await withEphemeralPostgres(
    'staff-housekeeping-work',
    async ({ pool, connection }) => {
      const admin = await pool.connect();
      const keepers: ReturnType<typeof openStaffHousekeeping>[] = [];
      try {
        await runMigrations(admin, await loadMigrations('db/migrations'));
        const fixture = await readFile(
          'test/fixtures/booking-commitments.sql',
          'utf8',
        );
        await admin.query(fixture);
        // The same released design in the other environment, its rows its own.
        const again = fixture
          .slice(fixture.indexOf('DO $fixture$'))
          .replaceAll("md5('", "md5('other-")
          .replaceAll("'booking')", "'booking-other')")
          .replaceAll(
            'FROM north_star_module.test_booking_owners;',
            'FROM north_star_module.test_booking_owners WHERE tenant_id=t;',
          )
          // Release artifacts are stored by content: give these their own.
          .replaceAll("repeat('a',64)", "repeat('e',64)")
          .replaceAll(
            "convert_to(family,'UTF8')",
            "convert_to('other-'||family,'UTF8')",
          )
          .replaceAll(
            'chunk := encode(',
            "payload := payload||jsonb_build_object('other',true); chunk := encode(",
          );
        await admin.query(again);
        await admin.query(
          await readFile('test/fixtures/discussion-inbox-channel.sql', 'utf8'),
        );
        for (const place of ['', 'other-'])
          await seedBusinessCalendar(admin, {
            tenantId: id(place + 'tenant'),
            timeZone: 'America/Denver',
            boundary: '08:00',
          });

        const request = randomUUID();
        const scoped = (place: string, role: string) =>
          `SET LOCAL ROLE ${role}; SET LOCAL north_star.tenant_id='${id(place + 'tenant')}'; SET LOCAL north_star.environment_id='${id(place + 'env')}'; SET LOCAL north_star.principal_id='${id(place + 'staff')}'; SET LOCAL north_star.request_id='${request}'`;
        const within = async <T>(
          place: string,
          role: string,
          run: () => Promise<T>,
        ) => {
          await admin.query('BEGIN');
          try {
            await admin.query(scoped(place, role));
            const result = await run();
            await admin.query('COMMIT');
            return result;
          } catch (error) {
            await admin.query('ROLLBACK');
            throw error;
          }
        };
        /** A hold on one asset for one visit, as the ERP takes it. */
        const hold = async (place: string, n: number) => {
          const policy = (
            await admin.query<{ v: string }>(
              'SELECT policy_version::text AS v FROM platform.current_policy_epochs WHERE tenant_id=$1',
              [id(place + 'tenant')],
            )
          ).rows[0]!.v;
          const { rows } = await within(place, 'north_star_runtime', () =>
            admin.query<{ result: { bookingId: string; refused?: string } }>(
              'SELECT platform.booking_apply($1,1,$2,$3,$4,$5) AS result',
              [
                id(place + 'release'),
                'example.booking:operation.hold_unit',
                randomUUID(),
                {
                  recordId: id(place + 'owner' + String(n)),
                  expectedOwnerRevision: 1,
                  resourceId: id(place + 'resource' + String(n)),
                  expectedRevision: 0,
                  quantity: '1',
                  interval: {
                    kind: 'time',
                    start: '2030-02-11T09:00',
                    end: '2030-02-11T10:00',
                  },
                },
                {
                  executionPrincipal: {
                    kind: 'HUMAN',
                    principalId: id(place + 'staff'),
                  },
                  requestId: request,
                  channel: 'UI',
                  policyVersion: 'northstar.current-policy/' + policy,
                },
              ],
            ),
          );
          const { result } = rows[0]!;
          assert.equal(result.refused, undefined);
          return result.bookingId;
        };
        const states = async (...bookings: string[]) =>
          (
            await admin.query<{ state: string }>(
              'SELECT state FROM platform.booking_commitments WHERE booking_id=ANY($1) ORDER BY array_position($1,booking_id)',
              [bookings],
            )
          ).rows.map(({ state }) => state);
        const time = (instant: string) =>
          admin.query('UPDATE public.booking_test_clock SET instant=$1', [
            instant,
          ]);
        /** One worker's life with these names; every pass is waited for. */
        const worker = (setting: string) => {
          const lines: string[] = [];
          const keeping = openStaffHousekeeping(
            staffHousekeeping(setting),
            { tenantId: id('tenant'), environmentId: id('env') },
            `postgresql://postgres@127.0.0.1:${String(connection.port)}/postgres`,
            undefined,
            (line) => lines.push(line),
            (error) => (error as Error).message,
            0,
          );
          keepers.push(keeping);
          return {
            lines,
            keeping,
            async pass() {
              const said = lines.length;
              keeping.start();
              await keeping.idle();
              return lines.slice(said).join('');
            },
          };
        };

        const old = await hold('', 1);
        const theirs = await hold('other-', 1);
        await time('2030-02-12T18:00Z');

        await t.test(
          'old bookings: the first pass counts them and ends none, now or later',
          async () => {
            const careful = worker('bookings@2026-12-23/8');
            assert.match(
              await careful.pass(),
              /STAFF_HOUSEKEEPING_BOOKINGS_WAITING \{"waiting":1,/u,
              'the first pass did not count this environment’s one old hold',
            );
            const second = await careful.pass();
            await careful.keeping.close();
            assert.deepEqual(
              await states(old, theirs),
              ['hold', 'hold'],
              'an old hold was ended though only counted',
            );
            assert.equal(second, '');
          },
        );

        await t.test(
          'accepted, they are ended here and nowhere else',
          async () => {
            const accepted = worker('bookings@2026-12-23/8,bookingBacklog');
            assert.match(
              await accepted.pass(),
              /"waiting":1,/u,
              'the accepted worker did not count exactly this environment’s one old hold',
            );
            assert.deepEqual(await states(old), ['hold']);
            const swept = await accepted.pass();
            await accepted.keeping.close();
            assert.deepEqual(
              await states(old, theirs),
              ['cancelled', 'hold'],
              'the sweep did not end exactly this environment’s hold',
            );
            assert.match(swept, /STAFF_HOUSEKEEPING \{"bookings":1\}/u);
          },
        );

        await t.test(
          'with nothing old, a later hold is ended without another word',
          async () => {
            await time('2030-02-10T18:00Z');
            const clean = worker('bookings@2026-12-23/8');
            assert.match(await clean.pass(), /"waiting":0,/u);
            const fresh = await hold('', 2);
            await time('2030-02-10T19:00Z');
            await clean.pass();
            await clean.keeping.close();
            assert.deepEqual(await states(fresh), ['cancelled']);
          },
        );

        await t.test(
          'a notice reaches the inbox; a refused piece is named and stops no other',
          async () => {
            const company = randomUUID();
            const person = randomUUID();
            const thread = randomUUID();
            await admin.query(
              `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
               VALUES ($1,$2,$3::uuid,sha256(convert_to($3::uuid::text,'UTF8')),'Staff','local','active')`,
              [id('tenant'), id('env'), person],
            );
            await admin.query(
              `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,principal_id,membership_id,legal_entity_id)
               VALUES($1,$2,$3,$4,gen_random_uuid(),$5)`,
              [id('tenant'), id('env'), id('role'), person, company],
            );
            await admin.query(
              `INSERT INTO platform.communication_threads(tenant_id,environment_id,company_id,thread_id,audience,primary_entity,primary_record,linked_records)
               VALUES($1,$2,$3,$4,'record','example.case:entity.case',gen_random_uuid(),'{}')`,
              [id('tenant'), id('env'), company, thread],
            );
            for (let n = 0; n < 3; n++) {
              const message = randomUUID();
              await admin.query(
                `INSERT INTO public.fixture_discussion_messages(tenant_id,environment_id,company_id,thread_id,message_id,author_id,mentions,parent_id,visible_to)
                 VALUES($1,$2,$3,$4,$5,$6,ARRAY[$7]::uuid[],NULL,ARRAY[$7]::uuid[])`,
                [
                  id('tenant'),
                  id('env'),
                  company,
                  thread,
                  message,
                  id('staff'),
                  person,
                ],
              );
              await within('', 'north_star_communication_operation', () =>
                admin.query(
                  'SELECT platform.enqueue_discussion_notice($1,$2,$3,$4)',
                  [company, thread, message, randomUUID()],
                ),
              );
            }
            await admin.query(
              'ALTER FUNCTION platform.booking_due_count() RENAME TO booking_due_count_away',
            );
            const both = worker(
              'bookings@2026-12-23/8,discussionNotices@2026-12-23/8,reversals@2026-12-23/9',
            );
            const said = await both.pass();
            await both.keeping.close();
            await admin.query(
              'ALTER FUNCTION platform.booking_due_count_away() RENAME TO booking_due_count',
            );
            assert.match(
              said,
              /STAFF_HOUSEKEEPING_FAILED \{"work":"bookings"/u,
            );
            assert.match(
              said,
              /STAFF_HOUSEKEEPING \{"discussionNotices":3\}/u,
              'a refused piece stopped the next one',
            );
            assert.doesNotMatch(said, /"work":"(?:discussion|reversals)/u);
            assert.equal(
              (
                await admin.query(
                  'SELECT FROM platform.personal_inbox WHERE recipient_id=$1',
                  [person],
                )
              ).rowCount,
              3,
            );
          },
        );

        await t.test(
          'a piece that waits for a lock never holds the worker up',
          async () => {
            await time('2030-02-10T18:00Z');
            const waits = worker('bookings@2026-12-23/8,bookingBacklog');
            await waits.pass();
            await admin.query(
              'BEGIN; LOCK TABLE platform.booking_resources IN ACCESS EXCLUSIVE MODE',
            );
            const before = performance.now();
            waits.keeping.start();
            waits.keeping.start();
            assert.ok(performance.now() - before < 500, 'start waited');
            await waits.keeping.idle();
            await admin.query('ROLLBACK');
            assert.equal(
              waits.lines.filter((line) => line.includes('_FAILED')).length,
              1,
              'the blocked pass did not end by its own time limit, once',
            );
            await waits.keeping.close();
          },
        );

        await t.test(
          'the new functions are for the worker, and need its environment',
          async () => {
            for (const call of [
              'platform.booking_due_count()',
              'platform.booking_sweep_environment(1)',
              'platform.ledger_reversals_overdue_total()',
            ]) {
              await assert.rejects(
                within('', 'north_star_runtime', () =>
                  admin.query('SELECT ' + call),
                ),
                /permission denied/u,
              );
              await admin.query(
                'BEGIN; SET LOCAL ROLE north_star_workflow_worker',
              );
              await assert.rejects(
                admin.query('SELECT ' + call),
                /booking\.scopeRequired|ledger\.companyUnavailable/u,
                call + ' ran without naming an environment',
              );
              await admin.query('ROLLBACK');
            }
          },
        );
      } finally {
        // A step that failed left its worker open: its pool ends here.
        await Promise.all(keepers.map((keeping) => keeping.close()));
        admin.release();
      }
    },
  );
});
