"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-365 (estimate 157 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const bank_statement_js_1 = require("../../packages/domain/src/bookkeeping/bank-statement.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
// BANK-RECONCILIATION-1: bank deposits and reconciliation (migration
// bank_reconciliation). The SQL tests attest a grant as the approval issuer and
// call each apply in a transaction that is rolled back, so every step's trust
// receipt (verified at commit) is never needed. Several steps of one flow run
// in one transaction; the one-writer-per-transaction tripwire is cleared
// between them, standing in for the separate transactions of the product.
const NS = 'northstar.app:';
const BANK = 'northstar.ledger:capability.bank';
const DEPOSIT = ['northstar.ledger:permission.bank_deposit', BANK];
const RECONCILE = ['northstar.ledger:permission.bank_reconcile', BANK];
const UNRECONCILE = [
    'northstar.ledger:permission.bank_unreconcile',
    BANK,
];
const STEPS = {
    deposit: ['bank_apply_deposit', 'bank_deposit'],
    void: ['bank_apply_deposit_void', 'bank_deposit_void'],
    statement: ['bank_apply_statement', 'bank_statement'],
    match: ['bank_apply_match', 'bank_match'],
    complete: ['bank_apply_complete', 'bank_complete'],
    reopen: ['bank_apply_reopen', 'bank_reopen'],
    post: ['bank_apply_line_post', 'bank_line_post'],
    discard: ['bank_apply_discard', 'bank_discard'],
};
(0, node_test_1.default)('bank deposits and reconciliation: grouped once, matched once, completed only at zero', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('bank-reconciliation', async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const tenantSlug = 'bank-reconciliation';
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            port: 0,
            tenantSlug,
        });
        const runtime = new pg_1.default.Pool({
            ...c,
            user: 'north_star_runtime',
            max: 2,
        });
        const issuer = new pg_1.default.Pool({
            ...c,
            user: 'north_star_approval_issuer',
            max: 1,
        });
        const owner = new pg_1.default.Pool({ ...c, max: 3 });
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, tenantSlug, databaseUrl, tenantSlug);
            const { tenant, environment } = (await pool.query(`SELECT p.tenant_id AS tenant, p.environment_id AS environment
               FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
              WHERE tn.slug = $1`, [tenantSlug])).rows[0];
            const pointer = async () => (await pool.query('SELECT release_id AS release, fence::text AS fence FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1,$2)', [tenant, environment])).rows[0];
            const policyVersion = async () => (await pool.query(`SELECT 'northstar.current-policy/' || coalesce((SELECT policy_version::text
                 FROM platform.current_policy_epochs WHERE (tenant_id, environment_id) = ($1,$2)), '0') AS version`, [tenant, environment])).rows[0].version;
            const master = (await pool.query(`SELECT v->>'physicalTableName' AS "tableName", v#>>'{optimisticRevision,column}' AS column
               FROM platform.active_release_pointers p
               JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
               JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
               JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                 AND blob.artifact_kind = 'projectionChunk'
               CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
              WHERE (p.tenant_id, p.environment_id) = ($1,$2)
                AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
                AND v ? 'legalEntityMaster'`, [tenant, environment])).rows[0];
            const quoted = (name) => `"${name.replaceAll('"', '""')}"`;
            const revisionOf = async (company) => Number((await pool.query(`SELECT ${quoted(master.column)}::text AS revision
                   FROM north_star_module.${quoted(master.tableName)}
                  WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenant, environment, company])).rows[0].revision);
            const principalWith = async (grants, legalEntity = null) => {
                const role = (0, node_crypto_1.randomUUID)();
                await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [tenant, environment, role, `bank_${role.slice(0, 8)}`]);
                for (const [permission, resource] of grants)
                    await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [tenant, environment, role, permission, resource]);
                const principal = (0, node_crypto_1.randomUUID)();
                await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [tenant, environment, principal, role, legalEntity]);
                return principal;
            };
            const trusted = async (work) => {
                const client = await owner.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", [tenant, environment]);
                    return await work(client);
                }
                finally {
                    await client.query('ROLLBACK').catch(() => undefined);
                    client.release();
                }
            };
            let codes = 0;
            const company = async () => {
                const id = (0, node_crypto_1.randomUUID)();
                const made = await world.invoke('legal_entity_create', {
                    recordId: id,
                    relations: {},
                    values: {
                        [NS + 'field.legal_entity_name']: `Bank company ${++codes}`,
                        [NS + 'field.legal_entity_code']: `BANK${codes}`,
                        [NS + 'field.legal_entity_is_default']: false,
                        [NS + 'field.legal_entity_status']: NS + 'option.legal_entity_status_active',
                    },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                const books = {
                    id,
                    bank: (0, node_crypto_1.randomUUID)(),
                    bank2: (0, node_crypto_1.randomUUID)(),
                    undeposited: (0, node_crypto_1.randomUUID)(),
                    revenue: (0, node_crypto_1.randomUUID)(),
                    fees: (0, node_crypto_1.randomUUID)(),
                };
                await trusted(async (client) => {
                    await client.query('SELECT north_star_internal.ledger_provision_company($1)', [id]);
                    await client.query('SELECT north_star_internal.ledger_set_books_start($1,$2)', [id, '2026-01-01']);
                    for (const [account, code, role] of [
                        [books.bank, '1000', 'cash'],
                        [books.bank2, '1010', 'cash'],
                        [books.undeposited, '1050', 'undeposited_funds'],
                        [books.revenue, '4000', 'revenue'],
                        [books.fees, '6100', 'bank_fees'],
                    ])
                        await client.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
                            id,
                            account,
                            code,
                            `northstar.ledger:role.${role}`,
                            `Account ${code}`,
                        ]);
                });
                return books;
            };
            /** A committed journal entry written by the one writer, as a document post or a manual journal would. */
            const entry = (books, kind, day, lines, reasonCode = 'openItem.issue') => trusted(async (client) => {
                const { release } = await pointer();
                await client.query('BEGIN');
                const written = await client.query('SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL) AS id', [
                    release,
                    books.id,
                    kind,
                    JSON.stringify({ civil: day }),
                    'CAD',
                    JSON.stringify(lines.map((l) => ({
                        accountId: l.accountId,
                        roleId: `northstar.ledger:role.${l.role}`,
                        side: l.side,
                        amount: l.amount,
                    }))),
                    JSON.stringify(kind === 'posting'
                        ? {
                            sourceTypeId: `${NS}entity.test_receipt`,
                            recordId: (0, node_crypto_1.randomUUID)(),
                            sourceHeaderRevision: 1,
                            sourceLineSetVersion: 1,
                            ruleId: 'test.receipt',
                            ruleVersion: 1,
                            reasonCode,
                        }
                        : {
                            operationReceiptId: (0, node_crypto_1.randomUUID)(),
                            entryOrdinal: 1,
                            reasonCode: 'test.manual',
                        }),
                ]);
                await client.query('COMMIT');
                return written.rows[0].id;
            });
            /** A posted customer receipt: Dr undeposited funds, Cr revenue (line 1 is the receipt line). */
            const receipt = async (books, day, amount) => ({
                entryId: await entry(books, 'posting', day, [
                    {
                        accountId: books.undeposited,
                        role: 'undeposited_funds',
                        side: 'D',
                        amount,
                    },
                    { accountId: books.revenue, role: 'revenue', side: 'C', amount },
                ]),
                lineNumber: 1,
            });
            const settled = (pending) => pending.then((result) => {
                const rows = result
                    .rows;
                return { outcome: 'admitted', result: rows[0]?.result };
            }, (error) => ({
                outcome: String(error.message),
                result: undefined,
            }));
            /** One attested apply in the open transaction of `client`. */
            const applyIn = async (client, who, step, companyId, args) => {
                const [fn, capability] = STEPS[step];
                const current = await pointer();
                const policy = await policyVersion();
                const key = (0, node_crypto_1.randomUUID)();
                const grant = (0, node_crypto_1.randomUUID)();
                const operation = `${NS}operation.${capability}`;
                const input = {
                    arguments: args,
                    expectedRevision: await revisionOf(companyId),
                    recordId: companyId,
                };
                await issuer.query('SELECT platform.ledger_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', [
                    grant,
                    `northstar.ledger:capability.${capability}`,
                    tenant,
                    environment,
                    who,
                    who,
                    current.release,
                    current.fence,
                    operation,
                    key,
                    JSON.stringify(input),
                    'UI',
                ]);
                await client.query("SELECT set_config('north_star.principal_id',$1,true), set_config('north_star.ledger_entry_written','',true)", [who]);
                await client.query('SAVEPOINT step');
                const outcome = await settled(client.query(`SELECT platform.${fn}($1,$2,$3,$4,$5,$6,$7,$8) AS result`, [
                    grant,
                    current.release,
                    current.fence,
                    operation,
                    key,
                    'UI',
                    policy,
                    JSON.stringify(input),
                ]));
                await client.query(outcome.outcome === 'admitted'
                    ? 'RELEASE SAVEPOINT step'
                    : 'ROLLBACK TO SAVEPOINT step');
                // Each change's value is the canonical JSON text of the fact.
                const applied = outcome.result;
                for (const change of applied?.changes ?? [])
                    if (typeof change.new === 'string')
                        change.new = JSON.parse(change.new);
                return outcome;
            };
            /** A flow in one rolled-back transaction of the owner pool (reads see its rows). */
            const flow = async (work, via = owner) => {
                const client = await via.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", [tenant, environment]);
                    await client.query('BEGIN');
                    return await work(client);
                }
                finally {
                    await client.query('ROLLBACK').catch(() => undefined);
                    client.release();
                }
            };
            const linesOf = (client, entryId) => client
                .query(`SELECT l.account_id::text AS account, l.side, l.amount::text AS amount, x.entry_kind AS kind,
                        to_char(x.accounting_date,'YYYY-MM-DD') AS day
                   FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
                  WHERE (l.tenant_id,l.environment_id,l.entry_id)=($1,$2,$3) ORDER BY l.line_number`, [tenant, environment, entryId])
                .then((r) => r.rows);
            const a = await company();
            const b = await company();
            const depositor = await principalWith([DEPOSIT]);
            const reconciler = await principalWith([RECONCILE]);
            const unreconciler = await principalWith([UNRECONCILE]);
            const nobody = await principalWith([]);
            const voider = await principalWith([DEPOSIT]);
            const bOnly = await principalWith([DEPOSIT, RECONCILE], b.id);
            const r1 = await receipt(a, '2026-03-02', 1000);
            const r2 = await receipt(a, '2026-03-03', 2500);
            const r3 = await receipt(a, '2026-03-04', 400);
            const rb = await receipt(b, '2026-03-02', 1000);
            const deposit = (client, receipts, total, extra = {}, who = depositor, books = a) => applyIn(client, who, 'deposit', books.id, {
                depositId: (0, node_crypto_1.randomUUID)(),
                date: '2026-03-05',
                bankAccountId: books.bank,
                receipts,
                expectedTotal: total,
                ...extra,
            });
            await t.test('a deposit posts one balanced entry moving the total from undeposited funds to the bank', async () => {
                await flow(async (client) => {
                    const made = await deposit(client, [r1, r2], 3500);
                    strict_1.default.equal(made.outcome, 'admitted', made.outcome);
                    const change = made.result.changes[0].new;
                    strict_1.default.equal(change.total, 3500);
                    strict_1.default.deepEqual(await linesOf(client, change.entryId), [
                        {
                            account: a.bank,
                            side: 'D',
                            amount: '3500',
                            kind: 'manual',
                            day: '2026-03-05',
                        },
                        {
                            account: a.undeposited,
                            side: 'C',
                            amount: '3500',
                            kind: 'manual',
                            day: '2026-03-05',
                        },
                    ]);
                });
            });
            await t.test('a receipt is deposited at most once; voiding the deposit restores it', async () => {
                await flow(async (client) => {
                    const first = await deposit(client, [r1, r2], 3500);
                    strict_1.default.equal(first.outcome, 'admitted', first.outcome);
                    const again = await deposit(client, [r2, r3], 2900);
                    strict_1.default.match(again.outcome, /bank\.receiptAlreadyDeposited/u, `a deposited receipt was deposited again: ${again.outcome}`);
                    const candidates = await client.query("SELECT set_config('north_star.principal_id',$4,true), platform.bank_deposit_candidates($1,$2,$3) AS c", [
                        a.id,
                        (await pointer()).release,
                        (await pointer()).fence,
                        depositor,
                    ]);
                    strict_1.default.deepEqual(candidates.rows[0].c.map((x) => x.entryId), [r3.entryId]);
                    const voided = await applyIn(client, depositor, 'void', a.id, {
                        depositId: first.result.changes[0].new.depositId,
                        date: '2026-03-06',
                        reason: 'Deposit slip lost; redo',
                    });
                    strict_1.default.equal(voided.outcome, 'admitted', voided.outcome);
                    strict_1.default.deepEqual((await linesOf(client, voided.result.changes[0].new.entryId)).map((l) => [l.account, l.side, l.amount]), [
                        [a.bank, 'C', '3500'],
                        [a.undeposited, 'D', '3500'],
                    ]);
                    const redo = await deposit(client, [r2, r3], 2900);
                    strict_1.default.equal(redo.outcome, 'admitted', redo.outcome);
                });
            });
            await t.test('a second live deposit item for one receipt line is refused by the store itself', async () => {
                await flow(async (client) => {
                    const first = await deposit(client, [r1], 1000);
                    strict_1.default.equal(first.outcome, 'admitted', first.outcome);
                    const second = await deposit(client, [r3], 400);
                    strict_1.default.equal(second.outcome, 'admitted', second.outcome);
                    await client.query('SAVEPOINT raw');
                    const raced = await settled(client.query(`INSERT INTO platform.bank_deposit_items (tenant_id,environment_id,company_id,deposit_id,entry_id,line_number,amount)
                     VALUES ($1,$2,$3,$4,$5,1,1000)`, [
                        tenant,
                        environment,
                        a.id,
                        second.result.changes[0].new.depositId,
                        r1.entryId,
                    ]));
                    strict_1.default.match(raced.outcome, /bank_deposit_items_once/u, `a receipt line was held by two live deposits: ${raced.outcome}`);
                });
            });
            await t.test('a deposit refuses other companies, non-receipt lines, a changed total and a closed day', async () => {
                await flow(async (client) => {
                    const crossed = await deposit(client, [r1, rb], 2000);
                    strict_1.default.match(crossed.outcome, /bank\.receiptUnavailable/u, `another company's receipt was deposited: ${crossed.outcome}`);
                    const revenueLine = await deposit(client, [{ entryId: r1.entryId, lineNumber: 2 }], 1000);
                    strict_1.default.match(revenueLine.outcome, /bank\.notUndepositedReceipt/u);
                    const changed = await deposit(client, [r1], 999);
                    strict_1.default.match(changed.outcome, /bank\.depositTotalChanged/u);
                    const notBank = await deposit(client, [r1], 1000, {
                        bankAccountId: a.revenue,
                    });
                    strict_1.default.match(notBank.outcome, /bank\.accountNotBank/u);
                    const denied = await deposit(client, [r1], 1000, {}, nobody);
                    strict_1.default.match(denied.outcome, /ledger\.unavailable/u);
                    const scoped = await deposit(client, [r1], 1000, {}, bOnly);
                    strict_1.default.match(scoped.outcome, /ledger\.unavailable/u);
                });
                // The runtime role may call the apply; the ledger's own permission refuses.
                await flow(async (client) => {
                    const denied = await deposit(client, [r1], 1000, {}, nobody);
                    strict_1.default.match(denied.outcome, /ledger\.unavailable/u);
                }, runtime);
            });
            await t.test('a deposit dated in closed books is refused by the writer', async () => {
                await flow(async (client) => {
                    await client.query(`INSERT INTO platform.boundary_lock_events (tenant_id,environment_id,owner_engine,boundary,scope_id,
                   event_number,action,span,prior_through,new_through,snapshot_counter,exception_count,principal_id,invocation_id)
                   VALUES ($1,$2,'northstar.ledger','closedThrough',$3,
                     (SELECT coalesce(max(event_number),0)+1 FROM platform.boundary_lock_events WHERE scope_id=$3),
                     'close','period',NULL,'2026-03-31',0,0,gen_random_uuid(),gen_random_uuid())`, [tenant, environment, a.id]);
                    await client.query("SELECT north_star_internal.ledger_set_closed_through($1,'2026-03-31')", [a.id]);
                    const closed = await deposit(client, [r1], 1000);
                    strict_1.default.match(closed.outcome, /ledger\.closedBooks/u);
                });
            });
            /** The open-item void of a receipt: the writer's mirror with reason openItem.void. */
            const voidReceipt = async (client, receiptLine, day) => {
                const source = (await client.query('SELECT source_type_id AS type, record_id::text AS record FROM platform.ledger_entries WHERE entry_id=$1', [receiptLine.entryId])).rows[0];
                await client.query("SELECT set_config('north_star.ledger_entry_written','',true)");
                await client.query('SAVEPOINT receipt_void');
                const outcome = await settled(client.query('SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,NULL,$6,$7)', [
                    (await pointer()).release,
                    a.id,
                    'posting',
                    JSON.stringify({ civil: day }),
                    'CAD',
                    JSON.stringify({
                        sourceTypeId: source.type,
                        recordId: source.record,
                        sourceHeaderRevision: 1,
                        sourceLineSetVersion: 1,
                        ruleId: 'test.receipt',
                        ruleVersion: 1,
                        reasonCode: 'openItem.void',
                    }),
                    receiptLine.entryId,
                ]));
                await client.query(outcome.outcome === 'admitted'
                    ? 'RELEASE SAVEPOINT receipt_void'
                    : 'ROLLBACK TO SAVEPOINT receipt_void');
                return outcome.outcome;
            };
            await t.test('a deposited receipt cannot be voided until its deposit is voided', async () => {
                await flow(async (client) => {
                    const made = await deposit(client, [r1, r2], 3500);
                    strict_1.default.equal(made.outcome, 'admitted', made.outcome);
                    const voided = await voidReceipt(client, r1, '2026-03-06');
                    strict_1.default.match(voided, /bank\.receiptDeposited/u, `a deposited receipt was voided: ${voided}`);
                    const undone = await applyIn(client, depositor, 'void', a.id, {
                        depositId: made.result.changes[0].new.depositId,
                        date: '2026-03-06',
                        reason: 'Receipt bounced',
                    });
                    strict_1.default.equal(undone.outcome, 'admitted', undone.outcome);
                    strict_1.default.equal(await voidReceipt(client, r1, '2026-03-07'), 'admitted');
                    // A voided receipt is no longer one a deposit can take.
                    const again = await deposit(client, [r1], 1000);
                    strict_1.default.match(again.outcome, /bank\.notUndepositedReceipt/u);
                });
            });
            await t.test('deposit and void dates follow the money; the voider is kept; the deposit permission is its own', async () => {
                await flow(async (client) => {
                    const byReconciler = await deposit(client, [r1], 1000, {}, reconciler);
                    strict_1.default.match(byReconciler.outcome, /ledger\.unavailable/u, `a principal without bank_deposit deposited: ${byReconciler.outcome}`);
                    const early = await deposit(client, [r1, r3], 1400, {
                        date: '2026-03-03',
                    });
                    strict_1.default.match(early.outcome, /bank\.depositBeforeReceipt: 2026-03-04/u, `a deposit dated before its receipt was admitted: ${early.outcome}`);
                    const made = await deposit(client, [r1], 1000);
                    strict_1.default.equal(made.outcome, 'admitted', made.outcome);
                    const id = made.result.changes[0].new.depositId;
                    const backdated = await applyIn(client, voider, 'void', a.id, {
                        depositId: id,
                        date: '2026-03-04',
                        reason: 'Wrong account',
                    });
                    strict_1.default.match(backdated.outcome, /bank\.voidBeforeDeposit/u, `a void dated before its deposit was admitted: ${backdated.outcome}`);
                    const voided = await applyIn(client, voider, 'void', a.id, {
                        depositId: id,
                        date: '2026-03-05',
                        reason: 'Wrong account',
                    });
                    strict_1.default.equal(voided.outcome, 'admitted', voided.outcome);
                    const row = (await client.query('SELECT void_principal_id::text AS by, voided_at IS NOT NULL AS at FROM platform.bank_deposits WHERE deposit_id=$1', [id])).rows[0];
                    strict_1.default.equal(row.by, voider, `the voider was not stored: ${row.by}`);
                    strict_1.default.equal(row.at, true);
                    const reused = await deposit(client, [r2], 2500, {
                        depositId: id,
                    });
                    strict_1.default.match(reused.outcome, /bank\.depositExists/u);
                });
            });
            // Reconciliation fixtures on company A's bank account: a deposit of
            // 3500 (posted in each flow), a fee of 25 posted by a manual journal
            // (Dr bank fees, Cr bank), and the statement for March.
            const fee = await entry(a, 'manual', '2026-03-20', [
                { accountId: a.fees, role: 'bank_fees', side: 'D', amount: 25 },
                { accountId: a.bank, role: 'cash', side: 'C', amount: 25 },
            ]);
            const feeB = await entry(b, 'manual', '2026-03-20', [
                { accountId: b.fees, role: 'bank_fees', side: 'D', amount: 25 },
                { accountId: b.bank, role: 'cash', side: 'C', amount: 25 },
            ]);
            const csv = (0, bank_statement_js_1.parseBankStatementCsv)('Date,Amount,Description\n2026-03-06,35.00,Deposit\n2026-03-21,-0.25,"Service fee, March"\n', 2);
            const statement = (client, extra = {}, who = reconciler) => applyIn(client, who, 'statement', a.id, {
                reconciliationId: (0, node_crypto_1.randomUUID)(),
                bankAccountId: a.bank,
                currency: 'CAD',
                periodStart: '2026-03-01',
                periodEnd: '2026-03-31',
                openingBalance: 0,
                closingBalance: 3475,
                lines: csv,
                ...extra,
            });
            const review = async (client, id, who = reconciler) => {
                const current = await pointer();
                await client.query("SELECT set_config('north_star.principal_id',$1,true)", [who]);
                return (await client.query('SELECT platform.bank_reconciliation_review($1,$2,$3,$4,3) AS r', [a.id, current.release, current.fence, id])).rows[0].r;
            };
            /** Deposit, statement, review: the March reconciliation ready to match. */
            const ready = async (client, extra = {}) => {
                const made = await deposit(client, [r1, r2], 3500);
                strict_1.default.equal(made.outcome, 'admitted', made.outcome);
                const started = await statement(client, extra);
                strict_1.default.equal(started.outcome, 'admitted', started.outcome);
                const id = started.result.changes[0].new.reconciliationId;
                return {
                    id,
                    depositEntry: made.result.changes[0].new.entryId,
                };
            };
            const match = (client, id, revision, pairs, unmatch = []) => applyIn(client, reconciler, 'match', a.id, {
                reconciliationId: id,
                reconciliationRevision: revision,
                match: pairs,
                unmatch,
            });
            // ACCOUNTING-WIRING-1 (F2): a completion carries the outstanding
            // count and total the person confirmed; these flows confirm what
            // the review shows (the F2 test below confirms other values).
            // ACCOUNTING-WIRING-2 (1a): and the review reference it showed.
            const reviewToken = async (client, id, extra = []) => (await client.query(`SELECT north_star_internal.bank_review_token(r, north_star_internal.bank_outstanding(r, $2::jsonb)) AS token
                   FROM platform.bank_reconciliations r WHERE r.reconciliation_id = $1`, [id, JSON.stringify(extra)])).rows[0].token;
            const confirmedNow = async (client, id) => {
                const { figures } = await review(client, id);
                return {
                    expectedOutstandingCount: figures.outstandingItems,
                    expectedOutstandingTotal: figures.outstanding,
                    expectedReview: await reviewToken(client, id),
                };
            };
            const complete = async (client, id, revision) => applyIn(client, reconciler, 'complete', a.id, {
                reconciliationId: id,
                reconciliationRevision: revision,
                ...(await confirmedNow(client, id)),
            });
            /** Every posted line of company A, as count:sum (a changed or extra entry moves it). */
            const postedLines = async (client) => (await client.query(`SELECT count(*)::text || ':' || coalesce(sum(l.amount), 0)::text AS n FROM platform.ledger_lines l
                  WHERE l.company_id = $1`, [a.id])).rows[0].n;
            await t.test('the review proposes exact-amount lines in the date window; confirmed matches complete at zero', async () => {
                await flow(async (client) => {
                    const { id, depositEntry } = await ready(client);
                    const before = await review(client, id);
                    strict_1.default.deepEqual(before.figures, {
                        opening: 0,
                        closing: 3475,
                        cleared: 0,
                        book: 3475,
                        difference: 0,
                        outstanding: 3475,
                        outstandingItems: 2,
                        statementTotal: 3475,
                        unmatchedLines: 2,
                    }, 'the review figures do not compare the closing balance with the books');
                    strict_1.default.deepEqual(before.lines.map((l) => l.proposals.map((p) => [p.entryId, p.lineNumber])), [[[depositEntry, 1]], [[fee, 2]]]);
                    const early = await complete(client, id, 1);
                    strict_1.default.match(early.outcome, /bank\.statementLinesUnmatched: 2/u);
                    const matched = await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                    ]);
                    strict_1.default.equal(matched.outcome, 'admitted', matched.outcome);
                    const after = await review(client, id);
                    strict_1.default.equal(after.figures.difference, 0);
                    strict_1.default.equal(after.figures.cleared, 3475);
                    strict_1.default.equal(after.figures.outstanding, 0);
                    const done = await complete(client, id, 2);
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                    const locked = await match(client, id, 3, [], [1]);
                    strict_1.default.match(locked.outcome, /bank\.reconciliationLocked/u, `a completed reconciliation's match changed: ${locked.outcome}`);
                    const voidLocked = await applyIn(client, depositor, 'void', a.id, {
                        depositId: (await client.query('SELECT deposit_id::text AS id FROM platform.bank_deposits WHERE entry_id=$1', [depositEntry])).rows[0].id,
                        // Ruling B (ACCOUNTING-WIRING-2 review fixes): a void dated
                        // after the completed month is admitted (its own test);
                        // dated into it, it is refused.
                        date: '2026-03-31',
                        reason: 'mistake',
                    });
                    strict_1.default.match(voidLocked.outcome, /bank\.depositReconciled/u, `a matched deposit was voided: ${voidLocked.outcome}`);
                    const events = await client.query('SELECT action FROM platform.bank_reconciliation_events WHERE reconciliation_id=$1 ORDER BY event_number', [id]);
                    strict_1.default.deepEqual(events.rows.map((r) => r.action), ['statement', 'match', 'complete']);
                });
            });
            await t.test('a reconciliation with a non-zero difference cannot be completed', async () => {
                await flow(async (client) => {
                    // A closing balance one cent off its lines is refused at import.
                    const made = await deposit(client, [r1, r2], 3500);
                    strict_1.default.equal(made.outcome, 'admitted', made.outcome);
                    const offByOne = await statement(client, {
                        closingBalance: 3476,
                    });
                    strict_1.default.match(offByOne.outcome, /bank\.statementDoesNotAddUp: 1/u, `a statement that does not add up was started: ${offByOne.outcome}`);
                    // The statement adds up and every line is matched, but the
                    // books hold one more bank payment of 1.00 dated 25 February,
                    // before this first statement starts and not named as an
                    // outstanding item (ruling 2 lists the period's own uncleared
                    // lines by itself): the statement plus the outstanding items
                    // is 1.00 above the books, so completion is refused.
                    await client.query("SELECT set_config('north_star.ledger_entry_written','',true)");
                    await client.query('SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL)', [
                        (await pointer()).release,
                        a.id,
                        'manual',
                        JSON.stringify({ civil: '2026-02-25' }),
                        'CAD',
                        JSON.stringify([
                            { accountId: a.fees, side: 'D', amount: 100 },
                            { accountId: a.bank, side: 'C', amount: 100 },
                        ]),
                        JSON.stringify({
                            operationReceiptId: (0, node_crypto_1.randomUUID)(),
                            entryOrdinal: 1,
                            reasonCode: 'test.manual',
                        }),
                    ]);
                    const cheque = (await client.query("SELECT entry_id::text AS id FROM platform.ledger_entries WHERE company_id=$1 AND accounting_date='2026-02-25'", [a.id])).rows[0].id;
                    const started = await statement(client);
                    strict_1.default.equal(started.outcome, 'admitted', started.outcome);
                    const id = started.result.changes[0].new.reconciliationId;
                    const depositEntry = made.result.changes[0].new.entryId;
                    const matched = await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                    ]);
                    strict_1.default.equal(matched.outcome, 'admitted', matched.outcome);
                    const done = await complete(client, id, 2);
                    strict_1.default.match(done.outcome, /bank\.differenceNotZero: 100/u, `a reconciliation completed with a difference: ${done.outcome}`);
                    const figures = (await review(client, id)).figures;
                    strict_1.default.deepEqual([figures.difference, figures.book, figures.outstanding], [100, 3375, 0]);
                    // Named as an outstanding item, the uncleared cheque closes
                    // the gap and the month completes.
                    const listed = await applyIn(client, reconciler, 'complete', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 2,
                        outstanding: [{ entryId: cheque, lineNumber: 2 }],
                        expectedOutstandingCount: 1,
                        expectedOutstandingTotal: '-1.00',
                        expectedReview: await reviewToken(client, id, [
                            { entryId: cheque, lineNumber: 2 },
                        ]),
                    });
                    strict_1.default.equal(listed.outcome, 'admitted', listed.outcome);
                });
            });
            await t.test('a journal line is matched to at most one statement line', async () => {
                await flow(async (client) => {
                    const { id, depositEntry } = await ready(client);
                    const first = await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                    ]);
                    strict_1.default.equal(first.outcome, 'admitted', first.outcome);
                    await client.query('SAVEPOINT raw');
                    const twice = await settled(client.query(`INSERT INTO platform.bank_reconciliation_matches (tenant_id,environment_id,company_id,reconciliation_id,
                       statement_line,entry_id,entry_line,invocation_id)
                     VALUES ($1,$2,$3,$4,2,$5,1,gen_random_uuid())`, [tenant, environment, a.id, id, depositEntry]));
                    strict_1.default.match(twice.outcome, /bank_matches_entry_once/u, `a journal line was matched to two statement lines: ${twice.outcome}`);
                    await client.query('ROLLBACK TO SAVEPOINT raw');
                    const again = await match(client, id, 2, [
                        { statementLine: 2, entryId: depositEntry, lineNumber: 1 },
                    ]);
                    strict_1.default.match(again.outcome, /bank\.(amountMismatch|entryAlreadyMatched)/u);
                });
            });
            await t.test("another company's journal line cannot be matched", async () => {
                await flow(async (client) => {
                    const { id } = await ready(client);
                    const crossed = await match(client, id, 1, [
                        { statementLine: 2, entryId: feeB, lineNumber: 2 },
                    ]);
                    strict_1.default.match(crossed.outcome, /bank\.entryUnavailable/u, `another company's journal line was matched: ${crossed.outcome}`);
                    const wrongAmount = await match(client, id, 1, [
                        { statementLine: 1, entryId: fee, lineNumber: 2 },
                    ]);
                    strict_1.default.match(wrongAmount.outcome, /bank\.amountMismatch/u);
                    const stale = await match(client, id, 9, [
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                    ]);
                    strict_1.default.match(stale.outcome, /bank\.reconciliationChanged/u);
                });
            });
            await t.test('reopening a completed reconciliation is its own permission, needs a reason and is audited', async () => {
                await flow(async (client) => {
                    const { id, depositEntry } = await ready(client);
                    await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                    ]);
                    const done = await complete(client, id, 2);
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                    const byReconciler = await applyIn(client, reconciler, 'reopen', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 3,
                        reason: 'Fee was posted to the wrong account',
                    });
                    strict_1.default.match(byReconciler.outcome, /ledger\.unavailable/u, `a reconcile-only principal reopened a completed reconciliation: ${byReconciler.outcome}`);
                    const noReason = await applyIn(client, unreconciler, 'reopen', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 3,
                        reason: ' ',
                    });
                    strict_1.default.match(noReason.outcome, /bank\.reasonRequired/u);
                    const reopened = await applyIn(client, unreconciler, 'reopen', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 3,
                        reason: 'Fee was posted to the wrong account',
                    });
                    strict_1.default.equal(reopened.outcome, 'admitted', reopened.outcome);
                    const unmatched = await match(client, id, 4, [], [2]);
                    strict_1.default.equal(unmatched.outcome, 'admitted', unmatched.outcome);
                    const events = await client.query('SELECT action, reason, principal_id::text AS principal FROM platform.bank_reconciliation_events WHERE reconciliation_id=$1 ORDER BY event_number', [id]);
                    strict_1.default.deepEqual(events.rows.slice(3), [
                        {
                            action: 'reopen',
                            reason: 'Fee was posted to the wrong account',
                            principal: unreconciler,
                        },
                        { action: 'match', reason: null, principal: reconciler },
                    ]);
                });
            });
            await t.test('the next statement continues from the completed one', async () => {
                await flow(async (client) => {
                    const { id, depositEntry } = await ready(client);
                    await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                    ]);
                    strict_1.default.equal((await complete(client, id, 2)).outcome, 'admitted');
                    const april = {
                        periodStart: '2026-04-01',
                        periodEnd: '2026-04-30',
                        lines: [
                            { date: '2026-04-02', amount: 100, description: 'x' },
                        ],
                    };
                    const wrongOpening = await statement(client, {
                        ...april,
                        openingBalance: 0,
                        closingBalance: 100,
                    });
                    strict_1.default.match(wrongOpening.outcome, /bank\.openingMismatch: 3475/u);
                    const overlap = await statement(client, {
                        ...april,
                        periodStart: '2026-03-31',
                        openingBalance: 3475,
                        closingBalance: 3575,
                    });
                    strict_1.default.match(overlap.outcome, /bank\.periodOverlaps/u);
                    const next = await statement(client, {
                        ...april,
                        openingBalance: 3475,
                        closingBalance: 3575,
                    });
                    strict_1.default.equal(next.outcome, 'admitted', next.outcome);
                    const second = await statement(client, {
                        reconciliationId: (0, node_crypto_1.randomUUID)(),
                        ...april,
                        periodStart: '2026-05-01',
                        periodEnd: '2026-05-31',
                        lines: [{ date: '2026-05-02', amount: 1, description: '' }],
                        openingBalance: 3475,
                        closingBalance: 3476,
                    });
                    strict_1.default.match(second.outcome, /bank\.reconciliationOpen/u);
                });
            });
            await t.test("a voided deposit's entries are not matched (the match shares the deposit's lock)", async () => {
                await flow(async (client) => {
                    const { id, depositEntry } = await ready(client);
                    const depositId = (await client.query('SELECT deposit_id::text AS id FROM platform.bank_deposits WHERE entry_id=$1', [depositEntry])).rows[0].id;
                    const voided = await applyIn(client, depositor, 'void', a.id, {
                        depositId,
                        date: '2026-03-06',
                        reason: 'Slip lost',
                    });
                    strict_1.default.equal(voided.outcome, 'admitted', voided.outcome);
                    const matched = await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                    ]);
                    strict_1.default.match(matched.outcome, /bank\.depositVoided/u, `a voided deposit's entry was matched: ${matched.outcome}`);
                });
            });
            await t.test('an unfinished reconciliation is discarded with a reason; its matches are released', async () => {
                await flow(async (client) => {
                    const { id, depositEntry } = await ready(client);
                    const matched = await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                    ]);
                    strict_1.default.equal(matched.outcome, 'admitted', matched.outcome);
                    const byNobody = await applyIn(client, nobody, 'discard', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 2,
                        reason: 'Wrong file',
                    });
                    strict_1.default.match(byNobody.outcome, /ledger\.unavailable/u);
                    const discarded = await applyIn(client, reconciler, 'discard', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 2,
                        reason: 'Wrong file',
                    });
                    strict_1.default.equal(discarded.outcome, 'admitted', discarded.outcome);
                    const live = await client.query('SELECT count(*)::int AS n FROM platform.bank_reconciliation_matches WHERE reconciliation_id=$1 AND live', [id]);
                    strict_1.default.equal(live.rows[0].n, 0);
                    const after = await match(client, id, 3, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                    ]);
                    // Refused by the state check, and behind it by the row guard
                    // (a discarded reconciliation's revision never moves).
                    strict_1.default.match(after.outcome, /bank\.(reconciliationLocked|appendOnly)/u, `a discarded reconciliation's match changed: ${after.outcome}`);
                    const next = await statement(client);
                    strict_1.default.equal(next.outcome, 'admitted', next.outcome);
                    const events = await client.query('SELECT action, reason FROM platform.bank_reconciliation_events WHERE reconciliation_id=$1 ORDER BY event_number', [id]);
                    strict_1.default.deepEqual(events.rows.at(-1), {
                        action: 'discard',
                        reason: 'Wrong file',
                    });
                });
            });
            /** Close company A's books through `day` inside the open transaction. */
            const closeThrough = async (client, day) => {
                await client.query(`INSERT INTO platform.boundary_lock_events (tenant_id,environment_id,owner_engine,boundary,scope_id,
               event_number,action,span,prior_through,new_through,snapshot_counter,exception_count,principal_id,invocation_id)
               VALUES ($1,$2,'northstar.ledger','closedThrough',$3,
                 (SELECT coalesce(max(event_number),0)+1 FROM platform.boundary_lock_events WHERE scope_id=$3),
                 'close','period',NULL,$4,0,0,gen_random_uuid(),gen_random_uuid())`, [tenant, environment, a.id, day]);
                await client.query('SELECT north_star_internal.ledger_set_closed_through($1,$2)', [a.id, day]);
            };
            /** A manual bank payment on company A's bank account (Dr fees, Cr bank: line 2 is the bank line). */
            const payment = async (client, day, amount) => {
                await client.query("SELECT set_config('north_star.ledger_entry_written','',true)");
                return (await client.query('SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL) AS id', [
                    (await pointer()).release,
                    a.id,
                    'manual',
                    JSON.stringify({ civil: day }),
                    'CAD',
                    JSON.stringify([
                        { accountId: a.fees, side: 'D', amount },
                        { accountId: a.bank, side: 'C', amount },
                    ]),
                    JSON.stringify({
                        operationReceiptId: (0, node_crypto_1.randomUUID)(),
                        entryOrdinal: 1,
                        reasonCode: 'test.manual',
                    }),
                ])).rows[0].id;
            };
            await t.test('a fee posted from a statement line posts at most once: its match is undone only by reversing it, and its statement is not discarded while it is bound', async () => {
                await flow(async (client) => {
                    // March with a third line the books do not have: a 0.40 charge.
                    const lines = [
                        ...csv,
                        {
                            date: '2026-03-28',
                            amount: -40,
                            description: 'Account charge',
                        },
                    ];
                    const { id } = await ready(client, {
                        lines,
                        closingBalance: 3435,
                    });
                    const post = (reconciliation, revision, line, accountId) => applyIn(client, reconciler, 'post', a.id, {
                        reconciliationId: reconciliation,
                        reconciliationRevision: revision,
                        statementLine: line,
                        accountId,
                    });
                    const posted = await post(id, 1, 3, a.fees);
                    strict_1.default.equal(posted.outcome, 'admitted', posted.outcome);
                    const first = posted.result.changes[0].new.entryId;
                    const again = await post(id, 2, 3, a.fees);
                    strict_1.default.match(again.outcome, /bank\.statementLineMatched: 3/u, `a matched statement line was posted again: ${again.outcome}`);
                    const toRevenue = await post(id, 2, 2, a.revenue);
                    strict_1.default.match(toRevenue.outcome, /bank\.feeAccountRefused/u, `a fee was posted to a revenue account: ${toRevenue.outcome}`);
                    const toFees = await post(id, 2, 1, a.fees);
                    strict_1.default.match(toFees.outcome, /bank\.interestAccountRefused/u, `interest was posted to a fee account: ${toFees.outcome}`);
                    const discard = (reconciliation, revision) => applyIn(client, reconciler, 'discard', a.id, {
                        reconciliationId: reconciliation,
                        reconciliationRevision: revision,
                        reason: 'Closing balance mistyped',
                    });
                    const bound = await discard(id, 2);
                    strict_1.default.match(bound.outcome, /bank\.postedLinesBound: 3/u, `a reconciliation with a posted line was discarded: ${bound.outcome}`);
                    // The reversal is dated as the fee: refused in closed books.
                    await client.query('SAVEPOINT closed');
                    await closeThrough(client, '2026-03-31');
                    const closedUndo = await match(client, id, 2, [], [3]);
                    strict_1.default.match(closedUndo.outcome, /ledger\.closedBooks/u);
                    await client.query('ROLLBACK TO SAVEPOINT closed');
                    const undone = await match(client, id, 2, [], [3]);
                    strict_1.default.equal(undone.outcome, 'admitted', undone.outcome);
                    const reversal = undone.result.changes[0].new.reversalEntryId;
                    strict_1.default.ok(reversal, 'undoing the posted line wrote no reversal');
                    strict_1.default.deepEqual((await linesOf(client, reversal)).map((l) => [
                        l.account,
                        l.side,
                        l.amount,
                        l.day,
                    ]), [
                        [a.fees, 'C', '40', '2026-03-28'],
                        [a.bank, 'D', '40', '2026-03-28'],
                    ]);
                    const rematched = await match(client, id, 3, [
                        { statementLine: 3, entryId: first, lineNumber: 2 },
                    ]);
                    strict_1.default.match(rematched.outcome, /bank\.entryReversed/u);
                    const discarded = await discard(id, 3);
                    strict_1.default.equal(discarded.outcome, 'admitted', discarded.outcome);
                    // The corrected statement, imported again: its line posts once more.
                    const reimported = await statement(client, {
                        lines,
                        closingBalance: 3435,
                    });
                    strict_1.default.equal(reimported.outcome, 'admitted', reimported.outcome);
                    const reposted = await post(reimported.result.changes[0].new.reconciliationId, 1, 3, a.fees);
                    strict_1.default.equal(reposted.outcome, 'admitted', reposted.outcome);
                    const net = await client.query(`SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS n
                     FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
                    WHERE l.account_id=$1 AND x.reason_code IN ('bank.fee','bank.interest','bank.postReversal')`, [a.fees]);
                    strict_1.default.equal(net.rows[0].n, '40', "the statement line's fee is in the books more than once");
                });
            });
            await t.test('a month completes with an uncleared cheque listed as outstanding; it carries to the next statement', async () => {
                await flow(async (client) => {
                    const { id, depositEntry } = await ready(client);
                    const cheque = await payment(client, '2026-03-25', 100);
                    const before = await review(client, id);
                    strict_1.default.equal(before.figures.outstandingItems, 3);
                    const matched = await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                    ]);
                    strict_1.default.equal(matched.outcome, 'admitted', matched.outcome);
                    const after = await review(client, id);
                    strict_1.default.deepEqual([
                        after.figures.difference,
                        after.figures.book,
                        after.figures.outstanding,
                    ], [0, 3375, -100]);
                    // A line already matched is not an outstanding item.
                    const wrong = await applyIn(client, reconciler, 'complete', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 2,
                        outstanding: [{ entryId: depositEntry, lineNumber: 1 }],
                        ...(await confirmedNow(client, id)),
                    });
                    strict_1.default.match(wrong.outcome, /bank\.outstandingRefused/u);
                    const done = await complete(client, id, 2);
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                    const carried = await client.query('SELECT entry_id::text AS entry, amount::text AS amount FROM platform.bank_outstanding_items WHERE reconciliation_id=$1', [id]);
                    strict_1.default.deepEqual(carried.rows, [
                        { entry: cheque, amount: '-100' },
                    ]);
                    // April: the cheque clears; the carried item is matched.
                    const april = await statement(client, {
                        periodStart: '2026-04-01',
                        periodEnd: '2026-04-30',
                        openingBalance: 3475,
                        closingBalance: 3375,
                        lines: [
                            {
                                date: '2026-04-03',
                                amount: -100,
                                description: 'Cheque 101',
                            },
                        ],
                    });
                    strict_1.default.equal(april.outcome, 'admitted', april.outcome);
                    const next = april.result.changes[0].new.reconciliationId;
                    const listed = await review(client, next);
                    strict_1.default.deepEqual([listed.figures.outstandingItems, listed.figures.difference], [1, 0], 'the April figures do not count the carried cheque');
                    strict_1.default.deepEqual(listed.lines[0].proposals.map((p) => p.entryId), [], 'a cheque written 9 days earlier is outside the 3-day window');
                    const cleared = await match(client, next, 1, [
                        { statementLine: 1, entryId: cheque, lineNumber: 2 },
                    ]);
                    strict_1.default.equal(cleared.outcome, 'admitted', cleared.outcome);
                    const aprilDone = await complete(client, next, 2);
                    strict_1.default.equal(aprilDone.outcome, 'admitted', aprilDone.outcome);
                });
            });
            // ACCOUNTING-WIRING-1 F1: a deposit voided after the statement's
            // period end is still in the books at the period end; it stays one
            // of that period's outstanding items (as of the period end) and the
            // month completes. Before 0204 the deposit counted as netted whatever
            // the void's date, so the difference could never reach zero.
            await t.test('a deposit voided after the period end stays an outstanding item of that period; the month completes', async () => {
                await flow(async (client) => {
                    const made = await deposit(client, [r1, r2], 3500);
                    strict_1.default.equal(made.outcome, 'admitted', made.outcome);
                    const depositEntry = made.result.changes[0].new.entryId;
                    const voided = await applyIn(client, voider, 'void', a.id, {
                        depositId: made.result.changes[0].new.depositId,
                        date: '2026-04-02',
                        reason: 'Never reached the bank',
                    });
                    strict_1.default.equal(voided.outcome, 'admitted', voided.outcome);
                    // The bank's March statement shows only the fee.
                    const started = await statement(client, {
                        closingBalance: -25,
                        lines: [csv[1]],
                    });
                    strict_1.default.equal(started.outcome, 'admitted', started.outcome);
                    const id = started.result.changes[0].new.reconciliationId;
                    const matched = await match(client, id, 1, [
                        { statementLine: 1, entryId: fee, lineNumber: 2 },
                    ]);
                    strict_1.default.equal(matched.outcome, 'admitted', matched.outcome);
                    const figures = (await review(client, id)).figures;
                    strict_1.default.deepEqual([
                        figures.book,
                        figures.outstanding,
                        figures.outstandingItems,
                        figures.difference,
                    ], [3475, 3500, 1, 0], 'a deposit voided after the period end left the period impossible to complete');
                    const done = await complete(client, id, 2);
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                    const carried = await client.query('SELECT entry_id::text AS entry FROM platform.bank_outstanding_items WHERE reconciliation_id=$1', [id]);
                    strict_1.default.deepEqual(carried.rows.map((r) => r.entry), [depositEntry]);
                    // April holds the void: the deposit and its void net to zero
                    // as of April's end and neither is an outstanding item.
                    const april = await statement(client, {
                        periodStart: '2026-04-01',
                        periodEnd: '2026-04-30',
                        openingBalance: -25,
                        closingBalance: -125,
                        lines: [
                            { date: '2026-04-20', amount: -100, description: 'Fee' },
                        ],
                    });
                    strict_1.default.equal(april.outcome, 'admitted', april.outcome);
                    const next = april.result.changes[0].new.reconciliationId;
                    const aprilFee = await payment(client, '2026-04-20', 100);
                    const aprilMatched = await match(client, next, 1, [
                        { statementLine: 1, entryId: aprilFee, lineNumber: 2 },
                    ]);
                    strict_1.default.equal(aprilMatched.outcome, 'admitted');
                    const aprilFigures = (await review(client, next)).figures;
                    strict_1.default.deepEqual([aprilFigures.outstandingItems, aprilFigures.difference], [0, 0], 'the voided deposit and its void did not net in the period of the void');
                });
            });
            // ACCOUNTING-WIRING-1 F2: the month completes only with the
            // outstanding count and total the person confirmed.
            await t.test('a completion needs the confirmed outstanding count and total; a changed set is refused', async () => {
                await flow(async (client) => {
                    const { id, depositEntry } = await ready(client);
                    const cheque = await payment(client, '2026-03-25', 100);
                    const matched = await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                    ]);
                    strict_1.default.equal(matched.outcome, 'admitted', matched.outcome);
                    const base = {
                        reconciliationId: id,
                        reconciliationRevision: 2,
                    };
                    const unconfirmed = await applyIn(client, reconciler, 'complete', a.id, base);
                    strict_1.default.match(unconfirmed.outcome, /bank\.outstandingConfirmationRequired/u, `a month completed without a confirmation: ${unconfirmed.outcome}`);
                    // What the Task's review step shows, by bank account code.
                    const current = await pointer();
                    const read = async (args, who = reconciler) => {
                        await client.query("SELECT set_config('north_star.principal_id',$1,true)", [who]);
                        return (await client.query('SELECT platform.bank_completion_review($1,$2,$3,$4) AS r', [
                            a.id,
                            current.release,
                            current.fence,
                            JSON.stringify(args),
                        ])).rows[0].r;
                    };
                    const shown = await read({ bankAccountId: '1000' });
                    strict_1.default.deepEqual([
                        shown?.outstandingItems,
                        shown?.outstanding,
                        shown?.difference,
                        shown?.minorUnit,
                        (shown?.items).map((i) => [i.entryId, i.amount]),
                    ], [1, -100, 0, 2, [[cheque, -100]]]);
                    strict_1.default.deepEqual(await read({ bankAccountId: 'NOPE' }), {
                        refused: 'bank.accountUnknown',
                        detail: 'NOPE',
                    });
                    strict_1.default.equal(await read({ bankAccountId: '1000' }, depositor), null, 'a principal without the reconcile permission read the outstanding items');
                    // Review fix M3: the Match review read has the same check.
                    await client.query("SELECT set_config('north_star.principal_id',$1,true)", [depositor]);
                    strict_1.default.equal((await client.query('SELECT platform.bank_match_review($1,$2,$3,$4) AS r', [
                        a.id,
                        current.release,
                        current.fence,
                        JSON.stringify({ bankAccountId: '1000' }),
                    ])).rows[0].r, null, 'a principal without the reconcile permission read the statement lines and their candidates');
                    // A second cheque written after the review: the books and the
                    // outstanding items move together (difference still zero), so
                    // only the confirmation stops the month completing unseen.
                    await payment(client, '2026-03-28', 50);
                    const stale = await applyIn(client, reconciler, 'complete', a.id, {
                        ...base,
                        expectedOutstandingCount: 1,
                        expectedOutstandingTotal: '-1.00',
                        // Review fix M1: the current review reference, so only
                        // the typed count and total can refuse this completion.
                        expectedReview: await reviewToken(client, id),
                    });
                    strict_1.default.match(stale.outcome, /bank\.outstandingChanged: 2:-150/u, `a month completed with outstanding items the person did not confirm: ${stale.outcome}`);
                    const wrongTotal = await applyIn(client, reconciler, 'complete', a.id, {
                        ...base,
                        expectedOutstandingCount: '2',
                        expectedOutstandingTotal: '-1.49',
                        expectedReview: await reviewToken(client, id),
                    });
                    strict_1.default.match(wrongTotal.outcome, /bank\.outstandingChanged/u);
                    const done = await applyIn(client, reconciler, 'complete', a.id, {
                        ...base,
                        expectedOutstandingCount: '2',
                        expectedOutstandingTotal: '-1.50',
                        expectedReview: await reviewToken(client, id),
                    });
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                });
            });
            // ACCOUNTING-WIRING-2 (1a): the completion binds the review the
            // person confirmed (reconciliation, revision, digest of the items),
            // not only their count and total.
            await t.test('a completion binds the review it confirms: a same-amount swap or a discard and restart is refused', async () => {
                await flow(async (client) => {
                    const chequeA = await payment(client, '2026-03-24', 100);
                    const chequeB = await payment(client, '2026-03-25', 100);
                    const { id, depositEntry } = await ready(client, {
                        closingBalance: 3375,
                        lines: [
                            ...csv,
                            { date: '2026-03-26', amount: -100, description: 'Cheque' },
                        ],
                    });
                    const matched = await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                        { statementLine: 3, entryId: chequeA, lineNumber: 2 },
                    ]);
                    strict_1.default.equal(matched.outcome, 'admitted', matched.outcome);
                    // Reviewed: cheque B outstanding. Then the match is swapped to
                    // cheque B: the same count and total, another item.
                    const seen = await reviewToken(client, id);
                    const swapped = await match(client, id, 2, [{ statementLine: 3, entryId: chequeB, lineNumber: 2 }], [3]);
                    strict_1.default.equal(swapped.outcome, 'admitted', swapped.outcome);
                    const confirm = {
                        reconciliationId: id,
                        reconciliationRevision: 3,
                        expectedOutstandingCount: 1,
                        expectedOutstandingTotal: '-1.00',
                    };
                    const stale = await applyIn(client, reconciler, 'complete', a.id, { ...confirm, expectedReview: seen });
                    strict_1.default.match(stale.outcome, /bank\.reviewChanged/u, `a month completed with an outstanding item the person did not review: ${stale.outcome}`);
                    const done = await applyIn(client, reconciler, 'complete', a.id, { ...confirm, expectedReview: await reviewToken(client, id) });
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                });
                await flow(async (client) => {
                    // An empty statement of the second bank account: nothing to
                    // match, no items. Reviewed, discarded, started again.
                    const empty = {
                        bankAccountId: a.bank2,
                        closingBalance: 0,
                        lines: [],
                    };
                    const first = await statement(client, empty);
                    strict_1.default.equal(first.outcome, 'admitted', first.outcome);
                    const seen = await reviewToken(client, first.result.changes[0].new.reconciliationId);
                    const discarded = await applyIn(client, reconciler, 'discard', a.id, { bankAccountId: a.bank2, reason: 'Restarted' });
                    strict_1.default.equal(discarded.outcome, 'admitted', discarded.outcome);
                    const again = await statement(client, empty);
                    strict_1.default.equal(again.outcome, 'admitted', again.outcome);
                    const confirm = {
                        bankAccountId: a.bank2,
                        expectedOutstandingCount: 0,
                        expectedOutstandingTotal: 0,
                    };
                    const stale = await applyIn(client, reconciler, 'complete', a.id, { ...confirm, expectedReview: seen });
                    strict_1.default.match(stale.outcome, /bank\.reviewChanged/u, `a restarted month completed on the review of the discarded one: ${stale.outcome}`);
                    const done = await applyIn(client, reconciler, 'complete', a.id, {
                        ...confirm,
                        expectedReview: await reviewToken(client, again.result.changes[0].new.reconciliationId),
                    });
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                });
            });
            // ACCOUNTING-WIRING-2 (1c): an entry number the company does not
            // have is refused by name, never dropped from the listing.
            await t.test('an older outstanding item or a match named by an unknown entry number is refused by name', async () => {
                await flow(async (client) => {
                    const { id } = await ready(client);
                    const current = await pointer();
                    await client.query("SELECT set_config('north_star.principal_id',$1,true)", [reconciler]);
                    const read = async (fn, args) => (await client.query(`SELECT platform.${fn}($1,$2,$3,$4) AS r`, [
                        a.id,
                        current.release,
                        current.fence,
                        JSON.stringify(args),
                    ])).rows[0].r;
                    strict_1.default.deepEqual(await read('bank_completion_review', {
                        bankAccountId: '1000',
                        outstanding: [{ entryNumber: '999999', lineNumber: 1 }],
                    }), { refused: 'bank.outstandingRefused', detail: '999999:1' }, 'an unknown older entry number was dropped from the review');
                    const completed = await applyIn(client, reconciler, 'complete', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 1,
                        outstanding: [{ entryNumber: '999999', lineNumber: 2 }],
                        expectedOutstandingCount: 0,
                        expectedOutstandingTotal: 0,
                        expectedReview: 'x',
                    });
                    strict_1.default.match(completed.outcome, /bank\.outstandingRefused: 999999:2/u);
                    const matched = await applyIn(client, reconciler, 'match', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 1,
                        match: [
                            {
                                statementLine: 1,
                                entryNumber: '999999',
                                lineNumber: 1,
                            },
                        ],
                    });
                    strict_1.default.match(matched.outcome, /bank\.entryUnknown: 999999:1/u);
                    const reviewed = (await read('bank_match_review', {
                        bankAccountId: '1000',
                    }));
                    strict_1.default.deepEqual(reviewed.lines.map((l) => [
                        l.line,
                        l.candidates.map((c) => [c.date, c.amount]),
                    ]), [
                        [1, [['2026-03-05', 3500]]],
                        [2, [['2026-03-20', -25]]],
                    ], 'the match review does not list the candidates by date and amount');
                });
            });
            // ACCOUNTING-WIRING-2 (1d): a deposit the bank shows in March and
            // that is voided in April is matched in March (no posted entry
            // changes); April matches its void to the bank's return.
            await t.test('a deposit on the statement and voided the next month is matched; both months complete', async () => {
                await flow(async (client) => {
                    const made = await deposit(client, [r1, r2], 3500);
                    strict_1.default.equal(made.outcome, 'admitted', made.outcome);
                    const depositEntry = made.result.changes[0].new.entryId;
                    const voided = await applyIn(client, voider, 'void', a.id, {
                        depositId: made.result.changes[0].new.depositId,
                        date: '2026-04-02',
                        reason: 'Cheque returned unpaid',
                    });
                    strict_1.default.equal(voided.outcome, 'admitted', voided.outcome);
                    const voidEntry = voided.result.changes[0].new.entryId;
                    const posted = async () => (await client.query(`SELECT count(*)::text || ':' || coalesce(sum(l.amount), 0)::text AS n FROM platform.ledger_lines l
                        WHERE l.company_id = $1`, [a.id])).rows[0].n;
                    const before = await posted();
                    const started = await statement(client);
                    strict_1.default.equal(started.outcome, 'admitted', started.outcome);
                    const march = started.result.changes[0].new.reconciliationId;
                    const matched = await match(client, march, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                    ]);
                    strict_1.default.equal(matched.outcome, 'admitted', `a deposit on the statement and voided the next month could not be matched: ${matched.outcome}`);
                    const done = await complete(client, march, 2);
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                    const april = await statement(client, {
                        periodStart: '2026-04-01',
                        periodEnd: '2026-04-30',
                        openingBalance: 3475,
                        closingBalance: -25,
                        lines: [
                            {
                                date: '2026-04-03',
                                amount: -3500,
                                description: 'Returned deposit',
                            },
                        ],
                    });
                    strict_1.default.equal(april.outcome, 'admitted', april.outcome);
                    const next = april.result.changes[0].new.reconciliationId;
                    const returned = await match(client, next, 1, [
                        { statementLine: 1, entryId: voidEntry, lineNumber: 1 },
                    ]);
                    strict_1.default.equal(returned.outcome, 'admitted', `the void of a deposit matched last month is not an open line: ${returned.outcome}`);
                    const aprilDone = await complete(client, next, 2);
                    strict_1.default.equal(aprilDone.outcome, 'admitted', aprilDone.outcome);
                    strict_1.default.equal(await posted(), before, 'reconciling changed a posted entry');
                });
            });
            // Review fix M2 (orchestrator ruling B i): a deposit the bank shows
            // and returns on the SAME statement. The deposit and its void net as
            // of the statement end; matched together in one step (in either
            // order, the return line first or last), the month completes to the
            // cent; either alone is refused.
            await t.test('a deposit and its return on the same statement are matched together and the month completes', async () => {
                for (const returnFirst of [false, true]) {
                    await flow(async (client) => {
                        const made = await deposit(client, [r1, r2], 3500);
                        strict_1.default.equal(made.outcome, 'admitted', made.outcome);
                        const depositEntry = made.result.changes[0].new.entryId;
                        const voided = await applyIn(client, voider, 'void', a.id, {
                            depositId: made.result.changes[0].new.depositId,
                            date: '2026-03-10',
                            reason: 'Cheque returned unpaid',
                        });
                        strict_1.default.equal(voided.outcome, 'admitted', voided.outcome);
                        const voidEntry = voided.result.changes[0].new.entryId;
                        const before = await postedLines(client);
                        const deposited = {
                            date: '2026-03-06',
                            amount: 3500,
                            description: 'Deposit',
                        };
                        const returned = {
                            date: '2026-03-11',
                            amount: -3500,
                            description: 'Returned deposit',
                        };
                        const feeLine = {
                            date: '2026-03-21',
                            amount: -25,
                            description: 'Service fee',
                        };
                        const started = await statement(client, {
                            closingBalance: -25,
                            lines: returnFirst
                                ? [returned, deposited, feeLine]
                                : [deposited, feeLine, returned],
                        });
                        strict_1.default.equal(started.outcome, 'admitted', started.outcome);
                        const id = started.result.changes[0].new.reconciliationId;
                        const [depositLine, feeAt, returnLine] = returnFirst
                            ? [2, 3, 1]
                            : [1, 2, 3];
                        // The match review offers the pair, each naming the other.
                        const current = await pointer();
                        await client.query("SELECT set_config('north_star.principal_id',$1,true)", [reconciler]);
                        const offered = (await client.query('SELECT platform.bank_match_review($1,$2,$3,$4) AS r', [
                            a.id,
                            current.release,
                            current.fence,
                            JSON.stringify({ bankAccountId: '1000' }),
                        ])).rows[0].r;
                        const numberOf = async (entryId) => Number((await client.query('SELECT entry_number::text AS n FROM platform.ledger_entries WHERE entry_id = $1', [entryId])).rows[0].n);
                        const offeredOn = (line) => offered.lines
                            .find((l) => l.line === line)
                            .candidates.map((c) => [c.amount, c.returnedWith]);
                        strict_1.default.deepEqual([offeredOn(depositLine), offeredOn(returnLine)], [
                            [[3500, await numberOf(voidEntry)]],
                            [[-3500, await numberOf(depositEntry)]],
                        ], 'the match review does not offer a deposit and its return together');
                        const alone = await match(client, id, 1, [
                            {
                                statementLine: depositLine,
                                entryId: depositEntry,
                                lineNumber: 1,
                            },
                        ]);
                        strict_1.default.match(alone.outcome, /bank\.depositVoided/u, `a voided deposit was matched without its return: ${alone.outcome}`);
                        const pairs = [
                            {
                                statementLine: depositLine,
                                entryId: depositEntry,
                                lineNumber: 1,
                            },
                            { statementLine: feeAt, entryId: fee, lineNumber: 2 },
                            {
                                statementLine: returnLine,
                                entryId: voidEntry,
                                lineNumber: 1,
                            },
                        ];
                        const matched = await match(client, id, 1, returnFirst ? [...pairs].reverse() : pairs);
                        strict_1.default.equal(matched.outcome, 'admitted', `a deposit and its return on one statement could not be matched: ${matched.outcome}`);
                        const { figures } = await review(client, id);
                        strict_1.default.deepEqual([
                            figures.opening,
                            figures.cleared,
                            figures.outstanding,
                            figures.outstandingItems,
                            figures.book,
                            figures.difference,
                            figures.unmatchedLines,
                        ], [0, -25, 0, 0, -25, 0, 0], 'the month with a deposit and its return is not right to the cent');
                        const done = await complete(client, id, 2);
                        strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                        strict_1.default.equal(await postedLines(client), before, 'reconciling changed a posted entry');
                    });
                }
            });
            // Review fix M2/L0 (orchestrator ruling B ii): a deposit matched in
            // a completed March is voided in April (the cheque bounced). March
            // stays completed and unchanged, nothing is reopened and no posted
            // entry changes; the void is April's open line, matched to the
            // bank's return. Both orders (void before or after April is
            // started), plus void then reopen of March.
            await t.test('a deposit voided after its month was reconciled: the month stays completed; the void is the next statement line', async () => {
                const marchDone = async (client) => {
                    const { id, depositEntry } = await ready(client);
                    const matched = await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                    ]);
                    strict_1.default.equal(matched.outcome, 'admitted', matched.outcome);
                    const depositId = (await client.query('SELECT deposit_id::text AS id FROM platform.bank_deposits WHERE entry_id = $1', [depositEntry])).rows[0].id;
                    return { id, depositId };
                };
                const marchState = async (client, id) => JSON.stringify((await client.query(`SELECT r.state, r.revision, r.completed_at,
                        (SELECT jsonb_agg(jsonb_build_array(m.statement_line, m.entry_id, m.entry_line, m.live) ORDER BY m.statement_line, m.entry_id)
                           FROM platform.bank_reconciliation_matches m WHERE m.reconciliation_id = r.reconciliation_id) AS matches,
                        (SELECT jsonb_agg(jsonb_build_array(o.completion, o.entry_id, o.entry_line, o.amount) ORDER BY o.completion, o.entry_id)
                           FROM platform.bank_outstanding_items o WHERE o.reconciliation_id = r.reconciliation_id) AS items
                         FROM platform.bank_reconciliations r WHERE r.reconciliation_id = $1`, [id])).rows);
                const voidOn = (client, depositId, date) => applyIn(client, voider, 'void', a.id, {
                    depositId,
                    date,
                    reason: 'Cheque returned unpaid',
                });
                const aprilStatement = {
                    periodStart: '2026-04-01',
                    periodEnd: '2026-04-30',
                    openingBalance: 3475,
                    closingBalance: -25,
                    lines: [
                        {
                            date: '2026-04-05',
                            amount: -3500,
                            description: 'Returned deposit',
                        },
                    ],
                };
                /** April: match the void to the bank's return and complete, to the cent. */
                const aprilDone = async (client, april, revision, voidEntry) => {
                    const returned = await match(client, april, revision, [
                        { statementLine: 1, entryId: voidEntry, lineNumber: 1 },
                    ]);
                    strict_1.default.equal(returned.outcome, 'admitted', `the void of a deposit matched in a completed month is not the next month's open line: ${returned.outcome}`);
                    const { figures } = await review(client, april);
                    strict_1.default.deepEqual([
                        figures.opening,
                        figures.cleared,
                        figures.outstanding,
                        figures.book,
                        figures.difference,
                    ], [3475, -3500, 0, -25, 0], 'April with the returned deposit is not right to the cent');
                    const done = await complete(client, april, revision + 1);
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                };
                for (const aprilFirst of [false, true]) {
                    await flow(async (client) => {
                        const { id: march, depositId } = await marchDone(client);
                        // Matched on an open month: still refused.
                        const whileOpen = await voidOn(client, depositId, '2026-04-04');
                        strict_1.default.match(whileOpen.outcome, /bank\.depositReconciled/u, `a deposit matched on an open reconciliation was voided: ${whileOpen.outcome}`);
                        const done = await complete(client, march, 2);
                        strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                        const seen = await marchState(client, march);
                        const before = await postedLines(client);
                        // Dated into the completed month: refused.
                        const backdated = await voidOn(client, depositId, '2026-03-31');
                        strict_1.default.match(backdated.outcome, /bank\.depositReconciled/u, `a void was dated into a completed month: ${backdated.outcome}`);
                        let april = '';
                        if (aprilFirst) {
                            const started = await statement(client, aprilStatement);
                            strict_1.default.equal(started.outcome, 'admitted', started.outcome);
                            april = started.result.changes[0].new.reconciliationId;
                        }
                        const voided = await voidOn(client, depositId, '2026-04-04');
                        strict_1.default.equal(voided.outcome, 'admitted', `a deposit matched in a completed month could not be voided in the next: ${voided.outcome}`);
                        const voidEntry = voided.result.changes[0].new.entryId;
                        strict_1.default.equal(await marchState(client, march), seen, 'voiding in April changed the completed March');
                        if (!aprilFirst) {
                            const started = await statement(client, aprilStatement);
                            strict_1.default.equal(started.outcome, 'admitted', started.outcome);
                            april = started.result.changes[0].new.reconciliationId;
                        }
                        await aprilDone(client, april, 1, voidEntry);
                        strict_1.default.equal(await marchState(client, march), seen, 'completing April changed the completed March');
                        // Only the void's own lines were written.
                        const [count, sum] = before.split(':').map(Number);
                        const voidLines = (await linesOf(client, voidEntry)).length;
                        strict_1.default.equal(await postedLines(client), `${String(count + voidLines)}:${String(sum + 7000)}`, 'a posted entry changed or an extra entry was written');
                    });
                }
                // Void, then reopen March: March's figures are unchanged (the
                // void is dated after it), it completes again on the same
                // items, and April still completes to the cent.
                await flow(async (client) => {
                    const { id: march, depositId } = await marchDone(client);
                    const done = await complete(client, march, 2);
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                    const figuresBefore = (await review(client, march)).figures;
                    const voided = await voidOn(client, depositId, '2026-04-04');
                    strict_1.default.equal(voided.outcome, 'admitted', voided.outcome);
                    const voidEntry = voided.result.changes[0].new.entryId;
                    const reopened = await applyIn(client, unreconciler, 'reopen', a.id, {
                        reconciliationId: march,
                        reconciliationRevision: 3,
                        reason: 'Check March after the returned cheque',
                    });
                    strict_1.default.equal(reopened.outcome, 'admitted', reopened.outcome);
                    strict_1.default.deepEqual((await review(client, march)).figures, figuresBefore, 'reopening March after the April void changed its figures');
                    const again = await complete(client, march, 4);
                    strict_1.default.equal(again.outcome, 'admitted', again.outcome);
                    const started = await statement(client, aprilStatement);
                    strict_1.default.equal(started.outcome, 'admitted', started.outcome);
                    await aprilDone(client, started.result.changes[0].new.reconciliationId, 1, voidEntry);
                });
            });
            await t.test('a step named by bank account needs the currency when two reconciliations are open; a line date must be a date', async () => {
                await flow(async (client) => {
                    const cad = await ready(client);
                    const usd = await statement(client, {
                        currency: 'USD',
                        openingBalance: 0,
                        closingBalance: 0,
                        lines: [],
                    });
                    strict_1.default.equal(usd.outcome, 'admitted', usd.outcome);
                    const byAccount = await applyIn(client, reconciler, 'discard', a.id, { bankAccountId: '1000', reason: 'Wrong file' });
                    strict_1.default.match(byAccount.outcome, /bank\.reconciliationAmbiguous/u, `a step by account picked one of two reconciliations: ${byAccount.outcome}`);
                    const named = await applyIn(client, reconciler, 'discard', a.id, {
                        bankAccountId: '1000',
                        currency: 'USD',
                        reason: 'Wrong file',
                    });
                    strict_1.default.equal(named.outcome, 'admitted', named.outcome);
                    const states = await client.query('SELECT reconciliation_id::text AS id, state FROM platform.bank_reconciliations WHERE reconciliation_id = ANY($1::uuid[]) ORDER BY currency_code', [[cad.id, usd.result.changes[0].new.reconciliationId]]);
                    strict_1.default.deepEqual(states.rows.map((r) => r.state), ['open', 'discarded']);
                    const badDate = await statement(client, {
                        currency: 'EUR',
                        closingBalance: 1,
                        lines: [{ date: '2026-02-30', amount: 1, description: 'x' }],
                    });
                    strict_1.default.match(badDate.outcome, /bank\.statementLineInvalid/u);
                });
            });
            await t.test('a discard needs an open reconciliation and a reason', async () => {
                await flow(async (client) => {
                    const { id, depositEntry } = await ready(client);
                    const blank = await applyIn(client, reconciler, 'discard', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 1,
                        reason: '  ',
                    });
                    strict_1.default.match(blank.outcome, /bank\.reasonRequired/u, `a reconciliation was discarded without a reason: ${blank.outcome}`);
                    await match(client, id, 1, [
                        { statementLine: 1, entryId: depositEntry, lineNumber: 1 },
                        { statementLine: 2, entryId: fee, lineNumber: 2 },
                    ]);
                    const done = await complete(client, id, 2);
                    strict_1.default.equal(done.outcome, 'admitted', done.outcome);
                    const completed = await applyIn(client, reconciler, 'discard', a.id, {
                        reconciliationId: id,
                        reconciliationRevision: 3,
                        reason: 'Wrong file',
                    });
                    strict_1.default.match(completed.outcome, /bank\.reconciliationNotOpen/u, `a completed reconciliation was discarded: ${completed.outcome}`);
                });
            });
            await t.test('the statement Task takes a pasted multi-line CSV through the company page form', async () => {
                // Review R1: the owner's browser path. The page renders the CSV
                // input as a text area (a single-line input drops line breaks);
                // the form the server rendered is filled and submitted as a
                // browser would, and the statement starts with both lines.
                const c = await company();
                const cookie = 'northstar-demo-actor=manager';
                const page = `${app.baseUrl}/?${new URLSearchParams({
                    surface: NS + 'surface.legal_entity_detail',
                    record: c.id,
                }).toString()}`;
                const visit = async (form) => {
                    const response = await fetch(page, {
                        redirect: 'manual',
                        headers: {
                            cookie,
                            ...(form && {
                                'content-type': 'application/x-www-form-urlencoded',
                            }),
                        },
                        ...(form && { method: 'POST', body: form.toString() }),
                    });
                    return { status: response.status, html: await response.text() };
                };
                const formWith = (html, marker) => {
                    const forms = [
                        ...html.matchAll(/<form\b[^>]*>.*?<\/form>/gsu),
                    ].filter((m) => m[0].includes(marker));
                    strict_1.default.equal(forms.length, 1, 'expected one form with ' + marker);
                    return forms[0][0];
                };
                const decoded = (v) => v
                    .replaceAll('&quot;', '"')
                    .replaceAll('&#39;', "'")
                    .replaceAll('&lt;', '<')
                    .replaceAll('&gt;', '>')
                    .replaceAll('&amp;', '&');
                const fieldsOf = (form) => {
                    const fields = new URLSearchParams();
                    for (const input of form.matchAll(/<input\b[^>]*>/gu)) {
                        const name = /\bname="([^"]+)"/u.exec(input[0])?.[1];
                        if (name === undefined)
                            continue;
                        fields.set(decoded(name), decoded(/\bvalue="([^"]*)"/u.exec(input[0])?.[1] ?? ''));
                    }
                    return fields;
                };
                const action = NS + 'action.bookkeeping_bank_statement';
                const input = (name) => NS + 'input.bookkeeping_bank_statement_' + name;
                const opened = await visit();
                strict_1.default.equal(opened.status, 200, 'the company page did not load');
                const start = formWith(opened.html, `name="compositionAction" value="${action}"`);
                const task = await visit(fieldsOf(start));
                strict_1.default.equal(task.status, 200, 'the statement Task did not open');
                const inputs = formWith(task.html, 'name="taskToken"');
                strict_1.default.match(inputs, new RegExp(`<textarea name="${input('csv').replaceAll('.', '\\.')}"`, 'u'), 'the statement CSV is not a multi-line input');
                const typed = fieldsOf(inputs);
                for (const [name, value] of Object.entries({
                    bank: '1000',
                    currency: 'CAD',
                    start: '2026-05-01',
                    end: '2026-05-31',
                    opening: '0.00',
                    closing: '9.75',
                    // As a browser sends a text area: CRLF line breaks.
                    csv: 'Date,Amount,Description\r\n2026-05-04,10.00,Deposit\r\n2026-05-20,-0.25,"Fee, May"\r\n',
                }))
                    typed.set(input(name), value);
                typed.set('taskStage', 'prepare');
                const review = await visit(typed);
                strict_1.default.equal(review.status, 200, 'the Task review did not render');
                const confirmForm = formWith(review.html, 'name="preparedId"');
                const confirm = fieldsOf(confirmForm);
                confirm.set('taskStage', 'confirm');
                const confirmed = await visit(confirm);
                strict_1.default.equal(confirmed.status, 200, confirmed.html.slice(0, 400));
                const stored = await pool.query(`SELECT (SELECT count(*)::int FROM platform.bank_statement_lines s WHERE s.reconciliation_id = r.reconciliation_id) AS lines,
                        r.closing_balance::text AS closing
                   FROM platform.bank_reconciliations r WHERE r.company_id = $1`, [c.id]);
                strict_1.default.deepEqual(stored.rows, [{ lines: 2, closing: '975' }], 'the pasted statement did not start with both lines');
            });
            // ACCOUNTING-WIRING-1 F2: the owner's path. The Complete Task's
            // review step lists the outstanding items with their count and
            // total; the confirmation binds them, so an item written between
            // the review and the confirmation stops the month completing, and a
            // count typed differently from what the review finds is refused.
            await t.test('the Complete Task reviews the outstanding items on the company page and completes only with them', async () => {
                const c = await company();
                const cookie = 'northstar-demo-actor=manager';
                const page = `${app.baseUrl}/?${new URLSearchParams({
                    surface: NS + 'surface.legal_entity_detail',
                    record: c.id,
                }).toString()}`;
                const visit = async (form) => {
                    const response = await fetch(page, {
                        redirect: 'manual',
                        headers: {
                            cookie,
                            ...(form && {
                                'content-type': 'application/x-www-form-urlencoded',
                            }),
                        },
                        ...(form && { method: 'POST', body: form.toString() }),
                    });
                    return { status: response.status, html: await response.text() };
                };
                const formWith = (html, marker) => {
                    const forms = [
                        ...html.matchAll(/<form\b[^>]*>.*?<\/form>/gsu),
                    ].filter((m) => m[0].includes(marker));
                    strict_1.default.equal(forms.length, 1, 'expected one form with ' + marker);
                    return forms[0][0];
                };
                const decoded = (v) => v
                    .replaceAll('&quot;', '"')
                    .replaceAll('&#39;', "'")
                    .replaceAll('&lt;', '<')
                    .replaceAll('&gt;', '>')
                    .replaceAll('&amp;', '&');
                const fieldsOf = (form) => {
                    const fields = new URLSearchParams();
                    for (const input of form.matchAll(/<input\b[^>]*>/gu)) {
                        const name = /\bname="([^"]+)"/u.exec(input[0])?.[1];
                        if (name === undefined)
                            continue;
                        fields.set(decoded(name), decoded(/\bvalue="([^"]*)"/u.exec(input[0])?.[1] ?? ''));
                    }
                    return fields;
                };
                /** Open a bank Task, type its inputs, prepare: the review page. */
                const prepare = async (step, values) => {
                    const action = NS + 'action.bookkeeping_bank_' + step;
                    const opened = await visit();
                    strict_1.default.equal(opened.status, 200, 'the company page did not load');
                    const task = await visit(fieldsOf(formWith(opened.html, `name="compositionAction" value="${action}"`)));
                    strict_1.default.equal(task.status, 200, `the ${step} Task did not open`);
                    const typed = fieldsOf(formWith(task.html, 'name="taskToken"'));
                    for (const [name, value] of Object.entries(values))
                        typed.set(NS + `input.bookkeeping_bank_${step}_${name}`, value);
                    typed.set('taskStage', 'prepare');
                    return visit(typed);
                };
                const confirm = async (review) => {
                    const fields = fieldsOf(formWith(review.html, 'name="preparedId"'));
                    fields.set('taskStage', 'confirm');
                    return visit(fields);
                };
                const number = async (entryId) => (await pool.query('SELECT entry_number::text AS n FROM platform.ledger_entries WHERE entry_id=$1', [entryId])).rows[0].n;
                const cash = (day, amount) => entry(c, 'manual', day, [
                    amount > 0
                        ? { accountId: c.bank, role: 'cash', side: 'D', amount }
                        : {
                            accountId: c.fees,
                            role: 'bank_fees',
                            side: 'D',
                            amount: -amount,
                        },
                    amount > 0
                        ? {
                            accountId: c.revenue,
                            role: 'revenue',
                            side: 'C',
                            amount,
                        }
                        : {
                            accountId: c.bank,
                            role: 'cash',
                            side: 'C',
                            amount: -amount,
                        },
                ]);
                const money = await cash('2026-05-04', 1000);
                const fee = await cash('2026-05-20', -25);
                const cheque = await cash('2026-05-25', -300);
                const statement = await confirm(await prepare('statement', {
                    bank: '1000',
                    currency: 'CAD',
                    start: '2026-05-01',
                    end: '2026-05-31',
                    opening: '0.00',
                    closing: '9.75',
                    csv: 'Date,Amount,Description\r\n2026-05-04,10.00,Deposit\r\n2026-05-20,-0.25,Fee\r\n',
                }));
                strict_1.default.equal(statement.status, 200, statement.html.slice(0, 400));
                // Match on the page with the optional currency left empty (the
                // page sends it as null; refused before ACCOUNTING-WIRING-1).
                const matched = await confirm(await prepare('match', {
                    bank: '1000',
                    pairs: `1=${await number(money)}, 2=${await number(fee)}:2`,
                }));
                strict_1.default.equal(matched.status, 200, matched.html.slice(0, 400));
                strict_1.default.equal((await pool.query('SELECT count(*)::int AS n FROM platform.bank_reconciliation_matches WHERE company_id = $1 AND live', [c.id])).rows[0].n, 2, 'the Match Task on the company page did not match both lines');
                const state = async () => (await pool.query(`SELECT r.state, (SELECT count(*)::int FROM platform.bank_outstanding_items i
                       WHERE i.reconciliation_id = r.reconciliation_id) AS items
                       FROM platform.bank_reconciliations r WHERE r.company_id = $1`, [c.id])).rows;
                // The review lists the outstanding items, their count and total.
                const reviewed = await prepare('complete', { bank: '1000' });
                strict_1.default.equal(reviewed.status, 200, reviewed.html.slice(0, 400));
                const summary = decoded(reviewed.html);
                strict_1.default.ok(summary.includes(`1 outstanding item: entry ${await number(cheque)}:2 · 2026-05-25 · -3.00 CAD`), 'the Complete review does not list the outstanding items');
                strict_1.default.ok(summary.includes('-3.00 CAD (statement 2026-05-01 to 2026-05-31)'), 'the Complete review does not show the total');
                // A second cheque is written after the review: confirming what
                // was reviewed is refused and the month stays open.
                await cash('2026-05-26', -50);
                await confirm(reviewed);
                strict_1.default.deepEqual(await state(), [{ state: 'open', items: 0 }], 'the month completed with outstanding items the person did not review');
                // A count typed differently from what the review finds is refused
                // by name, before anything can be confirmed.
                const typedWrong = await prepare('complete', {
                    bank: '1000',
                    count: '1',
                });
                strict_1.default.match(decoded(typedWrong.html), /You confirmed 1 items\. The month completes with 2 outstanding items totalling -3\.50 CAD\./u);
                strict_1.default.doesNotMatch(typedWrong.html, /name="preparedId"/u);
                const again = await prepare('complete', {
                    bank: '1000',
                    count: '2',
                    total: '-3.50',
                });
                const done = await confirm(again);
                strict_1.default.equal(done.status, 200, done.html.slice(0, 400));
                strict_1.default.deepEqual(await state(), [{ state: 'completed', items: 2 }], 'the confirmed month did not complete with the two reviewed items');
            });
            // ACCOUNTING-WIRING-2 (1b, 1a, 1e) on the owner's path: every
            // outstanding item is reviewable 50 to a page and the confirmed
            // count covers them all; a discard and restart between review and
            // confirm is refused; Match lists its candidates.
            await t.test('the company page pages through every outstanding item, binds the review and lists match candidates', async () => {
                const c = await company();
                const cookie = 'northstar-demo-actor=manager';
                const page = `${app.baseUrl}/?${new URLSearchParams({
                    surface: NS + 'surface.legal_entity_detail',
                    record: c.id,
                }).toString()}`;
                const visit = async (form) => {
                    const response = await fetch(page, {
                        redirect: 'manual',
                        headers: {
                            cookie,
                            ...(form && {
                                'content-type': 'application/x-www-form-urlencoded',
                            }),
                        },
                        ...(form && { method: 'POST', body: form.toString() }),
                    });
                    return { status: response.status, html: await response.text() };
                };
                const formWith = (html, marker) => {
                    const forms = [
                        ...html.matchAll(/<form\b[^>]*>.*?<\/form>/gsu),
                    ].filter((m) => m[0].includes(marker));
                    strict_1.default.equal(forms.length, 1, 'expected one form with ' + marker);
                    return forms[0][0];
                };
                const decoded = (v) => v
                    .replaceAll('&quot;', '"')
                    .replaceAll('&#39;', "'")
                    .replaceAll('&lt;', '<')
                    .replaceAll('&gt;', '>')
                    .replaceAll('&amp;', '&');
                const fieldsOf = (form) => {
                    const fields = new URLSearchParams();
                    for (const input of form.matchAll(/<input\b[^>]*>/gu)) {
                        const name = /\bname="([^"]+)"/u.exec(input[0])?.[1];
                        if (name === undefined)
                            continue;
                        fields.set(decoded(name), decoded(/\bvalue="([^"]*)"/u.exec(input[0])?.[1] ?? ''));
                    }
                    return fields;
                };
                /** Open a bank Task, type its inputs, prepare: the review page. */
                const prepare = async (step, values) => {
                    const action = NS + 'action.bookkeeping_bank_' + step;
                    const opened = await visit();
                    strict_1.default.equal(opened.status, 200, 'the company page did not load');
                    const task = await visit(fieldsOf(formWith(opened.html, `name="compositionAction" value="${action}"`)));
                    strict_1.default.equal(task.status, 200, `the ${step} Task did not open`);
                    const typed = fieldsOf(formWith(task.html, 'name="taskToken"'));
                    for (const [name, value] of Object.entries(values))
                        typed.set(NS + `input.bookkeeping_bank_${step}_${name}`, value);
                    typed.set('taskStage', 'prepare');
                    return visit(typed);
                };
                const confirm = async (review) => {
                    const fields = fieldsOf(formWith(review.html, 'name="preparedId"'));
                    fields.set('taskStage', 'confirm');
                    return visit(fields);
                };
                /** Edit inputs on a review page, type `values`, review again. */
                const editThen = async (review, step, values) => {
                    const fields = fieldsOf(formWith(review.html, 'name="preparedId"'));
                    fields.set('taskStage', 'edit');
                    const entry = await visit(fields);
                    strict_1.default.equal(entry.status, 200, entry.html.slice(0, 400));
                    const typed = fieldsOf(formWith(entry.html, 'name="taskToken"'));
                    for (const [name, value] of Object.entries(values))
                        typed.set(NS + `input.bookkeeping_bank_${step}_${name}`, value);
                    typed.set('taskStage', 'prepare');
                    return visit(typed);
                };
                const number = async (entryId) => (await pool.query('SELECT entry_number::text AS n FROM platform.ledger_entries WHERE entry_id=$1', [entryId])).rows[0].n;
                const cash = (day, amount) => entry(c, 'manual', day, [
                    amount > 0
                        ? { accountId: c.bank, role: 'cash', side: 'D', amount }
                        : {
                            accountId: c.fees,
                            role: 'bank_fees',
                            side: 'D',
                            amount: -amount,
                        },
                    amount > 0
                        ? {
                            accountId: c.revenue,
                            role: 'revenue',
                            side: 'C',
                            amount,
                        }
                        : {
                            accountId: c.bank,
                            role: 'cash',
                            side: 'C',
                            amount: -amount,
                        },
                ]);
                const opening = await cash('2026-06-02', 1000);
                const cheques = [];
                for (let n = 0; n < 55; n += 1)
                    cheques.push(await cash(`2026-06-${String(3 + Math.floor(n / 3)).padStart(2, '0')}`, -(n + 1)));
                const statement = await confirm(await prepare('statement', {
                    bank: '1000',
                    currency: 'CAD',
                    start: '2026-06-01',
                    end: '2026-06-30',
                    opening: '0.00',
                    closing: '10.00',
                    csv: 'Date,Amount,Description\r\n2026-06-02,10.00,Counter deposit\r\n',
                }));
                strict_1.default.equal(statement.status, 200, statement.html.slice(0, 400));
                // Review fix L4: no Confirm while the month cannot complete.
                const early = await prepare('complete', { bank: '1000' });
                strict_1.default.match(decoded(early.html), /This month cannot be completed yet: difference -?\d+\.\d\d CAD, 1 unmatched statement line\./u, 'the Complete review offered Confirm while the month could not complete');
                strict_1.default.doesNotMatch(early.html, /name="preparedId"/u, 'the Complete review offered Confirm while the month could not complete');
                // BATCH-247A (review N1): with more than 50 items and a
                // difference, page 2 opens too (no "Open page 1 first"), still
                // with no Confirm, and names the items past the first 50.
                const earlyPage2 = await prepare('complete', {
                    bank: '1000',
                    page: '2',
                });
                const earlyShown2 = decoded(earlyPage2.html);
                strict_1.default.match(earlyShown2, /This month cannot be completed yet: difference -?\d+\.\d\d CAD, 1 unmatched statement line\./u, 'page 2 of a month that cannot complete yet could not be opened');
                // The page offset itself is ACCOUNTING-WIRING-2's control
                // bank-review-every-page; same words as its declared red.
                strict_1.default.match(earlyShown2, /\(page 2 of 2, items 51 to \d+\)/u, 'an outstanding item past the first 50 cannot be reviewed');
                strict_1.default.doesNotMatch(earlyPage2.html, /name="preparedId"/u, 'page 2 of a month that cannot complete yet offered Confirm');
                // Match with nothing typed: the review lists the candidate.
                const blind = decoded((await prepare('match', { bank: '1000' })).html);
                strict_1.default.ok(blind.includes(`Statement line 1 · 2026-06-02 · 10.00 · Counter deposit: entry ${await number(opening)} · 2026-06-02 · 10.00`), 'the Match review does not list the candidates with date and amount');
                const matchReview = await prepare('match', {
                    bank: '1000',
                    pairs: `1=${await number(opening)}`,
                });
                strict_1.default.ok(decoded(matchReview.html).includes(`line 1 (2026-06-02, 10.00, Counter deposit) = entry ${await number(opening)} (2026-06-02, 10.00`), 'the Match review does not show both sides of the pair');
                const matched = await confirm(matchReview);
                strict_1.default.equal(matched.status, 200, matched.html.slice(0, 400));
                const total = (55 * 56) / 2;
                const totalText = `-${String(Math.floor(total / 100))}.${String(total % 100).padStart(2, '0')}`;
                const page1Review = await prepare('complete', { bank: '1000' });
                const page1 = decoded(page1Review.html);
                strict_1.default.ok(page1.includes('55 outstanding items (page 1 of 2, items 1 to 50; Edit inputs and type page 2 for the next)'), 'the Complete review does not say there is a second page');
                // Review fix L2 (ruling C): Confirm's coverage, in words.
                strict_1.default.ok(page1.includes('Confirming completes the month with all 55 outstanding items, including 5 not shown on this page.'), 'the Complete review does not say Confirm covers items not shown on the page');
                const last = `entry ${await number(cheques[54])}:2`;
                strict_1.default.ok(!page1.includes(last), 'page 1 named item 55');
                // Review fix L1 (ruling C): page 2 opened on its own, or after
                // the items changed, says so instead of mixing two lists.
                strict_1.default.match(decoded((await prepare('complete', { bank: '1000', page: '2' })).html), /Open page 1 first: every page of one review must come from the same outstanding items\./u);
                // Something changes between the pages: line 1 is unmatched and
                // matched again in one step (same items, a new revision).
                const rematched = await confirm(await prepare('match', {
                    bank: '1000',
                    pairs: `1=${await number(opening)}`,
                    unmatch: '1',
                }));
                strict_1.default.equal(rematched.status, 200, rematched.html.slice(0, 400));
                const mixed = await editThen(page1Review, 'complete', {
                    page: '2',
                });
                strict_1.default.match(decoded(mixed.html), /The outstanding items changed since the page you saw, so this page would mix two different lists\. Type page 1 to start the review again\./u, 'a page read after the items changed was shown as part of the same review');
                strict_1.default.doesNotMatch(mixed.html, /name="preparedId"/u);
                // Start the review again from page 1: a new reference.
                const page1Again = await prepare('complete', { bank: '1000' });
                const page2 = await editThen(page1Again, 'complete', {
                    page: '2',
                });
                const shown2 = decoded(page2.html);
                strict_1.default.ok(shown2.includes('55 outstanding items (page 2 of 2, items 51 to 55)') && shown2.includes(last), 'an outstanding item past the first 50 cannot be reviewed');
                strict_1.default.ok(shown2.includes(`The month completes with 55`) ||
                    shown2.includes(`${totalText} CAD (statement 2026-06-01 to 2026-06-30)`), 'the Complete review does not show the total of every item');
                const tooFar = decoded((await prepare('complete', { bank: '1000', page: '3' })).html);
                strict_1.default.match(tooFar, /There are 2 pages of outstanding items \(55 items, 50 per page\)/u);
                const state = async () => (await pool.query(`SELECT r.state, (SELECT count(*)::int FROM platform.bank_outstanding_items i
                       WHERE i.reconciliation_id = r.reconciliation_id) AS items
                       FROM platform.bank_reconciliations r WHERE r.company_id = $1 ORDER BY r.period_start`, [c.id])).rows;
                const done = await confirm(page2);
                strict_1.default.equal(done.status, 200, done.html.slice(0, 400));
                strict_1.default.deepEqual(await state(), [{ state: 'completed', items: 55 }], 'the confirmed month did not complete with all 55 reviewed items');
                // July: an empty statement of the second account, reviewed, then
                // discarded and started again before the confirmation.
                const empty = {
                    bank: '1010',
                    currency: 'CAD',
                    start: '2026-07-01',
                    end: '2026-07-31',
                    opening: '0.00',
                    closing: '0.00',
                    csv: 'Date,Amount,Description\r\n',
                };
                strict_1.default.equal((await confirm(await prepare('statement', empty))).status, 200);
                const reviewed = await prepare('complete', { bank: '1010' });
                strict_1.default.match(reviewed.html, /name="preparedId"/u);
                strict_1.default.equal((await confirm(await prepare('discard', {
                    bank: '1010',
                    reason: 'Restart',
                }))).status, 200);
                strict_1.default.equal((await confirm(await prepare('statement', empty))).status, 200);
                const changed = await confirm(reviewed);
                const july = await pool.query(`SELECT r.state FROM platform.bank_reconciliations r
                  WHERE r.company_id = $1 AND r.period_start = '2026-07-01' ORDER BY r.state`, [c.id]);
                strict_1.default.deepEqual(july.rows.map((r) => r.state), ['discarded', 'open'], 'a restarted month completed on the review of the discarded one');
                // Review fix L3: the page says the review changed and to review
                // again (back to the entry step), not a generic failure.
                strict_1.default.ok(decoded(changed.html).includes('This changed since you reviewed it. Review again before you confirm.'), 'the page did not say the review changed and to review again');
                strict_1.default.doesNotMatch(changed.html, /Retry same request/u);
            });
        }
        finally {
            await Promise.allSettled([
                runtime.end(),
                issuer.end(),
                owner.end(),
                app.close(),
            ]);
        }
    });
});
