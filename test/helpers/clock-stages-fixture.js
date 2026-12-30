"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CLOCK_STAGES = exports.TASK_DONE = exports.clockStages = exports.stageOf = void 0;
exports.clockStagesAuthored = clockStagesAuthored;
exports.clockStagesRelease = clockStagesRelease;
/**
 * CLOCK-FIX-1: the job and its tasks of line-host-fixture.ts, with the stages
 * at which a clock may start: on a job only while it is Open; on a task only
 * while the task is To do or Doing and its job is Open.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const line_host_fixture_js_1 = require("./line-host-fixture.js");
const time_totals_fixture_js_1 = require("./time-totals-fixture.js");
const NS = 'northstar.app';
const stageOf = (type, stage) => `${NS}:state.${type}_${stage}`;
exports.stageOf = stageOf;
const clockStages = (entity, of, states) => (0, line_host_fixture_js_1.patch)({ kind: 'declareClockStages', entity, of, states });
exports.clockStages = clockStages;
/** What a task needs before its own stages can decide: an end of its own. */
exports.TASK_DONE = (0, line_host_fixture_js_1.patch)({
    kind: 'extendLifecycle',
    entity: line_host_fixture_js_1.TASK_ID,
    states: [{ label: 'Done' }],
    transitions: [
        { label: 'Finish task', from: 'Doing', to: 'Done' },
        { label: 'Skip task', from: 'To do', to: 'Done' },
    ],
});
exports.CLOCK_STAGES = [
    exports.TASK_DONE,
    (0, exports.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.JOB_ID, [(0, exports.stageOf)(line_host_fixture_js_1.JOB, 'open')]),
    (0, exports.clockStages)(line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.TASK_ID, [
        (0, exports.stageOf)(line_host_fixture_js_1.TASK, 'to_do'),
        (0, exports.stageOf)(line_host_fixture_js_1.TASK, 'doing'),
    ]),
    (0, exports.clockStages)(line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID, [(0, exports.stageOf)(line_host_fixture_js_1.JOB, 'open')]),
];
function clockStagesAuthored(base = (0, time_totals_fixture_js_1.readApp)()) {
    const authored = (0, line_host_fixture_js_1.applied)(base, [...(0, line_host_fixture_js_1.lineHostChain)(base), ...exports.CLOCK_STAGES]);
    authored.package = base.package;
    return authored;
}
let fixture;
function clockStagesRelease() {
    if (!fixture) {
        const authored = clockStagesAuthored();
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
