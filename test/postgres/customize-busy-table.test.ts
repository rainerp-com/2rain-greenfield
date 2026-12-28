// postgres-suite: postgres-190 (estimate 230 s)
/**
 * ROLLBACK-DRIFT-2 slice 5 on PostgreSQL, through the Customize service: a
 * table somebody holds (a backup, a stuck session) does not end an approved
 * change. It waits, however often it is tried, and the same approval goes live
 * once the table is free.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { describeRefusal } from '../../apps/api/src/staff-decisions.js';
import { field, twoCompanies } from '../helpers/taken-back-world.js';

test(
  'a busy table never ends an approved change; it goes live when the table is free',
  { timeout: 1_200_000 },
  () =>
    twoCompanies('busy-table', async (a, _b, admin) => {
      await a.makeZorbles();
      const kept = await a.add({ name: 'One' });
      const patch = await a.draft(
        field('Gate', { type: 'choice', options: ['Open', 'Shut'] }),
      );
      await a.service.approve(patch);
      const { rows } = await admin.query<{ name: string }>(
        `SELECT DISTINCT relation.relname AS name
           FROM pg_class AS relation
           JOIN pg_namespace AS space ON space.oid = relation.relnamespace
           JOIN pg_attribute AS column_ ON column_.attrelid = relation.oid
          WHERE space.nspname = 'north_star_module' AND relation.relkind = 'r'
            AND column_.attname = 'record_id'`,
      );
      const holding: string[] = [];
      for (const { name } of rows)
        if (
          (
            await admin.query(
              `SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`,
              [kept],
            )
          ).rowCount
        )
          holding.push(name);
      assert.equal(holding.length, 1);
      const holder = await admin.connect();
      try {
        await holder.query('BEGIN');
        await holder.query(
          `LOCK TABLE north_star_module."${holding[0]!}" IN ACCESS SHARE MODE`,
        );
        for (const tried of ['first', 'second']) {
          const refusal = await a.service.activate(patch).then(
            (outcome) => assert.fail(JSON.stringify(outcome)),
            (error: unknown) => describeRefusal(error),
          );
          assert.equal(
            refusal.status,
            'WAITING',
            `a busy table counts as a failure the ${tried} time: ${refusal.reason}`,
          );
          assert.match(
            refusal.owner,
            /^Waiting for the database, tried again/u,
          );
        }
      } finally {
        await holder.query('ROLLBACK');
        holder.release();
      }
      const live = await a.service.activate(patch);
      assert.equal(live.status, 'activated');
    }),
);
