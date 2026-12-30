"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-248 (estimate 83 s)
// JOB-PROFITABILITY-1: a record declared as a cost object shows revenue, cost
// by account group, margin and the postings behind them on its own get, tied
// to the ledger, in its own company only, with immutable links.
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const ledger_scheduled_reversals_js_1 = require("../../packages/postgres-provider/src/ledger-scheduled-reversals.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('a cost-object record reports its profitability from its own postings', { timeout: 1_200_000 }, async (t) => {
    const slug = 'record-profitability';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, open_item_fixture_js_1.applicationFromFixture)((0, ledger_cost_object_fixture_js_1.manualRepairDefinition)()),
            port: 0,
            tenantSlug: slug,
            databaseUrl,
        });
        const client = await pool.connect();
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, slug, databaseUrl, slug);
            const { tenantId, environmentId, principalId } = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => ({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: view.principalId,
            }));
            await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [tenantId, environmentId, principalId]);
            const released = (await client.query('SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', [tenantId, environmentId])).rows[0].release_id;
            const role = (0, node_crypto_1.randomUUID)();
            await client.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [tenantId, environmentId, role, 'profitability_report']);
            await client.query("INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')", [tenantId, environmentId, role]);
            await client.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)', [tenantId, environmentId, principalId, role, agent_world_js_1.COMPANY]);
            await client.query('SELECT north_star_internal.ledger_provision_company($1)', [agent_world_js_1.COMPANY]);
            await client.query("SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')", [agent_world_js_1.COMPANY]);
            const account = {};
            for (const [code, kind] of [
                ['1000', 'cash'],
                ['4000', 'revenue'],
                ['5000', 'cost_of_sales'],
                ['6000', 'expense'],
            ]) {
                account[code] = (0, node_crypto_1.randomUUID)();
                await client.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
                    agent_world_js_1.COMPANY,
                    account[code],
                    code,
                    'northstar.ledger:role.' + kind,
                    kind,
                ]);
            }
            const unit = (0, node_crypto_1.randomUUID)(), otherUnit = (0, node_crypto_1.randomUUID)();
            await world.create('custom_unit', { name: 'Unit 17' }, {}, unit);
            await world.create('custom_unit', { name: 'Unit 18' }, {}, otherUnit);
            const member = (id) => ({
                dimensionId: 'costObject',
                entityId: ledger_cost_object_fixture_js_1.UNIT,
                recordId: id,
            });
            const entries = [];
            const write = async (lines) => {
                const { rows } = await client.query(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual','{"civil":"2026-03-01"}','CAD',$3,$4,NULL) AS entry`, [
                    released,
                    agent_world_js_1.COMPANY,
                    JSON.stringify(lines.map((l) => ({
                        accountId: account[l.code],
                        side: l.side,
                        amount: l.amount,
                        ...(l.on ? { costObject: member(l.on) } : {}),
                    }))),
                    { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
                ]);
                entries.push(rows[0].entry);
            };
            // Revenue and cost of sales on Unit 17; an expense on Unit 18 and an
            // unassigned expense, neither of which belongs to Unit 17.
            await write([
                { code: '1000', side: 'D', amount: 100000 },
                { code: '4000', side: 'C', amount: 100000, on: unit },
            ]);
            await write([
                { code: '5000', side: 'D', amount: 40000, on: unit },
                { code: '1000', side: 'C', amount: 40000 },
            ]);
            await write([
                { code: '6000', side: 'D', amount: 5000, on: otherUnit },
                { code: '1000', side: 'C', amount: 5000 },
            ]);
            await write([
                { code: '6000', side: 'D', amount: 2500 },
                { code: '1000', side: 'C', amount: 2500 },
            ]);
            // A reviewed manual journal on Unit 17 that reverses automatically.
            const draft = (0, node_crypto_1.randomUUID)();
            await world.create('bookkeeping_draft', {
                kind: 'northstar.app:option.bookkeeping_draft_kind_manual',
                currency: 'CAD',
                date: '2026-03-01',
                reverse_on: '2026-03-03',
                memo: 'Repair',
            }, {}, draft);
            for (const [i, code, side] of [
                [1, '6000', 'debit'],
                [2, '1000', 'credit'],
            ])
                strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('bookkeeping_draft_line_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    relations: {
                        'northstar.app:relation.bookkeeping_draft_line_draft': draft,
                        ...(i === 1 ? { [ledger_cost_object_fixture_js_1.UNIT_LINK]: unit } : {}),
                    },
                    values: {
                        'northstar.app:field.bookkeeping_draft_line_number': String(i),
                        'northstar.app:field.bookkeeping_draft_line_account_code': code,
                        'northstar.app:field.bookkeeping_draft_line_side': 'northstar.app:option.bookkeeping_draft_line_side_' +
                            side,
                        'northstar.app:field.bookkeeping_draft_line_amount': '350',
                    },
                })), 'succeeded');
            strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('bookkeeping_draft_ready', {
                recordId: draft,
                expectedRevision: (await world.read('bookkeeping_draft', draft))
                    .revision,
            })), 'succeeded');
            await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const operationId = 'northstar.app:operation.bookkeeping_draft_post';
                const { grant, review } = await app.runtime.operationGateway.prepareIssueConfirmation(view, operationId, draft, agent_world_js_1.COMPANY);
                strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(app.runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: review.input,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: grant,
                }, app.runtime.operationMediation.issueInvocation(view, 'UI'))), 'succeeded');
            });
            const reviewed = (await client.query('SELECT entry_id FROM platform.ledger_entries WHERE record_id=$1', [draft])).rows[0].entry_id;
            const queryId = (await client.query(`SELECT d#>>'{read,queryId}' AS query_id FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
                'northstar.compiler:projection-family.query-catalog')#>'{ledgerCostObjects,types}') d WHERE d->>'entityId'=$2`, [released, ledger_cost_object_fixture_js_1.UNIT])).rows[0].query_id;
            // The same function the released get calls, on this connection, so a
            // rolled-back fault is visible to it.
            const direct = async () => (await client.query('SELECT north_star_internal.ledger_record_pl($1,$2,$3,$4,$5) AS pl', [released, agent_world_js_1.COMPANY, ledger_cost_object_fixture_js_1.UNIT, unit, queryId])).rows[0].pl;
            const linked = async (entry) => (await client.query('SELECT dimension_set_id IS NOT NULL AS linked FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number', [entry])).rows.map((r) => r.linked);
            const before = {
                totals: [
                    {
                        currency: 'CAD',
                        revenue: '1000.00',
                        parts: '0.00',
                        otherCost: '750.00',
                        cost: '750.00',
                        margin: '250.00',
                    },
                ],
                accounts: [
                    {
                        currency: 'CAD',
                        class: 'income',
                        group: 'northstar.ledger:role.revenue',
                        accountCode: '4000',
                        accountLabel: 'revenue',
                        amount: '1000.00',
                    },
                    {
                        currency: 'CAD',
                        class: 'expense',
                        group: 'northstar.ledger:role.cost_of_sales',
                        accountCode: '5000',
                        accountLabel: 'cost_of_sales',
                        amount: '400.00',
                    },
                    {
                        currency: 'CAD',
                        class: 'expense',
                        group: 'northstar.ledger:role.expense',
                        accountCode: '6000',
                        accountLabel: 'expense',
                        amount: '350.00',
                    },
                ],
            };
            await t.test('revenue, cost by account group and margin tie to the ledger', async () => {
                strict_1.default.deepEqual([
                    ...(await linked(entries[0])),
                    ...(await linked(entries[1])),
                    ...(await linked(reviewed)),
                ], [false, true, true, false, true, false], 'a posted journal line lost its dimension link');
                const pl = (await world.read('custom_unit', unit))
                    .costObjectProfitAndLoss;
                strict_1.default.equal(pl?.status, 'available', 'record breakdown differs from the ledger');
                strict_1.default.deepEqual({ totals: pl.totals, accounts: pl.accounts }, before, 'record breakdown differs from the ledger');
                strict_1.default.deepEqual(pl.postings?.map((p) => [
                    p.accountCode,
                    p.side,
                    p.amount,
                    p.entryId,
                ]), [
                    ['4000', 'credit', '1000.00', entries[0]],
                    ['5000', 'debit', '400.00', entries[1]],
                    ['6000', 'debit', '350.00', reviewed],
                ], 'drill-down postings differ from the record figures');
                strict_1.default.equal(pl.postingsTruncated, false);
                strict_1.default.deepEqual(pl.months, [
                    {
                        month: '2026-03-01',
                        currency: 'CAD',
                        income: '1000.00',
                        expense: '750.00',
                    },
                ]);
                // The company report must tie to ledger_balances first.
                await client.query('BEGIN');
                try {
                    await client.query('UPDATE platform.ledger_balances SET credit_total=credit_total+1 WHERE account_id=$1', [account['4000']]);
                    strict_1.default.deepEqual(await direct(), { status: 'withheld' }, 'record breakdown disclosed a ledger discrepancy');
                }
                finally {
                    await client.query('ROLLBACK');
                }
            });
            await t.test("another company's postings never reach the record", async () => {
                const other = (0, node_crypto_1.randomUUID)(), otherExpense = (0, node_crypto_1.randomUUID)(), otherCash = (0, node_crypto_1.randomUUID)(), set = (0, node_crypto_1.randomUUID)(), entry = (0, node_crypto_1.randomUUID)();
                const baseline = await direct();
                await client.query('BEGIN');
                try {
                    // Forge what no writer can: another company's line carrying
                    // this record's member. Triggers and keys are off for the forge.
                    await client.query("SET LOCAL session_replication_role = 'replica'");
                    await client.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
                   VALUES ($1,$2,$3,$4,'6000','northstar.ledger:role.expense','expense'),
                          ($1,$2,$3,$5,'1000','northstar.ledger:role.cash','cash')`, [tenantId, environmentId, other, otherExpense, otherCash]);
                    await client.query('INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,set_id,members) VALUES ($1,$2,$3,$4,$5)', [
                        tenantId,
                        environmentId,
                        other,
                        set,
                        JSON.stringify([member(unit)]),
                    ]);
                    await client.query(`INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,
                     recorded_at,entry_kind,operation_receipt_id,entry_ordinal,entry_number,inputs_digest)
                   VALUES ($1,$2,$3,$4,'CAD','2026-03-01',now(),'manual',gen_random_uuid(),1,1,repeat('0',64))`, [tenantId, environmentId, entry, other]);
                    await client.query(`INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,side,
                     currency_code,amount,dimension_set_id)
                   VALUES ($1,$2,$3,1,$4,$5,'northstar.ledger:role.expense','D','CAD',99900,$6),
                          ($1,$2,$3,2,$4,$7,'northstar.ledger:role.cash','C','CAD',99900,NULL)`, [
                        tenantId,
                        environmentId,
                        entry,
                        other,
                        otherExpense,
                        set,
                        otherCash,
                    ]);
                    await client.query("SET LOCAL session_replication_role = 'origin'");
                    strict_1.default.deepEqual(await direct(), baseline, "another company's postings reached the record");
                }
                finally {
                    await client.query('ROLLBACK');
                }
            });
            await t.test('a posted dimension link cannot be changed', async () => {
                for (const statement of [
                    'UPDATE platform.ledger_lines SET dimension_set_id=NULL WHERE entry_id=$1',
                    'DELETE FROM platform.ledger_lines WHERE entry_id=$1',
                ]) {
                    await client.query('BEGIN');
                    try {
                        await strict_1.default.rejects(client.query(statement, [entries[1]]), /ledger\.appendOnly/u, 'a posted dimension link was changed');
                    }
                    finally {
                        await client.query('ROLLBACK');
                    }
                }
                await client.query('BEGIN');
                try {
                    await strict_1.default.rejects(client.query(`UPDATE platform.ledger_dimension_sets SET members=$1 WHERE members=$2`, [
                        JSON.stringify([member(otherUnit)]),
                        JSON.stringify([member(unit)]),
                    ]), /ledger\.appendOnly/u, 'a stored dimension set was changed');
                }
                finally {
                    await client.query('ROLLBACK');
                }
            });
            await t.test("an archived other record does not blank this record's figures", async () => {
                const baseline = await direct();
                strict_1.default.equal(baseline?.status, 'available');
                // Nothing here is an invoice or bill, so the screen must say
                // the margin covers journals only.
                strict_1.default.deepEqual(baseline.sources, ['journal'], 'the record page does not say what its margin counts');
                const target = (await client.query(`SELECT s->>'physicalTableName' AS tbl,s#>>'{archive,archivedAtColumn}' AS col
                     FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
                       'northstar.compiler:projection-family.storage-target')->'entities') s WHERE s->>'entityId'=$2`, [released, ledger_cost_object_fixture_js_1.UNIT])).rows[0];
                await client.query('BEGIN');
                try {
                    await client.query("SET LOCAL session_replication_role = 'replica'");
                    await client.query(`UPDATE north_star_module.${pg_1.default.escapeIdentifier(target.tbl)} SET ${pg_1.default.escapeIdentifier(target.col)}=now() WHERE record_id=$1`, [otherUnit]);
                    await client.query("SET LOCAL session_replication_role = 'origin'");
                    // The company-wide report still withholds for an archived
                    // member; the record's own page must not inherit that.
                    strict_1.default.equal((await client.query("SELECT platform.ledger_read_cost_object_pl($1,'0001-01-01','9999-12-01')->>'status' AS s", [agent_world_js_1.COMPANY])).rows[0].s, 'withheld');
                    strict_1.default.deepEqual(await direct(), baseline, "another record's archive blanked this record's figures");
                }
                finally {
                    await client.query('ROLLBACK');
                }
            });
            await t.test('a line naming the record outside income and expense withholds the figures', async () => {
                const set = (await client.query('SELECT set_id FROM platform.ledger_dimension_sets WHERE company_id=$1 AND members @> $2', [agent_world_js_1.COMPANY, JSON.stringify([member(unit)])])).rows[0]?.set_id;
                strict_1.default.ok(set, 'the record has no stored dimension set');
                const entry = (0, node_crypto_1.randomUUID)();
                await client.query('BEGIN');
                try {
                    // Forge what no writer can: a cash line naming the record,
                    // with ledger_balances moved to match so the tie still holds
                    // and only the completeness check can notice.
                    await client.query("SET LOCAL session_replication_role = 'replica'");
                    await client.query(`INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,
                     recorded_at,entry_kind,operation_receipt_id,entry_ordinal,entry_number,inputs_digest)
                   VALUES ($1,$2,$3,$4,'CAD','2026-03-01',now(),'manual',gen_random_uuid(),1,900001,repeat('0',64))`, [tenantId, environmentId, entry, agent_world_js_1.COMPANY]);
                    await client.query(`INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,side,
                     currency_code,amount,dimension_set_id)
                   VALUES ($1,$2,$3,1,$4,$5,'northstar.ledger:role.cash','D','CAD',77700,$6),
                          ($1,$2,$3,2,$4,$7,'northstar.ledger:role.revenue','C','CAD',77700,NULL)`, [
                        tenantId,
                        environmentId,
                        entry,
                        agent_world_js_1.COMPANY,
                        account['1000'],
                        set,
                        account['4000'],
                    ]);
                    for (const [code, column] of [
                        ['1000', 'debit_total'],
                        ['4000', 'credit_total'],
                    ])
                        strict_1.default.equal((await client.query(`UPDATE platform.ledger_balances SET ${column}=${column}+77700
                           WHERE company_id=$1 AND account_id=$2 AND accounting_month='2026-03-01' AND currency_code='CAD'`, [agent_world_js_1.COMPANY, account[code]])).rowCount, 1);
                    await client.query("SET LOCAL session_replication_role = 'origin'");
                    strict_1.default.deepEqual(await direct(), { status: 'withheld' }, 'a line naming the record was left out of its figures');
                }
                finally {
                    await client.query('ROLLBACK');
                }
            });
            await t.test('the scheduled reversal nets the record and keeps both postings', async () => {
                const worker = new pg_1.default.Pool({
                    ...c,
                    user: 'north_star_workflow_worker',
                    max: 1,
                });
                let reversal;
                try {
                    const posted = await (0, ledger_scheduled_reversals_js_1.postDueReversals)(worker, {
                        tenant_id: tenantId,
                        environment_id: environmentId,
                    });
                    reversal = posted.find((o) => o.originalEntryId === reviewed)?.entryId;
                }
                finally {
                    await worker.end();
                }
                const sets = async (id) => (await client.query('SELECT dimension_set_id AS set FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number', [id])).rows.map((r) => r.set);
                strict_1.default.ok(reversal, 'the reviewed post did not reverse');
                strict_1.default.deepEqual(await sets(reversal), await sets(reviewed), "the reversal lost the record's dimension link");
                const pl = (await world.read('custom_unit', unit))
                    .costObjectProfitAndLoss;
                strict_1.default.deepEqual(pl?.status === 'available' ? pl.totals : pl, [
                    {
                        currency: 'CAD',
                        revenue: '1000.00',
                        parts: '0.00',
                        otherCost: '400.00',
                        cost: '400.00',
                        margin: '600.00',
                    },
                ], 'the reversal did not net the record');
                strict_1.default.ok(pl?.status === 'available');
                strict_1.default.deepEqual(pl.postings
                    ?.slice(-2)
                    .map((p) => [p.entryId, p.accountCode, p.side, p.amount]), [
                    [reviewed, '6000', 'debit', '350.00'],
                    [reversal, '6000', 'credit', '350.00'],
                ], 'the reversal replaced the original posting');
            });
        }
        finally {
            client.release();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
