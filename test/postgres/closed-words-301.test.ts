// postgres-suite: postgres-860 (estimate 18 s)
/**
 * BATCH-301: one test that asks every word that batches 293 to 301 closed, in the
 * database alone: by itself and inside a set, for a person and for the AI, with
 * nothing opened and where everything that can be opened is. The program is
 * asked the same words in `test/unit/closed-words-301.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_KINDS_OPENABLE,
  STAFF_PARTS_OPENABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  CLOSED_KINDS_301,
  CLOSED_PARTS_301,
  CLOSED_TICKS_301,
  inASet,
  roleWith,
} from '../helpers/closed-words-301.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('the database refuses every word closed since batch 293', async (t) => {
  await withEphemeralPostgres('closed-words-301', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(
        client,
        await loadMigrations(resolve('db/migrations')),
      );
      const environment = randomUUID();
      /** A company of its own for each question of what is opened: what was
       * said before is kept for good. */
      const opening = async (names: readonly string[]) => {
        const tenant = randomUUID();
        await client.query("SET session_replication_role = 'replica'");
        await client.query(
          `INSERT INTO north_star_internal.staff_change_admissions
             (tenant_id,environment_id,change_kind,opened,ruling)
           SELECT $1,$2,unnest($3::text[]),true,'a test opens these'`,
          [tenant, environment, names],
        );
        await client.query('RESET session_replication_role');
        return tenant;
      };
      const admitted = async (
        tenant: string,
        change: unknown,
        channel = 'visualBuilder',
      ) =>
        (
          await client.query<{ said: boolean }>(
            'SELECT north_star_internal.staff_change_admitted($1,$2,$3,$4) AS said',
            [tenant, environment, channel, JSON.stringify(change)],
          )
        ).rows[0]!.said;
      const everything = [
        ...STAFF_KINDS_OPENABLE,
        ...STAFF_KINDS_AFTER_OWN_REVIEW,
        ...STAFF_PARTS_OPENABLE,
      ];
      const none = await opening([]);
      const all = await opening(everything);

      await t.test('each word, alone and in a set', async () => {
        const taken: string[] = [];
        for (const { word, change } of CLOSED_PARTS_301)
          for (const [how, asked] of [
            ['alone', change],
            ['in a set', inASet(change)],
          ] as const)
            for (const [opened, tenant] of [
              ['nothing', none],
              ['everything', all],
            ] as const)
              for (const channel of ['visualBuilder', 'conversationalAi'])
                if (await admitted(tenant, asked, channel))
                  taken.push(
                    `${String(change.kind)} ${word}, ${how}, ${opened} opened, ${channel}`,
                  );
        assert.deepEqual(taken, [], 'a closed word is let through');
        // The question tells apart: the same kinds without the word go in.
        for (const kind of new Set(
          CLOSED_PARTS_301.map(({ change }) => String(change.kind)),
        ))
          assert.ok(await admitted(all, { kind }), kind);
      });

      await t.test('each whole kind', async () => {
        for (const kind of CLOSED_KINDS_301)
          for (const channel of ['visualBuilder', 'conversationalAi']) {
            assert.ok(!(await admitted(none, { kind }, channel)), kind);
            assert.ok(
              !(await admitted(none, inASet({ kind }), channel)),
              `${kind} in a set`,
            );
          }
      });

      await t.test('each box of a role, by its own name', async () => {
        for (const [tick, name] of Object.entries(CLOSED_TICKS_301)) {
          const others = await opening(
            everything.filter((one) => one !== name),
          );
          assert.ok(!(await admitted(others, roleWith(tick))), tick);
          assert.ok(await admitted(all, roleWith(tick)), tick);
        }
      });
    } finally {
      client.release();
    }
  });
});
