"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FORM-GAPS-1, without a database: a reason belongs to the action that asks
 * for it. It is stored on that one move, the form and the assistant draft the
 * same rule, the approver reads the same words, and a design without it keeps
 * its bytes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const canonical_model_1 = require("@north-star/canonical-model");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const given_text_js_1 = require("../../packages/canonical-model/src/given-text.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const given_text_setup_js_1 = require("../helpers/given-text-setup.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const member = (change) => {
    const result = (0, index_js_1.parseCustomizationPatch)(change);
    strict_1.default.ok(result.status === 'parsed', JSON.stringify(result));
    return result.patch;
};
const after = (...changes) => (0, apply_js_1.applyCustomizationPatches)(base, [given_text_setup_js_1.ticketTypes, ...changes].map(member));
const applied = (...changes) => {
    const outcome = after(...changes);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    return outcome.authored;
};
const refusedAs = (...changes) => {
    const outcome = after(...changes);
    strict_1.default.notEqual(outcome.status, 'applied', 'the rule was accepted');
    return outcome.message;
};
const movesOf = (design) => design.stateMachines.find((m) => m.entity.targetId === given_text_setup_js_1.TICKETS).transitions;
const plain = applied();
const asked = applied(given_text_setup_js_1.reasonRule);
const before = (0, canonical_model_1.normalizeApplicationPackage)(plain);
const withRule = (0, canonical_model_1.normalizeApplicationPackage)(asked);
const targets = (0, index_js_1.customizationTargets)(before);
const target = targets.guardMoves.find((t) => t.entityId === given_text_setup_js_1.TICKETS);
(0, node_test_1.default)('the reason is kept on Cancel alone, though Expire ends in the same stage', () => {
    strict_1.default.deepEqual(movesOf(asked).map((move) => [move.label, move.conditions]), [
        ['Cancel', [{ kind: 'textGiven', fieldId: given_text_setup_js_1.REASON, otherwise: 'refuse' }]],
        ['Expire', undefined],
        ['Sign off', undefined],
        ['Withdraw', undefined],
    ], 'an action that asks for nothing is asked for the reason');
    // Nothing else of the design changes.
    const without = structuredClone(asked);
    for (const move of movesOf(without))
        delete move.conditions;
    strict_1.default.deepEqual(without, plain);
});
(0, node_test_1.default)('a design with it asks for a newer reader, and one without it does not', () => {
    strict_1.default.ok((0, move_condition_js_1.declaresGivenText)(withRule));
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(withRule).includes(move_condition_js_1.GIVEN_TEXT_OPERATION_READER), 'an older runtime would let Cancel go without its reason');
    strict_1.default.ok(!(0, move_condition_js_1.declaresGivenText)(before));
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(before).includes(move_condition_js_1.GIVEN_TEXT_OPERATION_READER));
});
(0, node_test_1.default)('the form, the assistant and the approver say the same', async () => {
    const html = (0, customize_screen_js_1.ownWorkForms)(target).find((form) => form.includes(given_text_setup_js_1.REASON));
    strict_1.default.ok(html, 'no form offers the reason');
    strict_1.default.ok(html.includes('an action on Tickets needs “Reason”'));
    strict_1.default.ok(html.includes(index_js_1.TEXT_GIVEN_WORDS), html);
    strict_1.default.ok(!html.includes('Every action into the same stage is looked at too.'));
    strict_1.default.ok(!html.includes('name="otherwise"'), 'a warning is offered');
    strict_1.default.deepEqual((0, customize_screen_js_1.ownWorkSubmission)(target, { requires: 'textGiven', text: given_text_setup_js_1.REASON }), given_text_setup_js_1.reasonRule.requires);
    // A number is no text to write a reason in; the name is always there.
    strict_1.default.deepEqual(target.texts, [{ fieldId: given_text_setup_js_1.REASON, label: 'Reason' }]);
    strict_1.default.ok(index_js_1.DRAFTER_KINDS.guardMove.guidance.includes(index_js_1.TEXT_GIVEN_WORDS));
    const answers = [
        { name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
        {
            name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'guardMove',
                entity: given_text_setup_js_1.TICKETS,
                action: given_text_setup_js_1.CANCEL,
                textGiven: given_text_setup_js_1.REASON,
            },
        },
    ];
    const drafted = await (0, index_js_1.draftPatchFromRequest)({
        modelId: 'given-text-scripted',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
            });
        },
    }, 'Cancelling a ticket needs a reason', targets);
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 600));
    strict_1.default.deepEqual(drafted.patch, member(given_text_setup_js_1.reasonRule));
    strict_1.default.deepEqual((0, guard_move_js_1.moveConditionLines)(before, withRule), [
        `Cancel on Tickets is refused while “Reason” on the record is empty. ${index_js_1.TEXT_GIVEN_WORDS}`,
    ]);
});
(0, node_test_1.default)('a reason shows something, and the form says when it can be emptied later', () => {
    for (const nothing of [
        null,
        undefined,
        '',
        ' \t\n',
        '\u00a0\u2003',
        '\u200b\u2060\ufeff',
        '\u3164\uffa0\u115f\u2800',
        '\u00ad\u200e\u202e\ufe0f',
        '\u0301',
    ])
        strict_1.default.ok(!(0, given_text_js_1.showsText)(nothing), `a reason: ${JSON.stringify(nothing)}`);
    for (const something of ['x', '7', '-', '\u200bno', '\u6b20', '👍', ' é '])
        strict_1.default.ok((0, given_text_js_1.showsText)(something), `no reason: ${something}`);
    strict_1.default.match(index_js_1.TEXT_GIVEN_WORDS, /can still be edited in the stage the action leads to, the text can be changed or emptied afterwards\./u);
});
(0, node_test_1.default)('what cannot be asked is refused in words', () => {
    strict_1.default.equal(refusedAs({ ...given_text_setup_js_1.reasonRule, otherwise: 'warn' }), '“Cancel” on Tickets either needs “Reason” or it does not. A warning cannot ask for it.');
    strict_1.default.match(refusedAs({ ...given_text_setup_js_1.reasonRule, action: 'Withdraw' }), /^“Withdraw” leaves “Signed off”, where a Tickets cannot be edited, so nobody could write “Reason” there\./u);
    strict_1.default.match(refusedAs({
        ...given_text_setup_js_1.reasonRule,
        requires: {
            kind: 'textGiven',
            field: 'northstar.app:field.custom_tickets_hours',
        },
    }), /^Tickets has no text /u);
    strict_1.default.match(refusedAs(given_text_setup_js_1.reasonRule, given_text_setup_js_1.reasonRule), /"Cancel" on Tickets already looks at this/u);
});
(0, node_test_1.default)('the compiler refuses what Customize would not have written', () => {
    const every = new Set(withRule.stateMachines.map((m) => String(m.machineId)));
    strict_1.default.equal((0, move_condition_js_1.moveConditionProblem)(withRule, every), null);
    strict_1.default.equal((0, given_text_js_1.givenTextProblem)(withRule), null);
    const bent = structuredClone(withRule);
    const [cancel, , , withdraw] = movesOf(bent);
    withdraw.conditions = cancel.conditions;
    strict_1.default.equal((0, given_text_js_1.givenTextProblem)(bent)?.subject, 'northstar.app:transition.custom_tickets_withdraw', 'an action nobody could ever make was admitted');
});
