// postgres-suite: postgres-937 (estimate 240 s)
/**
 * COMPANY-2, part 1: a company and its stock are there together or not at all:
 * two presses at once, a stop in the middle, a set-up that fails, a version
 * that goes live while a company is made, and the companies of before.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { Pool, PoolClient } from 'pg';

import { COMPANY } from '../agent/agent-world.js';
import { withBoatHouses } from '../helpers/company-set-up-world.js';

const NOT_MADE =
  'The company was not made, because its stock could not be prepared. Nothing was saved.';

/** Until a connection of the application waits for a lock in such a statement. */
async function waiting(pool: Pool, statement: RegExp): Promise<number> {
  for (let tried = 0; tried < 600; tried += 1) {
    const { rows } = await pool.query<{ pid: number; query: string }>(
      `SELECT pid, query FROM pg_stat_activity WHERE wait_event_type='Lock' AND datname=current_database()`,
    );
    const found = rows.find(({ query }) => statement.test(query));
    if (found) return found.pid;
    await new Promise((again) => setTimeout(again, 50));
  }
  return assert.fail(`nobody waits in ${String(statement)}`);
}
/** Holds this lock while `during` runs, then lets it go. */
async function holding(
  pool: Pool,
  lock: string,
  during: (letGo: () => Promise<void>) => Promise<void>,
): Promise<void> {
  const client: PoolClient = await pool.connect();
  let held = true;
  const letGo = async () => {
    if (held) await client.query('ROLLBACK');
    held = false;
  };
  try {
    await client.query('BEGIN');
    await client.query(lock);
    await during(letGo);
  } finally {
    await letGo();
    client.release();
  }
}
const NOBODY_ADDS =
  'LOCK TABLE platform.inventory_posting_configurations IN SHARE ROW EXCLUSIVE MODE';

test(
  'a company and its stock are there together, or not at all',
  { timeout: 1_200_000 },
  async (t) => {
    await withBoatHouses('company-set-up-together', async (w) => {
      const { pool } = w;
      const create = (
        input: ReturnType<typeof w.input>,
        options: Parameters<ReturnType<typeof w.in>['invoke']>[2] = {},
      ) => w.in().invoke('legal_entity_create', input, options);
      const count = async () => ({
        companies: (await w.companies()).live.length,
        rows: (await w.settings()).length,
      });
      const rootOf = async (company: string) =>
        (await w.settings()).find((one) => one.company === company)?.row
          .contract_release_root;

      await t.test('the same press twice makes one', async () => {
        const before = await count();
        const input = w.input('TWICE');
        const options = { idempotencyKey: randomUUID() };
        const both = await Promise.all([
          create(input, options),
          create(input, options),
        ]);
        assert.deepEqual(
          both.map(({ outcome }) => outcome),
          ['succeeded', 'succeeded'],
        );
        assert.deepEqual(await count(), {
          companies: before.companies + 1,
          rows: before.rows + 1,
        });
        assert.equal(await w.takeIn(input.recordId), 10);
      });

      await t.test('two people with one code make one', async () => {
        const before = await count();
        const both = await Promise.allSettled([
          create(w.input('SAME')),
          create(w.input('SAME'), { actor: 'buyer' }),
        ]);
        assert.deepEqual(both.map(({ status }) => status).sort(), [
          'fulfilled',
          'rejected',
        ]);
        assert.deepEqual(await count(), {
          companies: before.companies + 1,
          rows: before.rows + 1,
        });
      });

      await t.test('a stop in the middle leaves neither', async () => {
        const before = await count();
        await holding(pool, NOBODY_ADDS, async () => {
          const cut = create(w.input('CUT')).then(
            ({ outcome }) => outcome,
            (error: Error) => error,
          );
          const pid = await waiting(pool, /company_set_up/u);
          await pool.query('SELECT pg_terminate_backend($1)', [pid]);
          const end = await cut;
          assert.ok(end instanceof Error, String(end));
          assert.notEqual(end.message, NOT_MADE);
        });
        assert.deepEqual(await count(), before);
      });

      await t.test(
        'a set-up that fails leaves no company, and says so in words',
        async () => {
          const back = await w.make('AWAY');
          await w.move(back, 'archive');
          await pool.query(
            'DELETE FROM platform.inventory_posting_configurations WHERE legal_entity_id=$1',
            [back],
          );
          const before = await count();
          // A rule of the table that no row of a new company meets.
          await pool.query(
            'ALTER TABLE platform.inventory_posting_configurations ADD CONSTRAINT nobody_new CHECK (false) NOT VALID',
          );
          try {
            const said = await create(w.input('BROKEN')).then(
              ({ outcome }) => outcome,
              (error: Error) => error.message,
            );
            assert.deepEqual(
              await count(),
              before,
              'a company stands without its stock',
            );
            assert.equal(said, NOT_MADE);
            await assert.rejects(w.move(back, 'restore'), {
              message: NOT_MADE.replace('not made', 'not brought back'),
            });
            assert.deepEqual(await count(), before);
          } finally {
            await pool.query(
              'ALTER TABLE platform.inventory_posting_configurations DROP CONSTRAINT nobody_new',
            );
          }
          await w.move(back, 'restore');
          assert.equal(await w.takeIn(back), 10);
        },
      );

      const customize = await w.customize();
      try {
        const ready = async (label: string) => {
          const drafted = await customize.service.draft(
            {
              kind: 'addRecordType',
              label,
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text', required: true }],
            },
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await customize.service.approve(drafted.patchId);
          return async () => {
            const live = await customize.service.activate(drafted.patchId);
            assert.equal(live.status, 'activated', JSON.stringify(live));
          };
        };
        await t.test(
          'a version that goes live waits for a company that is being made',
          async () => {
            const before = await w.liveRoot();
            const goLive = await ready('Mooring');
            const input = w.input('BEFORE');
            await holding(pool, NOBODY_ADDS, async (letGo) => {
              const made = create(input);
              await waiting(pool, /company_set_up/u);
              const live = goLive();
              await waiting(pool, /active_release_pointers/u);
              assert.equal(await w.liveRoot(), before);
              await letGo();
              assert.equal((await made).outcome, 'succeeded');
              await live;
            });
            const now = await w.liveRoot();
            assert.notEqual(now, before);
            assert.equal(await rootOf(input.recordId), now);
            assert.equal(await w.takeIn(input.recordId), 10);
          },
        );

        await t.test(
          'a company that is made just after a switch stands on the new version',
          async () => {
            const before = await w.liveRoot();
            const goLive = await ready('Slipway');
            const input = w.input('AFTER');
            // The switch is done, and has still to move the older companies.
            await holding(
              pool,
              `SELECT FROM platform.inventory_posting_configurations WHERE legal_entity_id='${COMPANY}' FOR UPDATE`,
              async (letGo) => {
                const live = goLive();
                await waiting(pool, /^\s*WITH generation AS/u);
                const now = await w.liveRoot();
                assert.notEqual(now, before);
                assert.equal((await create(input)).outcome, 'succeeded');
                assert.equal(
                  await rootOf(input.recordId),
                  now,
                  'it stands on a version that is gone',
                );
                assert.equal(await w.takeIn(input.recordId), 10);
                await letGo();
                await live;
              },
            );
            assert.equal(await w.takeIn(input.recordId, '1'), 11);
          },
        );
      } finally {
        await customize.close();
      }

      await t.test(
        'an older company gets its stock at the next start; an archived one and one that has it stay as they are',
        async () => {
          const [older, asleep, own] = [
            await w.make('OLDER'),
            await w.make('ASLEEP'),
            await w.make('OWN'),
          ];
          await w.move(asleep, 'archive');
          await pool.query(
            'DELETE FROM platform.inventory_posting_configurations WHERE legal_entity_id=ANY($1)',
            [[older, asleep]],
          );
          await pool.query(
            'UPDATE platform.inventory_posting_configurations SET maximum_backdate_days=3 WHERE legal_entity_id=$1',
            [own],
          );
          await assert.rejects(w.takeIn(older));
          const before = await w.settings();
          await w.restart();
          const after = await w.settings();
          assert.deepEqual(
            after.filter(({ company }) => company !== older),
            before,
          );
          assert.equal(after.length, before.length + 1);
          assert.equal(await w.takeIn(older), 10);
          const { live } = await w.companies();
          assert.deepEqual(
            after.map(({ company }) => company),
            live,
          );
        },
      );
    });
  },
);
