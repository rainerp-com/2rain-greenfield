// postgres-suite: postgres-268 (estimate 120 s)
/**
 * GENERATE-POOL-1: as many people as the staff server has connections press
 * Generate charges at one moment. Each press holds one connection with its
 * transaction open; if it asked the pool for a second one, every press would
 * wait for another to finish and none would. Every read of the press is made
 * on the connection it holds.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { PoolClient } from 'pg';

import { openStaffRuntimePool } from '../../apps/api/src/pilot-composition-root.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { trustedContext } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  NoSpareConnectionError,
  readsOnHeldConnection,
  withReadSnapshot,
  withTrustedRequestCheck,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import {
  outcome,
  withBillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { signedIn, type StaffWorld } from '../helpers/held-session-fixture.js';
import { onPoolOfOne, pressedTogether } from '../helpers/pool-of-one.js';

const staffPool = openStaffRuntimePool('postgresql://north_star_runtime@none');
const PRESSES = staffPool.options.max;

test(
  'as many Generate presses as the staff pool has connections all finish',
  { timeout: 900_000 },
  async (t) => {
    await staffPool.end();
    assert.equal(PRESSES, 6);
    await withBillingDraftsWorld(
      'generate-pool',
      {},
      { daily: '30' },
      async (w) => {
        const hires = async (name: string, count = PRESSES) => {
          const made = [];
          for (let n = 1; n <= count; n += 1)
            made.push(await w.service(`${name} ${String(n)}`));
          return made;
        };
        /** Press together, and let go only when every press is inside its own
         * transaction: they all wait for this lock on the coverage rows. */
        const together = async (
          what: string,
          press: () => Promise<string>[],
        ) => {
          const gate = await w.pool.connect();
          try {
            await gate.query('BEGIN');
            await gate.query(
              'LOCK TABLE platform.billing_service_coverage IN EXCLUSIVE MODE',
            );
            return await pressedTogether(what, () => {
              const presses = press();
              const open = async () => {
                const end = performance.now() + 15_000;
                for (;;) {
                  const { rows } = await w.pool.query<{ n: number }>(
                    `SELECT count(*)::int AS n FROM pg_stat_activity
                      WHERE datname = current_database() AND wait_event_type = 'Lock'
                        AND query LIKE '%billing_coverage_lock%'`,
                  );
                  if (rows[0]!.n === presses.length) break;
                  if (performance.now() > end) {
                    await gate.query('COMMIT');
                    return `only ${String(rows[0]!.n)} presses waited`;
                  }
                  await new Promise((resolve) => setTimeout(resolve, 25));
                }
                await gate.query('COMMIT');
                return 'opened';
              };
              return [...presses, open()];
            });
          } finally {
            await gate.query('ROLLBACK');
            gate.release();
          }
        };
        const drafted = async (made: Awaited<ReturnType<typeof hires>>) => {
          for (const hire of made)
            assert.deepEqual(
              (await hire.lines()).map(({ amount }) => Number(amount)),
              [210],
              'a week was billed twice, or not at all',
            );
        };

        await t.test('different records, one moment', async () => {
          const made = await hires('Crowd');
          assert.deepEqual(
            await together('Generate charges, pressed six times', () =>
              made.map(({ hire }) => w.generate(hire.recordId)),
            ),
            [...made.map(() => 'succeeded'), 'opened'],
          );
          await drafted(made);
        });

        await t.test('signed-in people, one moment', async () => {
          const made = await hires('Signed');
          const people: StaffWorld[] = [];
          for (let n = 0; n < made.length; n += 1)
            people.push(
              await signedIn(
                w.pool,
                w.world.runtime,
                w.world.databaseUrl,
                w.world.databaseName,
              ),
            );
          try {
            assert.deepEqual(
              await together('Generate charges by six signed-in people', () =>
                made.map(({ hire }, n) =>
                  outcome(
                    people[n]!.world.invoke(
                      'custom_agreement_billing_generate',
                      {
                        recordId: hire.recordId,
                        expectedRevision: hire.revision,
                      },
                    ),
                  ),
                ),
              ),
              [...made.map(() => 'succeeded'), 'opened'],
            );
          } finally {
            for (const person of people) await person.close();
          }
          await drafted(made);
        });

        await t.test('one press on a pool of one connection', async () => {
          const [one] = await hires('Alone', 1);
          assert.equal(
            await onPoolOfOne('Generate charges', () =>
              w.generate(one!.hire.recordId),
            ),
            'succeeded',
          );
          const [line] = await one!.lines();
          await w.dateNote(line!.note);
          assert.equal(
            await onPoolOfOne('issuing an invoice', () =>
              w.issue(line!.note, '210.00'),
            ),
            'succeeded',
          );
          assert.equal(
            await onPoolOfOne('voiding an invoice', () =>
              w.voidNote(line!.note),
            ),
            'succeeded',
          );
        });

        await t.test('an AI employee presses on a pool of one', async () => {
          const [one] = await hires('Employee', 1);
          const owner = {
            headers: { cookie: 'northstar-demo-actor=manager' },
          };
          const { aiEmployees } = w.world.runtime;
          const rae = await aiEmployees.create(owner, 'Rae');
          await aiEmployees.assignRole(
            owner,
            rae,
            'local-demo-full-release',
            null,
          );
          const { entry } = await aiEmployees.open(owner, rae, COMPANY);
          const { invoke } = worldOver(
            { ...w.world.runtime, entry },
            w.world.databaseName,
          );
          assert.equal(
            await onPoolOfOne('Generate charges by an AI employee', () =>
              outcome(
                invoke(
                  'custom_agreement_billing_generate',
                  {
                    recordId: one!.hire.recordId,
                    expectedRevision: one!.hire.revision,
                  },
                  { channel: 'AGENT' },
                ),
              ),
            ),
            'succeeded',
          );
          await drafted([one!]);
        });

        await t.test('a session that ends inside the press', async () => {
          const [late] = await hires('Late', 1);
          const person = await signedIn(
            w.pool,
            w.world.runtime,
            w.world.databaseUrl,
            w.world.databaseName,
          );
          const gate = await w.pool.connect();
          try {
            await w.pool.query(
              `UPDATE platform.staff_sessions
                  SET absolute_deadline = clock_timestamp() + interval '4 seconds'
                WHERE application_digest = $1`,
              [person.digest],
            );
            await gate.query('BEGIN');
            await gate.query(
              'LOCK TABLE platform.billing_service_coverage IN EXCLUSIVE MODE',
            );
            const pressed = outcome(
              person.world.invoke('custom_agreement_billing_generate', {
                recordId: late!.hire.recordId,
                expectedRevision: late!.hire.revision,
              }),
            );
            // It checked the session, and waits here until that has ended.
            const waits = async () =>
              (
                await w.pool.query<{ over: boolean }>(
                  `SELECT EXISTS(SELECT FROM pg_stat_activity
                            WHERE datname = current_database() AND wait_event_type = 'Lock'
                              AND query LIKE '%billing_coverage_lock%')
                          AND EXISTS(SELECT FROM platform.staff_sessions
                            WHERE application_digest = $1 AND absolute_deadline < clock_timestamp()) AS over`,
                  [person.digest],
                )
              ).rows[0]!.over;
            const end = performance.now() + 15_000;
            while (!(await waits()) && performance.now() < end)
              await new Promise((resolve) => setTimeout(resolve, 50));
            assert.ok(await waits(), 'the press never waited past its session');
            await gate.query('COMMIT');
            assert.match(await pressed, /staff session expired/u);
            assert.deepEqual(
              await late!.lines(),
              [],
              'an expired session still drafted charges',
            );
          } finally {
            await gate.query('ROLLBACK');
            gate.release();
            await person.close();
          }
        });

        const url = new URL(w.world.databaseUrl);
        url.username = 'north_star_runtime';
        const context = () =>
          trustedContext({
            tenantId: w.tenant,
            environmentId: w.environment,
            principalId: w.world.runtime.identity.principalId,
          });
        const labels = async (label: string) =>
          (
            await w.pool.query(
              'SELECT FROM platform.tenant_fixture_records WHERE label = $1',
              [label],
            )
          ).rowCount;
        const add = (client: PoolClient, label: string) =>
          client.query(
            `INSERT INTO platform.tenant_fixture_records(tenant_id, environment_id, id, label)
             VALUES ($1, $2, gen_random_uuid(), $3)`,
            [w.tenant, w.environment, label],
          );

        await t.test(
          'a second connection is waited for, not for ever',
          async () => {
            const pool = openStaffRuntimePool(url.href);
            try {
              let inside = 0;
              let all!: () => void;
              const everybody = new Promise<void>((resolve) => (all = resolve));
              const started = performance.now();
              const ended = await pressedTogether(
                'six saves that ask twice',
                () =>
                  Array.from({ length: PRESSES }, async () => {
                    const mine = await context();
                    return withTrustedRequestTransaction(
                      pool,
                      mine,
                      async (c) => {
                        await add(c, 'asked twice');
                        if (++inside === PRESSES) all();
                        await everybody;
                        // Not a read of this transaction: it needs its own.
                        await withTrustedRequestTransaction(pool, mine, (d) =>
                          d.query('SELECT 1'),
                        );
                      },
                    ).then(
                      () => 'saved',
                      (error: unknown) => error,
                    );
                  }),
              );
              assert.ok(performance.now() - started < 15_000);
              const refused = ended.filter(
                (error) => error instanceof NoSpareConnectionError,
              );
              // The first to stop waiting gives its connection to another.
              assert.ok(refused.length > 0, String(ended));
              assert.equal(
                plainRefusalSentence(refused[0]),
                'Many people are saving at once. Nothing was changed. Try again.',
              );
              assert.equal(
                await labels('asked twice'),
                PRESSES - refused.length,
                'a refused save left something behind',
              );
              // What came late went back: the pool still serves everybody.
              await Promise.all(
                Array.from({ length: PRESSES }, async () =>
                  withTrustedRequestTransaction(pool, await context(), (c) =>
                    c.query('SELECT pg_sleep(0.2)'),
                  ),
                ),
              );
              assert.equal(pool.idleCount, pool.totalCount);
            } finally {
              await pool.end();
            }
          },
        );

        await t.test(
          'a read on the held connection keeps nothing',
          async () => {
            const pool = openStaffRuntimePool(url.href);
            const mine = await context();
            await w.pool.query(
              'CREATE TABLE public.pool_rows(label text NOT NULL)',
            );
            await w.pool.query(
              'GRANT SELECT, INSERT, UPDATE ON public.pool_rows TO north_star_runtime',
            );
            const put = (c: PoolClient, label: string) =>
              c.query('INSERT INTO public.pool_rows VALUES ($1)', [label]);
            const free = () =>
              w.pool.query(
                `SELECT FROM public.pool_rows
                WHERE label = 'looked at' FOR UPDATE NOWAIT`,
              );
            try {
              await withTrustedRequestTransaction(pool, mine, (c) =>
                put(c, 'looked at'),
              );
              await withTrustedRequestTransaction(pool, mine, async (c) => {
                const seen = await readsOnHeldConnection(pool, mine, c, () =>
                  Promise.all(
                    ['one', 'two'].map((name) =>
                      withTrustedRequestCheck(pool, mine, async (d) => {
                        await d.query(
                          "SELECT set_config('statement_timeout','9s',true)",
                        );
                        await d.query(
                          `SELECT FROM public.pool_rows
                          WHERE label = 'looked at' FOR SHARE`,
                        );
                        await put(d, 'by a read');
                        await assert.rejects(free(), { code: '55P03' });
                        // A read inside a read, side by side with another.
                        return withTrustedRequestRead(pool, mine, async (e) => {
                          await e.query('SELECT 1');
                          return name;
                        });
                      }),
                    ),
                  ),
                );
                assert.deepEqual(seen, ['one', 'two']);
                await free().catch(() =>
                  assert.fail('a read kept its row locks after it ended'),
                );
                // A read that fails leaves the holder able to go on.
                await assert.rejects(
                  readsOnHeldConnection(pool, mine, c, () =>
                    withTrustedRequestRead(pool, mine, (d) =>
                      d.query('SELECT 1/0'),
                    ),
                  ),
                  { code: '22012' },
                );
                const { rows } = await c.query<{ bound: string }>(
                  "SELECT current_setting('statement_timeout') AS bound",
                );
                assert.equal(rows[0]!.bound, '0');
                assert.equal(pool.totalCount, 1);
                // Clocked hours are added up in one snapshot, which this
                // transaction cannot give: that read needs its own connection
                // and waits for it no longer than any other.
                pool.options.max = 1;
                await assert.rejects(
                  pressedTogether(
                    'hours added up in a held transaction',
                    () => [
                      readsOnHeldConnection(pool, mine, c, () =>
                        withReadSnapshot(pool, () =>
                          withTrustedRequestRead(pool, mine, (d) =>
                            d.query('SELECT 1'),
                          ),
                        ),
                      ),
                    ],
                  ),
                  NoSpareConnectionError,
                );
                await c.query('SELECT 1');
              });
              const { rowCount } = await w.pool.query(
                "SELECT FROM public.pool_rows WHERE label = 'by a read'",
              );
              assert.equal(rowCount, 0, 'a read left a write behind');
            } finally {
              await pool.end();
            }
          },
        );
      },
    );
  },
);
