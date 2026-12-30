"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pageOf = exports.listOf = exports.PLOT = exports.MACHINE = void 0;
exports.drawingRelease = drawingRelease;
exports.addRecord = addRecord;
/** CODE-SCREEN-1: two trades that invented their own record types this
 * morning: a hire yard's machines, and a garden's plots with stages. */
const node_crypto_1 = require("node:crypto");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const line_host_fixture_js_1 = require("./line-host-fixture.js");
const time_totals_fixture_js_1 = require("./time-totals-fixture.js");
exports.MACHINE = 'custom_machine';
exports.PLOT = 'custom_plot';
const listOf = (type) => `${agent_world_js_1.NS}:surface.${type}_list`;
exports.listOf = listOf;
const types = [
    (0, line_host_fixture_js_1.patch)({
        kind: 'addRecordType',
        label: 'Machine',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            {
                label: 'Where it is',
                type: 'choice',
                options: ['Free', 'On hire', 'In repair'],
            },
            { label: 'Day price', type: 'decimal', scale: 2 },
            { label: 'Back on', type: 'date' },
        ],
    }),
    (0, line_host_fixture_js_1.patch)({
        kind: 'addRecordType',
        label: 'Plot',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }),
    (0, line_host_fixture_js_1.patch)({
        kind: 'declareLifecycle',
        entity: `${agent_world_js_1.NS}:entity.${exports.PLOT}`,
        initial: 'Bare',
        states: [{ label: 'Bare' }, { label: 'Planted' }],
        transitions: [{ label: 'Plant', from: 'Bare', to: 'Planted' }],
    }),
];
function drawingRelease(more = []) {
    const base = (0, time_totals_fixture_js_1.readApp)();
    const authored = (0, line_host_fixture_js_1.applied)(base, [...types, ...more]);
    authored.package = base.package;
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
}
async function addRecord(w, type, values, company = agent_world_js_1.COMPANY) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`${type}_create`, {
        recordId,
        legalEntityId: company,
        values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
            `${agent_world_js_1.NS}:field.${type}_${key}`,
            value,
        ])),
        relations: {},
    });
    if (made.outcome !== 'succeeded')
        throw new Error(JSON.stringify(made));
    return recordId;
}
const pageOf = (baseUrl, type, more = {}, company = agent_world_js_1.COMPANY) => `${baseUrl}/?${new URLSearchParams({
    surface: (0, exports.listOf)(type),
    [`${agent_world_js_1.NS}:parameter.${type}_list_legal_entity_scope`]: company,
    ...more,
}).toString()}`;
exports.pageOf = pageOf;
