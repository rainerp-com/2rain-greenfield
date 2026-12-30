"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * GREEN-TAG-1, without a database: a step that opens a record, a move that
 * waits for its own lines, parts and clocks, and more stages for editing.
 * The Customize form, the assistant and the company of the clicked journeys
 * draft the same members; what cannot work is refused before publish.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const opened_record_js_1 = require("../../packages/canonical-model/src/opened-record.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const opened_record_js_2 = require("../../packages/customization/src/opened-record.js");
const opened_record_run_js_1 = require("../../packages/runtime/src/opened-record-run.js");
const returned_unit_setup_js_1 = require("../helpers/returned-unit-setup.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const full = (0, returned_unit_setup_js_1.composeReturnedUnit)();
/** The same company before its first step opens a record or waits. */
const bare = (0, three_in_one_setup_js_1.composeSteps)([
    ...three_in_one_setup_js_1.STEPS,
    ...returned_unit_setup_js_1.RETURNED_UNIT_STEPS.filter((s) => !/ opens custom_| waits/u.test(s.name)),
]);
const targetsOf = (authored) => (0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(authored));
const before = targetsOf(bare.authored);
const memberNamed = (name) => {
    const found = full.changes.filter((c) => name.test(c.name));
    strict_1.default.equal(found.length, 1, `${String(name)}: ${String(found.length)}`);
    return found[0].patch;
};
const parsed = (member) => {
    const result = (0, index_js_1.parseCustomizationPatch)(member);
    strict_1.default.ok(result.status === 'parsed', JSON.stringify(result).slice(0, 600));
    return result.patch;
};
async function assistant(kind, input) {
    const answers = [
        { name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
        { name: index_js_1.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await (0, index_js_1.draftPatchFromRequest)({
        modelId: 'returned-unit-scripted',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
            });
        },
    }, 'Make the change the owner asked for', before);
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 600));
    return result.patch;
}
/** What a browser submits for one rendered form, with `set` chosen. */
function submitted(html, set) {
    const form = {};
    for (const [, name, value] of html.matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)">/gu))
        form[name] = value;
    for (const [, name, options] of html.matchAll(/<select name="([^"]*)">(.*?)<\/select>/gu)) {
        const all = [
            ...options.matchAll(/<option value="([^"]*)"( selected)?>/gu),
        ];
        form[name] = (all.find((o) => o[2]) ?? all[0])[1];
    }
    for (const [name, value] of Object.entries(set)) {
        strict_1.default.ok(html.includes(`name="${name}"`), `the form has no ${name}`);
        form[name] = value;
    }
    return form;
}
const { unit, rental, job } = three_in_one_setup_js_1.TYPES;
const { check } = returned_unit_setup_js_1.CHECK_TYPES;
(0, node_test_1.default)('the form, the assistant and the company draft the same opened record', async () => {
    const wanted = memberNamed(/^\/\^Return\/u opens /u);
    const target = before.openedRecords.find((t) => t.operation === wanted.operation && t.opens.id === (0, three_in_one_setup_js_1.entity)(check));
    const html = (0, customize_screen_js_1.openedRecordForms)([target]);
    strict_1.default.match(html, /If it cannot be opened, .* is refused and nothing changes/u);
    const key = target.lines.find((l) => /^Questions/u.test(l.fromLabel)).key;
    const form = submitted(html, {
        ...Object.fromEntries(wanted.opens.header.map((c) => [`copy:${c.to}`, c.from])),
        lines: key,
        ...Object.fromEntries(wanted.opens.lines.map.map((c) => [`line ${key}:${c.to}`, c.from])),
        ...Object.fromEntries(wanted.opens.moves.map((m) => [`first:${m}`, 'on'])),
    });
    const choice = (0, customize_screen_js_1.openedRecordSubmission)(form);
    const drafted = parsed((0, index_js_1.draftOpenedRecord)(before.openedRecords, wanted.operation, choice));
    const sorted = (patch) => {
        const { opens, ...rest } = patch;
        const by = (a, b) => a.to.localeCompare(b.to);
        return {
            ...rest,
            opens: { ...opens, header: [...opens.header].sort(by) },
        };
    };
    strict_1.default.deepEqual(sorted(drafted), sorted(wanted));
    strict_1.default.deepEqual(await assistant('addLinkedStep', {
        kind: 'addLinkedStep',
        entity: (0, three_in_one_setup_js_1.entity)(rental),
        action: target.action,
        operation: wanted.operation,
        opens: choice,
    }), drafted);
});
(0, node_test_1.default)('an opened record takes only listed fields, and every required one', () => {
    const target = before.openedRecords.find((t) => t.entityId === (0, three_in_one_setup_js_1.entity)(check) && t.opens.id === (0, three_in_one_setup_js_1.entity)(job));
    const draft = (more) => (0, index_js_1.draftOpenedRecord)(before.openedRecords, target.operation, {
        record: target.opens.id,
        link: target.links[0].id,
        ...more,
    });
    strict_1.default.throws(() => draft({}), /is required on Jobs/u);
    strict_1.default.throws(() => draft({ copies: [{ to: (0, three_in_one_setup_js_1.field)('no_such'), from: (0, three_in_one_setup_js_1.field)('none') }] }), /Copy only from a listed field/u);
    strict_1.default.throws(() => draft({ link: (0, three_in_one_setup_js_1.relation)('no_such') }), /Choose the link of Jobs to Unit checks/u);
    strict_1.default.throws(() => (0, index_js_1.draftOpenedRecord)(before.openedRecords, target.operation, {
        record: (0, three_in_one_setup_js_1.entity)(unit),
        link: target.links[0].id,
    }), /Choose a listed step/u);
});
(0, node_test_1.default)('every step that opens a record passes the compiler’s rule; a broken one is named', () => {
    const definition = (0, three_in_one_setup_js_1.normalized)(full.authored);
    strict_1.default.equal((0, opened_record_js_1.openedRecordsProblem)(definition), null);
    const broken = structuredClone(definition);
    const step = broken.operations.find((o) => o.opens);
    step.opens.links[0].relationId = (0, three_in_one_setup_js_1.relation)('gone');
    strict_1.default.ok((0, opened_record_js_1.openedRecordsProblem)(broken));
});
(0, node_test_1.default)('the approver reads what a step opens, and that taking it off leaves records alone', () => {
    const [from, to] = [(0, three_in_one_setup_js_1.normalized)(bare.authored), (0, three_in_one_setup_js_1.normalized)(full.authored)];
    const said = (0, opened_record_js_2.openedRecordLines)(from, to).join('\n');
    strict_1.default.match(said, /When a person confirms Not usable on a Unit checks, the same confirmation also opens one Jobs record linked to it\./u);
    strict_1.default.match(said, /whose Stage is Fail\./u);
    strict_1.default.match(said, /reads them there, also without a right to read where/u);
    strict_1.default.match(said, /is refused and nothing changes\./u);
    const removals = targetsOf(full.authored).openedRecordRemovals;
    strict_1.default.equal(removals.length, 3);
    strict_1.default.equal((0, index_js_1.draftOpenedRecordRemoval)(removals, removals[0].operation).remove, true);
    strict_1.default.match((0, opened_record_js_2.openedRecordLines)(to, from).join('\n'), /no longer opens a Jobs record\. Records already opened stay\./u);
});
(0, node_test_1.default)('the owner reads until when the opened record has the unit, and when nobody has it', () => {
    const [from, to] = [(0, three_in_one_setup_js_1.normalized)(bare.authored), (0, three_in_one_setup_js_1.normalized)(full.authored)];
    const said = (0, opened_record_js_2.openedRecordLines)(from, to).join('\n');
    strict_1.default.match(said, /until it is cancelled, archived or in a stage from which no action leads on\. A last stage with an action such as “Reopen” keeps it until the record is archived\./u);
    const nobody = /The Unit checks record does not have the Fleet units that came back until an action of the Unit checks record takes it: until then, unless another record has it,/u;
    strict_1.default.doesNotMatch(said, nobody);
    const without = structuredClone(to);
    for (const { opens } of without.operations)
        if (opens)
            delete opens.moves;
    strict_1.default.match((0, opened_record_js_2.openedRecordLines)(from, without).join('\n'), nobody);
});
(0, node_test_1.default)('the form and the assistant draft the same waits for lines, parts and clocks', async () => {
    const guards = before.guardMoves;
    const waits = async (type, action, name, choice) => {
        const target = guards.find((g) => g.entityId === (0, three_in_one_setup_js_1.entity)(type));
        const wanted = memberNamed(name);
        const requires = (0, customize_screen_js_1.ownWorkSubmission)(target, choice);
        strict_1.default.deepEqual(parsed({ kind: 'guardMove', entity: (0, three_in_one_setup_js_1.entity)(type), action, requires }), wanted);
        const { kind, ...rest } = requires;
        strict_1.default.deepEqual(await assistant('guardMove', {
            kind: 'guardMove',
            entity: (0, three_in_one_setup_js_1.entity)(type),
            action: target.moves.find((m) => m.label === action).operationId,
            [String(kind)]: kind === 'linesIn' ? rest : true,
        }), wanted);
        return (0, customize_screen_js_1.ownWorkForms)(target).join('');
    };
    await waits(job, 'Return unit to service', /waits: partsTaken/u, {
        requires: 'partsTaken',
    });
    await waits(job, 'Return unit to service', /waits: clocksStopped/u, {
        requires: 'clocksStopped',
    });
    const table = guards
        .find((g) => g.entityId === (0, three_in_one_setup_js_1.entity)(check))
        .lineAnswers.find((t) => t.label === 'Answers');
    const stage = table.choices.find((c) => c.label === 'Stage');
    const html = await waits(check, 'Ready', /^Ready waits for Stage/u, {
        requires: 'linesIn',
        lines: table.relationId,
        field: stage.fieldId,
        when: table.flags.find((f) => f.label === 'Must pass').fieldId,
        ...Object.fromEntries(stage.options
            .filter((o) => ['Pass', 'Not applicable'].includes(o.label))
            .map((o) => [`answer:${o.id}`, 'on'])),
    });
    strict_1.default.match(html, /Only lines marked Must pass/u);
    // A type nobody clocks in on, or without parts, is not offered the rule.
    const none = guards.find((g) => g.entityId === (0, three_in_one_setup_js_1.entity)(check));
    strict_1.default.equal((0, customize_screen_js_1.ownWorkSubmission)(none, { requires: 'partsTaken' }), null);
    strict_1.default.equal((0, customize_screen_js_1.ownWorkSubmission)(none, { requires: 'clocksStopped' }), null);
});
(0, node_test_1.default)('the form and the assistant open the same further stage for editing', async () => {
    const targets = before.editStages;
    const target = targets.find((t) => t.entity === (0, three_in_one_setup_js_1.entity)(check));
    strict_1.default.deepEqual(target.open, ['New']);
    // Ready, Usable with a note and Not usable are ends: they stay closed.
    strict_1.default.deepEqual(target.stages, ['Being checked']);
    const form = submitted((0, customize_screen_js_1.editStageForms)([target]), {
        'edit:Being checked': '1',
    });
    const member = parsed((0, index_js_1.draftEditStages)(targets, target.entity, (0, customize_screen_js_1.editStagesSubmission)(form)));
    strict_1.default.deepEqual(await assistant('extendLifecycle', member), member);
    strict_1.default.throws(() => (0, index_js_1.draftEditStages)(targets, target.entity, ['Ready']), /Tick at least one of these stages of Unit checks: Being checked\./u);
    // An order that needs an approval is not offered.
    strict_1.default.ok(!targets.some((t) => t.entity === (0, three_in_one_setup_js_1.entity)(rental)));
    strict_1.default.match((0, index_js_1.editStageSentences)((0, three_in_one_setup_js_1.normalized)((0, three_in_one_setup_js_1.composeSteps)(three_in_one_setup_js_1.STEPS).authored), (0, three_in_one_setup_js_1.normalized)(full.authored)).join('\n'), /^Jobs and its lines can also be edited while it is Unit in repair\./u);
});
(0, node_test_1.default)('why no first move can be made: one true sentence for each reason, and never a stage or a right that is not it', () => {
    const say = (...outcomes) => (0, opened_record_run_js_1.firstMoveRefusal)('Unit checks', outcomes.map((outcome) => ({
        operationId: 'one',
        outcome,
        linked: 'Send to repair',
    })));
    strict_1.default.match(say('wrongState', 'wrongState'), /in a stage none of the first/u);
    strict_1.default.match(say('wrongState', 'needsApproval'), /needs an approval for “Send/u);
    strict_1.default.match(say('needsApproval', 'permission'), /^You need permission for “S/u);
    strict_1.default.match(say('wrongState', 'unavailable'), /cannot be found, or you may/u);
    strict_1.default.match(say('linkEmpty'), /the new Unit checks record has none/u);
    strict_1.default.match(say('notNamed'), /a person confirms on the record's page/u);
    // An outcome this sentence does not know names no reason of its own.
    for (const outcome of ['refused', 'rule', 'stale', 'notStarted', 'later'])
        strict_1.default.equal(say('wrongState', outcome), 'Its first move also does “Send to repair” on the record it links to, which is not possible there now. Open that record to see why.');
    strict_1.default.equal(say(), 'None of the first moves of Unit checks can be made now.');
});
