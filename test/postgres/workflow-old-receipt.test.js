"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-665 (estimate 300 s)
/**
 * BUILT-IN-OUT-1, end to end: a company made workflows on the goods receipt the
 * application once had, and then takes the version that has none. Company code
 * never stops an upgrade (the rule of CODE-FLOW-1): one that nothing starts any
 * more, and one that also reads the old receipt, both stay, rest, and say so;
 * the company goes on changing its design.
 */
const use_orders_design_js_1 = require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const workflow_admission_js_1 = require("../../packages/postgres-provider/src/workflow-admission.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const postgres_js_1 = require("../helpers/postgres.js");
const APP = 'northstar.app';
const EXPECTED = `${APP}:query.expected_receipt_list`;
const ASKED = {
    [`${APP}:parameter.expected_receipt_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
};
const receipt = {
    type: 'goodsReceiptPosted',
    eventId: (0, node_crypto_1.randomUUID)(),
    receiptId: (0, node_crypto_1.randomUUID)(),
    legalEntityId: agent_world_js_1.COMPANY,
};
const WAITS = {
    workflowId: 'after-receiving',
    grants: { queries: [], operations: [] },
    body: 'sdk.sleep(10);',
    effects: [{ call: { kind: 'sleep', milliseconds: 10 }, result: null }],
};
const READS = {
    workflowId: 'reads-the-receipt',
    grants: { queries: [EXPECTED], operations: [] },
    body: `sdk.query(${JSON.stringify(EXPECTED)}, ${JSON.stringify(ASKED)});`,
    effects: [
        {
            call: { kind: 'query', id: EXPECTED, input: ASKED },
            result: { outcome: 'exact', records: [] },
        },
    ],
};
/**
 * The next version as a database can take it: nothing posts a receipt any more
 * and the list of what is still to come in is gone. (The one that ships has no
 * tables for them either, so a database with them is set up again.)
 */
function withoutReceiving() {
    const design = (0, use_orders_design_js_1.ordersDesign)();
    const POST = `${APP}:operation.goods_receipt_post`;
    const PAGE = `${APP}:surface.expected_receipt_list`;
    const rows = (of) => of;
    const without = (of, id) => rows(of).filter((row) => !JSON.stringify(row).includes(`"${id}"`));
    design.operations = without(design.operations, POST);
    design.queries = without(design.queries, EXPECTED);
    design.surfaces = rows(design.surfaces).filter(({ surfaceId }) => surfaceId !== PAGE);
    for (const surface of rows(design.surfaces)) {
        const launcher = surface.launcher;
        if (launcher)
            launcher.tiles = without(launcher.tiles, PAGE);
        if (surface.surfaceId !== `${APP}:surface.purchase_order_detail`)
            continue;
        const page = surface.composition;
        const kept = without(page.actions, POST);
        const { progression } = page.presentation;
        progression.next = progression.next.filter(({ action }) => !page.actions.some((one) => one.actionId === action && !kept.includes(one)));
        page.actions = kept;
    }
    return design;
}
(0, node_test_1.default)('two workflows on the old goods receipt rest, say so, and stop nothing', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-old-receipt', async ({ connection, pool }) => {
        const before = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'old-receipt',
            compiledApplication: before,
        };
        const first = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const { tenantId, environmentId } = first.identity;
        const older = await (0, composition_root_js_1.openCustomizeService)(options);
        const runtimePool = (0, composed_application_runtime_js_1.rolePool)(options.databaseUrl, 'north_star_runtime', 3);
        try {
            const operator = await (0, composed_application_runtime_js_1.trustedContext)({
                tenantId,
                environmentId,
                principalId: (await pool.query('SELECT approving_human_id AS id FROM platform.release_approvals WHERE tenant_id=$1 AND approving_human_id IS NOT NULL LIMIT 1', [tenantId])).rows[0].id,
            });
            const reads = [
                {
                    action: 'read',
                    permissionId: `${APP}:permission.purchase_order_read`,
                    resourceId: `${APP}:entity.purchase_order`,
                },
            ];
            await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, operator, reads, 'asks');
            const gateway = new workflow_gateway_js_1.PostgresWorkflowGateway(runtimePool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS, undefined, true);
            for (const { workflowId, grants, body, effects } of [WAITS, READS]) {
                await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, {
                    tenantId,
                    environmentId,
                    principalId: (0, workflow_admission_js_1.workflowAutomationPrincipal)(tenantId, environmentId, workflowId),
                }, reads, workflowId);
                const sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(await gateway.loadView(operator), grants);
                const bodyDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, operator, {
                    body,
                    executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, sdk).executable,
                    authoredBy: operator.principalId,
                    fixtures: [{ event: receipt, effects }],
                }));
                const draft = await older.service.draft({
                    kind: 'saveWorkflow',
                    workflow: {
                        schemaVersion: 'v6',
                        workflowId,
                        trigger: 'goodsReceiptPosted',
                        bodyDigest,
                        grants,
                    },
                }, 'conversationalAi');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await older.service.approve(draft.patchId, draft.workflowReviewDigest);
                await older.service.activate(draft.patchId);
            }
            const live = await older.service.workflows();
            strict_1.default.deepEqual(live.map((one) => [one.workflowId, 'idle' in one, 'rests' in one]), [
                [WAITS.workflowId, false, false],
                [READS.workflowId, false, false],
            ]);
        }
        finally {
            await older.close();
            await first.close();
        }
        const newer = {
            ...options,
            compiledApplication: (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(before, withoutReceiving()),
        };
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(newer);
        const { service, close } = await (0, composition_root_js_1.openCustomizeService)(newer);
        const worker = (0, composed_application_runtime_js_1.rolePool)(options.databaseUrl, 'north_star_workflow_worker', 2);
        try {
            const prepared = runtime.customizationUpgrade;
            strict_1.default.ok(prepared?.status === 'drafted', `a workflow of the company stopped the new version: ${JSON.stringify(prepared)}`);
            await service.approve(prepared.upgradeId);
            const moved = await service.activate(prepared.upgradeId);
            strict_1.default.equal(moved.status, 'activated', JSON.stringify(moved));
            // Whoever approves it reads which one loses what it reads.
            strict_1.default.match(prepared.renderedDiff, /The workflow “reads-the-receipt” rests from now on: nothing starts it\./u);
            const [waits, reads, ...more] = await service.workflows();
            strict_1.default.deepEqual(more, []);
            strict_1.default.deepEqual([waits?.workflowId, waits && 'idle' in waits && waits.idle], [WAITS.workflowId, true]);
            strict_1.default.equal(reads?.workflowId, READS.workflowId);
            strict_1.default.match(String('rests' in reads && reads.rests), /an action or list it uses, is not there any more/u);
            strict_1.default.match(reads.trigger, /^Nothing here starts it/u);
            strict_1.default.equal(reads.body.includes(EXPECTED), true, 'its code is lost');
            strict_1.default.equal(await new workflow_consumer_js_1.PostgresWorkflowConsumer(worker).claim({
                tenant_id: tenantId,
                environment_id: environmentId,
            }), 0);
            const next = await service.draft({
                kind: 'addRecordType',
                label: 'Crate',
                fields: [{ label: 'Name', type: 'text', required: true }],
            }, 'visualBuilder');
            strict_1.default.ok(next.status === 'drafted', JSON.stringify(next));
            await service.approve(next.patchId);
            const saved = await service.activate(next.patchId);
            strict_1.default.equal(saved.status, 'activated', JSON.stringify(saved));
        }
        finally {
            await worker.end();
            await close();
            await runtime.close();
            await runtimePool.end();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
