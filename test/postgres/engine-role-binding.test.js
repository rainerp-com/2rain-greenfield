"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-commercial-2
/**
 * G1-ENGINE-ROLE-BINDING on PostgreSQL: a tenant-built agreement, billed on
 * its customer LINK and its Customize logical date-times, quotes through the
 * installed Semantic gateways on two companies of one tenant; each of its
 * lines quotes with every role read from the agreement through the parent
 * relation. Each assertion message names the silent harm its removal would let
 * through (rule 8; test/evidence/G1-ENGINE-ROLE-BINDING.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const NS = 'northstar.app:';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const when = (civil, zone = role_binding_fixture_js_1.ZONE) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    civil,
    zone,
});
const planOf = (id) => billing_js_1.BillingPlanSchema.parse((0, role_binding_fixture_js_1.roleBindingAuthored)().authored.billingPlans.find((p) => p.id === id));
const table = (planId, version, values, selector = { kind: 'base' }) => ({
    schemaVersion: 'northstar.billing-rate-table/v1',
    version,
    currency: 'CAD',
    selector,
    planDigest: (0, terms_js_1.compileRatePlan)(planOf(planId)).digest,
    effectiveFrom: '2025-01-01T00:00:00.000Z',
    values,
});
(0, node_test_1.default)('G1: a tenant-built agreement bills on its customer link and logical date-times, and its lines read them from the header, on two companies', { timeout: 1_800_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('engine-role-binding', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'engine-role-binding';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            compiledApplication: (0, role_binding_fixture_js_1.roleBindingApplication)(),
            databaseUrl,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            tenantSlug,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, tenantSlug);
            const succeeded = (result) => {
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            // A second company of the same tenant and environment.
            const companyB = (0, node_crypto_1.randomUUID)();
            succeeded(await world.invoke('legal_entity_create', {
                recordId: companyB,
                relations: {},
                values: {
                    [`${NS}field.legal_entity_name`]: 'Second company',
                    [`${NS}field.legal_entity_code`]: 'ROLEB',
                    [`${NS}field.legal_entity_is_default`]: false,
                    [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
            }));
            const account = async (name) => succeeded(await world.invoke('custom_account_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [(0, role_binding_fixture_js_1.field)('account_name')]: name },
            })).recordId;
            const harbour = await account('Harbour Clinic');
            const ridge = await account('Ridge Rentals');
            const agreement = async (options = {}) => succeeded(await world.invoke('custom_agreement_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: options.company ?? agent_world_js_1.COMPANY,
                values: {
                    [(0, role_binding_fixture_js_1.field)('agreement_name')]: 'Hire',
                    [(0, role_binding_fixture_js_1.field)('agreement_currency')]: 'CAD',
                    [(0, role_binding_fixture_js_1.field)('agreement_customer_code')]: 'UNUSED',
                    [role_binding_fixture_js_1.STARTS]: options.start ?? when('2025-01-06T09:00'),
                    [role_binding_fixture_js_1.ENDS]: options.end ?? when('2025-01-15T09:00'),
                    ...(options.proposal !== undefined && {
                        [(0, role_binding_fixture_js_1.field)('agreement_billing_proposal')]: JSON.stringify(options.proposal),
                    }),
                },
                relations: { [role_binding_fixture_js_1.CUSTOMER]: options.customer ?? harbour },
            }));
            let lineNumber = 0;
            const line = async (parent, options = {}) => world.invoke('custom_agreement_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: options.company ?? agent_world_js_1.COMPANY,
                values: {
                    [(0, role_binding_fixture_js_1.field)('agreement_lines_line_number')]: String(++lineNumber),
                    [(0, role_binding_fixture_js_1.field)('agreement_lines_description')]: 'Unit',
                    ...(options.proposal !== undefined && {
                        [(0, role_binding_fixture_js_1.field)('agreement_lines_billing_proposal')]: JSON.stringify(options.proposal),
                    }),
                },
                relations: { [role_binding_fixture_js_1.PARENT]: parent },
            });
            const terms = async (operation, record) => succeeded(await world.invoke(operation, {
                recordId: record.recordId,
                expectedRevision: record.revision,
            }));
            const quote = (local, owner, recordId, company = agent_world_js_1.COMPANY) => runtime.entry.run(MANAGER, (view) => runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: (0, role_binding_fixture_js_1.query)(`${local}_billing_quote`),
                arguments: {
                    recordId,
                    [`${NS}parameter.custom_${owner}_get_legal_entity_scope`]: company,
                },
            }));
            const explained = async (...args) => {
                const read = await quote(...args);
                strict_1.default.equal(read.outcome, 'exact', JSON.stringify(read));
                const text = read.records[0].values[`${NS}metric.custom_${args[0]}_billing_explanation`];
                return JSON.parse(String(text));
            };
            const cents = (q) => q.lines.reduce((sum, l) => sum + BigInt(l.differenceCents), 0n);
            // Rates: a base table per plan in company A, a customer override
            // for Ridge in company A, and its own base table in company B.
            await terms('custom_agreement_billing_publish', await agreement({
                proposal: table(role_binding_fixture_js_1.HEADER_PLAN, 'a', { daily: '30', weekly: '100' }),
            }));
            await terms('custom_agreement_billing_override', await agreement({
                proposal: table(role_binding_fixture_js_1.HEADER_PLAN, 'ridge', { daily: '50', weekly: '200' }, { kind: 'customer', customerId: ridge }),
            }));
            await terms('custom_agreement_billing_publish', await agreement({
                company: companyB,
                proposal: table(role_binding_fixture_js_1.HEADER_PLAN, 'b', { daily: '40', weekly: '120' }),
            }));
            await t.test('the customer is the linked record, and its own prices apply', async () => {
                // Nine days from 09:00 Edmonton: one week and two days.
                const forHarbour = await agreement();
                const q = await explained('agreement', 'agreement', forHarbour.recordId);
                strict_1.default.equal(q.inputs.evidence.customerId, harbour, 'the quote billed another customer than the agreement links');
                strict_1.default.equal(cents(q), 16000n, 'the base table did not price the agreement');
                const forRidge = await agreement({ customer: ridge });
                const r = await explained('agreement', 'agreement', forRidge.recordId);
                strict_1.default.equal(r.inputs.evidence.customerId, ridge, 'the quote billed another customer than the agreement links');
                strict_1.default.equal(cents(r), 30000n, "the linked customer's own prices were not applied");
            });
            await t.test('a logical date-time is billed as its stored instant, in the plan zone only', async () => {
                const hire = await agreement();
                const q = await explained('agreement', 'agreement', hire.recordId);
                strict_1.default.equal(q.inputs.evidence.anchor, '2025-01-06T16:00:00.000Z', 'the service start was not the stored instant');
                strict_1.default.equal(q.inputs.evidence.serviceEnd, '2025-01-15T16:00:00.000Z');
                const elsewhere = await agreement({
                    start: when('2025-01-06T09:00', 'America/Toronto'),
                    end: when('2025-01-15T09:00', 'America/Toronto'),
                });
                await strict_1.default.rejects(() => explained('agreement', 'agreement', elsewhere.recordId), /captured in another zone/u, 'a date-time typed in another zone than the plan was billed');
            });
            await t.test("each company quotes its own agreements on its own prices, and never another company's", async () => {
                const inB = await agreement({ company: companyB });
                const q = await explained('agreement', 'agreement', inB.recordId, companyB);
                strict_1.default.equal(q.inputs.evidence.companyId, companyB);
                strict_1.default.equal(cents(q), 20000n, "company B's prices were not applied");
                const crossed = await quote('agreement', 'agreement', inB.recordId, agent_world_js_1.COMPANY);
                strict_1.default.equal(crossed.records.length, 0, "company A quoted company B's agreement");
            });
            await t.test('a line reads its customer, currency and dates from its agreement, as the agreement now stands', async () => {
                const header = await agreement({ customer: ridge });
                await terms('custom_agreement_line_billing_publish', succeeded(await line(header.recordId, {
                    proposal: table(role_binding_fixture_js_1.LINE_PLAN, 'a', {
                        daily: '30',
                        weekly: '100',
                    }),
                })));
                const unit = succeeded(await line(header.recordId));
                const q = await explained('agreement_line', 'agreement_lines', unit.recordId);
                strict_1.default.equal(q.inputs.evidence.customerId, ridge, "the line billed another customer than its agreement's");
                strict_1.default.equal(q.inputs.evidence.anchor, '2025-01-06T16:00:00.000Z', "the line's start was not its agreement's stored instant");
                strict_1.default.equal(q.source.parent?.recordId, header.recordId);
                strict_1.default.equal(cents(q), 16000n);
                // One more day on the agreement moves every line's quote and its
                // source revision, though the line itself did not change.
                succeeded(await world.invoke('custom_agreement_update', {
                    recordId: header.recordId,
                    expectedRevision: header.revision,
                    patch: { [role_binding_fixture_js_1.ENDS]: when('2025-01-16T09:00') },
                }));
                const later = await explained('agreement_line', 'agreement_lines', unit.recordId);
                strict_1.default.equal(cents(later), 19000n, "the line billed its agreement's old dates");
                strict_1.default.notEqual(later.source.sourceRevision, q.source.sourceRevision, "a header edit left the line's source revision unchanged");
                // A line of company A's agreement is never read under company B.
                const crossed = await quote('agreement_line', 'agreement_lines', unit.recordId, companyB);
                strict_1.default.equal(crossed.records.length, 0, "company B quoted company A's line");
                // Company B sees the same missing parent for a foreign
                // agreement and for a UUID that was never created.
                for (const parent of [header.recordId, (0, node_crypto_1.randomUUID)()]) {
                    await strict_1.default.rejects(line(parent, { company: companyB }), {
                        code: 'MODULE_RELATION_TARGET_NOT_FOUND',
                        message: 'relation target was not found',
                        subjectId: role_binding_fixture_js_1.PARENT,
                    });
                }
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
