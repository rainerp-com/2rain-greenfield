"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-284: a company's query, a list of its rows, a drawing over them and a
 * workflow that reads the same query, all in one company. Our next version takes
 * the field away that the query reads: the upgrade goes on, and so does whatever
 * the company changes after it. A program that decides something still stops it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const workflow_rests_js_1 = require("../../packages/canonical-model/src/workflow-rests.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const engine_written_js_1 = require("../../packages/customization/src/apply/engine-written.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const company_query_fixture_js_1 = require("../helpers/company-query-fixture.js");
const drawing_start_js_1 = require("../helpers/drawing-start.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const NS = 'northstar.app';
const YAWL = 'custom_yawl';
const entity = `${NS}:entity.${YAWL}`;
const WORTH = `${NS}:field.${YAWL}_worth`;
const SOURCE = (0, index_js_1.companyQuerySourceId)('my-worth');
const type = (label, ...fields) => (0, line_host_fixture_js_1.patch)({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
/** A version of ours, with a type of ours and one of the company. */
const ours = (0, line_host_fixture_js_1.applied)((0, time_totals_fixture_js_1.readApp)(), [
    type('Yawl', { label: 'Worth', type: 'decimal', scale: 2 }),
    type('Tool'),
]);
const { compiled, ...skiffs } = (0, company_query_fixture_js_1.ownWorth)();
void compiled;
const block = (0, company_query_fixture_js_1.compiledQuery)(JSON.parse(JSON.stringify(skiffs).replaceAll(company_query_fixture_js_1.SKIFF, YAWL)));
const query = (0, line_host_fixture_js_1.patch)({ kind: 'saveLogicBlock', block });
const asked = (0, line_host_fixture_js_1.patch)({
    kind: 'saveListView',
    surface: SOURCE,
    listLabel: 'What they are worth',
    label: 'All',
    columns: (0, index_js_1.engineCatalogue)((0, line_host_fixture_js_1.applied)(ours, [query]))
        .sources.get(SOURCE)
        .columns.filter(({ value }) => value.kind !== 'record')
        .map(({ columnId }) => columnId),
    sort: [],
    filters: [],
});
// As it is recorded: with what it takes over of the source written into it.
const settled = (0, engine_written_js_1.settleEngineParts)((0, line_host_fixture_js_1.applied)(ours, [query]), asked);
strict_1.default.ok('patch' in settled);
const listed = settled.patch;
const workflow = (0, line_host_fixture_js_1.patch)({
    kind: 'saveWorkflow',
    workflow: {
        schemaVersion: 'v6',
        workflowId: 'when-dear',
        trigger: {
            kind: 'recordCreated',
            triggerVersion: 'v1',
            recordTypeId: entity,
        },
        bodyDigest: 'a'.repeat(64),
        grants: {
            operations: [],
            queries: [],
            proposes: [`${NS}:operation.${YAWL}_update`],
            reads: [SOURCE],
        },
    },
});
const remark = (0, line_host_fixture_js_1.patch)({
    kind: 'addField',
    entity: `${NS}:entity.custom_tool`,
    field: { label: 'Remark', type: 'text' },
});
/** Our next version: nobody keeps the worth of a yawl any more. */
const next = (() => {
    const design = structuredClone(ours);
    const names = (row) => JSON.stringify(row).includes(WORTH);
    const drop = (value) => Array.isArray(value)
        ? value.filter((one) => typeof one === 'string' || !leaf(one)).map(drop)
        : value && typeof value === 'object'
            ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, drop(one)]))
            : value;
    /** The smallest row that names it goes, and nothing around it. */
    const leaf = (one) => names(one) &&
        !Object.values(one).some((part) => Array.isArray(part) && part.some((row) => names(row)));
    return drop(design);
})();
const upgraded = (chain) => (0, upgrade_replay_js_1.replayCustomizationPatches)(next, chain, chain.map((_, at) => ({
    parent: ours,
    differentBase: true,
    patchId: `change-${String(at)}`,
})));
(0, node_test_1.default)('a query, its list, a drawing and a workflow give way together; an upgrade and every later change go on', async () => {
    strict_1.default.ok(!JSON.stringify(next).includes(WORTH));
    const before = (0, line_host_fixture_js_1.applied)(ours, [query, listed]);
    const surface = before.surfaces.find(({ label }) => label === 'What they are worth');
    const drawing = await (0, drawing_start_js_1.startedDrawing)(before, surface.surfaceId, 'All');
    const chain = [query, listed, drawing, workflow, remark];
    const now = (0, line_host_fixture_js_1.applied)(ours, chain);
    strict_1.default.equal(typeof (0, index_js_1.companyQueries)(now).of('my-worth'), 'object');
    strict_1.default.equal((0, workflow_rests_js_1.workflowRestsBecause)(now, now.workflows[0]), null);
    const result = upgraded(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    const { authored } = result;
    // Each says why it is idle, and the company's words are all still there.
    strict_1.default.equal(typeof (0, index_js_1.companyQueries)(authored).of('my-worth'), 'string');
    strict_1.default.deepEqual((0, index_js_2.customizationTargets)(authored).idlePrograms, [
        'my-worth',
    ]);
    strict_1.default.match(String((0, workflow_rests_js_1.workflowRestsBecause)(authored, authored.workflows[0])), /no engine of this design gives that/u);
    strict_1.default.equal(authored.logicBlocks.length, 2);
    strict_1.default.ok(authored.surfaces.some(({ surfaceId }) => surfaceId === surface.surfaceId));
    strict_1.default.ok(JSON.stringify(authored.fields).includes('"Remark"'));
    const again = upgraded(chain);
    strict_1.default.equal((0, index_js_1.canonicalize)(authored), (0, index_js_1.canonicalize)(again.authored));
    // And a change that has nothing to do with them goes on after it.
    const later = (0, line_host_fixture_js_1.applied)(authored, [
        (0, line_host_fixture_js_1.patch)({
            kind: 'addField',
            entity: `${NS}:entity.custom_tool`,
            field: { label: 'Bought on', type: 'date' },
        }),
    ]);
    strict_1.default.ok(JSON.stringify(later.fields).includes('"Bought on"'));
});
(0, node_test_1.default)('a program that decides never gives way, whatever else it has', () => {
    const use = { uses: [{ kind: 'check', field: WORTH }] };
    const decides = { kind: 'saveLogicBlock', block: { ...block, ...use } };
    strict_1.default.ok(!(0, index_js_1.givesWay)(decides.block));
    strict_1.default.ok((0, upgrade_replay_js_1.replayReferencedIds)(decides).has(WORTH));
    // The same reads without it bind nothing, nor does what a workflow may do.
    strict_1.default.ok((0, index_js_1.givesWay)(block));
    strict_1.default.ok(!(0, upgrade_replay_js_1.replayReferencedIds)(query).has(WORTH));
    strict_1.default.deepEqual([...(0, upgrade_replay_js_1.replayReferencedIds)(workflow)], []);
});
