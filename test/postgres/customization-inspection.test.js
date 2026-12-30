"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-351 (estimate 149 s)
require("../helpers/use-orders-design.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const inspection_customization_js_1 = require("../fixtures/inspection-customization.js");
const inspection_link_records_js_1 = require("../fixtures/inspection-link-records.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const customization_patch_record_js_1 = require("../helpers/customization-patch-record.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('one inspection change activates linked records and owned lines, and an assistant transition needs a yes', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-inspection', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-inspection',
            compiledApplication: (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            port: 0,
            seedProfile: 'distributor',
        });
        const request = 'Set up an inspection process for incoming goods with result lines and pass, fail, conditional and quarantine outcomes.';
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const drafted = await (0, archived_runtime_process_js_1.draftBeforeCompanyAccessIndex)(options, inspection_customization_js_1.inspectionChange, 'declarativeEditor', request);
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted.status === 'drafted' ? [] : drafted));
            strict_1.default.match(drafted.renderedDiff, /Inspection results/u);
            strict_1.default.match(drafted.renderedDiff, /Quarantine changes "Pending" to "Quarantined"/u);
            strict_1.default.equal((await (0, customization_patch_record_js_1.recordedPatch)(pool, drafted.patchId)).patch_kind, 'changeSet');
            strict_1.default.equal((await opened.service.status()).patches.length, 1);
            await opened.service.approve(drafted.patchId);
            // The last main before Inspection included the floor-25 Today reader.
            await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('8839f668293dc06f9d9ba4def3611697323f3760', async (run) => {
                const read = () => run(archived_customization_runtime_js_1.archivedServingRead, {
                    databaseUrl: options.databaseUrl,
                    identity: app.runtime.identity,
                });
                strict_1.default.deepEqual(await read(), {
                    outcome: 'loaded',
                    root: app.runtime.releaseRoot,
                });
                await opened.service.activate(drafted.patchId);
                strict_1.default.deepEqual(await read(), {
                    outcome: 'refused',
                    code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                    message: 'runtime capability northstar.runtime:capability.surface-manifest requires version 26 and this runtime supports 25',
                });
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const { receipt, supplier, item, location } = await (0, inspection_link_records_js_1.inspectionLinkRecords)(world.create, agent_world_js_1.seededId);
            const beforeMovements = await world.list('northstar.app:query.inventory_movement_list');
            const header = await world.create(inspection_customization_js_1.inspection, { name: 'Incoming lot' }, { goods_receipt: receipt.recordId, supplier, item, location });
            const lineType = `${inspection_customization_js_1.inspection}_lines`;
            const line = await world.create(lineType, {
                line_number: '1',
                characteristic: 'Length',
                measured_value: '21',
                pass: true,
            }, { parent: header.recordId });
            const other = await world.create(inspection_customization_js_1.inspection, { name: 'Another lot' });
            await world.create(lineType, { line_number: '1', characteristic: 'Width' }, { parent: other.recordId });
            const lines = await world.list(`northstar.app:query.${lineType}_list`, {
                parentScope: {
                    relationId: `northstar.app:relation.${lineType}_parent`,
                    recordId: header.recordId,
                },
            });
            strict_1.default.deepEqual(lines.map((row) => row.recordId), [line.recordId]);
            await strict_1.default.rejects(world.invoke(`${inspection_customization_js_1.inspection}_archive`, {
                recordId: header.recordId,
                expectedRevision: header.revision,
            }), /active dependent records/u);
            const agent = new session_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: app.runtime,
                companyId: agent_world_js_1.COMPANY,
                personHeaders: { cookie: 'northstar-demo-actor=manager' },
                autoApproveReversible: true,
                approve: (plan) => Promise.resolve(plan.steps[0]?.operationLabel === 'Quarantine'),
            });
            const found = await agent.call('erp_query', {
                queryId: `${inspection_customization_js_1.inspection}_list`,
                arguments: {
                    search: receipt.values['northstar.app:field.goods_receipt_number'],
                },
            });
            strict_1.default.equal(found.isError, false, JSON.stringify(found.content));
            strict_1.default.deepEqual(found.content.records.map((record) => record.recordId), [header.recordId]);
            const plan = await agent.call('erp_plan', {
                intents: [
                    {
                        operationId: `${inspection_customization_js_1.inspection}_action_quarantine`,
                        target: header.recordId,
                    },
                ],
            });
            strict_1.default.equal(plan.isError, false, JSON.stringify(plan.content));
            strict_1.default.equal(agent.approvals.at(-1)?.riskClass, 'needsYes');
            strict_1.default.equal(agent.approvals.at(-1)?.by, 'person');
            const executed = await agent.call('erp_execute', {
                planId: plan.content.planId,
                executionIdempotencyKey: 'inspection-quarantine',
            });
            strict_1.default.equal(executed.isError, false, JSON.stringify(executed.content));
            const current = await world.read(inspection_customization_js_1.inspection, header.recordId);
            strict_1.default.equal(current.values[`northstar.app:derived_state_field.machine.${inspection_customization_js_1.inspection}`], `northstar.app:state.${inspection_customization_js_1.inspection}_quarantined`);
            const afterMovements = await world.list('northstar.app:query.inventory_movement_list');
            strict_1.default.deepEqual(afterMovements.map((row) => row.recordId), beforeMovements.map((row) => row.recordId));
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
