// postgres-suite: postgres-113 (estimate 25 s)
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
import {
  RECEIPT_REVERSAL_CLAIM_SQL,
  RECEIPT_REVERSAL_STAGE_SQL,
  stageReceiptReversal,
} from '../../packages/postgres-provider/src/receipt-reversal-stage.js';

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
          // Returned goods refer to a claim (SUPPLIER-CREDIT-1), so it only goes
          // with them.
          'TRUNCATE ' +
            (table === tables[0] ? tables.join(',') + ' CASCADE' : table),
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
test('the bill reversal read refuses an absent issue and denies runtime roles', async () => {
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

      // Repeat without scope on empty tables. This cannot prove isolation of populated rows.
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

// No posted bill issue can exist in this fixture, so no void claim can be
// staged. This runs the real claim and stage statements with typed arguments
// on the migrated tables, as the trusted internal caller (the migration
// owner), and checks their result columns and refusals. It never inserts a
// claim, grant, journal or settlement.
test('bill void staging runs its real statements, refuses what is absent and changes nothing', async () => {
  await withEphemeralPostgres('bill-reversal-stage', async ({ pool }) => {
    const db = await pool.connect();
    const tenantId = randomUUID();
    const environmentId = randomUUID();
    const target = {
      companyId: randomUUID(),
      entityId: 'acme.app:entity.bill',
      recordId: randomUUID(),
      currencyCode: 'CAD',
    };
    const request = {
      target,
      voidClaimId: randomUUID(),
      voidGrantId: randomUUID(),
      expectedDigest: 'a'.repeat(64),
    };
    const tables = [
      'bill_clearing_claims',
      'bill_clearing_settlements',
      'open_item_approval_grants',
      'open_item_post_dispositions',
      'ledger_entries',
      'ledger_lines',
      'stock_clearing_entitlements',
    ];
    const counts = async () =>
      (
        await db.query<{ counts: Record<string, number> }>(
          `SELECT jsonb_build_object(${tables
            .map((t) => `'${t}',(SELECT count(*) FROM platform.${t})`)
            .join(',')}) AS counts`,
        )
      ).rows[0]!.counts;
    const begin = async () => {
      await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await db.query(
        `SELECT set_config('north_star.tenant_id',$1,true),
                set_config('north_star.environment_id',$2,true)`,
        [tenantId, environmentId],
      );
    };
    const types = async () =>
      new Map(
        (
          await db.query<{ oid: number; typname: string }>(
            "SELECT oid::int AS oid,typname FROM pg_type WHERE typname IN ('text','bool','int4')",
          )
        ).rows.map((t) => [t.oid, t.typname]),
      );
    try {
      await runMigrations(db, await loadMigrations('db/migrations'));
      const before = await counts();
      const names = await types();

      // The statements compile against the real schema with these types.
      for (const [name, sql, parameters] of [
        ['claim', RECEIPT_REVERSAL_CLAIM_SQL, '{uuid,uuid}'],
        ['stage', RECEIPT_REVERSAL_STAGE_SQL, '{uuid,uuid,uuid,uuid[]}'],
      ] as const) {
        await db.query(`PREPARE reversal_${name} AS ${sql}`);
        assert.equal(
          (
            await db.query(
              'SELECT parameter_types::text AS p FROM pg_prepared_statements WHERE name=$1',
              ['reversal_' + name],
            )
          ).rows[0].p,
          parameters,
          `the ${name} statement changed its argument types`,
        );
        await db.query(`DEALLOCATE reversal_${name}`);
      }

      await begin();
      const claim = await db.query(RECEIPT_REVERSAL_CLAIM_SQL, [
        target.companyId,
        request.voidClaimId,
      ]);
      assert.equal(claim.rowCount, 0, 'an absent void claim was found');
      assert.deepEqual(
        claim.fields.map((f) => [f.name, names.get(f.dataTypeID)]),
        [
          ['claimId', 'text'],
          ['entityId', 'text'],
          ['recordId', 'text'],
          ['reasonCode', 'text'],
          ['grantId', 'text'],
          ['releaseId', 'text'],
          ['originalEntryId', 'text'],
          ['fresh', 'bool'],
          ['staged', 'int4'],
          ['granted', 'int4'],
        ],
        'the claim statement no longer returns what the stage parses',
      );
      // The stage statement itself, with typed arguments: nothing to negate.
      const staged = await db.query(RECEIPT_REVERSAL_STAGE_SQL, [
        target.companyId,
        request.voidClaimId,
        randomUUID(),
        [randomUUID(), randomUUID()],
      ]);
      assert.equal(staged.rowCount, 0, 'the stage inserted without originals');
      assert.deepEqual(
        staged.fields.map((f) => [f.name, names.get(f.dataTypeID)]),
        [
          ['reversalOf', 'text'],
          ['claimId', 'text'],
          ['billLineId', 'text'],
          ['movementId', 'text'],
          ['currencyCode', 'text'],
          ['quantity', 'text'],
          ['clearingMinor', 'text'],
          ['lineCostMinor', 'text'],
          ['priceVarianceMinor', 'text'],
          ['taxVarianceMinor', 'text'],
        ],
        'the stage statement no longer returns what the stage compares',
      );
      // On this empty ledger every request must refuse at the
      // real claim read, before any history or insert.
      for (const attempt of [
        request,
        { ...request, voidClaimId: randomUUID() },
        { ...request, target: { ...target, companyId: randomUUID() } },
        { ...request, target: { ...target, recordId: randomUUID() } },
      ])
        await assert.rejects(
          stageReceiptReversal(db, attempt),
          /RECEIPT_REVERSAL_STAGE_CLAIM_ABSENT/u,
          'staged without a stored void claim',
        );
      assert.deepEqual(await counts(), before, 'a refused stage changed rows');
      await db.query('ROLLBACK');
      assert.deepEqual(await counts(), before, 'the rollback left changes');

      // Without trusted context the claim read sees nothing.
      await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await assert.rejects(
        stageReceiptReversal(db, request),
        /RECEIPT_REVERSAL_STAGE_CLAIM_ABSENT/u,
        'staged without a trusted tenant',
      );
      await db.query('ROLLBACK');

      // Neither runtime role can run either statement, and the refusal
      // leaves the caller's transaction aborted until it rolls back.
      for (const role of ['north_star_runtime', 'north_star_module_runtime'])
        for (const run of [
          () => stageReceiptReversal(db, request),
          () =>
            db.query(RECEIPT_REVERSAL_STAGE_SQL, [
              target.companyId,
              request.voidClaimId,
              randomUUID(),
              [randomUUID()],
            ]),
        ]) {
          await begin();
          await db.query(`SET LOCAL ROLE ${role}`);
          await assert.rejects(run(), /permission denied/u, role + ' staged');
          await assert.rejects(
            db.query('SELECT 1'),
            /current transaction is aborted/u,
            'a refused stage left the transaction usable',
          );
          await db.query('ROLLBACK');
        }
      assert.deepEqual(await counts(), before, 'a refused stage changed rows');
    } finally {
      await db.query('ROLLBACK').catch(() => undefined);
      db.release();
    }
  });
});
