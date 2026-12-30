"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-335 (estimate 343 s)
/**
 * BILLING-RULES-REDO-1: pricing rules (no charge, percent off, amount off)
 * on owner-built documents with priced lines, one purchase (a payable bill)
 * and one sale (a receivable invoice), both made only of Customize changes
 * (test/helpers/line-pricing-fixture.ts). Installed as a test release with
 * explicit permissions; this exercises the operation gateway, the stored
 * line amounts the rules compute, the open-item issue and its journal.
 *
 * Claims (each with an expected-red control):
 * - the discounted amount is what posts (never the gross);
 * - rounding is once, half to even, at the currency's minor unit, and the
 *   stored lines, the document total and the journal agree to the cent;
 * - a rule never changes an issued document: its lines refuse edits, and a
 *   changed rule is refused while the line type holds records.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const derived_value_admission_js_1 = require("../../packages/postgres-provider/src/derived-value-admission.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customization_fixture_js_2 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_pricing_fixture_js_1 = require("../helpers/line-pricing-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const composition_root_js_2 = require("../../apps/api/src/composition-root.js");
const table = (type) => 'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', line_pricing_fixture_js_1.ns + 'entity.custom_' + type);
const column = (name) => (0, storage_js_1.physicalNameFor)('column', line_pricing_fixture_js_1.ns + 'field.custom_' + name);
const role = (name) => 'northstar.ledger:role.' + name;
const day = '2026-01-03';
/**
 * The lines every document carries, with the amount each must store. The
 * tie lines (5.125 and 0.125) round to the even cent; half up would give
 * 5.13 and 0.13.
 */
const LINES = [
    // 3 x 19.99 = 59.97, 12.5% off = 52.47375 -> 52.47
    {
        item: 'A',
        quantity: '3',
        unit_price: '19.99',
        percent_off: '12.5',
        amount: '52.47',
    },
    // 2 x 40.00 = 80.00, less 5.50 -> 74.50
    {
        item: 'B',
        quantity: '2',
        unit_price: '40',
        amount_off: '5.5',
        amount: '74.5',
    },
    // no charge: 0 whatever the price and discounts
    {
        item: 'C',
        quantity: '1',
        unit_price: '100',
        percent_off: '10',
        no_charge: true,
        amount: '0',
    },
    // 1 x 10.25, 50% off = 5.125 -> 5.12 (half to even)
    {
        item: 'D',
        quantity: '1',
        unit_price: '10.25',
        percent_off: '50',
        amount: '5.12',
    },
    // 4 x 2.50 = 10.00, 10% off = 9.00, less 0.25 -> 8.75
    {
        item: 'E',
        quantity: '4',
        unit_price: '2.5',
        percent_off: '10',
        amount_off: '0.25',
        amount: '8.75',
    },
    // 0.5 x 0.25 = 0.125, no discount -> 0.12 (rounded once, half to even)
    { item: 'F', quantity: '0.5', unit_price: '0.25', amount: '0.12' },
];
const TOTAL = '140.96';
const ALL = [...line_pricing_fixture_js_1.PRICED_KINDS, 'priced_order'];
const CENTS = '14096';
(0, node_test_1.default)('priced lines post their discounted, half-even amounts on a purchase and a sale, and an issued document never changes', { timeout: 900_000 }, async () => {
    const compiledApplication = (0, line_pricing_fixture_js_1.pricedApplication)(ALL);
    await (0, postgres_js_1.withEphemeralPostgres)('line-pricing-posting', async ({ pool, connection }) => {
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication,
            databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
            tenantSlug: 'line-pricing',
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
            const scope = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => [view.tenantId, view.environmentId, agent_world_js_1.COMPANY]);
            await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
            for (const [code, account] of [
                ['1200', role('receivable')],
                ['2000', role('payable')],
                ['4000', role('revenue')],
                ['5000', role('expense')],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, account]);
            const invoke = async (...args) => {
                const result = await world.invoke(...args);
                strict_1.default.equal(result.outcome, 'succeeded', args[0] + ' ' + JSON.stringify(result));
                return result;
            };
            const party = (0, node_crypto_1.randomUUID)();
            await invoke('party_create', {
                recordId: party,
                values: {
                    [line_pricing_fixture_js_1.ns + 'field.party_number']: 'P-1',
                    [line_pricing_fixture_js_1.ns + 'field.party_name']: 'Counterparty A',
                    [line_pricing_fixture_js_1.ns + 'field.party_contact_summary']: 'Agreed terms',
                },
            });
            const ledger = async () => (await pool.query(`SELECT x.record_id AS id,x.currency_code AS currency,
                        l.role_id AS role,l.side,l.amount::text AS cents
                   FROM platform.ledger_entries x
                   JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
                  ORDER BY x.entry_number,l.role_id`, scope)).rows;
            const storedLines = async (kind, parent) => (await pool.query(`SELECT ${column(kind + '_lines_item')} AS item,
                        trim_scale(${column(kind + '_lines_amount')})::text AS amount
                   FROM ${table(kind + '_lines')}
                  WHERE tenant_id=$1 AND environment_id=$2
                    AND ${(0, storage_js_1.physicalNameFor)('column', `${line_pricing_fixture_js_1.ns}relation.custom_${kind}_lines_parent/target-record-id`)}=$3
                    AND archived_at IS NULL
                  ORDER BY 1`, [scope[0], scope[1], parent])).rows;
            const header = async (kind, id) => (await pool.query(`SELECT trim_scale(${column(kind + '_total')})::text AS total,
                        trim_scale(${column(kind + '_balance')})::text AS balance
                   FROM ${table(kind)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [scope[0], scope[1], id])).rows[0];
            for (const kind of ['priced_bill', 'priced_invoice']) {
                const bill = kind === 'priced_bill';
                const document = await world.create('custom_' + kind, { name: kind + '-1', document_date: day, currency: 'CAD' }, { account: party });
                const lines = [];
                for (const [index, entry] of LINES.entries()) {
                    const values = Object.fromEntries(Object.entries(entry).filter(([name]) => name !== 'amount'));
                    lines.push(await world.create(`custom_${kind}_lines`, { line_number: String(index + 1), ...values }, { parent: document.recordId }));
                }
                // Every line stores its priced amount, computed on save.
                strict_1.default.deepEqual(await storedLines(kind, document.recordId), LINES.map(({ item, amount }) => ({ item, amount })), `${kind}: stored line amounts`);
                // Fix lane: a percent over 100 is refused when the line is saved,
                // with a plain reason (never stored blank, never clamped), and
                // nothing is stored or posted; a valid percent prices the line.
                const unposted = await ledger();
                const before9 = await storedLines(kind, document.recordId);
                await strict_1.default.rejects(() => world.invoke(`custom_${kind}_lines_create`, {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_pricing_fixture_js_1.field)(`${kind}_lines_line_number`)]: '9',
                        [(0, line_pricing_fixture_js_1.field)(`${kind}_lines_item`)]: 'G',
                        [(0, line_pricing_fixture_js_1.field)(`${kind}_lines_quantity`)]: '1',
                        [(0, line_pricing_fixture_js_1.field)(`${kind}_lines_unit_price`)]: '9.99',
                        [(0, line_pricing_fixture_js_1.field)(`${kind}_lines_percent_off`)]: '150',
                    },
                    relations: {
                        [`${line_pricing_fixture_js_1.ns}relation.custom_${kind}_lines_parent`]: document.recordId,
                    },
                }), /The line cannot be priced: Percent off is a number from 0 to 100\./u);
                strict_1.default.deepEqual(await storedLines(kind, document.recordId), before9);
                strict_1.default.deepEqual(await ledger(), unposted);
                const fixed = await world.create(`custom_${kind}_lines`, {
                    line_number: '9',
                    item: 'G',
                    quantity: '1',
                    unit_price: '9.99',
                    percent_off: '100',
                }, { parent: document.recordId });
                strict_1.default.deepEqual((await storedLines(kind, document.recordId)).at(-1), { item: 'G', amount: '0' });
                // An update to an invalid input is refused the same way.
                await strict_1.default.rejects(() => world.invoke(`custom_${kind}_lines_update`, {
                    recordId: fixed.recordId,
                    expectedRevision: fixed.revision,
                    patch: { [(0, line_pricing_fixture_js_1.field)(`${kind}_lines_amount_off`)]: '-1' },
                }), /The line cannot be priced: Amount off cannot be negative\./u);
                const op = `custom_${kind}_action_issue`;
                const all = [...lines, fixed];
                // The posting review shows the discounted total, not the gross.
                const preview = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, op, document.recordId);
                const before = await ledger();
                const key = { idempotencyKey: (0, node_crypto_1.randomUUID)() };
                const input = {
                    recordId: document.recordId,
                    expectedRevision: document.revision,
                    arguments: {
                        total: TOTAL,
                        postingDigest: preview.postingDigest,
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)(all.map((line) => ({
                            recordId: line.recordId,
                            revision: line.revision,
                        }))),
                    },
                };
                await invoke(op, input, key);
                const legs = (await ledger()).slice(before.length);
                strict_1.default.deepEqual(legs.map((r) => [r.id, r.role, r.side, r.cents, r.currency]), bill
                    ? [
                        [document.recordId, role('expense'), 'D', CENTS, 'CAD'],
                        [document.recordId, role('payable'), 'C', CENTS, 'CAD'],
                    ]
                    : [
                        [document.recordId, role('receivable'), 'D', CENTS, 'CAD'],
                        [document.recordId, role('revenue'), 'C', CENTS, 'CAD'],
                    ], `${kind}: the journal posts the priced total`);
                // Stored lines, the document total and the journal agree exactly.
                const stored = await storedLines(kind, document.recordId);
                const sumCents = stored.reduce((sum, { amount }) => sum + BigInt(Math.round(Number(amount) * 100)), 0n);
                strict_1.default.equal(String(sumCents), CENTS);
                strict_1.default.deepEqual(await header(kind, document.recordId), {
                    total: TOTAL,
                    balance: TOTAL,
                });
                // A retry posts nothing more.
                const posted = await ledger();
                await invoke(op, input, key);
                strict_1.default.deepEqual(await ledger(), posted, `${kind}: retry`);
                // An issued document's lines refuse every edit, so no rule
                // input (or rule) can re-price them. An edit that would change
                // an amount is refused first by the platform's posted rule, by
                // name (UNIVERSAL-CALCULATIONS-2 S4, CALCULATIONS-JOINT-1); one
                // that changes no amount is refused by the line's own guard.
                const editLine = (name, value) => world.invoke(`custom_${kind}_lines_update`, {
                    recordId: lines[0].recordId,
                    expectedRevision: lines[0].revision,
                    patch: { [(0, line_pricing_fixture_js_1.field)(`${kind}_lines_${name}`)]: value },
                });
                await strict_1.default.rejects(() => editLine('percent_off', '50'), {
                    code: 'MODULE_POSTED_AMOUNT_FROZEN',
                    subjectId: (0, line_pricing_fixture_js_1.field)(`${kind}_lines_amount`),
                });
                await strict_1.default.rejects(() => editLine('item', 'renamed'), /precondition does not hold on the parent image/u);
                strict_1.default.deepEqual(await storedLines(kind, document.recordId), stored);
                strict_1.default.deepEqual(await header(kind, document.recordId), {
                    total: TOTAL,
                    balance: TOTAL,
                });
                strict_1.default.deepEqual(await ledger(), posted);
            }
            // Fix lane: a document that is never issued or posted (an order)
            // prices the same way: credit lines keep their sign (rounded
            // symmetrically, half to even), and an invalid input is refused
            // by name when the line is saved, never stored blank.
            const order = await world.create('custom_priced_order', { name: 'order-1', currency: 'CAD' }, { account: party });
            const ORDER = [
                // -2 x 10.25 = -20.50, 50% off -> -10.25
                {
                    item: 'A',
                    quantity: '-2',
                    unit_price: '10.25',
                    percent_off: '50',
                    amount: '-10.25',
                },
                // -1 x 10.35, 50% off = -5.175 -> -5.18 (half to even)
                {
                    item: 'B',
                    quantity: '-1',
                    unit_price: '10.35',
                    percent_off: '50',
                    amount: '-5.18',
                },
                // -4 x 2.50 = -10.00, 10% off = -9.00, less 0.25 -> -8.75
                {
                    item: 'C',
                    quantity: '-4',
                    unit_price: '2.5',
                    percent_off: '10',
                    amount_off: '0.25',
                    amount: '-8.75',
                },
                // 0.5 x 10.25 = 5.125 -> 5.12
                { item: 'D', quantity: '0.5', unit_price: '10.25', amount: '5.12' },
            ];
            for (const [index, entry] of ORDER.entries())
                await world.create('custom_priced_order_lines', {
                    line_number: String(index + 1),
                    ...Object.fromEntries(Object.entries(entry).filter(([name]) => name !== 'amount')),
                }, { parent: order.recordId });
            const orderLines = () => storedLines('priced_order', order.recordId);
            strict_1.default.deepEqual(await orderLines(), ORDER.map(({ item, amount }) => ({ item, amount })), 'priced_order: stored line amounts');
            for (const [values, reason] of [
                [
                    { quantity: '1', unit_price: '5', percent_off: '150' },
                    /The line cannot be priced: Percent off is a number from 0 to 100\./u,
                ],
                [
                    { quantity: '-1', unit_price: '5', amount_off: '6' },
                    /The line cannot be priced: The discount is larger than the line amount\./u,
                ],
            ])
                await strict_1.default.rejects(() => world.invoke('custom_priced_order_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_pricing_fixture_js_1.field)('priced_order_lines_line_number')]: '9',
                        [(0, line_pricing_fixture_js_1.field)('priced_order_lines_item')]: 'G',
                        ...Object.fromEntries(Object.entries(values).map(([name, value]) => [
                            (0, line_pricing_fixture_js_1.field)(`priced_order_lines_${name}`),
                            value,
                        ])),
                    },
                    relations: {
                        [`${line_pricing_fixture_js_1.ns}relation.custom_priced_order_lines_parent`]: order.recordId,
                    },
                }), reason);
            strict_1.default.deepEqual(await orderLines(), ORDER.map(({ item, amount }) => ({ item, amount })), 'priced_order: a refused line stores nothing');
            // A changed rule (percent off no longer applies) is refused while
            // the line types hold records, so it can never re-price an issued
            // document; the unchanged release is not refused.
            const live = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application;
            const changedRule = (() => {
                const result = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_2.firstPartyAuthored, [
                    ...(0, line_pricing_fixture_js_1.pricedChanges)(['priced_bill']),
                    ...(0, line_pricing_fixture_js_1.pricedChanges)(['priced_invoice']).slice(0, 1),
                    (0, line_pricing_fixture_js_1.change)((0, line_pricing_fixture_js_1.pricingChange)('priced_invoice', {
                        noChargeFieldId: (0, line_pricing_fixture_js_1.field)('priced_invoice_lines_no_charge'),
                        amountOffFieldId: (0, line_pricing_fixture_js_1.field)('priced_invoice_lines_amount_off'),
                    })),
                    ...(0, line_pricing_fixture_js_1.pricedChanges)(['priced_order']),
                ], undefined, true);
                strict_1.default.ok(result.status === 'applied');
                return (0, composed_application_runtime_js_1.parseCompiledApplication)((0, line_totals_fixture_js_1.rentalApplication)(result.authored, (0, index_js_2.customPermissionBindings)(result.authored))).application;
            })();
            const same = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, line_pricing_fixture_js_1.pricedApplication)(ALL)).application;
            strict_1.default.deepEqual((0, derived_value_admission_js_1.storedComputationTables)(live, same), []);
            const governed = (0, derived_value_admission_js_1.storedComputationTables)(live, changedRule);
            strict_1.default.deepEqual([...new Set(governed.map(({ entityId }) => entityId))], [line_pricing_fixture_js_1.ns + 'entity.custom_priced_invoice_lines'], 'a changed pricing rule is a changed stored computation');
            await strict_1.default.rejects(() => (0, derived_value_admission_js_1.assertNoLiveRows)(pool, { tenantId: scope[0], environmentId: scope[1] }, governed), (error) => error instanceof derived_value_admission_js_1.StoredComputationOnRowsRefusal &&
                error.entityId === line_pricing_fixture_js_1.ns + 'entity.custom_priced_invoice_lines');
        }
        finally {
            await runtime.close();
        }
    });
});
(0, node_test_1.default)('an owner prices both documents through the Customize service: the preview names the rules, the change is approved and activated, and new lines are priced; a rule refused at activation once lines are saved', { timeout: 900_000 }, async () => {
    const compiledApplication = (0, line_pricing_fixture_js_1.unpricedApplication)(ALL);
    await (0, postgres_js_1.withEphemeralPostgres)('line-pricing-customize', async ({ pool, connection }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication,
            databaseUrl,
            tenantSlug: 'line-pricing-customize',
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
            const party = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('party_create', {
                recordId: party,
                values: {
                    [line_pricing_fixture_js_1.ns + 'field.party_number']: 'P-2',
                    [line_pricing_fixture_js_1.ns + 'field.party_name']: 'Counterparty B',
                    [line_pricing_fixture_js_1.ns + 'field.party_contact_summary']: 'Agreed terms',
                },
            });
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            let order;
            const orderAmounts = async () => (await pool.query(`SELECT trim_scale(${column('priced_order_lines_amount')})::text AS amount
                   FROM ${table('priced_order_lines')}
                  WHERE ${(0, storage_js_1.physicalNameFor)('column', `${line_pricing_fixture_js_1.ns}relation.custom_priced_order_lines_parent/target-record-id`)}=$1
                  ORDER BY 1`, [order.recordId])).rows.map((row) => row.amount);
            const opened = await (0, composition_root_js_2.openCustomizeService)({
                databaseUrl,
                tenantSlug: 'line-pricing-customize',
                compiledApplication: compiledApplication,
            });
            try {
                const service = opened.service;
                const drafted = await service.draft({
                    kind: 'changeSet',
                    patches: [
                        (0, line_pricing_fixture_js_1.pricingChange)('priced_bill'),
                        (0, line_pricing_fixture_js_1.pricingChange)('priced_invoice'),
                    ],
                }, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                for (const phrase of [
                    'Prices “Amount”',
                    '0 when “No charge” is ticked',
                    'less the percent in “Percent off” (0 to 100)',
                    'less the amount in “Amount off”',
                    'rounded once half to even',
                ])
                    strict_1.default.ok(drafted.renderedDiff.includes(phrase), `the preview does not say ${phrase}: ${drafted.renderedDiff}`);
                await service.approve(drafted.patchId);
                await service.activate(drafted.patchId);
                // Fix lane: a rule that would reach saved lines is refused at
                // activation. Pricing on the order is drafted and approved while
                // it has no lines; lines are then saved (typed amounts); the
                // activation refuses it by name and every stored amount stays.
                const late = await service.draft((0, line_pricing_fixture_js_1.pricingChange)('priced_order'), 'visualBuilder');
                strict_1.default.ok(late.status === 'drafted', JSON.stringify(late));
                await service.approve(late.patchId);
                order = await world.create('custom_priced_order', { name: 'order-2', currency: 'CAD' }, { account: party });
                await world.create('custom_priced_order_lines', {
                    line_number: '1',
                    item: 'A',
                    quantity: '1',
                    unit_price: '10.25',
                    percent_off: '50',
                    amount: '10.25',
                }, { parent: order.recordId });
                const saved = await orderAmounts();
                strict_1.default.deepEqual(saved, ['10.25']);
                await strict_1.default.rejects(() => service.activate(late.patchId), (error) => error.code ===
                    'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS', 'pricing reached saved lines through activation');
                strict_1.default.deepEqual(await orderAmounts(), saved);
            }
            finally {
                await opened.close();
            }
            for (const kind of ['priced_bill', 'priced_invoice']) {
                const document = await world.create('custom_' + kind, { name: kind + '-2', document_date: day, currency: 'CAD' }, { account: party });
                const line = await world.create(`custom_${kind}_lines`, {
                    line_number: '1',
                    item: 'D',
                    quantity: '1',
                    unit_price: '10.25',
                    percent_off: '50',
                }, { parent: document.recordId });
                const read = await world.read(`custom_${kind}_lines`, line.recordId);
                strict_1.default.equal(Number(read.values[(0, line_pricing_fixture_js_1.field)(`${kind}_lines_amount`)]), 5.12, `${kind}: the activated rule prices a new line`);
            }
        }
        finally {
            await runtime.close();
        }
    }, 
    // Installs the base release, then activates a customized successor and
    // retries a refused one: past the default 256 MB data volume on CI
    // (run 50326323898, "could not write init file"; local peak 341 MB).
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
