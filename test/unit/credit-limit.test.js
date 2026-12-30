"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CREDIT-LIMIT-2, without a database: the rule stands on every action that
 * leads into the agreed stages, the action that lets one through warns and asks
 * for a reason, the form, the assistant and the approver say the same, and a
 * design without it keeps its bytes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const canonical_model_1 = require("@north-star/canonical-model");
const credit_limit_form_js_1 = require("../../apps/web/src/credit-limit-form.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const credit_limit_js_1 = require("../../packages/canonical-model/src/credit-limit.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const credit_limit_draft_js_1 = require("../../packages/customization/src/credit-limit-draft.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const credit_exposure_js_1 = require("../../packages/postgres-provider/src/credit-exposure.js");
const credit_limit_zero_js_1 = require("../../packages/postgres-provider/src/credit-limit-zero.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const credit_limit_design_js_1 = require("../helpers/credit-limit-design.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const member = (change) => {
    const parsed = (0, index_js_1.parseCustomizationPatch)(change);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    return (0, index_js_1.preparePatchForRecording)(parsed.patch);
};
const after = (...changes) => (0, apply_js_1.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [(0, taken_billing_fixture_js_1.takenOrderChange)(), ...credit_limit_design_js_1.letThroughParts, ...changes].map(member));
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
const movesOf = (design) => design.stateMachines.find((m) => m.entity.targetId === `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`).transitions;
const plain = applied();
const asked = applied((0, credit_limit_design_js_1.creditRule)());
const before = (0, canonical_model_1.normalizeApplicationPackage)(plain);
const withRule = (0, canonical_model_1.normalizeApplicationPackage)(asked);
const targets = (0, index_js_1.customizationTargets)(before);
const target = targets.guardMoves.find((t) => t.entityId === `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`);
const operationOf = (label) => target.moves.find((move) => move.label === label).operationId;
(0, node_test_1.default)('every action into the agreed stages asks, and one lets through with a reason', () => {
    strict_1.default.deepEqual(movesOf(asked).map((move) => [
        move.label,
        (move.conditions ?? []).map((c) => [c.kind, c.otherwise]),
    ]), [
        ['Open', [['creditLimit', 'refuse']]],
        ['Close', []],
        ['Cancel', []],
        [
            credit_limit_design_js_1.OVER,
            [
                ['creditLimit', 'warn'],
                ['textGiven', 'refuse'],
            ],
        ],
    ]);
    // Without naming it, the second action is stopped as well.
    const strict = applied((0, credit_limit_design_js_1.creditRule)({ letThrough: undefined }));
    strict_1.default.deepEqual(movesOf(strict).flatMap((move) => (move.conditions ?? []).map((c) => [move.label, c.otherwise])), [
        ['Open', 'refuse'],
        [credit_limit_design_js_1.OVER, 'refuse'],
    ]);
});
(0, node_test_1.default)('a design without it keeps its bytes, and one with it needs a newer reader', () => {
    const without = structuredClone(asked);
    for (const move of movesOf(without))
        delete move.conditions;
    const words = (design) => JSON.stringify(design)
        .replaceAll(JSON.stringify(credit_limit_draft_js_1.SET_LIMIT_WORDS.label).slice(1, -1), 'L')
        .replaceAll('Credit limit (0 for none)', 'L');
    // Beside the rule only the built-in form's words for zero differ.
    strict_1.default.ok(words(asked).includes('"label":"L"'));
    strict_1.default.ok(!JSON.stringify(plain).includes(credit_limit_draft_js_1.SET_LIMIT_WORDS.label));
    strict_1.default.notDeepEqual(asked, plain);
    const floors = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)(design);
    strict_1.default.ok(floors(withRule).includes(move_condition_js_1.CREDIT_LIMIT_OPERATION_READER));
    strict_1.default.ok(!floors(before).includes(move_condition_js_1.CREDIT_LIMIT_OPERATION_READER));
});
(0, node_test_1.default)('the form, the assistant and the approver say the same', async () => {
    const [form] = (0, customize_screen_js_1.creditLimitForms)(target);
    strict_1.default.match(form, /0\.00 is nothing on credit/u);
    strict_1.default.match(form, /Add an action of its own for this first/u);
    strict_1.default.ok(!form.includes('name="otherwise"'), 'a warning is offered');
    const amount = target.creditLimit.amounts.findIndex((one) => one.label === 'Charge');
    // The price of one unit is what the button multiplies: no line is worth it.
    strict_1.default.ok(!target.creditLimit.amounts.some((one) => one.label === 'Quote'));
    strict_1.default.deepEqual((0, credit_limit_form_js_1.creditLimitSubmission)(target, {
        requires: 'creditLimit',
        customer: `${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.ORDER}_customer`,
        limit: credit_limit_design_js_1.LIMIT,
        amount: String(amount),
        agreed1: 'on',
        letThrough: operationOf(credit_limit_design_js_1.OVER),
        reason: credit_limit_design_js_1.REASON,
    }), (0, credit_limit_design_js_1.creditRule)().requires);
    const answers = [
        { name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
        {
            name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'guardMove',
                entity: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
                action: operationOf('Open'),
                creditLimit: {
                    customer: `${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.ORDER}_customer`,
                    limit: credit_limit_design_js_1.LIMIT,
                    amount: `${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.ORDER}_lines_charge`,
                    lines: `${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.ORDER}_lines_parent`,
                    agreed: ['Open'],
                    letThrough: { action: operationOf(credit_limit_design_js_1.OVER), reason: credit_limit_design_js_1.REASON },
                },
            },
        },
    ];
    const drafted = await (0, index_js_1.draftPatchFromRequest)({
        modelId: 'credit-limit-scripted',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
            });
        },
    }, 'Open an order only within the credit limit', targets);
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 600));
    strict_1.default.deepEqual(drafted.patch, member((0, credit_limit_design_js_1.creditRule)()));
    const [stops, through, reason, ...rest] = (0, guard_move_js_1.moveConditionLines)(before, withRule);
    strict_1.default.deepEqual(rest, []);
    strict_1.default.match(stops, /^Open on Dispatch orders is refused when /u);
    strict_1.default.match(stops, /0\.00 is nothing on credit\./u);
    strict_1.default.match(stops, /It is asked again while the record counts as agreed/u);
    strict_1.default.match(stops, /A customer on credit hold is stopped too/u);
    // The shipped application has no built-in orders to speak of.
    strict_1.default.doesNotMatch(stops, /built-in sales orders/u);
    strict_1.default.match(through, /Who may do it is a right of its own: the role “Admin” has it now/u);
    strict_1.default.match(reason, /is refused while “Why over the limit”/u);
});
(0, node_test_1.default)('what cannot be asked is refused in words', () => {
    const with_ = (over, action) => refusedAs((0, credit_limit_design_js_1.creditRule)(over, action));
    strict_1.default.match(with_({ agreed: ['Draft', 'Open'] }), /begins in “Draft”/u);
    strict_1.default.match(with_({ agreed: ['Closed'] }), /does not bring a Dispatch/u);
    strict_1.default.match(with_({ agreed: ['Sold'] }), /has no stage "Sold"/u);
    strict_1.default.match(with_({ limit: `${taken_billing_fixture_js_1.NS}field.party_name` }), /could be its credit limit/u);
    strict_1.default.match(with_({ letThrough: { action: 'Open', reason: credit_limit_design_js_1.REASON } }), /Name another action than “Open”/u);
    strict_1.default.match(with_({ letThrough: { action: credit_limit_design_js_1.OVER, reason: 'none' } }), /has no text "none"/u);
    strict_1.default.match(refusedAs({ ...(0, credit_limit_design_js_1.creditRule)(), otherwise: 'warn' }), /instead of a warning everybody can pass/u);
    strict_1.default.match(refusedAs((0, credit_limit_design_js_1.creditRule)(), (0, credit_limit_design_js_1.creditRule)()), /already looks at the credit limit/u);
});
(0, node_test_1.default)('an action with the right of the one it lets past is no person the company names', () => {
    const design = structuredClone(plain);
    const [open, , , over] = movesOf(design);
    over.permission = structuredClone(open.permission);
    const said = (0, guard_move_js_1.applyGuardMove)(design, member((0, credit_limit_design_js_1.creditRule)()));
    strict_1.default.match(said?.message ?? 'accepted', /has the same right as “Open”, so everybody who may do one could do the other/u);
});
(0, node_test_1.default)('a customer does not decide an action into an agreed stage, whichever comes first', () => {
    const { conditions } = movesOf(asked)[0];
    const [rule] = conditions;
    const type = `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`;
    strict_1.default.equal((0, credit_limit_js_1.creditLimitProblem)(asked, type, rule), null);
    const decide = (label) => ({
        ...asked,
        customerLinks: [
            { purpose: { kind: 'decide', approveOperationId: operationOf(label) } },
        ],
    });
    strict_1.default.match((0, credit_limit_js_1.creditLimitProblem)(decide(credit_limit_design_js_1.OVER), type, rule) ?? 'accepted', /^a customer does not decide /u);
    strict_1.default.equal((0, credit_limit_js_1.creditLimitProblem)(decide('Close'), type, rule), null);
});
(0, node_test_1.default)('a limit empties what stands at 0 only where it was not in force, and a request cannot say how many', () => {
    const field = { entityId: `${taken_billing_fixture_js_1.NS}entity.party`, fieldId: credit_limit_design_js_1.LIMIT };
    const begins = [{ ...field, empties: true }];
    const inForce = [{ ...field, empties: false }];
    strict_1.default.deepEqual((0, credit_limit_zero_js_1.limitsAtSwitch)(before, withRule), begins);
    strict_1.default.deepEqual((0, credit_limit_zero_js_1.limitsAtSwitch)(withRule, withRule), inForce);
    strict_1.default.deepEqual((0, credit_limit_zero_js_1.limitsAtSwitch)(withRule, before), inForce);
    strict_1.default.deepEqual((0, credit_limit_zero_js_1.limitsAtSwitch)(before, before), []);
    const rule = (0, credit_limit_design_js_1.creditRule)();
    const counted = (atZero, more = {}) => member({ ...rule, requires: { ...rule.requires, atZero, ...more } });
    strict_1.default.equal((0, credit_limit_zero_js_1.atZeroSentence)(member(rule)), null);
    strict_1.default.match((0, credit_limit_zero_js_1.atZeroSentence)(counted(10)), /^Customers with 0 as their credit limit: 10 now\. .*becomes empty/u);
    strict_1.default.match((0, credit_limit_zero_js_1.atZeroSentence)(counted(4), counted(3)), /^Customers with 0 as their credit limit: 4 now, and 3 when this was drafted\. /u);
    strict_1.default.match((0, credit_limit_zero_js_1.atZeroSentence)(counted(4, { zeroStands: true })), /4 now\. .*a 0 is kept as it is: it means nothing on credit/u);
});
(0, node_test_1.default)('it is closed for a signed-in owner until its own review', () => {
    strict_1.default.deepEqual(staff_review_kinds_js_1.STAFF_PARTS_CLOSED.untilOwnReview.guardMove, [
        'kind=creditLimit',
        // GOING-OUT-1: a rule about money.
        'kind=billsPaid',
        // SMALL-GAPS-275
        'kind=linkedActive',
        'kind=linksAgree',
        // PARTS-BY-SECTION-1: a condition that looks through a line.
        'throughLines',
        // JOB-GAPS-276: beside it, what an action needs on the record.
        'kind=hasLine',
        'kind=noOther',
        'kind=numberGiven',
        'kind=filesGiven',
        // FACTS-OF-DATES-1: a rule about a link.
        'kind=whenThen',
        // SELL-HOME-1: what may be sold or written off.
        'nobodyHas',
        'stockLeaves',
    ]);
});
(0, node_test_1.default)('amounts are exact: empty is no limit, zero is none on credit', () => {
    strict_1.default.equal((0, credit_exposure_js_1.limitUnits)(null), null);
    strict_1.default.equal((0, credit_exposure_js_1.limitUnits)(''), null);
    strict_1.default.equal((0, credit_exposure_js_1.limitUnits)('0.000000000000000000'), 0n);
    strict_1.default.equal((0, credit_exposure_js_1.ownLimitCents)('0'), 0n);
    strict_1.default.equal((0, credit_exposure_js_1.ownLimitCents)('5000.009'), 500000n, 'a part of a cent is room');
    strict_1.default.equal((0, credit_exposure_js_1.centsUp)((0, credit_exposure_js_1.amountUnits)('0.001')), 1n);
    strict_1.default.equal((0, credit_exposure_js_1.centsUp)((0, credit_exposure_js_1.amountUnits)('-0.001')), 0n);
    strict_1.default.equal((0, credit_exposure_js_1.amountText)((0, credit_exposure_js_1.amountUnits)('-1234567.5')), '-1,234,567.50');
    strict_1.default.equal((0, credit_limit_js_1.creditAmountText)('0.005'), '0.005');
    strict_1.default.match(credit_limit_js_1.CREDIT_LIMIT_SENTENCES.figures('Order 1', {
        customer: null,
        currency: 'CAD',
        open: '0.00',
        agreed: '0.00',
        own: '1.00',
        together: '1.00',
        limit: '1.00',
        over: null,
        elsewhere: [{ name: 'Invoice 7', amount: 'USD 5.00' }],
    }), /within the credit limit of the customer\..* Not counted, because it is in another currency: Invoice 7, USD 5\.00\.$/u);
});
(0, node_test_1.default)('figures that move between two reads are read again, and never guessed', async () => {
    // An invoice issued between two reads is in neither: 1,000.00 is missing.
    const reads = ['1000', '0', '1000', '1000'];
    const read = () => Promise.resolve(reads.shift());
    strict_1.default.equal(await (0, credit_exposure_js_1.settled)(read, String, () => new Error('busy')), '1000');
    let n = 0;
    await strict_1.default.rejects((0, credit_exposure_js_1.settled)(() => Promise.resolve((n += 1)), String, () => new Error('busy')), /busy/u);
});
