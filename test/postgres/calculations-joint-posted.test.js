"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-241 (estimate 80 s)
/**
 * CALCULATIONS-JOINT-1 (M4a) on PostgreSQL: an approved calculation sets a
 * fee note's Hour rate from its Visits, and the platform's Labour = Hours x
 * Hour rate is calculated after it. While the note is a draft an edit of
 * Visits moves both; once it is issued, the same edit is refused by the
 * platform by name (MODULE_POSTED_AMOUNT_FROZEN) and nothing moves. No
 * formula reads Visits, so only the derivation after the calculation can
 * answer (test/evidence/CALCULATIONS-JOINT-1.expected-red.json).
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
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const posted_amounts_fixture_js_1 = require("../helpers/posted-amounts-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : (value ?? null);
(0, node_test_1.default)("CALCULATIONS-JOINT-1: a calculation never recalculates an issued document's stored formulas", { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('calculations-joint-posted', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'joint-posted';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            queryPolicyNarrowing: 'none',
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            compiledApplication: (0, posted_amounts_fixture_js_1.postedBlockApplication)(),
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
            const codeOf = async (run) => {
                try {
                    return (await run()).outcome;
                }
                catch (error) {
                    return error.code ?? String(error);
                }
            };
            const created = async (operation, input) => {
                const result = await world.invoke(operation, {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    ...input,
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack.recordId;
            };
            const account = await created('custom_account_create', {
                relations: {},
                values: { 'northstar.app:field.custom_account_name': 'Harbour' },
            });
            const noteId = await created('custom_fee_note_create', {
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, open_item_fixture_js_1.note)('name')]: 'Visit',
                    [(0, open_item_fixture_js_1.note)('currency')]: 'CAD',
                    [(0, open_item_fixture_js_1.note)('hours')]: '2',
                    [(0, open_item_fixture_js_1.note)('visits')]: '1',
                },
                relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: account },
            });
            const lineId = await created('custom_fee_note_lines_create', {
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                    [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                    [(0, open_item_fixture_js_1.line)('amount')]: '40',
                },
                relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: noteId },
            });
            const noteNow = async () => {
                const { revision, values } = await world.read('custom_fee_note', noteId);
                return {
                    revision,
                    rate: canonical(values[(0, open_item_fixture_js_1.note)('hour_rate')]),
                    labour: canonical(values[(0, open_item_fixture_js_1.note)('labour')]),
                };
            };
            const visits = async (count) => {
                const { revision } = await noteNow();
                return codeOf(() => world.invoke('custom_fee_note_update', {
                    recordId: noteId,
                    expectedRevision: revision,
                    patch: { [(0, open_item_fixture_js_1.note)('visits')]: count },
                }));
            };
            const amounts = async () => {
                const { rate, labour } = await noteNow();
                return { rate, labour };
            };
            strict_1.default.deepEqual(await amounts(), { rate: '10', labour: '20' });
            // A draft: three visits take the calculation's lower rate.
            strict_1.default.equal(await visits('3'), 'succeeded');
            strict_1.default.deepEqual(await amounts(), { rate: '8', labour: '16' });
            const issued = await world.invoke('custom_fee_note_action_issue', {
                recordId: noteId,
                expectedRevision: (await noteNow()).revision,
                arguments: {
                    total: '40.00',
                    lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                        {
                            recordId: lineId,
                            revision: (await world.read('custom_fee_note_lines', lineId))
                                .revision,
                        },
                    ]),
                },
            });
            strict_1.default.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
            strict_1.default.equal(await visits('1'), 'MODULE_POSTED_AMOUNT_FROZEN', "a calculation recalculated an issued document's stored formula");
            strict_1.default.deepEqual(await amounts(), { rate: '8', labour: '16' });
        }
        finally {
            await runtime.close();
        }
    });
});
