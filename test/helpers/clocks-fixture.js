"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STEP_PRICE = exports.WORK_STEP_PRICE = exports.TASK_AMOUNT_OPEN = exports.TASK_AMOUNT = exports.TASK_PRICES = exports.releaseOf = exports.REPAIR_CHOICES = exports.repairBefore = exports.start = exports.WORK_LEFT = exports.WORK_HOURS = exports.STEP_WORK = exports.SHIFT = exports.STEP = exports.WORK = exports.DAY = void 0;
exports.repairAuthored = repairAuthored;
exports.fabricationAuthored = fabricationAuthored;
exports.tasksWithAmount = tasksWithAmount;
/**
 * CLOCKS-1: two shops on the platform's own parts. The repair shop is the
 * job with tasks of line-host-fixture.ts with a Work day: the day starts with
 * the first clock on a job, End the day asks. The fabrication shop has Works
 * and Steps, two record types of their own, and a Shift: End the day ends the
 * clock on a step too. In both a person may name what they do. The words are
 * test words only.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const line_host_fixture_js_1 = require("./line-host-fixture.js");
const time_totals_fixture_js_1 = require("./time-totals-fixture.js");
const NS = 'northstar.app';
exports.DAY = 'custom_work_day';
exports.WORK = 'custom_work';
exports.STEP = 'custom_step';
exports.SHIFT = 'custom_shift';
exports.STEP_WORK = `${NS}:relation.${exports.STEP}_work`;
exports.WORK_HOURS = `${NS}:field.${exports.WORK}_hours_on_steps`;
exports.WORK_LEFT = `${NS}:field.${exports.WORK}_hours_left`;
const entity = (local) => `${NS}:entity.${local}`;
const field = (local, name = 'name') => `${NS}:field.${local}_${name}`;
const named = (label) => (0, line_host_fixture_js_1.patch)({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const start = (local, name, jobAtEnd) => (0, line_host_fixture_js_1.patch)({
    kind: 'declareClockStart',
    entity: entity(local),
    ...(name && { wordsField: field(local, name) }),
    ...(jobAtEnd && { jobAtEnd }),
});
exports.start = start;
const day = (local) => [
    (0, line_host_fixture_js_1.patch)({ kind: 'declareDayClock', entity: entity(local) }),
    (0, line_host_fixture_js_1.patch)({ kind: 'declareTimeCorrections', entity: entity(local) }),
];
const repairBefore = (base) => [
    ...(0, line_host_fixture_js_1.lineHostChain)(base),
    (0, line_host_fixture_js_1.patch)({ kind: 'declareTimeCorrections', entity: line_host_fixture_js_1.TASK_ID }),
    named('Work day'),
    ...day(exports.DAY),
];
exports.repairBefore = repairBefore;
exports.REPAIR_CHOICES = [
    (0, exports.start)(exports.DAY, 'name', 'asks'),
    (0, exports.start)(line_host_fixture_js_1.TASK, 'description'),
];
function repairAuthored(base = (0, time_totals_fixture_js_1.readApp)()) {
    const authored = (0, line_host_fixture_js_1.applied)(base, [...(0, exports.repairBefore)(base), ...exports.REPAIR_CHOICES]);
    authored.package = base.package;
    return authored;
}
/** The parts of a fabrication shop; `rule`: with the two choices. */
function fabricationAuthored(rule = true, base = (0, time_totals_fixture_js_1.readApp)()) {
    const types = [
        (0, line_host_fixture_js_1.patch)({
            kind: 'addRecordType',
            label: 'Work',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Planned hours', type: 'decimal', scale: 2 },
            ],
        }),
        (0, line_host_fixture_js_1.patch)({
            kind: 'addRecordType',
            label: 'Step',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Price', type: 'decimal', scale: 2 },
            ],
        }),
        (0, line_host_fixture_js_1.patch)({
            kind: 'addLink',
            entity: entity(exports.STEP),
            label: 'Work',
            target: entity(exports.WORK),
            required: true,
        }),
    ];
    const typed = (0, line_host_fixture_js_1.applied)(base, types);
    const drafted = (0, index_js_2.draftTimeEntries)(typed, { entityId: entity(exports.STEP) });
    const authored = (0, line_host_fixture_js_1.applied)(base, [
        ...types,
        ...drafted.map((one) => (0, line_host_fixture_js_1.patch)(one)),
        (0, line_host_fixture_js_1.patch)({ kind: 'declareTimeCorrections', entity: entity(exports.STEP) }),
        (0, line_host_fixture_js_1.total)(entity(exports.STEP), {
            label: 'Hours',
            showOn: ['page', 'list'],
            source: { kind: 'timeEntries' },
        }),
        (0, line_host_fixture_js_1.total)(entity(exports.WORK), {
            label: 'Hours on steps',
            showOn: ['page', 'list'],
            relationId: exports.STEP_WORK,
            aggregandFieldId: field(exports.STEP, 'hours'),
        }),
        (0, line_host_fixture_js_1.total)(entity(exports.WORK), {
            label: 'Hours left',
            showOn: ['page', 'list'],
            scale: 2,
            expression: {
                kind: 'arithmetic',
                operator: 'subtract',
                left: {
                    kind: 'field',
                    fieldId: field(exports.WORK, 'planned_hours'),
                },
                right: { kind: 'value', label: 'Hours on steps' },
            },
        }, 'derivedTotal'),
        named('Shift'),
        ...day(exports.SHIFT),
        ...(rule ? [(0, exports.start)(exports.SHIFT, 'name', 'ends'), (0, exports.start)(exports.STEP, 'name')] : []),
    ]);
    authored.package = base.package;
    return authored;
}
const releaseOf = (authored) => (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
exports.releaseOf = releaseOf;
// ---- Prices that are worked out (review B1) ----------------------------------
const number = (on, label) => (0, line_host_fixture_js_1.patch)({
    kind: 'addField',
    entity: entity(on),
    field: { label, type: 'decimal', scale: 2 },
});
const read = (fieldId) => ({ kind: 'field', fieldId });
const times = (left, right) => ({
    kind: 'arithmetic',
    operator: 'multiply',
    left,
    right,
});
const worked = (on, name, expression, empty = {}) => (0, line_host_fixture_js_1.patch)({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(on),
    value: {
        kind: 'derived',
        fieldId: field(on, name),
        expression,
        ...(Object.keys(empty).length && {
            absentAs: Object.entries(empty).map(([id, value]) => ({
                fieldId: field(on, id),
                value,
            })),
        }),
    },
});
/** Price x Quantity on a task; an empty price counts as 45.00. */
exports.TASK_PRICES = ['Price', 'Quantity', 'Amount'].map((label) => number(line_host_fixture_js_1.TASK, label));
exports.TASK_AMOUNT = worked(line_host_fixture_js_1.TASK, 'amount', times(read(field(line_host_fixture_js_1.TASK, 'price')), read(field(line_host_fixture_js_1.TASK, 'quantity'))), { price: '45', quantity: '1' });
/** The same without a word on what an empty one counts as: no value. */
exports.TASK_AMOUNT_OPEN = worked(line_host_fixture_js_1.TASK, 'amount', times(read(field(line_host_fixture_js_1.TASK, 'price')), read(field(line_host_fixture_js_1.TASK, 'quantity'))));
/** The price of a step is what its work says a step costs. */
exports.WORK_STEP_PRICE = number(exports.WORK, 'Price per step');
exports.STEP_PRICE = worked(exports.STEP, 'price', {
    kind: 'path',
    relationIds: [exports.STEP_WORK],
    fieldId: field(exports.WORK, 'price_per_step'),
});
/** The repair shop with that amount, its day rule, and no named work. */
function tasksWithAmount(base = (0, time_totals_fixture_js_1.readApp)()) {
    const authored = (0, line_host_fixture_js_1.applied)(base, [
        ...(0, exports.repairBefore)(base),
        exports.REPAIR_CHOICES[0],
        ...exports.TASK_PRICES,
        exports.TASK_AMOUNT,
    ]);
    authored.package = base.package;
    return authored;
}
