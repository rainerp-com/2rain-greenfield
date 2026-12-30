"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HAPPENED-1: an engine says that something happened, and an automation may
 * listen. The compiled release of one record type an owner built (its lines
 * take stock, its people clock in) is asked which moves an automation may name.
 * The business words are of this test only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const engine_transition_moves_js_1 = require("../../packages/canonical-model/src/engine-transition-moves.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const workflows_js_1 = require("../../packages/canonical-model/src/workflows.js");
const time_clock_js_1 = require("../../packages/canonical-model/src/time-clock.js");
const workflow_trigger_events_js_1 = require("../../packages/canonical-model/src/workflow-trigger-events.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const workflows_js_2 = require("../../packages/compiler/src/workflows.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const workflow_start_words_js_1 = require("../../packages/customization/src/workflow-start-words.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const helpers_js_1 = require("../compiler/helpers.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const JOB = (0, line_stock_fixture_js_1.ent)('repair_order');
const SLIP = (0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_slip');
const RETURN = (0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_return');
const state = (machine, name) => `${machine.replace(':entity.', ':state.')}_${name}`;
/** One compile for the file. */
const release = (() => {
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' })];
    const before = (0, line_stock_fixture_js_1.applyChain)(chain);
    strict_1.default.ok(before.status === 'applied', JSON.stringify(before));
    const clock = (0, index_js_3.draftTimeEntries)(before.authored, { entityId: JOB }, chain);
    const applied = (0, line_stock_fixture_js_1.applyChain)([
        ...chain,
        { kind: 'changeSet', patches: [...clock] },
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    authored.package = (0, line_stock_fixture_js_1.base)().package;
    const compiled = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_3.customPermissionBindings)(authored))).application.compiled;
    return {
        revision: (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored)),
        operations: (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog),
        storage: (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget),
    };
})();
const definition = (trigger) => schemas_js_1.WorkflowDefinitionSchema.parse({
    schemaVersion: 'v6',
    workflowId: 'follow-up',
    trigger,
    bodyDigest: 'a'.repeat(64),
    grants: { queries: [], operations: [] },
});
const moved = (recordTypeId, to, from) => ({
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId,
    toStateId: state(recordTypeId, to),
    ...(from && { fromStateId: state(recordTypeId, from) }),
});
const admit = (trigger) => (0, workflows_js_2.assertWorkflowTriggers)([definition(trigger)], release.storage, release.operations, release.revision);
(0, node_test_1.default)('an automation may listen to "Taken" and "Returned", and an older runtime refuses the release', () => {
    for (const trigger of [
        moved(SLIP, 'taken'),
        moved(SLIP, 'taken', 'ready'),
        moved(RETURN, 'returned'),
    ])
        strict_1.default.equal(admit(trigger), workflows_js_1.ENGINE_HAPPENED_TRIGGER_READER);
});
(0, node_test_1.default)('a slip offers exactly the states somebody moves it into, each from where it comes', () => {
    const targets = (0, workflows_js_2.workflowTransitionTargets)(release.revision, (0, engine_transition_moves_js_1.engineTransitionMoves)(release.operations));
    for (const [type, done] of [
        [SLIP, 'taken'],
        [RETURN, 'returned'],
    ]) {
        const offered = targets.get(type);
        strict_1.default.ok(offered, `${type} offers no state`);
        strict_1.default.deepEqual(Object.fromEntries([...offered.states].map(([to, s]) => [to, [...s.fromStateIds]])), {
            [state(type, 'ready')]: [state(type, 'draft')],
            [state(type, done)]: [state(type, 'ready')],
            [state(type, 'discarded')]: [state(type, 'ready')],
        });
    }
    // Nothing moves a slip back into Draft, or from Draft straight to Taken.
    strict_1.default.throws(() => admit(moved(SLIP, 'draft')));
    strict_1.default.throws(() => admit(moved(SLIP, 'taken', 'draft')));
});
(0, node_test_1.default)('only the draft step is heard through its declared moves; another capability stays unknown', () => {
    const catalog = structuredClone(release.operations);
    const drafts = catalog.operations.filter((o) => o.effect.moves && o.effect.capability?.targetId.includes('draft'));
    strict_1.default.ok(drafts.length >= 2, 'Take and Put back declare their moves');
    for (const draft of drafts)
        draft.effect.capability.targetId = 'northstar.other:capability.silent';
    strict_1.default.equal((0, workflows_js_2.workflowTransitionTargets)(release.revision, (0, engine_transition_moves_js_1.engineTransitionMoves)(catalog)).has(SLIP), false);
});
(0, node_test_1.default)('a type the draft step does not move keeps the floor it had', () => {
    const trigger = definition(moved(SLIP, 'taken')).trigger;
    const old = [
        { recordTypeId: SLIP },
    ];
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowTriggerReaderFloor)([trigger], old), workflows_js_1.ENGINE_TRANSITION_TRIGGER_READER);
});
const clocked = (toValueId, fromValueId) => ({
    kind: 'engineFactChanged',
    triggerVersion: 'v1',
    factId: time_clock_js_1.TIME_CLOCK_STATE_FACT,
    recordTypeId: JOB,
    toValueId,
    ...(fromValueId && { fromValueId }),
});
(0, node_test_1.default)('an automation may listen to "Clocked in" and "Clocked out" where people clock, nowhere else', () => {
    const { notStarted, clockedIn, clockedOut } = time_clock_js_1.TIME_CLOCK_VALUES;
    for (const trigger of [
        clocked(clockedIn),
        clocked(clockedOut),
        clocked(clockedOut, clockedIn),
    ])
        strict_1.default.equal(admit(trigger), workflows_js_1.ENGINE_HAPPENED_TRIGGER_READER);
    for (const trigger of [
        clocked(notStarted),
        clocked(clockedOut, notStarted),
        clocked('northstar.time:value.paused'),
        { ...clocked(clockedOut), recordTypeId: SLIP },
    ])
        strict_1.default.throws(() => admit(trigger));
    const offered = [...(0, workflows_js_2.workflowEngineFactTargets)(release.revision).values()];
    strict_1.default.deepEqual(offered.map(({ factId, recordTypeId, values }) => [
        factId,
        recordTypeId,
        [...values].map(([to, v]) => [to, v.label, v.fromValueIds]),
    ]), [
        [
            time_clock_js_1.TIME_CLOCK_STATE_FACT,
            JOB,
            [
                [clockedIn, 'Clocked in', [notStarted]],
                [clockedOut, 'Clocked out', [clockedIn]],
            ],
        ],
    ]);
});
(0, node_test_1.default)('the approver reads what starts the automation, in the words of the screen', () => {
    const words = (trigger) => (0, workflow_start_words_js_1.workflowStartWords)(definition(trigger).trigger, release.revision);
    strict_1.default.equal(words('goodsReceiptPosted'), 'Nothing here starts it: this version posts no goods receipt of its own.');
    strict_1.default.equal(words(moved(SLIP, 'taken', 'ready')), 'Each “Repair order parts slip” record that moves from “Ready” to “Taken” starts it.');
    strict_1.default.equal(words(clocked(time_clock_js_1.TIME_CLOCK_VALUES.clockedOut)), 'Each time “Clocked out” is recorded on a “Repair order” record, it starts. Whoever may read what it makes learns that somebody left that record, and when, but not who.', 'the approver is not told what a follow-up gives away');
    strict_1.default.match(words(clocked(time_clock_js_1.TIME_CLOCK_VALUES.clockedIn)), /learns that somebody began work on that record, and when, but not who\.$/u);
});
