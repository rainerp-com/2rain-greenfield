"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-171 (estimate 25 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const node_crypto_1 = require("node:crypto");
const postgres_js_1 = require("../helpers/postgres.js");
const receipt_reversal_history_js_1 = require("../../packages/postgres-provider/src/receipt-reversal-history.js");
const receipt_reversal_stage_js_1 = require("../../packages/postgres-provider/src/receipt-reversal-stage.js");
(0, node_test_1.default)('bill claim and settlement history stays private and append only', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('bill-history', async ({ pool }) => {
        const db = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(db, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            await db.query('BEGIN');
            await db.query('LOCK TABLE platform.bill_clearing_claims,platform.bill_clearing_settlements IN ACCESS EXCLUSIVE MODE');
            const tables = [
                'platform.bill_clearing_claims',
                'platform.bill_clearing_settlements',
            ];
            for (const table of tables) {
                strict_1.default.equal((await db.query('SELECT 1 FROM ' + table + ' LIMIT 1')).rowCount, 0);
                for (const role of [
                    'north_star_runtime',
                    'north_star_module_runtime',
                ]) {
                    const access = await db.query(`SELECT relrowsecurity AND relforcerowsecurity AS guarded,
           has_any_column_privilege($1::name,oid,'SELECT,INSERT,UPDATE,REFERENCES')
           OR has_table_privilege($1::name,oid,'DELETE,TRUNCATE,TRIGGER') AS permitted
           FROM pg_class WHERE oid=$2::regclass`, [role, table]);
                    strict_1.default.deepEqual(access.rows, [{ guarded: true, permitted: false }], table + ' lost row protection for ' + role);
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
                    await strict_1.default.rejects(db.query(sql), { message: 'inventory.documentImmutable' }, 'history accepted ' + sql);
                    await db.query('ROLLBACK TO immutable');
                    await db.query('RELEASE immutable');
                }
            }
        }
        finally {
            try {
                await db.query('ROLLBACK');
            }
            finally {
                db.release();
            }
        }
    });
});
// This fixture stores no bill history: a claim needs a release and a posted
// issue, and a settlement needs a posted receipt. It runs the real history
// statement against the migrated tables, as the trusted internal caller (the
// migration owner), inside the caller's own READ COMMITTED transaction.
(0, node_test_1.default)('the bill reversal read refuses an absent issue and denies runtime roles', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('bill-reversal-history', async ({ pool }) => {
        const db = await pool.connect();
        const tenantId = (0, node_crypto_1.randomUUID)();
        const environmentId = (0, node_crypto_1.randomUUID)();
        const target = {
            companyId: (0, node_crypto_1.randomUUID)(),
            entityId: 'acme.app:entity.bill',
            recordId: (0, node_crypto_1.randomUUID)(),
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
        const counts = async () => (await db.query(`SELECT jsonb_build_object(${tables
            .map((t) => `'${t}',(SELECT count(*) FROM platform.${t})`)
            .join(',')}) AS counts`)).rows[0].counts;
        try {
            await (0, migrations_js_1.runMigrations)(db, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            const before = await counts();
            const trusted = () => db.query(`SELECT set_config('north_star.tenant_id',$1,true),
                  set_config('north_star.environment_id',$2,true)`, [tenantId, environmentId]);
            await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            await trusted();
            const { rows } = await db.query(receipt_reversal_history_js_1.RECEIPT_REVERSAL_HISTORY_SQL, [
                target.companyId,
                target.entityId,
                target.recordId,
            ]);
            strict_1.default.deepEqual(rows, [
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
            ], 'the stored history statement changed shape');
            strict_1.default.throws(() => (0, receipt_reversal_history_js_1.readReversalHistory)(target, rows), /RECEIPT_REVERSAL_HISTORY_ISSUE_MISSING/u, 'planned a void without a stored issue');
            await strict_1.default.rejects((0, receipt_reversal_history_js_1.planStoredReceiptReversal)(db, target), /RECEIPT_REVERSAL_HISTORY_ISSUE_MISSING/u, 'planned a void without a stored issue');
            strict_1.default.equal((await db.query('SELECT pg_current_xact_id_if_assigned() AS x')).rows[0]
                .x, null, 'the history read wrote in the caller transaction');
            await db.query('COMMIT');
            // Repeat without scope on empty tables. This cannot prove isolation of populated rows.
            await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            await strict_1.default.rejects((0, receipt_reversal_history_js_1.planStoredReceiptReversal)(db, target), /RECEIPT_REVERSAL_HISTORY_ISSUE_MISSING/u, 'planned a void without a trusted tenant');
            await db.query('ROLLBACK');
            // A snapshot older than the caller's lock wait is refused.
            for (const level of ['REPEATABLE READ', 'SERIALIZABLE']) {
                await db.query(`BEGIN ISOLATION LEVEL ${level}`);
                await trusted();
                await strict_1.default.rejects((0, receipt_reversal_history_js_1.planStoredReceiptReversal)(db, target), /RECEIPT_REVERSAL_HISTORY_FRESH_READ_REQUIRED/u, 'read void history from a stale snapshot under ' + level);
                await db.query('ROLLBACK');
            }
            // The runtime roles cannot run the private read themselves.
            for (const role of ['north_star_runtime', 'north_star_module_runtime']) {
                await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
                await trusted();
                await db.query(`SET LOCAL ROLE ${role}`);
                await strict_1.default.rejects((0, receipt_reversal_history_js_1.planStoredReceiptReversal)(db, target), /permission denied/u, role + ' read private bill history');
                await db.query('ROLLBACK');
            }
            strict_1.default.deepEqual(await counts(), before, 'the history read changed rows');
        }
        finally {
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
(0, node_test_1.default)('bill void staging runs its real statements, refuses what is absent and changes nothing', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('bill-reversal-stage', async ({ pool }) => {
        const db = await pool.connect();
        const tenantId = (0, node_crypto_1.randomUUID)();
        const environmentId = (0, node_crypto_1.randomUUID)();
        const target = {
            companyId: (0, node_crypto_1.randomUUID)(),
            entityId: 'acme.app:entity.bill',
            recordId: (0, node_crypto_1.randomUUID)(),
            currencyCode: 'CAD',
        };
        const request = {
            target,
            voidClaimId: (0, node_crypto_1.randomUUID)(),
            voidGrantId: (0, node_crypto_1.randomUUID)(),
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
        const counts = async () => (await db.query(`SELECT jsonb_build_object(${tables
            .map((t) => `'${t}',(SELECT count(*) FROM platform.${t})`)
            .join(',')}) AS counts`)).rows[0].counts;
        const begin = async () => {
            await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            await db.query(`SELECT set_config('north_star.tenant_id',$1,true),
                set_config('north_star.environment_id',$2,true)`, [tenantId, environmentId]);
        };
        const types = async () => new Map((await db.query("SELECT oid::int AS oid,typname FROM pg_type WHERE typname IN ('text','bool','int4')")).rows.map((t) => [t.oid, t.typname]));
        try {
            await (0, migrations_js_1.runMigrations)(db, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            const before = await counts();
            const names = await types();
            // The statements compile against the real schema with these types.
            for (const [name, sql, parameters] of [
                ['claim', receipt_reversal_stage_js_1.RECEIPT_REVERSAL_CLAIM_SQL, '{uuid,uuid}'],
                ['stage', receipt_reversal_stage_js_1.RECEIPT_REVERSAL_STAGE_SQL, '{uuid,uuid,uuid,uuid[]}'],
            ]) {
                await db.query(`PREPARE reversal_${name} AS ${sql}`);
                strict_1.default.equal((await db.query('SELECT parameter_types::text AS p FROM pg_prepared_statements WHERE name=$1', ['reversal_' + name])).rows[0].p, parameters, `the ${name} statement changed its argument types`);
                await db.query(`DEALLOCATE reversal_${name}`);
            }
            await begin();
            const claim = await db.query(receipt_reversal_stage_js_1.RECEIPT_REVERSAL_CLAIM_SQL, [
                target.companyId,
                request.voidClaimId,
            ]);
            strict_1.default.equal(claim.rowCount, 0, 'an absent void claim was found');
            strict_1.default.deepEqual(claim.fields.map((f) => [f.name, names.get(f.dataTypeID)]), [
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
            ], 'the claim statement no longer returns what the stage parses');
            // The stage statement itself, with typed arguments: nothing to negate.
            const staged = await db.query(receipt_reversal_stage_js_1.RECEIPT_REVERSAL_STAGE_SQL, [
                target.companyId,
                request.voidClaimId,
                (0, node_crypto_1.randomUUID)(),
                [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()],
            ]);
            strict_1.default.equal(staged.rowCount, 0, 'the stage inserted without originals');
            strict_1.default.deepEqual(staged.fields.map((f) => [f.name, names.get(f.dataTypeID)]), [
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
            ], 'the stage statement no longer returns what the stage compares');
            // On this empty ledger every request must refuse at the
            // real claim read, before any history or insert.
            for (const attempt of [
                request,
                { ...request, voidClaimId: (0, node_crypto_1.randomUUID)() },
                { ...request, target: { ...target, companyId: (0, node_crypto_1.randomUUID)() } },
                { ...request, target: { ...target, recordId: (0, node_crypto_1.randomUUID)() } },
            ])
                await strict_1.default.rejects((0, receipt_reversal_stage_js_1.stageReceiptReversal)(db, attempt), /RECEIPT_REVERSAL_STAGE_CLAIM_ABSENT/u, 'staged without a stored void claim');
            strict_1.default.deepEqual(await counts(), before, 'a refused stage changed rows');
            await db.query('ROLLBACK');
            strict_1.default.deepEqual(await counts(), before, 'the rollback left changes');
            // Without trusted context the claim read sees nothing.
            await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            await strict_1.default.rejects((0, receipt_reversal_stage_js_1.stageReceiptReversal)(db, request), /RECEIPT_REVERSAL_STAGE_CLAIM_ABSENT/u, 'staged without a trusted tenant');
            await db.query('ROLLBACK');
            // Neither runtime role can run either statement, and the refusal
            // leaves the caller's transaction aborted until it rolls back.
            for (const role of ['north_star_runtime', 'north_star_module_runtime'])
                for (const run of [
                    () => (0, receipt_reversal_stage_js_1.stageReceiptReversal)(db, request),
                    () => db.query(receipt_reversal_stage_js_1.RECEIPT_REVERSAL_STAGE_SQL, [
                        target.companyId,
                        request.voidClaimId,
                        (0, node_crypto_1.randomUUID)(),
                        [(0, node_crypto_1.randomUUID)()],
                    ]),
                ]) {
                    await begin();
                    await db.query(`SET LOCAL ROLE ${role}`);
                    await strict_1.default.rejects(run(), /permission denied/u, role + ' staged');
                    await strict_1.default.rejects(db.query('SELECT 1'), /current transaction is aborted/u, 'a refused stage left the transaction usable');
                    await db.query('ROLLBACK');
                }
            strict_1.default.deepEqual(await counts(), before, 'a refused stage changed rows');
        }
        finally {
            await db.query('ROLLBACK').catch(() => undefined);
            db.release();
        }
    });
});
