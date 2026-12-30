"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-247 (estimate 83 s)
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const pg_1 = __importDefault(require("pg"));
const ledger_capability_executor_js_1 = require("../../packages/postgres-provider/src/ledger-capability-executor.js");
const ledger_scheduled_reversals_js_1 = require("../../packages/postgres-provider/src/ledger-scheduled-reversals.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('manual repair posts and reports the declared unit in the stored company', { timeout: 1_200_000 }, async (t) => {
    const slug = 'manual-repair';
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
            const context = (principal) => client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [tenantId, environmentId, principal]);
            await context(principalId);
            const released = (await client.query('SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', [tenantId, environmentId])).rows[0].release_id;
            const role = (0, node_crypto_1.randomUUID)(), observer = (0, node_crypto_1.randomUUID)();
            await client.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [tenantId, environmentId, role, 'repair_report']);
            await client.query("INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')", [tenantId, environmentId, role]);
            for (const principal of [principalId, observer])
                await client.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)', [tenantId, environmentId, principal, role, agent_world_js_1.COMPANY]);
            await client.query('SELECT north_star_internal.ledger_provision_company($1)', [agent_world_js_1.COMPANY]);
            await client.query("SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')", [agent_world_js_1.COMPANY]);
            const expense = (0, node_crypto_1.randomUUID)(), cash = (0, node_crypto_1.randomUUID)();
            for (const [account, code, kind] of [
                [expense, '6000', 'expense'],
                [cash, '1000', 'cash'],
            ]) {
                await client.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [agent_world_js_1.COMPANY, account, code, 'northstar.ledger:role.' + kind, kind]);
            }
            const unit = (0, node_crypto_1.randomUUID)(), foreignUnit = (0, node_crypto_1.randomUUID)(), otherCompany = (0, node_crypto_1.randomUUID)();
            await world.create('custom_unit', { name: 'Unit 17' }, {}, unit);
            strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('legal_entity_create', {
                recordId: otherCompany,
                relations: {},
                values: {
                    'northstar.app:field.legal_entity_name': 'Other',
                    'northstar.app:field.legal_entity_code': 'REPB',
                    'northstar.app:field.legal_entity_is_default': false,
                    'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                },
            })), 'succeeded');
            strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_unit_create', {
                recordId: foreignUnit,
                legalEntityId: otherCompany,
                relations: {},
                values: {
                    'northstar.app:field.custom_unit_name': 'Other unit',
                },
            })), 'succeeded');
            const draft = (0, node_crypto_1.randomUUID)();
            await world.create('bookkeeping_draft', {
                kind: 'northstar.app:option.bookkeeping_draft_kind_manual',
                currency: 'CAD',
                date: '2026-03-01',
                // REVERSE-1: an accrual-style journal; its reversal must take the cost back off the unit.
                reverse_on: '2026-03-03',
                memo: 'Repair',
            }, {}, draft);
            for (const [i, account, side] of [
                [1, '6000', 'debit'],
                [2, '1000', 'credit'],
            ]) {
                strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('bookkeeping_draft_line_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    relations: {
                        'northstar.app:relation.bookkeeping_draft_line_draft': draft,
                        ...(i === 1 ? { [ledger_cost_object_fixture_js_1.UNIT_LINK]: unit } : {}),
                    },
                    values: {
                        'northstar.app:field.bookkeeping_draft_line_number': String(i),
                        'northstar.app:field.bookkeeping_draft_line_account_code': account,
                        'northstar.app:field.bookkeeping_draft_line_side': 'northstar.app:option.bookkeeping_draft_line_side_' +
                            side,
                        'northstar.app:field.bookkeeping_draft_line_amount': '350',
                    },
                })), 'succeeded');
            }
            strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('bookkeeping_draft_ready', {
                recordId: draft,
                expectedRevision: (await world.read('bookkeeping_draft', draft))
                    .revision,
            })), 'succeeded');
            let summary;
            await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const operationId = 'northstar.app:operation.bookkeeping_draft_post';
                const { grant, review } = await app.runtime.operationGateway.prepareIssueConfirmation(view, operationId, draft, agent_world_js_1.COMPANY);
                strict_1.default.deepEqual(review.rows, [
                    ['6000', '350.00', '', 'Unit 17'],
                    ['1000', '', '350.00', ''],
                ]);
                summary = review.summary;
                strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(app.runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: review.input,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: grant,
                }, app.runtime.operationMediation.issueInvocation(view, 'UI'))), 'succeeded');
            });
            await t.test('the posting review names the automatic reversal date', () => {
                strict_1.default.equal(summary, 'Post manual journal dated 2026-03-01, to be reversed by hand on 2026-03-03', 'the posting review did not name the automatic reversal');
                // SIGNIN-CARE-1: "automatically" only while it is seen to be so.
                strict_1.default.equal((0, ledger_capability_executor_js_1.manualJournalSummary)({ date: '2026-03-01', reverseOn: '2026-03-03' }, true), 'Post manual journal dated 2026-03-01, reversing automatically on 2026-03-03');
                strict_1.default.equal((0, ledger_capability_executor_js_1.manualJournalSummary)({ date: '2026-03-01' }), 'Post manual journal dated 2026-03-01');
            });
            const entry = (await client.query('SELECT entry_id FROM platform.ledger_entries WHERE record_id=$1', [draft])).rows[0].entry_id;
            const dimensions = async (id) => (await client.query('SELECT dimension_set_id FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number', [id])).rows.map((l) => l.dimension_set_id);
            const original = await dimensions(entry);
            strict_1.default.ok(original[0]);
            strict_1.default.equal(original[1], null);
            const member = (id) => ({
                dimensionId: 'costObject',
                entityId: ledger_cost_object_fixture_js_1.UNIT,
                recordId: id,
            });
            const report = async () => (await client.query("SELECT platform.ledger_read_cost_object_pl($1,'2026-03-01','2026-03-01') AS report", [agent_world_js_1.COMPANY])).rows[0].report;
            await t.test('Unit 17 expense ties to CAD ledger balances', async () => {
                const pl = await report();
                const visible = (await world.read('custom_unit', unit))
                    .costObjectProfitAndLoss;
                strict_1.default.equal(visible?.status, 'available');
                strict_1.default.deepEqual(visible.months, [
                    {
                        month: '2026-03-01',
                        currency: 'CAD',
                        income: '0.00',
                        expense: '350.00',
                    },
                ]);
                strict_1.default.deepEqual(pl.rows, [
                    {
                        currency: 'CAD',
                        month: '2026-03-01',
                        costObject: member(unit),
                        label: 'Unit 17',
                        expenseMinor: '35000',
                        incomeMinor: '0',
                    },
                ]);
                strict_1.default.ok(pl.cutover);
                await client.query('BEGIN');
                try {
                    await client.query('UPDATE platform.ledger_balances SET debit_total=debit_total+1 WHERE account_id=$1', [expense]);
                    strict_1.default.deepEqual(await report(), { status: 'withheld' }, 'report disclosed a balance discrepancy');
                }
                finally {
                    await client.query('ROLLBACK');
                }
                await client.query('BEGIN');
                try {
                    await client.query(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual','{"civil":"2026-03-01"}','CAD',$3,$4,NULL)`, [
                        released,
                        agent_world_js_1.COMPANY,
                        JSON.stringify([
                            { accountId: expense, side: 'D', amount: 700 },
                            { accountId: cash, side: 'C', amount: 700 },
                        ]),
                        { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
                    ]);
                    const breakdown = await report();
                    strict_1.default.deepEqual(breakdown.rows
                        .map((row) => [
                        row.label,
                        row.expenseMinor,
                    ])
                        .sort(), [
                        ['Unassigned', '700'],
                        ['Unit 17', '35000'],
                    ].sort());
                }
                finally {
                    await client.query('ROLLBACK');
                }
                await context(observer);
                try {
                    strict_1.default.deepEqual(await report(), { status: 'withheld' }, 'denied unit disclosed in report');
                }
                finally {
                    await context(principalId);
                }
            });
            const write = async (target, principal) => {
                await context(principal);
                const lines = [
                    {
                        accountId: expense,
                        side: 'D',
                        amount: 35000,
                        costObject: member(target),
                    },
                    { accountId: cash, side: 'C', amount: 35000 },
                ];
                await client.query('BEGIN');
                try {
                    await client.query("SELECT north_star_internal.ledger_write_entry($1,$2,'manual','{\"civil\":\"2026-03-01\"}','CAD',$3,$4,NULL)", [
                        released,
                        agent_world_js_1.COMPANY,
                        JSON.stringify(lines),
                        { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
                    ]);
                    return 'admitted';
                }
                catch (error) {
                    return error.message;
                }
                finally {
                    await client.query('ROLLBACK');
                }
            };
            await t.test('foreign and denied assignments answer as unknown', async () => {
                const unknown = await write((0, node_crypto_1.randomUUID)(), principalId);
                strict_1.default.equal(unknown, 'ledger.costObjectUnavailable');
                strict_1.default.equal(await write(foreignUnit, principalId), unknown, 'foreign assignment disclosed or admitted');
                strict_1.default.equal(await write(unit, observer), unknown, 'denied assignment disclosed or admitted');
            });
            const table = (await client.query(`SELECT format('north_star_module.%I',s->>'physicalTableName') AS name FROM jsonb_array_elements(
        north_star_internal.ledger_release_projection($1,'northstar.compiler:projection-family.storage-target')->'entities') s WHERE s->>'entityId'=$2`, [released, ledger_cost_object_fixture_js_1.UNIT])).rows[0].name;
            await t.test('only an authorized target reaches the NOWAIT probe', async () => {
                const locker = await pool.connect();
                try {
                    await locker.query('BEGIN');
                    await locker.query(`SELECT FROM ${table} WHERE record_id = ANY($1::uuid[]) FOR UPDATE`, [[unit, foreignUnit]]);
                    strict_1.default.equal(await write(unit, observer), 'ledger.costObjectUnavailable', 'denied lock disclosed');
                    strict_1.default.equal(await write(foreignUnit, principalId), 'ledger.costObjectUnavailable', 'foreign lock disclosed');
                    strict_1.default.match(await write(unit, principalId), /could not obtain lock/u, 'authorized post ignored a locked target');
                }
                finally {
                    await locker.query('ROLLBACK');
                    locker.release();
                }
            });
            await t.test('the mirror copies stored sets after target access is lost', async () => {
                await context(observer);
                const mirror = (await client.query(`SELECT north_star_internal.ledger_write_entry($1,$2,'posting','{"civil":"2026-03-02"}','CAD',NULL,$3,$4) AS id`, [
                    released,
                    agent_world_js_1.COMPANY,
                    {
                        reasonCode: 'openItem.void',
                        sourceTypeId: 'northstar.test:entity.reversal',
                        recordId: (0, node_crypto_1.randomUUID)(),
                        sourceHeaderRevision: 1,
                        sourceLineSetVersion: 0,
                        ruleId: 'northstar.test:rule.mirror',
                        ruleVersion: 1,
                    },
                    entry,
                ])).rows[0].id;
                strict_1.default.deepEqual(await dimensions(mirror), original, 'mirror lost original attribution');
                await context(principalId);
                strict_1.default.equal((await report()).rows[0].expenseMinor, '0');
            });
            await t.test('the scheduled reversal copies the original cost-object sets (kills original_sets on kind reversal)', async () => {
                const worker = new pg_1.default.Pool({
                    ...c,
                    user: 'north_star_workflow_worker',
                    max: 1,
                });
                try {
                    const posted = await (0, ledger_scheduled_reversals_js_1.postDueReversals)(worker, {
                        tenant_id: tenantId,
                        environment_id: environmentId,
                    });
                    strict_1.default.deepEqual(posted.map((o) => [o.originalEntryId, o.state]), [[entry, 'posted']], 'the reviewed post did not schedule its reversal');
                    strict_1.default.deepEqual(await dimensions(posted[0].entryId), original, 'the reversal left the cost on the unit');
                }
                finally {
                    await worker.end();
                }
            });
            await t.test('a carded journal whose reverse-on date is not after its date is refused by that guard, not posted', async () => {
                // Fix round 3 (confirm2 item 1): the reviewed path is the only one
                // that can schedule a reversal, so the guard is proven here.
                const cardedPost = async (date, reverseOn) => {
                    const id = (0, node_crypto_1.randomUUID)();
                    await world.create('bookkeeping_draft', {
                        kind: 'northstar.app:option.bookkeeping_draft_kind_manual',
                        currency: 'CAD',
                        date,
                        reverse_on: reverseOn,
                        memo: 'Repair (reverse-on not after)',
                    }, {}, id);
                    for (const [i, account, side] of [
                        [1, '6000', 'debit'],
                        [2, '1000', 'credit'],
                    ])
                        strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('bookkeeping_draft_line_create', {
                            recordId: (0, node_crypto_1.randomUUID)(),
                            legalEntityId: agent_world_js_1.COMPANY,
                            relations: {
                                'northstar.app:relation.bookkeeping_draft_line_draft': id,
                                ...(i === 1 ? { [ledger_cost_object_fixture_js_1.UNIT_LINK]: unit } : {}),
                            },
                            values: {
                                'northstar.app:field.bookkeeping_draft_line_number': String(i),
                                'northstar.app:field.bookkeeping_draft_line_account_code': account,
                                'northstar.app:field.bookkeeping_draft_line_side': 'northstar.app:option.bookkeeping_draft_line_side_' +
                                    side,
                                'northstar.app:field.bookkeeping_draft_line_amount': '40',
                            },
                        })), 'succeeded');
                    strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('bookkeeping_draft_ready', {
                        recordId: id,
                        expectedRevision: (await world.read('bookkeeping_draft', id)).revision,
                    })), 'succeeded');
                    // The card, then the confirmed post with its grant, as Post does.
                    const result = await app.runtime.entry
                        .run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                        const operationId = 'northstar.app:operation.bookkeeping_draft_post';
                        const { grant, review } = await app.runtime.operationGateway.prepareIssueConfirmation(view, operationId, id, agent_world_js_1.COMPANY);
                        return (0, billing_drafts_world_js_1.outcome)(app.runtime.operationGateway.invoke(view, {
                            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId,
                            input: review.input,
                            idempotencyKey: (0, node_crypto_1.randomUUID)(),
                            confirmationGrant: grant,
                        }, app.runtime.operationMediation.issueInvocation(view, 'UI')));
                    })
                        .catch((error) => String(error.message));
                    const written = (await client.query(`SELECT (SELECT count(*) FROM platform.ledger_entries WHERE record_id = $1)::int +
                            (SELECT count(*) FROM platform.ledger_scheduled_reversals r
                               JOIN platform.ledger_entries x ON x.entry_id = r.original_entry_id
                              WHERE x.record_id = $1)::int AS n`, [id])).rows[0].n;
                    return { result, written };
                };
                for (const [date, reverseOn] of [
                    ['2026-03-31', '2026-03-31'],
                    ['2026-03-31', '2026-03-15'],
                ]) {
                    const { result, written } = await cardedPost(date, reverseOn);
                    strict_1.default.match(result, /ledger\.reverseOnNotAfter/u, `a carded journal dated ${date} reversing on ${reverseOn} was not refused by the not-after guard: ${result}`);
                    strict_1.default.equal(written, 0, 'a refused carded journal wrote a row');
                }
            });
        }
        finally {
            client.release();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
