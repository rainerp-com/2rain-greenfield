"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-591 (estimate 90 s)
/**
 * SALES-TAX-T7A on PostgreSQL: a supplier's cost bill with tax, ours and as the
 * supplier printed it. Every rate is invented (helpers/supplier-tax-world).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const document_tax_refusals_js_1 = require("../../apps/web/src/document-tax-refusals.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const NS = 'northstar.app:';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NOTE = 'custom_fee_note';
const CREDIT = 'custom_credit_note';
const role = (name) => 'northstar.ledger:role.' + name;
(0, node_test_1.default)('SALES-TAX-T7A: a cost bill with tax, as reckoned and as printed', { timeout: 900_000 }, async (t) => {
    const slug = 'supplier-tax-cost';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({
                tax: 'payable',
                posting: true,
                printedTax: 2,
            }),
            databaseUrl,
            tenantSlug: slug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, slug);
            const at = await runtime.entry.run(manager, (view) => Promise.resolve([view.tenantId, view.environmentId, agent_world_js_1.COMPANY]));
            const scope = at;
            await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
            for (const [code, kind] of [
                ['2000', 'payable'],
                ['6000', 'expense'],
                ['6900', 'other_expense'],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,$4)', [...scope, code, role(kind)]);
            const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(pool, scope);
            const supplier = (0, node_crypto_1.randomUUID)();
            const made = async (work) => strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(work), 'succeeded');
            await made(world.invoke('custom_account_create', {
                recordId: supplier,
                relations: {},
                values: { [`${NS}field.custom_account_name`]: 'Supplier' },
            }));
            const bill = async (lines, printed, type = NOTE) => {
                const field = (suffix) => `${NS}field.${type}_${suffix}`;
                const id = (0, node_crypto_1.randomUUID)();
                await made(world.invoke(`${type}_create`, {
                    recordId: id,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [field('name')]: 'Bill',
                        [field('currency')]: 'CAD',
                        [field('document_date')]: '2026-03-15',
                        ...(type === CREDIT && {
                            [field('tax_point')]: '2026-03-15',
                        }),
                        ...(printed !== undefined && {
                            [field('tax_as_printed')]: printed,
                        }),
                    },
                    relations: { [`${NS}relation.${type}_account`]: supplier },
                }));
                const ids = [];
                for (const line of lines) {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    await made(world.invoke(`${type}_lines_create`, {
                        recordId,
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [field('lines_line_number')]: String(ids.length + 1),
                            [field('lines_item')]: role(line.cost ?? 'expense'),
                            [field('lines_amount')]: line.amount,
                            [field('lines_tax_code')]: line.code ?? 'BOTH',
                        },
                        relations: { [`${NS}relation.${type}_lines_parent`]: id },
                    }));
                    ids.push({ recordId, revision: 1 });
                }
                const preview = () => (0, billing_drafts_world_js_1.previewPosting)(pool, world, `${type}_action_issue`, id, agent_world_js_1.COMPANY);
                return {
                    id,
                    preview,
                    review: async () => (await runtime.entry.run(manager, (view) => runtime.operationGateway.prepareIssueConfirmation(view, `${NS}operation.${type}_action_issue`, id, agent_world_js_1.COMPANY))).review,
                    issue: async (total, digest) => (0, billing_drafts_world_js_1.outcome)(world.invoke(`${type}_action_issue`, {
                        recordId: id,
                        expectedRevision: 1,
                        arguments: {
                            total,
                            postingDigest: digest ?? (await preview()).postingDigest,
                            lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(ids),
                        },
                    })),
                    void: () => (0, billing_drafts_world_js_1.outcome)(world.invoke(`${type}_action_void`, {
                        recordId: id,
                        expectedRevision: 2,
                        arguments: {},
                    })),
                };
            };
            const said = async (lines, printed) => {
                const { review, id } = await bill(lines, printed);
                const words = await review().then(() => strict_1.default.fail(`“${printed}” was accepted`), document_tax_refusals_js_1.documentTaxRefusal);
                strict_1.default.deepEqual(await taxes.entries(id), []);
                return words;
            };
            const fifty = [{ amount: '50' }];
            await t.test('no account for the tax: told in words', async () => {
                const { review } = await bill(fifty);
                await strict_1.default.rejects(review(), (error) => {
                    strict_1.default.match(String((0, document_tax_refusals_js_1.documentTaxRefusal)(error)), /No account is set up for a tax on this document/u);
                    return true;
                });
                await taxes.account('1300', [supplier_tax_world_js_1.TAX_A, 'tax-h', 'tax-n', 'tax-c']);
            });
            await t.test('50.00 with A claimed and B not: owed 57.00, cost 52.00, A paid 5.00; void takes all back', async () => {
                const one = await bill(fifty);
                strict_1.default.equal(await one.issue('57.00'), 'succeeded');
                const issued = ['1300 tax-a D 500', '2000 C 5700', '6000 D 5200'];
                strict_1.default.deepEqual(await taxes.entries(one.id), [
                    ['issue', ...issued],
                ]);
                strict_1.default.deepEqual(await taxes.evidence(one.id), [
                    'tax-a 5.00 5.00',
                    'tax-b 2.00 0.00',
                ]);
                strict_1.default.equal(await one.void(), 'succeeded');
                strict_1.default.deepEqual(await taxes.entries(one.id), [
                    ['issue', ...issued],
                    ['void', '1300 tax-a C 500', '2000 D 5700', '6000 C 5200'],
                ]);
            });
            await t.test('the supplier prints 5.01: owed 57.01, cost 52.00, A paid 5.01', async () => {
                const one = await bill(fifty, 'Tax A 5.01');
                const review = await one.review();
                strict_1.default.match(review.summary, /Tax A is CAD 5\.01 as printed; our own figure is 5\.00\./u);
                strict_1.default.equal(await one.issue('57.01'), 'succeeded');
                strict_1.default.deepEqual(await taxes.entries(one.id), [['issue', '1300 tax-a D 501', '2000 C 5701', '6000 D 5200']], 'the printed tax is not what is owed and claimed');
                strict_1.default.deepEqual(await taxes.evidence(one.id), [
                    'tax-a 5.01 5.01 5.00',
                    'tax-b 2.00 0.00',
                ]);
                strict_1.default.equal(await one.void(), 'succeeded');
                strict_1.default.deepEqual((await taxes.entries(one.id))[1], [
                    'void',
                    '1300 tax-a C 501',
                    '2000 D 5701',
                    '6000 C 5200',
                ]);
            });
            await t.test('a printed tax that is not claimed is cost to the cent, over many lines too', async () => {
                const one = await bill([
                    { amount: '16.67' },
                    { amount: '16.67', cost: 'other_expense' },
                    { amount: '16.66' },
                ], 'tax b: 2.02, Tax A 4.99');
                strict_1.default.equal(await one.issue('57.01'), 'succeeded');
                const [[, tax, owed, cost, other]] = (await taxes.entries(one.id));
                strict_1.default.deepEqual([tax, owed], ['1300 tax-a D 499', '2000 C 5701']);
                const cents = (leg) => Number(leg.split(' ').at(-1));
                strict_1.default.equal(cents(cost) + cents(other), 5202);
                strict_1.default.ok(cents(other) === 1734 || cents(other) === 1735);
            });
            await t.test('a tax claimed by half keeps its share of the printed figure', async () => {
                const one = await bill([{ amount: '50', code: 'ONLY-H' }], 'Tax H 5.02');
                strict_1.default.equal(await one.issue('55.02'), 'succeeded');
                strict_1.default.deepEqual(await taxes.entries(one.id), [
                    ['issue', '1300 tax-h D 251', '2000 C 5502', '6000 D 5251'],
                ]);
            });
            await t.test('our own figure typed again moves no cent', async () => {
                for (const printed of [undefined, 'Tax H 5.01']) {
                    const one = await bill([{ amount: '50.05', code: 'ONLY-H' }], printed);
                    strict_1.default.equal(await one.issue('55.06'), 'succeeded');
                    strict_1.default.deepEqual(await taxes.entries(one.id), [['issue', '1300 tax-h D 250', '2000 C 5506', '6000 D 5256']], 'typing our own figure changed what is claimed');
                }
            });
            await t.test('a tax whose name holds a comma and a semicolon can be typed too', async () => {
                const one = await bill([{ amount: '50', code: 'ONLY-C' }, { amount: '50' }], 'tax c, special; part 2 5.01, Tax A 5.02; Tax B 2.00');
                strict_1.default.equal(await one.issue('112.03'), 'succeeded');
                strict_1.default.deepEqual(await taxes.evidence(one.id), [
                    'tax-a 5.02 5.02 5.00',
                    'tax-b 2.00 0.00 2.00',
                    'tax-c 5.01 5.01 5.00',
                ]);
            });
            await t.test('a typed credit takes the printed cent back', async () => {
                const one = await bill(fifty, 'Tax A 5.01', CREDIT);
                strict_1.default.equal(await one.issue('57.01'), 'succeeded');
                strict_1.default.deepEqual(await taxes.entries(one.id), [
                    ['issue', '1300 tax-a C 501', '2000 D 5701', '6000 C 5200'],
                ]);
            });
            await t.test('no tax number for the place: nothing claimed, all of it cost', async () => {
                for (const [printed, cents] of [
                    [undefined, 5500],
                    ['Tax N 5.01', 5501],
                ]) {
                    const one = await bill([{ amount: '50', code: 'ONLY-N' }], printed);
                    strict_1.default.equal(await one.issue((cents / 100).toFixed(2)), 'succeeded');
                    strict_1.default.deepEqual(await taxes.entries(one.id), [
                        [
                            'issue',
                            `2000 C ${String(cents)}`,
                            `6000 D ${String(cents)}`,
                        ],
                    ], 'tax was claimed without a tax number');
                }
            });
            await t.test('above the limit, or not to be read: refused in words', async () => {
                strict_1.default.equal(await said(fifty, 'Tax A 5.03'), '“Tax A”: 5.03 is typed as printed and our own figure is 5.00. They may differ by at most 0.02. Check the figure, the amounts and the tax codes of the lines. Nothing was issued.');
                strict_1.default.match(String(await said(fifty, 'Tax A 4.97')), /4\.97 is typed/u);
                for (const text of ['5.01', 'Tax A 5,01', 'Tax A 5.011', 'none'])
                    strict_1.default.match(String(await said(fifty, text)), /cannot be read|is no tax on this document/u, text);
                strict_1.default.match(String(await said(fifty, 'Tax H 5.00')), /“Tax H” .* is no tax on this document/u);
                strict_1.default.match(String(await said(fifty, 'Tax A 5.00; tax  a 5.01')), /twice/u);
            });
            await t.test('a printed tax typed after the review is not what was confirmed', async () => {
                const one = await bill(fifty);
                const { postingDigest } = await one.preview();
                await made(world.invoke(`${NOTE}_update`, {
                    recordId: one.id,
                    expectedRevision: 1,
                    patch: {
                        [`${NS}field.${NOTE}_tax_as_printed`]: 'Tax A 5.02',
                    },
                }));
                strict_1.default.notEqual(await one.issue('57.00', postingDigest), 'succeeded');
                strict_1.default.deepEqual(await taxes.entries(one.id), []);
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
