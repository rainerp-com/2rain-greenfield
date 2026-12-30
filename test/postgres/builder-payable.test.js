"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-277 (estimate 103 s)
/**
 * Feasibility probe for the AP half of Builder billing. X5 v1 rejects the
 * incoming-request mapping. The bill is entered separately, through the
 * operation gateway, to isolate the capability of the payable engine.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const builder_payable_js_1 = require("../helpers/builder-payable.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const table = (type) => 'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', ns + 'entity.custom_' + type);
const column = (name) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.custom_' + name);
const link = (name) => (0, storage_js_1.physicalNameFor)('column', ns + 'relation.custom_' + name + '/target-record-id');
const role = (name) => 'northstar.ledger:role.' + name;
const cash = role('cash');
const expense = role('expense');
const payable = role('payable');
const total = '32.47';
const day = '2026-01-03';
(0, node_test_1.default)('a separately entered supplier bill and payment use the payable ledger and settle once', { timeout: 900_000 }, async () => {
    const compiledApplication = (0, builder_payable_js_1.payableApplication)();
    await (0, postgres_js_1.withEphemeralPostgres)('builder-payable', async ({ pool, connection }) => {
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication,
            databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
            tenantSlug: 'builder-payable',
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            queryPolicyNarrowing: 'none',
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const scope = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const operations = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload);
                for (const [name, side] of [
                    ['bill', 'debit'],
                    ['payment', 'credit'],
                ]) {
                    const operation = operations.find((op) => op.operationId ===
                        ns + 'operation.custom_supplier_' + name + '_action_issue');
                    strict_1.default.ok(operation && 'openItem' in operation && operation.openItem);
                    const binding = operation.openItem;
                    strict_1.default.equal(binding.bindingVersion, 'openItem.issue/v2');
                    strict_1.default.equal(binding.item.direction, 'payable');
                    strict_1.default.equal(binding.item.side, side);
                }
                return [view.tenantId, view.environmentId, agent_world_js_1.COMPANY];
            });
            await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
            for (const [code, account] of [
                ['1000', cash],
                ['2000', payable],
                ['5000', expense],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, account]);
            const invoke = async (...args) => {
                const result = await world.invoke(...args);
                strict_1.default.equal(result.outcome, 'succeeded', args[0] + ' ' + JSON.stringify(result));
            };
            const supplier = (0, node_crypto_1.randomUUID)();
            await invoke('party_create', {
                recordId: supplier,
                values: {
                    [ns + 'field.party_number']: 'S-1',
                    [ns + 'field.party_name']: 'Supplier A',
                    [ns + 'field.party_contact_summary']: 'Agreed terms',
                },
            });
            const bill = await world.create('custom_supplier_bill', { name: 'SB-1', document_date: day, currency: 'CAD' }, { account: supplier });
            const line = await world.create('custom_supplier_bill_lines', { line_number: '1', item: 'Inspection', amount: total }, { parent: bill.recordId });
            const payment = await world.create('custom_supplier_payment', {
                name: 'SP-1',
                document_date: day,
                currency: 'CAD',
                amount: total,
            }, { account: supplier });
            const ledger = async () => (await pool.query(`SELECT x.entry_id AS entry, x.record_id AS id,x.currency_code AS currency,
           l.account_id AS account,l.role_id AS role,l.side,l.amount::text AS cents
           FROM platform.ledger_entries x LEFT JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
           WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
           ORDER BY x.entry_number,l.role_id`, scope)).rows;
            const checkItem = async (kind, id, settled) => {
                const { rows } = await pool.query(`SELECT record_id AS id, ${link(kind + '_account')} AS supplier, ${column(kind + '_currency')} AS currency,
           trim_scale(${column(kind + '_total')})::text AS total, trim_scale(${column(kind + '_applied')})::text AS applied,
           trim_scale(${column(kind + '_balance')})::text AS balance
           FROM ${table(kind)} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL`, scope);
                strict_1.default.deepEqual(rows, [
                    {
                        id,
                        supplier,
                        currency: 'CAD',
                        total,
                        applied: settled ? total : '0',
                        balance: settled ? '0' : total,
                    },
                ]);
            };
            strict_1.default.deepEqual(await ledger(), [], 'drafts wrote journal entries');
            for (const [kind, draft] of [
                ['supplier_bill', bill],
                ['supplier_payment', payment],
            ]) {
                const op = 'custom_' + kind + '_action_issue';
                const preview = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, op, draft.recordId);
                const input = {
                    recordId: draft.recordId,
                    expectedRevision: draft.revision,
                    arguments: {
                        total,
                        postingDigest: preview.postingDigest,
                        ...(draft === bill && {
                            lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                                { recordId: line.recordId, revision: line.revision },
                            ]),
                        }),
                    },
                };
                const key = { idempotencyKey: (0, node_crypto_1.randomUUID)() };
                await invoke(op, input, key);
                const posted = await ledger();
                const legs = posted.filter((r) => r.id === draft.recordId);
                strict_1.default.equal(new Set(legs.map((r) => r.entry)).size, 1);
                strict_1.default.deepEqual(legs.map((r) => [r.role, r.side, r.cents, r.currency]), draft === bill
                    ? [
                        [expense, 'D', '3247', 'CAD'],
                        [payable, 'C', '3247', 'CAD'],
                    ]
                    : [
                        [cash, 'C', '3247', 'CAD'],
                        [payable, 'D', '3247', 'CAD'],
                    ]);
                await checkItem(kind, draft.recordId, false);
                await invoke(op, input, key);
                await checkItem(kind, draft.recordId, false);
                strict_1.default.deepEqual(await ledger(), posted, 'retry changed ledger');
            }
            const posted = await ledger();
            strict_1.default.equal(posted.length, 4);
            strict_1.default.equal(posted[1].account, posted[3].account, 'the control accounts differ');
            const allocation = (0, node_crypto_1.randomUUID)();
            const apply = 'custom_supplier_allocation_create';
            const input = (amount) => ({
                recordId: payment.recordId,
                expectedRevision: 2,
                arguments: {
                    lines: [
                        { applicationId: allocation, target: bill.recordId, amount },
                    ],
                },
            });
            const applications = async () => (await pool.query(`SELECT record_id AS id,${link('supplier_allocation_payment')} AS payment,
           ${link('supplier_allocation_bill')} AS bill,trim_scale(${column('supplier_allocation_amount')})::text AS amount
           FROM ${table('supplier_allocation')} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL`, scope)).rows;
            await strict_1.default.rejects(() => invoke(apply, input('32.48')), /openItem\.exceedsBalance/u);
            strict_1.default.deepEqual(await applications(), []);
            await checkItem('supplier_bill', bill.recordId, false);
            await checkItem('supplier_payment', payment.recordId, false);
            strict_1.default.deepEqual(await ledger(), posted);
            const key = { idempotencyKey: (0, node_crypto_1.randomUUID)() };
            for (const attempt of ['initial application', 'same-key replay']) {
                await invoke(apply, input(total), key);
                strict_1.default.deepEqual(await applications(), [
                    {
                        id: allocation,
                        payment: payment.recordId,
                        bill: bill.recordId,
                        amount: total,
                    },
                ], attempt);
                await checkItem('supplier_bill', bill.recordId, true);
                await checkItem('supplier_payment', payment.recordId, true);
                strict_1.default.deepEqual(await ledger(), posted, attempt);
            }
            const revision = async (kind, id) => (await world.read('custom_' + kind, id)).revision;
            const figures = async (kind) => (await pool.query(`SELECT trim_scale(${column(kind + '_total')})::text AS total,
           trim_scale(${column(kind + '_applied')})::text AS applied,
           trim_scale(${column(kind + '_balance')})::text AS balance
           FROM ${table(kind)} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL`, scope)).rows;
            const legs = async (id, reason) => (await pool.query(`SELECT x.entry_id AS entry,l.account_id AS account,l.role_id AS role,l.side,
           l.amount::text AS cents,x.currency_code AS currency
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
           WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3 AND x.record_id=$4
             AND x.reason_code=$5 ORDER BY l.role_id`, [...scope, id, reason])).rows;
            const net = async () => (await pool.query(`SELECT l.role_id AS role,
           sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS cents
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
           WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
           GROUP BY l.role_id ORDER BY l.role_id`, scope)).rows;
            const leg = (row) => Object.fromEntries(Object.entries(row).filter(([name]) => name !== 'entry'));
            const mirror = (rows) => rows
                .map(leg)
                .map((row) => ({ ...row, side: row.side === 'D' ? 'C' : 'D' }));
            const voidInput = async (kind, id) => ({
                recordId: id,
                expectedRevision: await revision(kind, id),
                arguments: {},
            });
            // A refused void may be returned or thrown; either way its reason
            // is read, and only a succeeded result reads as 'succeeded'.
            const voidOf = async (kind, id) => world
                .invoke('custom_' + kind + '_action_void', await voidInput(kind, id), { idempotencyKey: (0, node_crypto_1.randomUUID)() })
                .then((result) => result.outcome === 'succeeded'
                ? 'succeeded'
                : JSON.stringify(result), (error) => `${String(error.code)} ${error.message} ${error.sentence ?? ''}`);
            // While the payment is applied, neither item can be voided and
            // nothing moves: the settlement must be undone first.
            const settled = await ledger();
            for (const [kind, id] of [
                ['supplier_payment', payment.recordId],
                ['supplier_bill', bill.recordId],
            ]) {
                const early = await voidOf(kind, id);
                strict_1.default.match(early, /openItem\.notOpen/u, 'an applied ' +
                    kind +
                    ' was voided before its settlement was undone');
                // HIRE-RIGHT-1: with what is applied, and what to do first.
                strict_1.default.match(early, kind === 'supplier_payment'
                    ? / of it is applied to other records, so it cannot be voided\. Release that first/u
                    : /A payment or credit of [A-Z]{3} \d+\.\d\d is applied to it, so it cannot be voided\. Release that first/u, 'the refused void did not say what is applied');
            }
            strict_1.default.deepEqual(await ledger(), settled, 'a refused void changed the books');
            await checkItem('supplier_bill', bill.recordId, true);
            await checkItem('supplier_payment', payment.recordId, true);
            // Unapply: the allocation is retired, both balances are restored
            // and no money moves. A same-key retry repeats nothing.
            const unapplyKey = { idempotencyKey: (0, node_crypto_1.randomUUID)() };
            const unapplyInput = {
                recordId: payment.recordId,
                expectedRevision: await revision('supplier_payment', payment.recordId),
                arguments: { applicationIds: [allocation] },
            };
            for (const attempt of ['unapply', 'same-key unapply replay']) {
                await invoke('custom_supplier_allocation_archive', unapplyInput, unapplyKey);
                strict_1.default.deepEqual(await applications(), [], attempt + ' left the allocation applied');
                for (const kind of ['supplier_bill', 'supplier_payment'])
                    strict_1.default.deepEqual(await figures(kind), [{ total, applied: '0', balance: total }], attempt + ' did not restore the open ' + kind + ' balance');
                await checkItem('supplier_bill', bill.recordId, false);
                await checkItem('supplier_payment', payment.recordId, false);
                strict_1.default.deepEqual(await ledger(), settled, attempt + ' posted to the books');
            }
            // Void the payment: one entry mirrors its cash and payable issue
            // legs exactly; a same-key retry and a fresh void post nothing.
            const paymentIssue = await legs(payment.recordId, 'openItem.issue');
            strict_1.default.deepEqual(paymentIssue.map((r) => [r.role, r.side, r.cents, r.currency]), [
                [cash, 'C', '3247', 'CAD'],
                [payable, 'D', '3247', 'CAD'],
            ]);
            const paymentVoidInput = await voidInput('supplier_payment', payment.recordId);
            const paymentVoidKey = { idempotencyKey: (0, node_crypto_1.randomUUID)() };
            await invoke('custom_supplier_payment_action_void', paymentVoidInput, paymentVoidKey);
            const paymentVoid = await legs(payment.recordId, 'openItem.void');
            strict_1.default.equal(new Set(paymentVoid.map((r) => r.entry)).size, 1);
            strict_1.default.deepEqual(paymentVoid.map(leg), mirror(paymentIssue), 'the payment void did not mirror its cash and payable legs');
            const afterVoid = await ledger();
            await invoke('custom_supplier_payment_action_void', paymentVoidInput, paymentVoidKey);
            const again = await voidOf('supplier_payment', payment.recordId);
            strict_1.default.match(again, /openItem\.notOpen/u, 'a voided payment was voided again');
            strict_1.default.deepEqual(await ledger(), afterVoid, 'a void retry posted a second reversal');
            strict_1.default.deepEqual(await figures('supplier_payment'), [{ total, applied: '0', balance: '0' }], 'the voided payment still has a balance');
            // The payable is restored to exactly the open bill balance.
            await checkItem('supplier_bill', bill.recordId, false);
            strict_1.default.deepEqual(await net(), [
                { role: cash, cents: '0' },
                { role: expense, cents: '3247' },
                { role: payable, cents: '-3247' },
            ], 'the payable did not return to the open bill balance');
            // With the settlement undone the bill can be reversed too: its
            // expense and payable legs mirror the issue and every role nets
            // to zero.
            const billIssue = await legs(bill.recordId, 'openItem.issue');
            await invoke('custom_supplier_bill_action_void', await voidInput('supplier_bill', bill.recordId), { idempotencyKey: (0, node_crypto_1.randomUUID)() });
            strict_1.default.deepEqual((await legs(bill.recordId, 'openItem.void')).map(leg), mirror(billIssue), 'the bill void did not mirror its expense and payable legs');
            strict_1.default.deepEqual(await figures('supplier_bill'), [
                { total, applied: '0', balance: '0' },
            ]);
            strict_1.default.deepEqual(await net(), [
                { role: cash, cents: '0' },
                { role: expense, cents: '0' },
                { role: payable, cents: '0' },
            ], 'the reversed bill and payment left a balance');
            strict_1.default.equal((await ledger()).length, 8, 'expected two issues and two voids of two legs each');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
