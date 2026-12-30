"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-321 (estimate 127 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_release_js_1 = require("../helpers/booking-release.js");
const dispatch_definition_js_1 = require("../helpers/dispatch-definition.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const id = (kind, name) => 'northstar.app:' + kind + '.' + name;
const TASK = id('entity', 'custom_task');
const PROJECT = id('entity', 'custom_project');
const SHOP = [
    {
        kind: 'addRecordType',
        label: 'Project',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addRecordType',
        label: 'Task',
        companyOwnership: 'tenantShared',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Start date', type: 'date' },
            { label: 'Finish date', type: 'date' },
        ],
    },
    { kind: 'addLink', label: 'Project', entity: TASK, target: PROJECT },
];
/** A timeline of a tenant-shared type, read through the real gateway. */
(0, node_test_1.default)('a timeline of a tenantShared type is read through the real gateway', async () => {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const applied = (0, index_js_1.applyCustomizationPatches)(base, SHOP);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    // Ruling 4: if the gateway refused this ('Timeline requires the working
    // company'), authoring would have to refuse it. It reads, so authoring offers it.
    strict_1.default.ok((0, index_js_1.timelineViewTargets)(authored).some((t) => t.entityId === TASK));
    const revision = (0, index_js_1.draftTimelineViewFromInput)(authored, {
        kind: 'addTimelineViewRevision',
        label: 'Shop timeline',
        entity: TASK,
    });
    const withView = (0, index_js_1.applyCustomizationPatches)(authored, [
        revision,
    ]);
    strict_1.default.equal(withView.status, 'applied', JSON.stringify(withView));
    // Served as first-party, as the dispatch fixtures are: the question here is
    // the reader, not the tenant compile gate.
    const served = structuredClone(withView.authored);
    served.package.provenance = 'firstParty';
    const release = (0, dispatch_definition_js_1.dispatchRelease)(served);
    await (0, booking_release_js_1.withBookingApplication)(release, async ({ app, databaseUrl }) => {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, 'booking-serving', databaseUrl, 'booking-serving');
        const project = (0, node_crypto_1.randomUUID)();
        const made = await world.invoke('custom_project_create', {
            recordId: project,
            values: { [id('field', 'custom_project_name')]: 'Alpha' },
            relations: {},
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        const task = await world.invoke('custom_task_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [id('field', 'custom_task_name')]: 'Dig',
                [id('field', 'custom_task_start_date')]: '2030-11-04',
                [id('field', 'custom_task_finish_date')]: '2030-11-05',
            },
            relations: { [id('relation', 'custom_task_project')]: project },
        });
        strict_1.default.equal(task.outcome, 'succeeded', JSON.stringify(task));
        const result = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: revision.body.listQuery.queryId,
            arguments: {
                timelinePage: {
                    company: agent_world_js_1.COMPANY,
                    date: '2030-11-04',
                    days: 7,
                    filters: {},
                    surfaceId: revision.surfaceId,
                    revisionId: revision.revisionId,
                },
            },
        }));
        strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
        const [row] = result.timelinePage?.rows ?? [];
        strict_1.default.equal(row?.recordId, project);
        strict_1.default.equal(row?.label, 'Alpha');
        strict_1.default.deepEqual(row?.entries.map((e) => e.kind === 'interval' && [e.start, e.end]), [['2030-11-04', '2030-11-05']]);
    });
});
