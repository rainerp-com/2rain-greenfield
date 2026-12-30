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
 * POSTING-RULES-3: the Customize form "When <record> posts to the books".
 * The form lists only the catalog's choices, turns them into the
 * `addPostingRule` member the assistant drafts, refuses by field, and shows
 * the same sentence the review card shows.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const customize_posting_rule_js_1 = require("../../apps/web/src/customize-posting-rule.js");
const posting_rule_fixture_js_1 = require("../helpers/posting-rule-fixture.js");
const SENTENCE = 'On Forfeit: debit Other current liability, credit Other income, both the Kept amount. Restore writes the exact opposite.';
const definitionOf = (authored) => (0, index_js_1.normalizeApplicationPackage)({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
});
function formFor(extra = []) {
    const { authored } = (0, posting_rule_fixture_js_1.postingRuleCustomized)(extra);
    const targets = customization.customizationTargets(definitionOf(authored));
    const target = targets.postingRuleForms?.find((t) => t.entityId === posting_rule_fixture_js_1.DEPOSIT);
    strict_1.default.ok(target, 'the Deposit is offered a posting rule form');
    return { authored, target };
}
/** The owner's choices for the forfeiture rule, as the form submits them. */
const forfeitForm = {
    kind: 'addPostingRule',
    entity: posting_rule_fixture_js_1.DEPOSIT,
    postStep: (0, posting_rule_fixture_js_1.step)('deposit_forfeit'),
    reverseStep: (0, posting_rule_fixture_js_1.step)('deposit_restore'),
    dateField: (0, posting_rule_fixture_js_1.deposit)('received_on'),
    currencyField: (0, posting_rule_fixture_js_1.deposit)('currency'),
    side1: 'debit',
    role1: (0, posting_rule_fixture_js_1.role)('other_current_liability'),
    amount1: `field ${(0, posting_rule_fixture_js_1.deposit)('kept')}`,
    side2: 'credit',
    role2: (0, posting_rule_fixture_js_1.role)('other_income'),
    amount2: `field ${(0, posting_rule_fixture_js_1.deposit)('kept')}`,
    side3: '',
    side4: '',
};
(0, node_test_1.default)('the form offers only the catalog choices and drafts the member the assistant drafts', () => {
    const { authored, target } = formFor();
    const html = (0, customize_posting_rule_js_1.postingRuleForms)([target]);
    strict_1.default.match(html, /<legend>When Deposit posts to the books<\/legend>/u);
    strict_1.default.match(html, /name="kind" value="addPostingRule"/u);
    for (const label of ['Forfeit', 'Restore', 'Return', 'Recheck', 'Kept'])
        strict_1.default.match(html, new RegExp(`>${label}</option>`, 'u'));
    strict_1.default.match(html, />Other current liability<\/option>/u);
    // A system-controlled role is never offered.
    strict_1.default.doesNotMatch(html, /receivable/iu);
    strict_1.default.doesNotMatch(html, /data-posting-rule-end/u, 'no rule to end yet');
    const member = (0, customize_posting_rule_js_1.postingRuleSubmission)(target, forfeitForm);
    strict_1.default.ok(!('field' in member), JSON.stringify(member));
    // The assistant's member, but for the leg keys the form names by line.
    strict_1.default.deepEqual({
        ...member,
        legs: member.legs.map((leg) => ({ ...leg, legId: '' })),
    }, {
        ...posting_rule_fixture_js_1.forfeitMember,
        legs: posting_rule_fixture_js_1.forfeitMember.legs.map((leg) => ({ ...leg, legId: '' })),
    });
    strict_1.default.equal((0, customize_posting_rule_js_1.postingRulePreview)(target, member), SENTENCE);
    // The member applies through the shared patch path, and the review card
    // reads the same sentence.
    const applied = customization.applyCustomizationPatches(authored, [
        customization.CustomizationPatchSchema.parse(member),
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const card = customization.renderReleaseDiff({
        diff: { changes: [] },
        from: definitionOf(authored),
        to: definitionOf(applied.authored),
        storage: [],
    }).text;
    strict_1.default.ok(card.includes(SENTENCE), card);
});
(0, node_test_1.default)('a refusal names the field to correct', () => {
    const { target } = formFor();
    const refusal = (patch) => {
        const outcome = (0, customize_posting_rule_js_1.postingRuleSubmission)(target, { ...forfeitForm, ...patch });
        strict_1.default.ok('field' in outcome, JSON.stringify(outcome));
        return [outcome.field, outcome.message];
    };
    strict_1.default.deepEqual(refusal({ postStep: '' }), [
        'postStep',
        'Choose the step that posts.',
    ]);
    strict_1.default.deepEqual(refusal({ reverseStep: (0, posting_rule_fixture_js_1.step)('deposit_forfeit') }), [
        'reverseStep',
        'The step that reverses it cannot be “Forfeit”, the step that posts.',
    ]);
    strict_1.default.deepEqual(refusal({ role2: (0, posting_rule_fixture_js_1.role)('receivable') }), [
        'role2',
        'Line 2: choose an account role.',
    ]);
    strict_1.default.deepEqual(refusal({ amount2: `field ${(0, posting_rule_fixture_js_1.deposit)('amount')}` }), [
        'amount1',
        'The debits and credits do not balance for every amount: put each amount on both sides, or let one line take what the other lines leave.',
    ]);
    strict_1.default.deepEqual(refusal({ side2: 'debit' }), [
        'side1',
        'Add at least one credit line.',
    ]);
    strict_1.default.deepEqual(refusal({ side2: '' }), [
        'side1',
        'Add at least two lines: one debit and one credit.',
    ]);
    strict_1.default.deepEqual(refusal({ amount1: 'balance', amount2: 'balance' }), [
        'amount2',
        'Only one line may take what the other lines leave.',
    ]);
    strict_1.default.deepEqual(refusal({ dateField: (0, posting_rule_fixture_js_1.deposit)('kept') }), [
        'dateField',
        'Choose the accounting date.',
    ]);
});
(0, node_test_1.default)('a type with a rule is offered a replacement and its end, from the same place', () => {
    const { target } = formFor([posting_rule_fixture_js_1.forfeitMember]);
    strict_1.default.equal(target.hasRule, true);
    const html = (0, customize_posting_rule_js_1.postingRuleForms)([target]);
    strict_1.default.match(html, /already has a posting rule: this one replaces it/u);
    strict_1.default.match(html, /<legend>End the posting rule of Deposit<\/legend>/u);
    strict_1.default.match(html, /name="kind" value="endPostingRule"/u);
    const member = (0, customize_posting_rule_js_1.postingRuleSubmission)(target, forfeitForm);
    strict_1.default.ok(!('field' in member));
    strict_1.default.equal(member.replace, true);
    strict_1.default.equal((0, customize_posting_rule_js_1.endPostingRulePreview)(target), 'Deposit stops posting to the books. Its reverse step still writes the exact opposite of what it posted.');
});
const END_DEPOSIT = {
    kind: 'endPostingRule',
    schemaVersion: 'v6',
    entity: posting_rule_fixture_js_1.DEPOSIT,
};
const KEEPS_STEPS = 'A new rule keeps the step that posts (“Forfeit”) and the step that reverses (“Restore”), as the rule before it: records that rule posted stay where its step left them until its reverse step. Accounts, amounts, dates and dimensions may change.';
(0, node_test_1.default)('after its end the form adds a rule again: no replace, the same steps, drafted (BATCH-249C, review R1)', () => {
    const { authored, target } = formFor([posting_rule_fixture_js_1.forfeitMember, END_DEPOSIT]);
    strict_1.default.equal(target.hasRule, false);
    strict_1.default.deepEqual(target.rule, {
        postStep: (0, posting_rule_fixture_js_1.step)('deposit_forfeit'),
        reverseStep: (0, posting_rule_fixture_js_1.step)('deposit_restore'),
        ended: true,
    });
    const html = (0, customize_posting_rule_js_1.postingRuleForms)([target]);
    strict_1.default.doesNotMatch(html, /data-posting-rule-end=/u);
    // Review L-1: the ended rule's steps taken meanwhile are never posted.
    strict_1.default.match(html, /<p data-posting-rule-ended>Deposit&#39;s posting rule was ended: records that took “Forfeit” since then posted nothing and are not posted later\.<\/p>/u);
    const member = (0, customize_posting_rule_js_1.postingRuleSubmission)(target, forfeitForm);
    strict_1.default.ok(!('field' in member), JSON.stringify(member));
    strict_1.default.equal(member.replace, undefined);
    const drafted = customization.applyCustomizationPatches(authored, [
        customization.CustomizationPatchSchema.parse(member),
    ]);
    strict_1.default.ok(drafted.status === 'applied', `the form's rule after an end was refused: ${JSON.stringify(drafted)}`);
});
(0, node_test_1.default)('over a rule in force or ended the form keeps its two steps and says so before sending (BATCH-249C, review R3)', () => {
    for (const extra of [[posting_rule_fixture_js_1.forfeitMember], [posting_rule_fixture_js_1.forfeitMember, END_DEPOSIT]]) {
        const { target } = formFor(extra);
        const html = (0, customize_posting_rule_js_1.postingRuleForms)([target]);
        strict_1.default.ok(html.includes(`<p data-posting-rule-keeps-steps>${KEEPS_STEPS.replaceAll('"', '&quot;')}</p>`), html);
        strict_1.default.match(html, new RegExp(`<option value="${(0, posting_rule_fixture_js_1.step)('deposit_forfeit')}" selected>Forfeit</option>`, 'u'));
        strict_1.default.deepEqual((0, customize_posting_rule_js_1.postingRuleSubmission)(target, {
            ...forfeitForm,
            postStep: (0, posting_rule_fixture_js_1.step)('deposit_return'),
        }), { field: 'postStep', message: KEEPS_STEPS });
        strict_1.default.deepEqual((0, customize_posting_rule_js_1.postingRuleSubmission)(target, { ...forfeitForm, reverseStep: '' }), { field: 'reverseStep', message: KEEPS_STEPS });
    }
    // The End form says the steps taken after it are not posted, also not later.
    const { target } = formFor([posting_rule_fixture_js_1.forfeitMember]);
    strict_1.default.match((0, customize_posting_rule_js_1.postingRuleForms)([target]), /Records that take its step from then on are not posted, also not later\./u);
    // A type with no rule ever is offered every step, with no such sentence.
    const fresh = formFor().target;
    strict_1.default.equal(fresh.rule, undefined);
    strict_1.default.doesNotMatch((0, customize_posting_rule_js_1.postingRuleForms)([fresh]), /data-posting-rule-keeps-steps/u);
});
