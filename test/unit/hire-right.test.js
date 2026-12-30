"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HIRE-RIGHT-1, without a database: which stages let a booking for later be
 * made and what is read of it, what an unanswered yes/no is to an owner's
 * rule, and the words of a refused Void or delete.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const booking_binding_schema_js_1 = require("../../packages/canonical-model/src/booking-binding-schema.js");
const formula_validation_js_1 = require("../../packages/canonical-model/src/formula-validation.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const record_hold_js_1 = require("../../packages/canonical-model/src/record-hold.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const formula_validation_js_2 = require("../../packages/runtime/src/formula-validation.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const proof_hire_stock_steps_js_1 = require("../helpers/proof-hire-stock-steps.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const at = proof_hire_stock_steps_js_1.STOCK_STEPS.findIndex(({ name }) => name === 'Stages in which a pump cannot be booked');
/** Booked by name, and no stage stops a booking yet. */
const free = (0, three_in_one_setup_js_1.composeSteps)(proof_hire_stock_steps_js_1.STOCK_STEPS.slice(0, at));
const stage = (local) => `${proof_names_js_1.N}state.${proof_hire_stock_steps_js_1.PUMP}_${local}`;
const offers = () => (0, booking_rules_js_1.bookingRuleTargets)(free.authored);
const block = () => offers().blocks.find((t) => t.resourceEntity === (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP));
const STOPS = ['in_repair', 'lost', 'written_off'].map(stage);
const declare = (later) => (0, booking_rules_js_1.draftResourceBlock)(offers(), {
    kind: 'declareResourceBlock',
    resourceBlock: {
        action: 'declare',
        resourceEntity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP),
        fieldId: block().fields[0].fieldId,
        values: STOPS,
        ...(later && { later }),
    },
});
const applied = (...patches) => (0, three_in_one_setup_js_1.composeSteps)([
    ...proof_hire_stock_steps_js_1.STOCK_STEPS.slice(0, at),
    ...patches.map((patch) => ({ name: 'The rule', draft: () => patch })),
]).authored;
const compiled = (app) => JSON.stringify((0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), app, (0, apply_js_1.customPermissionBindings)(app)));
const sentences = (from, to) => JSON.stringify((0, render_js_1.renderReleaseDiff)({
    diff: { changes: [] },
    storage: [],
    from: (0, index_js_1.normalizeApplicationPackage)(from),
    to: (0, index_js_1.normalizeApplicationPackage)(to),
}));
(0, node_test_1.default)('a stage without a way out is never offered for later; a repair is, also where it can end in one', () => {
    const offered = block().laterValues;
    for (const passes of ['in_repair', 'in_check', 'lost'])
        strict_1.default.ok(offered.includes(stage(passes)), passes);
    strict_1.default.ok(!offered.includes(stage('written_off')), 'written off was offered');
    strict_1.default.throws(() => declare([stage('written_off')]), /“Written off” cannot be booked for later: no action leads out of it/u);
    // "In repair" with an action straight into "Written off" is offered too.
    const scrapped = structuredClone(free.authored);
    const { transitions } = scrapped.stateMachines.find((m) => m.entity.targetId === (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP));
    const written = transitions.find((move) => move.toState.targetId === stage('written_off'));
    transitions.push({
        ...written,
        transitionId: `${proof_names_js_1.N}transition.scrap`,
        fromState: { ...written.fromState, targetId: stage('in_repair') },
    });
    strict_1.default.ok((0, booking_rules_js_1.bookingRuleTargets)(scrapped)
        .blocks.find((t) => t.resourceEntity === (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP))
        .laterValues.includes(stage('in_repair')));
    // And never one that does not stop a booking at all.
    strict_1.default.equal(booking_binding_schema_js_1.BookingResourceBlocks.safeParse({
        fieldId: block().fields[0].fieldId,
        values: [stage('lost')],
        later: [stage('in_repair')],
    }).success, false);
});
(0, node_test_1.default)('the choice adds its key and its reader; without it nothing of the application changes', () => {
    const plain = applied(declare());
    const later = applied(declare([stage('in_repair')]));
    const without = structuredClone(later);
    for (const { booking } of without.operations) {
        const blocks = booking?.resourceBlocks;
        if (!blocks)
            continue;
        strict_1.default.deepEqual(blocks.later, [stage('in_repair')]);
        delete blocks.later;
    }
    strict_1.default.deepEqual(without, plain);
    const reader = `"minimumVersion":${String(booking_js_1.BOOKING_LATER_OPERATION_READER)}`;
    strict_1.default.ok(compiled(later).includes(reader), 'an older program would read it');
    strict_1.default.ok(!compiled(plain).includes(reader));
});
(0, node_test_1.default)('the approver reads what it allows, and the form offers it only where it may be', async () => {
    const from = applied();
    strict_1.default.match(sentences(from, applied(declare([stage('in_repair')]))), /While it is “In repair”, it can still be booked for hours that begin later: whoever books is told that it is “In repair” now, and it is not handed over or exchanged for until that ends\./u);
    strict_1.default.doesNotMatch(sentences(from, applied(declare())), /begin later/u);
    const drafts = [];
    const screen = (submission) => (0, customize_screen_js_1.renderCustomizeScreen)({
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
        }),
        targets: () => Promise.resolve({ bookingRules: offers() }),
        draft: (patch) => {
            drafts.push(patch);
            return Promise.resolve({ status: 'refused', message: 'stop here' });
        },
    }, '/?customize', submission);
    const submit = {
        action: 'draft',
        kind: 'declareResourceBlock',
        resourceEntity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP),
        statusField: block().fields[0].fieldId,
        ...Object.fromEntries(STOPS.map((v) => [`status:${v}`, 'on'])),
    };
    await screen({ ...submit, [`later:${stage('in_repair')}`]: 'on' });
    // The form and the member it drafts say one thing.
    strict_1.default.deepEqual(drafts, [declare([stage('in_repair')])]);
    const gone = await screen({
        ...submit,
        [`later:${stage('written_off')}`]: 'on',
    });
    strict_1.default.match(gone.html, /“Written off” cannot be booked for later/u);
    const loose = await screen({
        ...submit,
        [`later:${stage('in_check')}`]: 'on',
    });
    strict_1.default.match(loose.html, /has to be ticked as one that stops bookings too/u);
    strict_1.default.equal(drafts.length, 1);
});
(0, node_test_1.default)('the assistant drafts the same member from the listed choices, and is told which stages pass', async () => {
    const answers = [
        {
            tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareResourceBlock'] },
        },
        {
            tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'declareResourceBlock',
                resourceBlock: {
                    action: 'declare',
                    resourceEntity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP),
                    fieldId: block().fields[0].fieldId,
                    values: STOPS,
                    later: [stage('in_repair')],
                },
            },
        },
    ];
    const asked = [];
    let turn = 0;
    const proposal = await (0, index_js_2.draftPatchFromRequest)({
        modelId: 'hire-right-scripted',
        next(request) {
            asked.push(JSON.stringify(request));
            const answer = answers[turn++];
            return Promise.resolve({
                text: '',
                toolCalls: [
                    { id: `c${String(turn)}`, input: answer.input, name: answer.tool },
                ],
            });
        },
    }, 'A pump in repair can be booked for next week', (0, index_js_2.customizationTargets)(free.authored));
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.deepEqual(proposal.patch, declare([stage('in_repair')]));
    strict_1.default.ok(asked.join().includes('laterValues'));
});
(0, node_test_1.default)('the list of stages changes and keeps or drops the choice as said', () => {
    const later = applied(declare([stage('in_repair')]));
    const next = (0, booking_rules_js_1.draftResourceStatusChange)((0, booking_rules_js_1.bookingRuleTargets)(later), (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP), {
        fieldId: block().fields[0].fieldId,
        values: STOPS,
    });
    strict_1.default.equal(next.length, 2);
    strict_1.default.equal(next[1].choices?.predicate?.later, undefined);
});
(0, node_test_1.default)('a move into such a stage tells who waits; into another, only where the owner asked', () => {
    const { operations } = applied(declare([stage('in_repair')]));
    const effect = (toStateId) => ({
        kind: 'transitionStateEffect',
        entity: { targetId: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP) },
        stateFieldId: block().fields[0].fieldId,
        toStateId,
    });
    strict_1.default.equal((0, record_hold_js_1.sendsWhereLaterIsBooked)(operations, effect(stage('in_repair'))), true);
    strict_1.default.equal((0, record_hold_js_1.sendsWhereLaterIsBooked)(operations, effect(stage('lost'))), false);
    strict_1.default.equal((0, record_hold_js_1.sendsWhereLaterIsBooked)(operations, {
        ...effect(stage('in_repair')),
        conditions: [{ kind: 'notBooked', otherwise: 'refuse' }],
    }), false);
});
// ---- A yes/no nobody answered ----
const HELD = 'northstar.test:field.held';
const LINK = 'northstar.test:relation.customer';
const MOVE = 'northstar.test:operation.agree';
const own = { schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION, kind: 'field', fieldId: HELD, select: 'value' };
const linked = {
    schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
    kind: 'path',
    relationIds: [LINK],
    fieldId: HELD,
};
const is = (left, value, operator = 'equal') => ({
    schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
    kind: 'comparison',
    operator,
    left,
    right: { schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION, kind: 'literal', scalar: { kind: 'boolean', value } },
});
const not = (term) => ({ schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION, kind: 'not', term });
const of = (kind, ...terms) => ({
    schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
    kind,
    terms,
});
/** Whether the record goes through; `guard` for a rule on an action. */
const passes = (predicate, answer, guard) => (0, formula_validation_js_2.observeValidationRefusals)([
    {
        rule: {
            ruleId: 'r',
            boundOperationIds: [MOVE],
            fieldAnchors: [HELD],
            message: 'No.',
            predicate: predicate,
        },
        watchedFields: { [HELD]: { kind: 'boolean' } },
        paths: [
            {
                relationId: LINK,
                fieldId: HELD,
                fieldType: { kind: 'boolean' },
            },
        ],
        ...(guard && { resultPolicy: 'trueOnly' }),
    },
], {
    operationId: MOVE,
    businessDate: null,
    values: { [HELD]: answer },
    pathValues: { [LINK]: { [HELD]: answer } },
}).length === 0;
(0, node_test_1.default)('a yes/no nobody answered is "not yes" in every rule, of this record and of a linked one', () => {
    for (const guard of [true, false])
        for (const side of [own, linked]) {
            const mustBeYes = is(side, true);
            const mustNotBeYes = [
                is(side, false),
                is(side, true, 'notEqual'),
                not(mustBeYes),
            ];
            strict_1.default.equal(passes(mustBeYes, true, guard), true);
            strict_1.default.equal(passes(mustBeYes, false, guard), false);
            strict_1.default.equal(passes(mustBeYes, null, guard), false, 'a yes/no nobody answered passed for yes');
            for (const rule of mustNotBeYes) {
                strict_1.default.equal(passes(rule, true, guard), false, 'a real yes passed');
                strict_1.default.equal(passes(rule, false, guard), true);
                strict_1.default.equal(passes(rule, null, guard), true, 'a yes/no nobody answered counted as yes');
            }
            // Either side of "and" and "or" decides as it does with a plain no.
            const [no] = mustNotBeYes;
            for (const [rule, expected] of [
                [of('all', no, mustBeYes), false],
                [of('all', mustBeYes, no), false],
                [of('all', no, no), true],
                [of('any', mustBeYes, no), true],
                [of('any', no, mustBeYes), true],
                [of('any', mustBeYes, mustBeYes), false],
            ]) {
                strict_1.default.equal(passes(rule, null, guard), expected);
                strict_1.default.equal(passes(rule, null, guard), passes(rule, false, guard));
            }
        }
});
(0, node_test_1.default)('"must be answered" still tells empty from no', () => {
    const answered = { schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION, kind: 'required', operand: own };
    for (const guard of [true, false]) {
        strict_1.default.equal(passes(answered, null, guard), false);
        strict_1.default.equal(passes(answered, false, guard), true);
    }
});
(0, node_test_1.default)('the shipped application has no rule that reads a yes/no, so none begins to refuse', () => {
    strict_1.default.deepEqual(free.base.formulaRules ?? [], []);
});
// ---- The words of a refusal ----
(0, node_test_1.default)('a refused Void or delete says its own words, and never a key or an ID', () => {
    const refused = (message, extra) => Object.assign(new Error(message), extra);
    const said = (0, plain_refusals_js_1.plainRefusalSentence)(refused('openItem.notOpen', {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        sentence: 'A payment or credit of CAD 82.00 is applied to it.',
    }));
    strict_1.default.equal(said, 'A payment or credit of CAD 82.00 is applied to it.');
    // Void already, or not issued: the key alone stays the ordinary diagnostic.
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(refused('openItem.notOpen', { code: 'SEMANTIC_OPERATION_INPUT_INVALID' })), null);
    const blocked = (dependentKind) => refused('record has active dependent records', {
        code: 'MODULE_ARCHIVE_RESTRICTED',
        subjectId: 'northstar.test:relation.x',
        details: { dependentEntityId: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.HIRE), dependentKind },
    });
    strict_1.default.equal((0, plain_refusals_js_1.dependentEntity)(blocked('record')), (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.HIRE));
    strict_1.default.match((0, plain_refusals_js_1.dependentsSentence)(blocked('record'), 'Hires'), /^Another record still names this one: Hires\. Archive that one first\./u);
    strict_1.default.match((0, plain_refusals_js_1.dependentsSentence)(blocked('line'), 'Hires'), /^This record still has lines \(Hires\)\. Archive its lines first/u);
    // Nobody is told of a type they may not read.
    strict_1.default.equal((0, plain_refusals_js_1.dependentsSentence)(blocked('record'), null), null);
    strict_1.default.equal((0, plain_refusals_js_1.dependentsSentence)(new Error('other'), 'Hires'), null);
});
