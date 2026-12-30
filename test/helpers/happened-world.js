"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.listed = exports.FOLLOW_UP_NAME = exports.FOLLOW_UP = exports.JOB = void 0;
exports.happenedClockRelease = happenedClockRelease;
exports.happenedStockWorld = happenedStockWorld;
exports.automationDesk = automationDesk;
exports.clicksOn = clicksOn;
/**
 * HAPPENED-1: one company whose jobs take parts from stock and whose people
 * clock on them, with a Follow up record type an automation can make. Built
 * with the change kinds an owner uses; the words are of the tests only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const test_1 = require("@playwright/test");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const workflow_admission_js_1 = require("../../packages/postgres-provider/src/workflow-admission.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_execution_js_1 = require("../../packages/postgres-provider/src/workflow-execution.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
const line_stock_world_js_1 = require("./line-stock-world.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
const time_clock_fixture_js_1 = require("./time-clock-fixture.js");
exports.JOB = (0, line_stock_fixture_js_1.ent)('repair_order');
exports.FOLLOW_UP = (0, line_stock_fixture_js_1.ent)('follow_up');
exports.FOLLOW_UP_NAME = (0, line_stock_fixture_js_1.fld)('follow_up_name');
const FOLLOW_UP_JOB = (0, line_stock_fixture_js_1.rel)('follow_up_job');
const FOLLOW_UPS = {
    entity: exports.FOLLOW_UP,
    name: exports.FOLLOW_UP_NAME,
    link: FOLLOW_UP_JOB,
    source: exports.JOB,
};
const typesPatches = [
    {
        kind: 'addRecordType',
        label: 'Follow up',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
    {
        kind: 'addLink',
        entity: exports.FOLLOW_UP,
        label: 'Job',
        target: exports.JOB,
        required: false,
    },
];
let clockRelease;
/** The clock's types and the Follow up type in one installed release. */
function happenedClockRelease() {
    if (clockRelease)
        return clockRelease;
    const from = (0, line_stock_fixture_js_1.base)();
    const applied = (0, index_js_1.applyCustomizationPatches)(from, [
        ...(0, time_clock_fixture_js_1.timeClockChain)(from),
        ...typesPatches,
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    authored.package = from.package;
    return (clockRelease = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored)));
}
/** A company whose jobs take parts from stock, and Follow ups. */
async function happenedStockWorld(connection, pool, slug) {
    const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, slug);
    await w.ship({ kind: 'changeSet', patches: typesPatches });
    const desk = await automationDesk(pool, w.world.databaseUrl, w.app.runtime.identity, w.opened.service);
    return {
        w,
        desk,
        async close() {
            await desk.close();
            await w.close();
        },
    };
}
/** Makes automations live, runs the worker and reads what it did. */
async function automationDesk(pool, databaseUrl, { tenantId, environmentId }, service, 
/** The Customize check rehearses in companies of its own: left out. */
companies = [agent_world_js_1.COMPANY], type = FOLLOW_UPS) {
    const local = (entity) => entity.split(':entity.')[1];
    const create = (0, line_stock_fixture_js_1.op)(`${local(type.entity).replace(/^custom_/u, '')}_create`);
    const worker = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_workflow_worker', 2);
    const runtimePool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 4);
    const scope = { tenant_id: tenantId, environment_id: environmentId };
    const approver = (await pool.query('SELECT approving_human_id FROM platform.release_approvals WHERE tenant_id=$1 AND environment_id=$2 AND approving_human_id IS NOT NULL LIMIT 1', [tenantId, environmentId])).rows[0].approving_human_id;
    const operator = await (0, composed_application_runtime_js_1.trustedContext)({
        tenantId,
        environmentId,
        principalId: approver,
    });
    const bindings = [
        ...['create', 'read'].map((action) => ({
            action,
            permissionId: `northstar.app:permission.${local(type.entity)}_${action}`,
            resourceId: type.entity,
        })),
        {
            action: 'read',
            permissionId: `northstar.app:permission.${local(type.source)}_read`,
            resourceId: type.source,
        },
    ];
    // The approver's rights are captured when an automation goes live.
    await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, operator, bindings, 'happened-approver');
    const gateways = new workflow_gateway_js_1.PostgresWorkflowGateway(runtimePool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS);
    /** Saved, verified, approved and made live as any automation is. Returns
     * what the approver read. */
    const automate = async (made) => {
        const grants = { queries: [], operations: [create] };
        const { trigger } = schemas_js_1.WorkflowDefinitionSchema.parse({
            schemaVersion: 'v6',
            workflowId: made.workflowId,
            trigger: made.trigger,
            bodyDigest: 'a'.repeat(64),
            grants,
        });
        strict_1.default.ok(typeof trigger !== 'string');
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, {
            tenantId,
            environmentId,
            principalId: (0, workflow_admission_js_1.workflowAutomationPrincipal)(tenantId, environmentId, made.workflowId),
        }, bindings, `happened-${made.workflowId}`);
        const sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(await gateways.loadView(operator), grants, undefined, undefined, trigger);
        const body = `sdk.operation(${JSON.stringify(create)}, { recordId: event.${made.key}, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(type.name)}: ${JSON.stringify(made.name)} }, relations: {${made.job ? ` ${JSON.stringify(type.link)}: event.recordId ` : ''}} });`;
        const event = {
            eventId: (0, node_crypto_1.randomUUID)(),
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            ...(trigger.kind === 'engineFactChanged'
                ? {
                    type: 'engineFactChanged',
                    factId: trigger.factId,
                    recordTypeId: trigger.recordTypeId,
                    subjectId: (0, node_crypto_1.randomUUID)(),
                    fromValueId: trigger.fromValueId,
                    toValueId: trigger.toValueId,
                }
                : trigger.kind === 'recordTransitioned'
                    ? {
                        type: 'recordTransitioned',
                        recordTypeId: trigger.recordTypeId,
                        fromStateId: trigger.fromStateId,
                        toStateId: trigger.toStateId,
                    }
                    : trigger.kind === 'recordCreated'
                        ? {
                            type: 'recordCreated',
                            recordTypeId: trigger.recordTypeId,
                        }
                        : strict_1.default.fail('not an event of this packet')),
        };
        const recordId = event[made.key];
        const bodyDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, operator, {
            body,
            executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, sdk).executable,
            authoredBy: operator.principalId,
            fixtures: [
                {
                    event,
                    effects: [
                        {
                            call: {
                                kind: 'operation',
                                id: create,
                                input: {
                                    recordId,
                                    legalEntityId: agent_world_js_1.COMPANY,
                                    values: { [type.name]: made.name },
                                    relations: made.job
                                        ? { [type.link]: event.recordId }
                                        : {},
                                },
                            },
                            result: {
                                outcome: 'succeeded',
                                readBack: { recordId, revision: 1, values: {} },
                            },
                        },
                    ],
                },
            ],
        }));
        const draft = await service.draft({
            kind: 'saveWorkflow',
            workflow: {
                schemaVersion: 'v6',
                workflowId: made.workflowId,
                trigger,
                bodyDigest,
                grants,
            },
        }, 'conversationalAi');
        strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
        await service.approve(draft.patchId, draft.workflowReviewDigest);
        const live = await service.activate(draft.patchId);
        strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
        return JSON.stringify(draft);
    };
    const consumer = new workflow_consumer_js_1.PostgresWorkflowConsumer(worker);
    const execution = new workflow_execution_js_1.PostgresWorkflowExecution(worker, runtimePool, gateways);
    /** One poll of the worker, and every started run to its end. */
    const work = async () => {
        const claimed = await consumer.claim(scope);
        for (let round = 0; round < 6; round += 1) {
            const { rows } = await pool.query("SELECT run_id FROM platform.workflow_runs WHERE tenant_id=$1 AND status='RUNNABLE'", [tenantId]);
            if (!rows.length)
                break;
            for (const { run_id } of rows)
                await execution.step(scope, run_id);
        }
        return claimed;
    };
    /** The runs of one trigger record: automation, status, company. */
    const runs = async (recordId) => (await pool.query(`SELECT i.workflow_id, r.status, i.legal_entity_id AS company
           FROM platform.workflow_instances i
           JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id,workflow_id)
          WHERE i.tenant_id=$1 AND i.trigger_record_id=$2 ORDER BY 1`, [tenantId, recordId])).rows.map((r) => [r.workflow_id, r.status, r.company]);
    /** What the clock said about one record: value reached, entry, company, writer. */
    const facts = async (recordId) => (await pool.query(`SELECT o.to_state, o.subject_id, o.subject_revision, o.company_id,
                EXISTS (SELECT FROM platform.time_entry_revisions v
                         WHERE (v.tenant_id,v.environment_id,v.entry_id,v.revision,v.invocation_id)
                             = (o.tenant_id,o.environment_id,o.subject_id,o.subject_revision,o.invocation_id)) AS own_receipt
           FROM platform.record_creation_occurrences o
          WHERE o.tenant_id=$1 AND o.record_id=$2 AND o.kind='engineFact'
          ORDER BY o.subject_id, o.subject_revision`, [tenantId, recordId])).rows.map((r) => [
        r.to_state,
        r.subject_id,
        r.subject_revision,
        r.company_id,
        r.own_receipt,
    ]);
    /** What the runs of one trigger record wrote down beside their steps. */
    const said = async (recordId) => (await pool.query(`SELECT convert_from(j.canonical_bytes, 'UTF8')::jsonb->>'reason' AS reason
           FROM platform.workflow_instances i
           JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id,workflow_id)
           JOIN platform.workflow_journal j USING (tenant_id,environment_id,run_id)
          WHERE i.tenant_id=$1 AND i.trigger_record_id=$2 AND j.kind='CONTROL'
          ORDER BY 1`, [tenantId, recordId])).rows.map((r) => r.reason);
    /** The follow-ups made since the desk opened: record, company. */
    const followUps = async () => (await pool.query(`SELECT o.record_id, o.company_id FROM platform.record_creation_occurrences o
          WHERE o.tenant_id=$1 AND o.kind='created' AND o.record_type=$2
            AND o.company_id=ANY($3::uuid[]) ORDER BY 1`, [tenantId, type.entity, companies])).rows.map((r) => [r.record_id, r.company_id]);
    return {
        /** For a test that drives the worker, or its rights, itself. */
        parts: {
            bindings,
            consumer,
            create,
            execution,
            gateways,
            operator,
            scope,
            worker,
            runtimePool,
        },
        automate,
        work,
        runs,
        facts,
        said,
        followUps,
        async close() {
            await worker.end();
            await runtimePool.end();
        },
    };
}
/** A real Chromium on the running application, as the demo manager. */
async function clicksOn(baseUrl) {
    const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {});
    const context = await browser.newContext();
    await context.addCookies([
        { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
    ]);
    const page = await context.newPage();
    const o = (0, owner_clicks_js_1.ownerClicks)(page, new URL(baseUrl).origin);
    await o.watch();
    return { o, page, close: () => browser.close() };
}
/** How many records the list on screen says it found. */
const listed = async (o) => Number(/(\d+) matching records?/u.exec(await o.text())?.[1]);
exports.listed = listed;
