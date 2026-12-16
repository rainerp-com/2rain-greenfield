// postgres-suite: postgres-91 (estimate 16 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { randomUUID } from 'node:crypto';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import {
  planStoredReceiptReversal,
  readReversalHistory,
  RECEIPT_REVERSAL_HISTORY_SQL,
} from '../../packages/postgres-provider/src/receipt-reversal-history.js';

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

// This fixture stores no bill history: a claim needs a release and a posted
// issue, and a settlement needs a posted receipt. It runs the real history
// statement against the migrated tables, as the trusted internal caller (the
// migration owner), inside the caller's own READ COMMITTED transaction.
test('the bill void history read runs on stored rows, writes nothing and refuses what it cannot see', async () => {
  await withEphemeralPostgres('bill-reversal-history', async ({ pool }) => {
    const db = await pool.connect();
    const tenantId = randomUUID();
    const environmentId = randomUUID();
    const target = {
      companyId: randomUUID(),
      entityId: 'acme.app:entity.bill',
      recordId: randomUUID(),
      currencyCode: 'CAD',
    };
    const tables = [
      'bill_clearing_claims',
      'bill_clearing_settlements',
      'open_item_post_dispositions',
      'ledger_entries',
      'ledger_lines',
      'stock_clearing_entitlements',
    ];
    const counts = async () =>
      (
        await db.query<{ counts: Record<string, string> }>(
          `SELECT jsonb_build_object(${tables
            .map((t) => `'${t}',(SELECT count(*) FROM platform.${t})`)
            .join(',')}) AS counts`,
        )
      ).rows[0]!.counts;
    try {
      await runMigrations(db, await loadMigrations('db/migrations'));
      const before = await counts();
      const trusted = () =>
        db.query(
          `SELECT set_config('north_star.tenant_id',$1,true),
                  set_config('north_star.environment_id',$2,true)`,
          [tenantId, environmentId],
        );

      await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await trusted();
      const { rows } = await db.query(RECEIPT_REVERSAL_HISTORY_SQL, [
        target.companyId,
        target.entityId,
        target.recordId,
      ]);
      assert.deepEqual(
        rows,
        [
          {
            isolation: 'read committed',
            claims: [],
            dispositions: [],
            entries: [],
            lines: [],
            voided: 0,
            settlements: [],
            entitlements: [],
          },
        ],
        'the stored history statement changed shape',
      );
      assert.throws(
        () => readReversalHistory(target, rows),
        /RECEIPT_REVERSAL_HISTORY_ISSUE_MISSING/u,
        'planned a void without a stored issue',
      );
      await assert.rejects(
        planStoredReceiptReversal(db, target),
        /RECEIPT_REVERSAL_HISTORY_ISSUE_MISSING/u,
        'planned a void without a stored issue',
      );
      assert.equal(
        (await db.query('SELECT pg_current_xact_id_if_assigned() AS x')).rows[0]
          .x,
        null,
        'the history read wrote in the caller transaction',
      );
      await db.query('COMMIT');

      // Without trusted context no row matches, so nothing can be planned.
      await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await assert.rejects(
        planStoredReceiptReversal(db, target),
        /RECEIPT_REVERSAL_HISTORY_ISSUE_MISSING/u,
        'planned a void without a trusted tenant',
      );
      await db.query('ROLLBACK');

      // A snapshot older than the caller's lock wait is refused.
      for (const level of ['REPEATABLE READ', 'SERIALIZABLE']) {
        await db.query(`BEGIN ISOLATION LEVEL ${level}`);
        await trusted();
        await assert.rejects(
          planStoredReceiptReversal(db, target),
          /RECEIPT_REVERSAL_HISTORY_FRESH_READ_REQUIRED/u,
          'read void history from a stale snapshot under ' + level,
        );
        await db.query('ROLLBACK');
      }

      // The runtime roles cannot run the private read themselves.
      for (const role of ['north_star_runtime', 'north_star_module_runtime']) {
        await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
        await trusted();
        await db.query(`SET LOCAL ROLE ${role}`);
        await assert.rejects(
          planStoredReceiptReversal(db, target),
          /permission denied/u,
          role + ' read private bill history',
        );
        await db.query('ROLLBACK');
      }
      assert.deepEqual(await counts(), before, 'the history read changed rows');
    } finally {
      await db.query('ROLLBACK').catch(() => undefined);
      db.release();
    }
  });
});
