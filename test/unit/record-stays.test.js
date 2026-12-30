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
 * EVERY-LINKED-1, without a database: which stages are behind an action, where
 * a rule may stay, and that the form, the assistant and the approver know the
 * same rule. A design without it compiles as before.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const filtered_aggregates_js_1 = require("../../packages/canonical-model/src/filtered-aggregates.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const record_stays_js_1 = require("../../packages/canonical-model/src/record-stays.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const workflows_js_1 = require("../../packages/compiler/src/workflows.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const record_stays_js_2 = require("../../packages/postgres-provider/src/record-stays.js");
const record_stays_fixture_js_1 = require("../helpers/record-stays-fixture.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const parsed = (change) => customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(change));
const outcomeOf = (on, ...changes) => customization.applyCustomizationPatches(on, changes.map(parsed));
const applied = (on, ...changes) => {
    const outcome = outcomeOf(on, ...changes);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    return outcome.authored;
};
const definition = (of) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(of));
const without = applied(base, record_stays_fixture_js_1.types, record_stays_fixture_js_1.step);
const full = applied(without, record_stays_fixture_js_1.rule, record_stays_fixture_js_1.lineRule);
const machineOf = (of, type) => of.stateMachines.find((m) => m.entity.targetId === (0, record_stays_fixture_js_1.entity)(type));
const closing = (of) => machineOf(of, record_stays_fixture_js_1.JOB).transitions.find((t) => t.label === 'Close');
const state = (name) => `${record_stays_fixture_js_1.NS}:state.${record_stays_fixture_js_1.JOB}_${name}`;
(0, node_test_1.default)('the stages behind an action are those the record comes to by it alone', () => {
    const machine = machineOf(definition(full), record_stays_fixture_js_1.JOB);
    const move = (label) => machine.transitions.find((t) => t.label === label);
    strict_1.default.deepEqual((0, record_stays_js_1.stagesBehind)(machine, move('Close')), [
        state('closed'),
        state('invoiced'),
    ]);
    strict_1.default.deepEqual((0, record_stays_js_1.stagesBehind)(machine, move('Drop')), [state('dropped')]);
    // Back to the first stage finishes nothing.
    strict_1.default.deepEqual((0, record_stays_js_1.stagesBehind)(machine, move('Take back')), []);
});
(0, node_test_1.default)('it compiles beside the condition, on its own reader; without it no byte changes', () => {
    const compiled = (0, move_condition_js_1.compiledMoveConditions)(definition(full), machineOf(definition(full), record_stays_fixture_js_1.JOB), closing(definition(full)));
    strict_1.default.ok(move_condition_js_1.CompiledMoveConditions.safeParse(compiled).success);
    strict_1.default.deepEqual(compiled.map((c) => 'stays' in c && c.stays), [0, 1].map(() => ({
        stateFieldId: `${record_stays_fixture_js_1.NS}:derived_state_field.machine.${record_stays_fixture_js_1.JOB}`,
        stateIds: [state('closed'), state('invoiced')],
    })));
    strict_1.default.ok((0, record_stays_js_1.declaresStays)(definition(full)));
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(definition(full)).includes(record_stays_js_1.STAYS_FINISHED_OPERATION_READER));
    const loose = applied(without, {
        ...record_stays_fixture_js_1.rule,
        requires: { ...record_stays_fixture_js_1.rule.requires, stays: undefined },
    });
    strict_1.default.ok(!(0, record_stays_js_1.declaresStays)(definition(loose)));
    strict_1.default.ok(!JSON.stringify(definition(loose)).includes('"stays":'));
    const operations = [{ operationId: 'x', effect: { conditions: compiled } }];
    strict_1.default.equal((0, record_stays_js_2.staysOf)(operations, (0, record_stays_fixture_js_1.entity)(record_stays_fixture_js_1.TASK)).length, 1);
    strict_1.default.equal((0, record_stays_js_2.staysOf)(operations, (0, record_stays_fixture_js_1.entity)(record_stays_fixture_js_1.CHECK)).length, 1);
    strict_1.default.equal((0, record_stays_js_2.staysOf)(operations, (0, record_stays_fixture_js_1.entity)(record_stays_fixture_js_1.JOB)).length, 0);
});
(0, node_test_1.default)('only where it can be kept: not with a warning, not towards the first stage, not over records the system makes', () => {
    const refused = (change) => JSON.stringify(outcomeOf(without, change));
    strict_1.default.match(refused({ ...record_stays_fixture_js_1.rule, otherwise: 'warn' }), /only warns, so nothing can be kept so afterwards/u);
    strict_1.default.match(refused({ ...record_stays_fixture_js_1.rule, action: 'Take back' }), /leads to the first stage, so Job is not finished by it/u);
    // The compiler asks again, also when the writer came after the rule.
    const design = definition(full);
    const guardable = (0, workflows_js_1.guardableMachineIds)(design);
    strict_1.default.equal((0, move_condition_js_1.moveConditionProblem)(design, guardable, () => (0, filtered_aggregates_js_1.directlyWrittenEntityIds)(design)), null);
    strict_1.default.match((0, move_condition_js_1.moveConditionProblem)(design, guardable, () => new Set([(0, record_stays_fixture_js_1.entity)(record_stays_fixture_js_1.TASK)]))
        .rule, /the system itself makes or moves/u);
    const taskMachine = String(machineOf(design, record_stays_fixture_js_1.TASK).machineId);
    strict_1.default.match((0, move_condition_js_1.moveConditionProblem)(design, new Set([...guardable].filter((id) => id !== taskMachine))).rule, /the system itself makes or moves/u);
});
const targets = customization.customizationTargets(definition(without));
const target = targets.guardMoves.find((t) => t.entityId === (0, record_stays_fixture_js_1.entity)(record_stays_fixture_js_1.JOB));
async function assistant(chosen) {
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['guardMove'] },
        },
        {
            name: customization.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'guardMove',
                entity: (0, record_stays_fixture_js_1.entity)(record_stays_fixture_js_1.JOB),
                action: target.moves.find((m) => m.label === 'Close').operationId,
                ...chosen,
            },
        },
    ];
    const drafted = await customization.draftPatchFromRequest({
        modelId: 'record-stays-scripted',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
            });
        },
    }, 'Close a job only when every task is done, and keep it so', targets);
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 600));
    return drafted.patch;
}
(0, node_test_1.default)('the form and the assistant draft the same rules, and say that none at all does not block', async () => {
    const html = (0, customize_screen_js_1.ownWorkForms)(target).join('');
    strict_1.default.match(html, /A Job without any Task record may still go ahead/u);
    strict_1.default.match(html, /name="stays" value="yes"> Keep it so: once a Job/u);
    const done = `${record_stays_fixture_js_1.NS}:state.${record_stays_fixture_js_1.TASK}_done`;
    const linked = (0, customize_screen_js_1.ownWorkSubmission)(target, {
        requires: 'linkedHereIn',
        linkedHere: (0, record_stays_fixture_js_1.relation)(`${record_stays_fixture_js_1.TASK}_job`),
        [`stage:${done}`]: 'on',
        whenNone: 'allow',
        stays: 'yes',
    });
    strict_1.default.deepEqual(linked, record_stays_fixture_js_1.rule.requires);
    strict_1.default.deepEqual(await assistant({
        linkedHereIn: {
            link: (0, record_stays_fixture_js_1.relation)(`${record_stays_fixture_js_1.TASK}_job`),
            states: [done],
            whenNone: 'allow',
            stays: true,
        },
    }), record_stays_fixture_js_1.rule);
    const { kind: _kind, ...lines } = record_stays_fixture_js_1.lineRule.requires;
    void _kind;
    const passed = `${record_stays_fixture_js_1.NS}:state.${record_stays_fixture_js_1.CHECK}_passed`;
    strict_1.default.deepEqual((0, customize_screen_js_1.ownWorkSubmission)(target, {
        requires: 'linesIn',
        lines: lines.lines,
        field: lines.field,
        [`answer:${passed}`]: 'on',
        whenNone: 'allow',
        stays: 'yes',
    }), record_stays_fixture_js_1.lineRule.requires);
    strict_1.default.deepEqual(await assistant({ linesIn: lines }), record_stays_fixture_js_1.lineRule);
});
(0, node_test_1.default)('the approver reads what stays, and an action that goes round it', () => {
    const said = (from, to) => (0, guard_move_js_1.moveConditionLines)(definition(from), definition(to)).join('\n');
    const words = said(without, full);
    strict_1.default.match(words, /And it stays so: while a Job is in the stage this leads to, or in one it can only come to from there, a Task record that is not can no longer be added, reopened, brought back or linked to it, by anybody\./u);
    strict_1.default.doesNotMatch(words, /can still be added or reopened afterwards/u);
    strict_1.default.match(words, /One that was open before can still be corrected and/u);
    const round = structuredClone(definition(full));
    const machine = machineOf(round, record_stays_fixture_js_1.JOB);
    machine.transitions.push({
        ...closing(round),
        conditions: undefined,
        label: 'Force close',
        transitionId: `${record_stays_fixture_js_1.NS}:transition.${record_stays_fixture_js_1.JOB}_force_close`,
    });
    strict_1.default.match((0, guard_move_js_1.moveConditionLines)(definition(full), round).join('\n'), /“Force close” on Job leads to the same stage and does not look, so an unfinished one can still stand there\./u);
});
