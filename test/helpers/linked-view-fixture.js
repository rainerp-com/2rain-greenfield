"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.linkedViews = exports.viewId = exports.MONTHLY = exports.OPEN_TASKS = exports.linkedTypes = exports.TERMS = exports.PROGRESS = exports.DELIVERY_HIRE = exports.TASK_JOB = exports.stageOf = exports.listOf = exports.entityOf = exports.DELIVERY = exports.HIRE = exports.TASK = exports.JOB = void 0;
exports.viewOf = viewOf;
exports.linkedAuthored = linkedAuthored;
exports.linkedRelease = linkedRelease;
/**
 * SMALL-GAPS-271: lists cut by the record their rows link to, in two trades.
 * A workshop's tasks link to a job with stages; a hire firm's deliveries link
 * to a hire with stages and a choice. The words belong to a test case only.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const line_host_fixture_js_1 = require("./line-host-fixture.js");
const time_totals_fixture_js_1 = require("./time-totals-fixture.js");
const at = (local) => `northstar.app:${local}`;
exports.JOB = 'custom_job';
exports.TASK = 'custom_task';
exports.HIRE = 'custom_hire';
exports.DELIVERY = 'custom_delivery';
const entityOf = (type) => at(`entity.${type}`);
exports.entityOf = entityOf;
const listOf = (type) => at(`surface.${type}_list`);
exports.listOf = listOf;
const stageOf = (type) => at(`derived_state_field.machine.${type}`);
exports.stageOf = stageOf;
exports.TASK_JOB = at(`relation.${exports.TASK}_job`);
exports.DELIVERY_HIRE = at(`relation.${exports.DELIVERY}_hire`);
exports.PROGRESS = at(`field.${exports.TASK}_progress`);
exports.TERMS = at(`field.${exports.HIRE}_terms`);
const recordType = (label, choice) => (0, line_host_fixture_js_1.patch)({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        ...(choice ? [{ type: 'choice', ...choice }] : []),
    ],
});
const lifecycle = (type, states, moves) => (0, line_host_fixture_js_1.patch)({
    kind: 'declareLifecycle',
    entity: (0, exports.entityOf)(type),
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
const linkTo = (from, label, to) => (0, line_host_fixture_js_1.patch)({
    kind: 'addLink',
    entity: (0, exports.entityOf)(from),
    label,
    target: (0, exports.entityOf)(to),
    required: false,
});
exports.linkedTypes = [
    recordType('Job'),
    lifecycle(exports.JOB, ['Draft', 'Open', 'Closed'], [
        ['Open', 'Draft', 'Open'],
        ['Back to draft', 'Open', 'Draft'],
        ['Close', 'Open', 'Closed'],
    ]),
    recordType('Task', { label: 'Progress', options: ['To do', 'Finished'] }),
    linkTo(exports.TASK, 'Job', exports.JOB),
    recordType('Hire', { label: 'Terms', options: ['Weekly', 'Monthly'] }),
    lifecycle(exports.HIRE, ['Booked', 'Out'], [['Hand over', 'Booked', 'Out']]),
    recordType('Delivery'),
    linkTo(exports.DELIVERY, 'Hire', exports.HIRE),
];
/** A saved view of every column of one type's list. */
function viewOf(authored, type, label, filters) {
    const { savedView } = (0, index_js_1.customizationTargets)(authored).lists.find(({ surfaceId }) => surfaceId === (0, exports.listOf)(type));
    return {
        kind: 'saveListView',
        surface: (0, exports.listOf)(type),
        label,
        columns: savedView.columns.map(({ columnId }) => columnId),
        sort: [],
        filters,
    };
}
exports.OPEN_TASKS = 'My open tasks';
exports.MONTHLY = 'Monthly hires';
const viewId = (type, label) => at(`list_view.custom_${type}_list_${label.toLowerCase().replaceAll(' ', '_')}`);
exports.viewId = viewId;
/** Open tasks without those of draft jobs; deliveries of monthly hires. */
const linkedViews = (authored) => [
    (0, line_host_fixture_js_1.patch)(viewOf(authored, exports.TASK, exports.OPEN_TASKS, [
        { field: exports.PROGRESS, value: 'To do' },
        {
            link: exports.TASK_JOB,
            field: (0, exports.stageOf)(exports.JOB),
            values: ['Draft'],
            except: true,
        },
    ])),
    (0, line_host_fixture_js_1.patch)(viewOf(authored, exports.DELIVERY, exports.MONTHLY, [
        { link: exports.DELIVERY_HIRE, field: exports.TERMS, values: ['Monthly'] },
    ])),
    (0, line_host_fixture_js_1.patch)({
        kind: 'addMetricCard',
        label: 'Open tasks',
        surface: (0, exports.listOf)(exports.TASK),
        view: (0, exports.viewId)(exports.TASK, exports.OPEN_TASKS),
    }),
];
exports.linkedViews = linkedViews;
function linkedAuthored(views, base = (0, time_totals_fixture_js_1.readApp)()) {
    const types = (0, line_host_fixture_js_1.applied)(base, exports.linkedTypes);
    const authored = views
        ? (0, line_host_fixture_js_1.applied)(base, [...exports.linkedTypes, ...(0, exports.linkedViews)(types)])
        : types;
    authored.package = base.package;
    return authored;
}
/** The compiled release, with the two views or without. */
function linkedRelease(views = true) {
    const authored = linkedAuthored(views);
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
}
