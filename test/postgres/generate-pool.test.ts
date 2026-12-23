// postgres-suite: postgres-252 (estimate 120 s)
/**
 * GENERATE-POOL-1: as many people as the staff server has connections press
 * Generate charges at one moment. Each press holds one connection with its
 * transaction open; if it asked the pool for a second one, every press would
 * wait for another to finish and none would. Every read of the press is made
 * on the connection it holds.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openStaffRuntimePool } from '../../apps/api/src/pilot-composition-root.js';
import {
  outcome,
  withBillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';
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
          for (const _ of made)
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
          await drafted([one!]);
        });
      },
    );
  },
);
