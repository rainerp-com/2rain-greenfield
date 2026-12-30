"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-266 (estimate 93 s)
// JOB-PROFITABILITY-2: an owner-built invoice whose lines link to a record of
// a declared cost-object type stores each line's record on its revenue
// journal line at posting; the void mirrors it; the record's own page then
// counts it and says it includes invoice lines. A line naming a record on a
// balance-sheet counter is refused, never posted without its record.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const NOTE_UNIT = `${ns}relation.custom_fee_note_lines_unit`;
const role = (name) => `northstar.ledger:role.${name}`;
function fixture() {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        extraPatches: [
            {
                kind: 'addRecordType',
                label: 'Unit',
                companyOwnership: 'entityOwned',
                fields: [{ type: 'text', label: 'Name' }],
            },
            {
                kind: 'declareJournalCostObject',
                entityId: ledger_cost_object_fixture_js_1.UNIT,
                scope: 'line',
                relationId: ledger_cost_object_fixture_js_1.UNIT_LINK,
                operationId: `${ns}operation.bookkeeping_draft_post`,
            },
            { kind: 'addLink', entity: open_item_fixture_js_1.NOTE_LINES, label: 'Unit', target: ledger_cost_object_fixture_js_1.UNIT },
        ],
    });
    const rule = authored.openItemPostings.find((r) => r.openItemEntityId === open_item_fixture_js_1.NOTE);
    rule.counterRole = {
        ...rule.counterRole,
        // A liability counter, so the refusal of a record on it is reachable.
        allowedRoleIds: [
            role('deferred_revenue'),
            role('other_income'),
            role('revenue'),
        ],
        costObjectLink: NOTE_UNIT,
    };
    return (0, open_item_fixture_js_1.applicationFromFixture)({ authored, bindings });
}
(0, node_test_1.default)('invoice lines carry their record into the journal', { timeout: 1_800_000 }, async (t) => {
    const tenantSlug = 'open-item-line-cost-object';
    await (0, postgres_js_1.withEphemeralPostgres)(tenantSlug, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            compiledApplication: fixture(),
            databaseUrl,
            tenantSlug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, tenantSlug);
            const { tenantId, environmentId, principalId } = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => ({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: view.principalId,
            }));
            const scope = [tenantId, environmentId];
            const ok = async (pending) => {
                const result = await pending;
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result;
            };
            const party = (0, node_crypto_1.randomUUID)();
            await ok(world.invoke('custom_account_create', {
                recordId: party,
                values: { [`${ns}field.custom_account_name`]: 'Account' },
                relations: {},
            }));
            await pool.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)', [...scope, agent_world_js_1.COMPANY, '2000-01-01']);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [...scope, agent_world_js_1.COMPANY]);
            for (const [code, kind] of [
                ['1100', 'receivable'],
                ['2400', 'deferred_revenue'],
                ['4000', 'revenue'],
                ['4100', 'other_income'],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, agent_world_js_1.COMPANY, code, role(kind)]);
            // The record page's read needs the company journal read.
            const policyRole = (0, node_crypto_1.randomUUID)();
            await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [...scope, policyRole, 'profitability_report']);
            await pool.query("INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')", [...scope, policyRole]);
            await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)', [...scope, principalId, policyRole, agent_world_js_1.COMPANY]);
            const unit = (0, node_crypto_1.randomUUID)(), other = (0, node_crypto_1.randomUUID)(), archived = (0, node_crypto_1.randomUUID)();
            await world.create('custom_unit', { name: 'Unit 17' }, {}, unit);
            await world.create('custom_unit', { name: 'Unit 18' }, {}, other);
            await world.create('custom_unit', { name: 'Unit 19' }, {}, archived);
            const field = (suffix) => `${ns}field.custom_fee_note_${suffix}`;
            const draft = async (lines) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                await ok(world.invoke('custom_fee_note_create', {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [field('name')]: 'Invoice',
                        [field('currency')]: 'CAD',
                        [field('document_date')]: '2020-05-03',
                    },
                    relations: { [`${ns}relation.custom_fee_note_account`]: party },
                }));
                const ids = [];
                for (const [amount, chosen, on] of lines) {
                    const id = (0, node_crypto_1.randomUUID)();
                    await ok(world.invoke('custom_fee_note_lines_create', {
                        recordId: id,
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [field('lines_line_number')]: String(ids.length + 1),
                            [field('lines_amount')]: amount,
                            [field('lines_item')]: chosen,
                        },
                        relations: {
                            [`${ns}relation.custom_fee_note_lines_parent`]: recordId,
                            ...(on ? { [NOTE_UNIT]: on } : {}),
                        },
                    }));
                    ids.push({ recordId: id, revision: 1 });
                }
                return {
                    recordId,
                    preview: () => (0, billing_drafts_world_js_1.previewPosting)(pool, world, 'custom_fee_note_action_issue', recordId, agent_world_js_1.COMPANY),
                    issue: async (total) => world.invoke('custom_fee_note_action_issue', {
                        recordId,
                        expectedRevision: 1,
                        arguments: {
                            total,
                            postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, 'custom_fee_note_action_issue', recordId, agent_world_js_1.COMPANY)).postingDigest,
                            lineSetDigest: (0, index_js_1.openItemLineSetDigest)(ids),
                        },
                    }),
                    void: () => world.invoke('custom_fee_note_action_void', {
                        recordId,
                        expectedRevision: 2,
                        arguments: {},
                    }),
                };
            };
            const journal = async (recordId, reason) => (await pool.query(`SELECT a.account_code AS code,l.side,l.amount::text,s.members->0->>'recordId' AS record
                   FROM platform.ledger_entries x JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
                   JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.account_id)=(l.tenant_id,l.environment_id,l.account_id)
                   LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
                     (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3 AND x.reason_code=$4 ORDER BY l.line_number`, [...scope, recordId, reason])).rows.map((r) => [r.code, r.side, r.amount, r.record]);
            const page = async (id) => (await world.read('custom_unit', id)).costObjectProfitAndLoss;
            await t.test('each revenue line stores its own record, and the void mirrors it', async () => {
                const doc = await draft([
                    ['4', role('revenue'), unit],
                    ['3', role('other_income'), unit],
                    ['2', role('revenue'), other],
                    ['1', role('revenue'), null],
                ]);
                const review = await doc.preview();
                strict_1.default.ok(review.postingDigest);
                await ok(doc.issue('10'));
                const sorted = (rows) => rows.map((r) => JSON.stringify(r)).sort();
                strict_1.default.deepEqual(sorted(await journal(doc.recordId, 'openItem.issue')), sorted([
                    ['1100', 'D', '1000', null],
                    ['4000', 'C', '100', null],
                    ['4000', 'C', '400', unit],
                    ['4000', 'C', '200', other],
                    ['4100', 'C', '300', unit],
                ]), 'an invoice line lost its record link');
                const before = await page(unit);
                strict_1.default.equal(before?.status, 'available');
                strict_1.default.deepEqual(before.totals, [
                    {
                        currency: 'CAD',
                        revenue: '7.00',
                        parts: '0.00',
                        otherCost: '0.00',
                        cost: '0.00',
                        margin: '7.00',
                    },
                ], 'the record does not count its invoice lines');
                strict_1.default.deepEqual(before.sources, ['document']);
                await ok(doc.void());
                const mirror = await journal(doc.recordId, 'openItem.void');
                strict_1.default.deepEqual(mirror.map((l) => l[3]).sort(), [null, null, other, unit, unit].sort(), "the void lost a line's record link");
                const after = await page(unit);
                strict_1.default.deepEqual(after?.status === 'available' ? after.totals : after, [
                    {
                        currency: 'CAD',
                        revenue: '0.00',
                        parts: '0.00',
                        otherCost: '0.00',
                        cost: '0.00',
                        margin: '0.00',
                    },
                ], 'the void did not net the record');
            });
            await t.test('a record on a balance-sheet counter is refused, not dropped', async () => {
                const doc = await draft([['5', role('deferred_revenue'), unit]]);
                await strict_1.default.rejects(doc.preview(), /openItemPost\.costObjectRole/u, 'a record on a balance-sheet counter was posted without it');
                const result = await doc
                    .issue('5')
                    .catch((error) => error);
                strict_1.default.match(JSON.stringify(result) + String(result), /costObjectRole/u);
                strict_1.default.deepEqual(await journal(doc.recordId, 'openItem.issue'), []);
            });
            await t.test('an archived record cannot be posted to', async () => {
                const doc = await draft([['5', role('revenue'), archived]]);
                const client = await pool.connect();
                let target;
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", scope);
                    target = (await client.query(`SELECT s->>'physicalTableName' AS tbl,s#>>'{archive,archivedAtColumn}' AS col FROM platform.active_release_pointers p,
                     jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
                       'northstar.compiler:projection-family.storage-target')->'entities') s
                    WHERE (p.tenant_id,p.environment_id)=($1,$2) AND s->>'entityId'=$3`, [...scope, ledger_cost_object_fixture_js_1.UNIT])).rows[0];
                }
                finally {
                    client.release();
                }
                await pool.query(`UPDATE north_star_module.${(0, pg_1.escapeIdentifier)(target.tbl)} SET ${(0, pg_1.escapeIdentifier)(target.col)}=now() WHERE record_id=$1`, [archived]);
                const result = await doc
                    .issue('5')
                    .catch((error) => error);
                strict_1.default.match(JSON.stringify(result) + String(result), /costObjectUnavailable/u, 'a line naming an archived record was posted');
                strict_1.default.deepEqual(await journal(doc.recordId, 'openItem.issue'), []);
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
