// postgres-suite: postgres-91 (estimate 16 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('bill claim and settlement history stays private and append only', async () => {
  await withEphemeralPostgres('bill-history', async ({ pool }) => {
    const db = await pool.connect();
    try {
      await runMigrations(db, await loadMigrations('db/migrations'));
      await db.query('BEGIN');
      await db.query(
        'LOCK TABLE platform.bill_clearing_claims,platform.bill_clearing_settlements IN ACCESS EXCLUSIVE MODE',
      );
      const tables = [
        'platform.bill_clearing_claims',
        'platform.bill_clearing_settlements',
      ];
      for (const table of tables) {
        assert.equal(
          (await db.query('SELECT 1 FROM ' + table + ' LIMIT 1')).rowCount,
          0,
        );
        for (const role of [
          'north_star_runtime',
          'north_star_module_runtime',
        ]) {
          const access = await db.query(
            `SELECT relrowsecurity AND relforcerowsecurity AS guarded,
           has_any_column_privilege($1::name,oid,'SELECT,INSERT,UPDATE,REFERENCES')
           OR has_table_privilege($1::name,oid,'DELETE,TRUNCATE,TRIGGER') AS permitted
           FROM pg_class WHERE oid=$2::regclass`,
            [role, table],
          );
          assert.deepEqual(
            access.rows,
            [{ guarded: true, permitted: false }],
            table + ' lost row protection for ' + role,
          );
        }
      }
      for (const table of tables) {
        for (const sql of [
          'UPDATE ' + table + ' SET claim_id=claim_id WHERE false',
          'DELETE FROM ' + table + ' WHERE false',
          'TRUNCATE ' + (table === tables[0] ? tables.join(',') : table),
        ]) {
          await db.query('SAVEPOINT immutable');
          await assert.rejects(
            db.query(sql),
            { message: 'inventory.documentImmutable' },
            'history accepted ' + sql,
          );
          await db.query('ROLLBACK TO immutable');
          await db.query('RELEASE immutable');
        }
      }
    } finally {
      try {
        await db.query('ROLLBACK');
      } finally {
        db.release();
      }
    }
  });
});
