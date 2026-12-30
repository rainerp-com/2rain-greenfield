// postgres-suite: postgres-882 (estimate 20 s)
/**
 * OUTSIDE-1-A4, the database alone: a rule that asks a person to agree to words
 * waits in the real sign-in for a review of its own, alone and inside a set of
 * changes, whatever kinds are opened there. Its neighbours stay as they were.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { asks, field, ZIBBET_DESIGN } from '../helpers/asked-when-design.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const WORDS = asks({
  kind: 'wordsAgreed',
  title: 'Terms',
  text: 'You bring the Zibbet back clean.',
});
const SIGNED = asks({ kind: 'signed', field: field('x') });
const PLAIN = asks({ kind: 'linkedIn', link: 'x', states: ['Agreed'] });
const set = (...patches: readonly unknown[]) => ({
  kind: 'changeSet',
  patches: [...patches, ZIBBET_DESIGN[0]],
});

test('words to agree to are closed in SQL', async (t) => {
  await withEphemeralPostgres('words-agreed-closed', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(
        client,
        await loadMigrations(resolve('db/migrations')),
      );
      const said = async (sql: string, values: readonly unknown[]) =>
        (await client.query<{ said: boolean }>(sql, [...values])).rows[0]!.said;
      const closed = (member: unknown) =>
        said(
          'SELECT north_star_internal.staff_member_closed_part($1) AS said',
          [JSON.stringify(member)],
        );
      // Every kind open: a tenant's own list is not looked at for these.
      const waits = (change: unknown) =>
        said('SELECT north_star_internal.staff_part_waits($1,$2,$3) AS said', [
          randomUUID(),
          randomUUID(),
          JSON.stringify(change),
        ]);

      await t.test('alone', async () => {
        assert.equal(await closed(WORDS), true, 'OUTSIDE-1-A4 closed: alone');
        assert.equal(await closed(PLAIN), false);
      });
      await t.test('inside a set', async () => {
        assert.equal(
          await waits(set(WORDS)),
          true,
          'OUTSIDE-1-A4 closed: in a set',
        );
        assert.equal(await waits(set(SIGNED)), false);
        assert.equal(await waits(set(PLAIN)), false);
      });
    } finally {
      client.release();
    }
  });
});
