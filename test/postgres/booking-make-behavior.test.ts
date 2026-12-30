// postgres-suite: none (BEHAVE-1, a proof on a branch)
/**
 * BEHAVE-1: "make a booking" taken apart, against the real diary in PostgreSQL.
 * 1. Every combination of its choices, with exactly the boxes the contract shows:
 *    nothing refuses. Then each shown must left out once: refused by its name.
 * 2. With the choices of today, the same rows and the same refusals as today, over
 *    cases drawn from a fixed seed.
 * 3. Every refusal met on the way stands in the list (`acts/make-booking.tsv`).
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import {
  BehaviorRefusal,
  heldBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import {
  MAKE_BOOKING,
  chosenForBooking,
  makeBooking,
  type AppliedCommand,
  type BookingAnswers,
  type MakeBookingPort,
} from '../../packages/postgres-provider/src/booking-make-behavior.js';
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
const [tenant, environment, staff, release] = [
  id('tenant'),
  id('env'),
  id('staff'),
  id('release'),
];
/** BEHAVE_TIMES=1 measures one act, and does nothing else. */
const times = process.env.BEHAVE_TIMES === '1';
type Kind = MakeBookingPort['role']['kind'];
type Mode = MakeBookingPort['role']['mode'];

test('make a booking, taken apart, on PostgreSQL', async (t) => {
  await withEphemeralPostgres('booking-make-behavior', async ({ pool }) => {
    const [admin, runtime, issuer] = [
      await pool.connect(),
      await pool.connect(),
      await pool.connect(),
    ];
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
      // Room for a record and a thing of its own in every case.
      await admin.query(
        `INSERT INTO north_star_module.test_booking_owners(tenant_id,environment_id,record_id,legal_entity_id)
           SELECT $1,$2,md5('owner'||n)::uuid,md5('company'||(n%2))::uuid FROM generate_series(1000,12000) n`,
        [tenant, environment],
      );
      await admin.query(
        `INSERT INTO north_star_module.test_booking_parents SELECT tenant_id,environment_id,record_id,legal_entity_id,revision,archived_at
           FROM north_star_module.test_booking_owners ON CONFLICT DO NOTHING`,
      );
      await admin.query(
        'UPDATE north_star_module.test_booking_owners SET parent_id=record_id',
      );
      await admin.query(
        `INSERT INTO north_star_module.test_booking_resources(tenant_id,environment_id,record_id)
           SELECT $1,$2,md5('resource'||n)::uuid FROM generate_series(1000,12000) n`,
        [tenant, environment],
      );
      await admin.query('ANALYZE');
      await issuer.query('SET ROLE north_star_approval_issuer');
      const policy = `northstar.current-policy/${String(
        (
          await admin.query(
            'SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1',
            [tenant],
          )
        ).rows[0]!.policy_version,
      )}`;
      const requestId = randomUUID();
      await runtime.query('SET ROLE north_star_runtime');
      await runtime.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('north_star.request_id',$4,false)",
        [tenant, environment, staff, requestId],
      );
      /** The door both use: the statement of `booking-capability-executor.ts`. */
      const apply = async (
        verb: string,
        kind: Kind,
        input: object,
      ): Promise<AppliedCommand> => {
        const action = `example.booking:operation.${verb.toLowerCase()}_${kind}`;
        const key = randomUUID();
        let grant: string | null = null;
        if (!verb.startsWith('hold')) {
          grant = randomUUID();
          await issuer.query(
            'SELECT platform.attest_booking_approval($1,$2,$3,$4,$4,$5,$6,$7,$8,$9,$10)',
            [
              grant,
              tenant,
              environment,
              staff,
              release,
              1,
              action,
              key,
              input,
              'UI',
            ],
          );
        }
        const { rows } = await runtime.query<{ result: AppliedCommand }>(
          'SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS result',
          [
            release,
            1,
            action,
            key,
            input,
            {
              executionPrincipal: { kind: 'HUMAN', principalId: staff },
              requestId,
              channel: 'UI',
              policyVersion: policy,
              approvalGrantId: grant,
            },
          ],
        );
        return rows[0]!.result;
      };
      const portOf = (kind: Kind, mode: Mode): MakeBookingPort => ({
        role: { kind, mode },
        wallTime: async () =>
          (
            await admin.query<{ at: string }>(
              `SELECT to_char(north_star_internal.booking_now() AT TIME ZONE 'America/Denver','YYYY-MM-DD"T"HH24:MI') AS at`,
            )
          ).rows[0]!.at,
        press: (command, input) =>
          apply(
            command === 'hold' && mode === 'tracked' ? 'holdTracked' : command,
            kind,
            input,
          ),
      });
      let next = 1000;
      const fresh = () => next++;
      const resource = (n: number) => id(`resource${String(n)}`);
      const stock = async (kind: Kind, n: number) => {
        if (kind === 'pool')
          assert.ok(
            !(
              await apply('setCapacity', 'pool', {
                recordId: resource(n),
                expectedOwnerRevision: 1,
                resourceId: resource(n),
                quantity: '10',
                reason: 'ten of them',
                expectedRevision: 0,
              })
            ).refused,
          );
        if (kind === 'class')
          for (let i = 0; i < 3; i++)
            assert.ok(
              !(
                await apply('addMember', 'class', {
                  recordId: resource(n),
                  expectedOwnerRevision: 1,
                  resourceId: resource(fresh()),
                  expectedRevision: i,
                  reason: 'one of the kind',
                })
              ).refused,
            );
      };
      const code = (error: unknown) => {
        assert.ok(error instanceof Error, String(error));
        return error instanceof BehaviorRefusal ? error.code : error.message;
      };
      const met = new Set<string>();

      const PUT: Record<string, (days: boolean) => string> = {
        start: (days) => (days ? '2030-02-11' : '2030-02-11T09:00'),
        end: (days) => (days ? '2030-02-13' : '2030-02-11T12:00'),
        quantity: () => '2',
      };
      let combinations = 0;
      let leftOut = 0;
      await t.test(
        'every combination runs with exactly its boxes, and each must refuses by its name',
        { skip: times },
        async () => {
          for (const kind of ['unit', 'pool', 'class'] as const)
            for (const mode of ['scheduled', 'tracked'] as const)
              for (const amount of kind === 'unit'
                ? (['one'] as const)
                : (['one', 'asked'] as const))
                for (const time of ['days', 'hours'] as const)
                  for (const begins of ['asked', 'now'] as const)
                    for (const ends of ['asked', 'length'] as const)
                      for (const firm of ['atOnce', 'later'] as const) {
                        const answers: BookingAnswers = {
                          amount,
                          time,
                          begins,
                          ends,
                          firm,
                          length: 2,
                        };
                        const chosen = chosenForBooking(
                          { kind, mode },
                          answers,
                        );
                        const what = fresh();
                        await stock(kind, what);
                        const boxes = heldBehaviors(MAKE_BOOKING, chosen).boxes;
                        const given = Object.fromEntries(
                          boxes.map((b) => [
                            b.value,
                            b.value === 'what'
                              ? resource(what)
                              : PUT[b.value]!(time === 'days'),
                          ]),
                        );
                        const press = (values: object) => ({
                          recordId: id(`owner${String(fresh())}`),
                          expectedOwnerRevision: 1,
                          given: values as Record<string, unknown>,
                          answers,
                        });
                        const label = JSON.stringify(chosen);
                        for (const box of boxes) {
                          assert.equal(box.said.must, true, label);
                          const need = heldBehaviors(
                            MAKE_BOOKING,
                            chosen,
                          ).needs.find((n) => n.value === box.value)!;
                          const rest = Object.fromEntries(
                            Object.entries(given).filter(
                              ([value]) => value !== box.value,
                            ),
                          );
                          await assert.rejects(
                            makeBooking(portOf(kind, mode), press(rest)),
                            (error: unknown) =>
                              error instanceof BehaviorRefusal &&
                              error.value === box.value &&
                              error.code === need.said.refusal,
                            `${label} without ${box.value}`,
                          );
                          leftOut++;
                        }
                        const made = await makeBooking(
                          portOf(kind, mode),
                          press(given),
                        ).catch((error: unknown) => {
                          throw new Error(
                            `${label} with ${JSON.stringify(given)}: ${code(error)}`,
                          );
                        });
                        assert.equal(
                          made.state,
                          firm === 'atOnce' ? 'confirmed' : 'hold',
                          label,
                        );
                        combinations++;
                      }
          assert.equal(combinations, 160);
        },
      );
      t.diagnostic(
        `combinations run: ${String(combinations)}, musts left out once: ${String(leftOut)}`,
      );

      /** What the diary keeps of a booking, without what is new by nature. */
      const kept = async (owner: string) =>
        (
          await admin.query(
            `SELECT f.kind,f.fulfilment_mode,f.entered_interval,f.agreed_interval::text,f.quantity::text,f.unit,f.state,f.revision,f.short_places,
                    f.calendar,f.binding,(SELECT jsonb_agg(jsonb_build_object('operation',h.operation,'revision',h.revision) ORDER BY h.revision)
                      FROM platform.booking_history h WHERE h.booking_id=f.booking_id) AS history
               FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key) WHERE o.record_id=$1`,
            [owner],
          )
        ).rows;
      const differences = new Map<string, number>();
      let same = 0;
      await t.test(
        'with the choices of today it does what today does: 240 cases from a fixed seed',
        { skip: times },
        async () => {
          let seed = 412;
          const dice = <T>(some: readonly T[]): T => {
            seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
            return some[Math.floor((seed / 2 ** 32) * some.length)]!;
          };
          for (let n = 0; n < 240; n++) {
            const kind = dice(['unit', 'pool', 'class'] as const);
            const mode = dice(['scheduled', 'tracked'] as const);
            const days = dice([true, false]);
            const firm = dice(['atOnce', 'later'] as const);
            const start = dice(
              days
                ? [
                    '2030-02-11',
                    '2030-02-11',
                    '2030-02-10',
                    '2030-02-01',
                    '11 February',
                    undefined,
                  ]
                : [
                    '2030-02-11T09:00',
                    '2030-02-11T09:00',
                    '2030-02-10T08:00',
                    '2030-11-03T01:30',
                    '2030-03-10T02:30',
                    '9 o’clock',
                    undefined,
                  ],
            );
            const end = dice(
              days
                ? [
                    '2030-02-13',
                    '2030-02-13',
                    '2030-02-11',
                    '2030-02-10',
                    '',
                    undefined,
                  ]
                : [
                    '2030-02-11T12:00',
                    '2030-02-11T12:00',
                    '2030-02-11T08:00',
                    '2030-11-04T10:00',
                    undefined,
                  ],
            );
            const quantity =
              kind === 'unit'
                ? '1'
                : dice(['1', '2', '3', '3', '0', '-1', '99', '1.5', undefined]);
            const taken = dice([false, false, true]);
            const revision = dice([1, 1, 1, 1, 7]);
            const outcomes = [];
            for (const way of ['today', 'blocks'] as const) {
              const what = fresh();
              await stock(kind, what);
              if (taken)
                await apply('hold', kind, {
                  recordId: id(`owner${String(fresh())}`),
                  expectedOwnerRevision: 1,
                  resourceId: resource(what),
                  expectedRevision: 0,
                  quantity: '1',
                  interval: {
                    kind: 'time',
                    start: '2030-02-11T10:00',
                    end: '2030-02-11T11:00',
                  },
                });
              const recordId = id(`owner${String(fresh())}`);
              const owner = { recordId, expectedOwnerRevision: revision };
              let outcome: string;
              try {
                if (way === 'today') {
                  let made = await apply(
                    mode === 'tracked' ? 'holdTracked' : 'hold',
                    kind,
                    {
                      ...owner,
                      resourceId: resource(what),
                      expectedRevision: 0,
                      quantity,
                      interval: { kind: days ? 'date' : 'time', start, end },
                    },
                  );
                  if (!made.refused && firm === 'atOnce')
                    made = await apply('confirm', kind, {
                      ...owner,
                      bookingId: made.bookingId,
                      expectedRevision: made.revision,
                    });
                  outcome = made.refused ?? made.state;
                } else
                  outcome = (
                    await makeBooking(portOf(kind, mode), {
                      ...owner,
                      given: {
                        what: resource(what),
                        start,
                        end,
                        ...(kind !== 'unit' && { quantity }),
                      },
                      answers: { time: days ? 'days' : 'hours', firm },
                    })
                  ).state;
              } catch (error) {
                outcome = code(error);
              }
              if (/\./u.test(outcome)) met.add(outcome);
              outcomes.push({ outcome, rows: await kept(recordId) });
            }
            const [today, blocks] = outcomes as [
              (typeof outcomes)[0],
              (typeof outcomes)[0],
            ];
            assert.deepEqual(blocks.rows, today.rows, `case ${String(n)}`);
            if (today.outcome === blocks.outcome) same++;
            else {
              // Told apart only where a value is missing, and only by the name.
              const absent = [start, end, quantity].filter((v) => !v).length;
              const key = `${today.outcome} -> ${blocks.outcome}`;
              assert.ok(absent > 0, `case ${String(n)}: ${key}`);
              differences.set(key, (differences.get(key) ?? 0) + 1);
            }
          }
        },
      );
      t.diagnostic(
        `the same outcome: ${String(same)} of 240; by another name: ${JSON.stringify([...differences])}`,
      );
      t.diagnostic(`refusals met: ${[...met].sort().join(', ')}`);

      await t.test(
        'no refusal was met that is in no list',
        { skip: times },
        async () => {
          const list = (
            await readFile(
              'docs/design-notes/behave/acts/make-booking.tsv',
              'utf8',
            )
          )
            .split('\n')
            .map((l) => l.split('\t').at(-1));
          assert.deepEqual(
            [...met].filter((c) => !list.includes(c)),
            [],
          );
          assert.ok(met.size >= 8);
        },
      );

      await t.test('the time of one act', { skip: !times }, async () => {
        const took: Record<string, number[]> = { today: [], blocks: [] };
        for (let n = 0; n < 220; n++)
          for (const way of n % 2 ? ['today', 'blocks'] : ['blocks', 'today']) {
            const [what, recordId] = [
              resource(fresh()),
              id(`owner${String(fresh())}`),
            ];
            const owner = { recordId, expectedOwnerRevision: 1 };
            const began = performance.now();
            if (way === 'today') {
              const held = await apply('hold', 'unit', {
                ...owner,
                resourceId: what,
                expectedRevision: 0,
                quantity: '1',
                interval: {
                  kind: 'time',
                  start: '2030-02-20T09:00',
                  end: '2030-02-20T12:00',
                },
              });
              assert.ok(!held.refused, held.refused);
              await apply('confirm', 'unit', {
                ...owner,
                bookingId: held.bookingId,
                expectedRevision: held.revision,
              });
            } else
              await makeBooking(portOf('unit', 'scheduled'), {
                ...owner,
                given: {
                  what,
                  start: '2030-02-20T09:00',
                  end: '2030-02-20T12:00',
                },
                answers: { firm: 'atOnce' },
              });
            if (n >= 20) took[way]!.push(performance.now() - began);
          }
        const middle = (some: number[]) =>
          some.sort((a, b) => a - b)[some.length / 2]!.toFixed(2);
        t.diagnostic(
          `median of ${String(took.today!.length)}: today ${middle(took.today!)} ms, blocks ${middle(took.blocks!)} ms`,
        );
      });
    } finally {
      for (const client of [admin, runtime, issuer]) client.release();
    }
  });
});
