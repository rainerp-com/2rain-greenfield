"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-267 (estimate 93 s)
/**
 * SALES-TAX-T3A, from the join review of BATCH-269: an invoice over time WITH
 * sales tax, voided and credited at the same moment, in both orders. The void
 * and the credit note take the invoice's schedule rows first (0294), and each
 * its own tax evidence; none of the two may be ended by the database. Rates
 * are invented: tax A 10 %, tax B 4 %. 90.00 is 102.60 with tax, 30.00 is
 * 34.20.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const ledger_capability_executor_js_1 = require("../../packages/postgres-provider/src/ledger-capability-executor.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const NS = 'northstar.app:';
const INVOICE = 'custom_fee_note';
const CREDIT = 'custom_credit_note';
const role = (name) => `northstar.ledger:role.${name}`;
(0, node_test_1.default)('a taxed invoice over time is voided and credited at once: one waits for the other', { timeout: 600_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('sales-tax-races', async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const tenantSlug = 'sales-tax-races';
        const app = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
                ...ledger_capability_executor_js_1.LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({
                posting: true,
                tax: 'receivable',
                recognition: 'endDate',
            }),
            databaseUrl,
            tenantSlug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(app, String(c.database), databaseUrl, tenantSlug);
            const scope = await app.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve([
                view.tenantId,
                view.environmentId,
                agent_world_js_1.COMPANY,
            ]));
            await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", [...scope]);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [...scope]);
            for (const [code, kind] of [
                ['1100', 'receivable'],
                ['2200', 'deferred_revenue'],
                ['4000', 'revenue'],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, role(kind)]);
            await (0, sales_tax_world_js_1.taxCatalog)(pool, scope);
            const invoke = async (operation, input) => {
                const result = await world.invoke(operation, input);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            const party = (0, node_crypto_1.randomUUID)();
            await invoke('custom_account_create', {
                recordId: party,
                values: { [`${NS}field.custom_account_name`]: 'Customer' },
                relations: {},
            });
            /** One document with one taxed line, drafted; how it is issued. */
            const drafted = async (type, day, line, header = {}, relations = {}) => {
                const field = (name) => `${NS}field.${type}_${name}`;
                const values = (of) => Object.fromEntries(Object.entries(of).map(([name, value]) => [field(name), value]));
                const recordId = (0, node_crypto_1.randomUUID)();
                const lineId = (0, node_crypto_1.randomUUID)();
                await invoke(`${type}_create`, {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: values({
                        name: 'Taxed',
                        currency: 'CAD',
                        document_date: day,
                        ...header,
                    }),
                    relations: {
                        [`${NS}relation.${type}_account`]: party,
                        ...relations,
                    },
                });
                await invoke(`${type}_lines_create`, {
                    recordId: lineId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: values({
                        lines_line_number: '1',
                        lines_tax_code: 'BOTH',
                        ...line,
                    }),
                    relations: { [`${NS}relation.${type}_lines_parent`]: recordId },
                });
                const operation = `${type}_action_issue`;
                const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, operation, recordId);
                return {
                    recordId,
                    issue: (total) => invoke(operation, {
                        recordId,
                        expectedRevision: 1,
                        arguments: {
                            total,
                            postingDigest,
                            lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                                { recordId: lineId, revision: 1 },
                            ]),
                        },
                    }),
                    voided: () => invoke(`${type}_action_void`, {
                        recordId,
                        expectedRevision: 2,
                        arguments: {},
                    }),
                };
            };
            /** A credit note of 30.00 and its tax, drafted; how it is issued. */
            const against = async (invoiceId) => {
                const credit = await drafted(CREDIT, '2026-02-10', { lines_amount: '30', lines_item: 'Credit' }, { tax_point: '2026-01-15' }, { [`${NS}relation.${CREDIT}_credits_invoice`]: invoiceId });
                return () => credit.issue('34.20');
            };
            const pair = async () => {
                const invoice = await drafted(INVOICE, '2026-01-15', {
                    lines_amount: '90',
                    lines_item: role('revenue'),
                    lines_recognize_from: '2026-01-01',
                    lines_recognize_until: '2026-03-31',
                });
                await invoice.issue('102.60');
                const { recordId } = invoice;
                return { invoice, recordId, credit: await against(recordId) };
            };
            await t.test('the credit note first, then the void', async () => {
                const { invoice, credit } = await pair();
                const [issued, refused, deadlocks] = await (0, sales_tax_world_js_1.atOnce)(pool, scope, credit, invoice.voided);
                strict_1.default.equal(deadlocks, 0, 'ended in a deadlock (40P01)');
                strict_1.default.equal(issued, 'done');
                strict_1.default.match(refused, /recognition\.creditStands/u);
            });
            await t.test('the void first, then the credit note', async () => {
                const { invoice, credit } = await pair();
                const [voided, refused, deadlocks] = await (0, sales_tax_world_js_1.atOnce)(pool, scope, invoice.voided, credit);
                strict_1.default.equal(deadlocks, 0, 'ended in a deadlock (40P01)');
                strict_1.default.equal(voided, 'done');
                strict_1.default.notEqual(refused, 'done', 'a voided invoice was credited');
            });
            await t.test('two credit notes, either one first', async () => {
                const { recordId, credit } = await pair();
                const other = await against(recordId);
                for (const [first, second] of [
                    [credit, other],
                    [await against(recordId), await against(recordId)],
                ]) {
                    const [one, , deadlocks] = await (0, sales_tax_world_js_1.atOnce)(pool, scope, second, first);
                    strict_1.default.equal(deadlocks, 0, 'ended in a deadlock (40P01)');
                    strict_1.default.equal(one, 'done');
                }
            });
        }
        finally {
            await app.close();
        }
    });
});
