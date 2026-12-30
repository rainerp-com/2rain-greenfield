"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CLOCK-FIX-1: where a clock may start, as the form, the assistant, the
 * approver and the compiler see it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const clock_stages_js_1 = require("../../packages/canonical-model/src/clock-stages.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const clock_stages_fixture_js_1 = require("../helpers/clock-stages-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const CLOCKED = [...(0, line_host_fixture_js_1.withClocks)(base, line_host_fixture_js_1.lineTypes, [line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID]), clock_stages_fixture_js_1.TASK_DONE];
const run = (more) => customization.applyCustomizationPatches(base, [...CLOCKED, ...more]);
const authored = (...more) => {
    const applied = run(more);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied.authored;
};
const refused = (...more) => {
    const outcome = run(more);
    strict_1.default.equal(outcome.status, 'refused');
    return outcome.message;
};
const clockIn = (design, entityId) => design.operations.find((one) => one.timeClock?.operation === 'clockIn' &&
    one.timeClock.entityId === entityId).timeClock;
const targetsOf = (design) => customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(structuredClone(design)));
const RULES = clock_stages_fixture_js_1.CLOCK_STAGES.slice(1);
const ONLY_OPEN = (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.JOB_ID, [(0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.JOB, 'open')]);
(0, node_test_1.default)('the rule stands on Clock in alone, and taken off it leaves the same bytes', () => {
    const plain = authored();
    const ruled = authored(...RULES);
    strict_1.default.deepEqual(clockIn(ruled, line_host_fixture_js_1.TASK_ID).stages.map((one) => one.entityId), [line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID]);
    const without = (design) => JSON.stringify(design, (key, value) => key === 'stages' ? undefined : value);
    strict_1.default.equal(without(ruled), without(plain), 'something else changed');
    const off = authored(...RULES, (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID, []), (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.JOB_ID, []), (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.TASK_ID, []));
    strict_1.default.equal(JSON.stringify(off), JSON.stringify(plain));
});
(0, node_test_1.default)('only a design with the rule asks for the new reader', () => {
    const floors = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(structuredClone(design)));
    strict_1.default.ok(floors(authored(ONLY_OPEN)).includes(clock_stages_js_1.CLOCK_STAGE_OPERATION_READER), 'an older program would open this release and drop the rule');
    strict_1.default.ok(!floors(authored()).includes(clock_stages_js_1.CLOCK_STAGE_OPERATION_READER));
});
(0, node_test_1.default)('a stage in which the record is over is not offered and is refused', () => {
    const offers = targetsOf(authored()).clockStagesOffers;
    const names = offers.map((one) => [
        one.label,
        one.ofLabel,
        one.states.map((state) => state.label).join(),
    ]);
    strict_1.default.deepEqual(names.sort((a, b) => a.join().localeCompare(b.join())), [
        ['Job', 'Job', 'Open,Paused'],
        // OPENED-FILLS-1: time on the job can go on its open tasks.
        ['Job', 'Tasks', 'To do,Doing,Done'],
        ['Tasks', 'Job', 'Open,Paused'],
        // A line's stages carry no mark, so its last one is not told as over.
        ['Tasks', 'Tasks', 'To do,Doing,Done'],
    ]);
    strict_1.default.match(refused((0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.JOB_ID, [(0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.JOB, 'closed')])), /At Closed the work on Job is over: it is marked as finished and no action leads on from it/u);
    // An action marked as cancelling later on may not leave such a stage behind.
    const design = authored((0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.JOB_ID, [(0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.JOB, 'open'), (0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.JOB, 'paused')]));
    strict_1.default.equal((0, clock_stages_js_1.clockStagesProblem)(design), null);
    for (const machine of design.stateMachines)
        for (const move of machine.transitions)
            if (move.label === 'Pause')
                move.meaning = 'cancels';
    strict_1.default.match((0, clock_stages_js_1.clockStagesProblem)(design)?.rule ?? '', /At Paused the work on Job is over/u);
});
(0, node_test_1.default)('what cannot be said is refused in words', () => {
    strict_1.default.match(refused((0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.TOOL_ID, [(0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.TASK, 'to_do')])), /Choose the stages of Job, or of the record it is a line of/u);
    strict_1.default.match(refused((0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.JOB_ID, [(0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.TASK, 'to_do')])), /Choose each stage once, from the stages of Job: Open, Paused\./u);
    strict_1.default.match(refused((0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.JOB_ID, [])), /Job has no such rule to take off\./u);
    strict_1.default.match(refused(ONLY_OPEN, ONLY_OPEN), /People can already clock in on Job only at these stages\./u);
});
(0, node_test_1.default)('the compiler refuses the rule anywhere but on Clock in, and stages of another record', () => {
    const design = authored(ONLY_OPEN);
    const { stages } = clockIn(design, line_host_fixture_js_1.JOB_ID);
    const out = design.operations.find((one) => one.timeClock?.operation === 'clockOut' &&
        one.timeClock.entityId === line_host_fixture_js_1.JOB_ID);
    out.timeClock = { ...out.timeClock, stages };
    strict_1.default.match((0, clock_stages_js_1.clockStagesProblem)(design)?.rule ?? '', /belong to Clock in alone/u, 'clocking out can be made to ask for a stage');
    const other = authored(ONLY_OPEN);
    clockIn(other, line_host_fixture_js_1.JOB_ID).stages = clockIn(authored(...RULES), line_host_fixture_js_1.TASK_ID).stages;
    strict_1.default.match((0, clock_stages_js_1.clockStagesProblem)(other)?.rule ?? '', /of the record people/u);
});
(0, node_test_1.default)('the approver reads where a clock may start, that it always stops, and of a new stage left out', () => {
    const lines = (from, to) => JSON.stringify(customization.renderReleaseDiff({
        diff: { changes: [] },
        from: from,
        storage: [],
        to: to,
    }));
    const plain = authored();
    const ruled = authored(...RULES);
    const read = lines(plain, ruled);
    for (const sentence of [
        'People can clock in on Job only while it is Open.',
        'People can clock in on Tasks only while it is To do or Doing.',
        'People can clock in on Tasks only while its Job is Open.',
        'Clock out is always possible. A clock that is running when the record moves on keeps running until its person stops it.',
    ])
        strict_1.default.ok(read.includes(sentence), `${sentence}\n---\n${read}`);
    strict_1.default.match(lines(ruled, plain), /People can clock in on Job at every stage again at which its work is not over\./u);
    const grown = authored(...RULES, customization.CustomizationPatchSchema.parse({
        kind: 'extendLifecycle',
        entity: line_host_fixture_js_1.JOB_ID,
        states: [{ label: 'Waiting' }],
        transitions: [
            { label: 'Wait', from: 'Open', to: 'Waiting' },
            { label: 'Go on', from: 'Waiting', to: 'Open' },
        ],
    }));
    strict_1.default.match(lines(ruled, grown), /People cannot clock in on Job at the new stage Waiting of Job: only chosen stages let a clock start\./u);
});
(0, node_test_1.default)('the form and the assistant propose the same change', async () => {
    const targets = targetsOf(authored());
    const offer = targets.clockStagesOffers.find((one) => one.entityId === line_host_fixture_js_1.TASK_ID && one.of === line_host_fixture_js_1.JOB_ID);
    const input = customization.changeKindFormInput(index_js_2.clockStagesKind, offer, {
        [`states:${(0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.JOB, 'open')}`]: 'yes',
    });
    strict_1.default.deepEqual(input, RULES[2]);
    const [built] = customization.changeKindMembers(index_js_2.clockStagesKind, input, targets);
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareClockStages'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let asked = 0;
    const drafted = await customization.draftPatchFromRequest({
        modelId: 'clock-stages',
        next: () => {
            const answer = answers[asked++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
            });
        },
    }, 'People may only clock in on a task while its job is open', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 400));
    strict_1.default.deepEqual(drafted.patch, built);
});
