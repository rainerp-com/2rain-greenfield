"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * OWNER-REPAIR-1: a record page's task is refused while a section it uses is
 * unread, and only then. Clocking in shows and sends nothing from a section,
 * so a person who may not read the lines still clocks in; a task that works
 * on the lines is refused as before.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const action = (over = {}) => ({
    actionId: 'northstar.app:action.custom_jobs_clock_in',
    label: 'Clock in as {timeClock.myName}',
    description: 'Record that you start work on this Jobs now.',
    orderKey: 1,
    conditions: [
        {
            value: { source: 'timeClock', field: 'myOpenEntryId' },
            operator: 'equals',
            compare: null,
        },
    ],
    inputs: [],
    steps: [
        {
            stepId: 'northstar.app:step.custom_jobs_clock_in',
            bindings: [
                {
                    path: ['recordId'],
                    value: { source: 'record', field: 'recordId' },
                },
            ],
        },
    ],
    ...over,
});
const selected = {
    source: 'selected',
    datasetId: 'northstar.app:dataset.lines',
    field: 'recordId',
};
(0, node_test_1.default)('a task uses the record’s sections only when it shows or sends something from one', () => {
    strict_1.default.equal((0, surface_composition_js_1.taskUsesSections)(action()), false);
    for (const [what, over] of Object.entries({
        'a dataset': { datasetId: 'northstar.app:dataset.lines' },
        rows: { rows: { datasetId: 'northstar.app:dataset.lines' } },
        'stock figures': { stockImpacts: [{}] },
        'a summary of the line': { presentation: { task: {} } },
        'a condition on the line': {
            conditions: [{ value: selected, operator: 'notEquals', compare: null }],
        },
        'the line as input': {
            steps: [{ bindings: [{ path: ['recordId'], value: selected }] }],
        },
    }))
        strict_1.default.equal((0, surface_composition_js_1.taskUsesSections)(action(over)), true, what + ' would be used unread');
});
/** Review N1: a task that binds no line may still post every line. */
(0, node_test_1.default)('only a task made of clock operations runs while a section is unread', () => {
    const clock = 'northstar.app:operation.custom_jobs_clock_in';
    const other = 'northstar.app:operation.custom_jobs_update';
    const operations = [
        { operationId: clock, timeClock: { operation: 'clockIn' } },
        { operationId: other },
    ];
    const steps = (...ids) => ({
        steps: ids.map((targetId) => ({ operation: { targetId }, bindings: [] })),
    });
    const runs = (over) => (0, surface_composition_js_1.taskRunsWithoutSections)(action(over), operations);
    strict_1.default.equal(runs(steps(clock)), true);
    strict_1.default.equal(runs(steps(other)), false);
    strict_1.default.equal(runs(steps(clock, other)), false, 'one step is no clock step');
    strict_1.default.equal(runs(steps()), false);
    strict_1.default.equal(runs(steps('northstar.app:operation.unknown')), false);
    strict_1.default.equal(runs({ ...steps(clock), datasetId: 'northstar.app:dataset.lines' }), false);
    // Every built-in task: none is a clock task, so each stays refused.
    const app = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const tasks = app.surfaces
        .flatMap((surface) => surface.composition?.actions ?? [])
        .filter((task) => task.steps.length > 0);
    strict_1.default.ok(tasks.length > 50);
    strict_1.default.deepEqual(tasks
        .filter((task) => (0, surface_composition_js_1.taskRunsWithoutSections)(task, app.operations))
        .map((task) => task.label), []);
});
(0, node_test_1.default)('a task names the person, never the raw word', () => {
    const data = { timeClock: { name: 'Terry Tech', entries: [] } };
    strict_1.default.equal((0, surface_composition_js_1.taskLabel)(action(), data), 'Clock in as Terry Tech');
    strict_1.default.equal((0, surface_composition_js_1.taskLabel)(action(), null), 'Clock in as me');
});
