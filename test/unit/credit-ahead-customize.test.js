"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CREDIT-AHEAD-1: a rule that gives back time not used, chosen by clicking in
 * Customize and by the assistant: always with its button, on an invoice whose
 * lines a credit note takes back, and in the words the approver reads. A
 * design without it is what it was.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const canonical_model_1 = require("@north-star/canonical-model");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const billing_js_1 = require("../../packages/compiler/src/billing.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const unused_time_draft_js_1 = require("../../packages/customization/src/unused-time-draft.js");
const booking_slot_pause_js_1 = require("../../packages/customization/src/booking-slot-pause.js");
const booking_slot_stop_js_1 = require("../../packages/customization/src/booking-slot-stop.js");
const credit_ahead_plan_js_1 = require("../helpers/credit-ahead-plan.js");
const hire_design_js_1 = require("../helpers/hire-design.js");
const NS = 'northstar.app:';
const own = (kind, name) => `${NS}${kind}.custom_hires_${name}`;
/** The hires, their invoice and (or not) its credit note, before any rule. */
function before(credits, records) {
    const { ahead: _ahead, ...booked } = credit_ahead_plan_js_1.AHEAD;
    void _ahead;
    const { before: authored } = (0, hire_design_js_1.composeHires)([credit_ahead_plan_js_1.BRINGS_INVOICE, { ...booked, ...records, later: true, schedule: 'end' }], false, { credits });
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, [
        {
            kind: 'addRatePlanVersion',
            schemaVersion: 'v6',
            ratePlan: (0, credit_ahead_plan_js_1.aheadPlan)({ bound: false }),
        },
    ], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored;
}
const FORM = {
    action: 'draft',
    kind: 'bindRatePlan',
    billedType: `${NS}entity.custom_hires`,
    plan: JSON.stringify([credit_ahead_plan_js_1.AHEAD_PLAN, '1']),
    customer: own('relation', 'customer'),
    currency: own('field', 'currency'),
    start: own('field', 'starts_at'),
    end: own('field', 'ends_at'),
    zone: 'America/Edmonton',
    source: own('slot', 'tools'),
    timing: 'advanceUnusedBack',
    documentType: `${NS}entity.custom_hire_invoice`,
};
async function clicked(authored, form) {
    const drafted = [];
    const service = {
        draft: (input) => {
            drafted.push(input);
            return Promise.resolve({
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: '11111111-1111-4111-8111-111111111111',
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'drafted',
                revisionId: 'v',
                reused: false,
                status: 'drafted',
            });
        },
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
        }),
        targets: () => Promise.resolve((0, index_js_1.customizationTargets)(authored)),
    };
    const url = 'http://local/?customize';
    return {
        page: (await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, null)).html,
        answer: await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, form).then(({ html }) => html, (error) => error.message),
        drafted,
    };
}
const goneLive = (authored, members) => {
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, members, undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return (0, canonical_model_1.normalizeApplicationPackage)(applied.authored);
};
(0, node_test_1.default)('Customize by clicking: the choice brings the button with the rule, and the approver reads both', async () => {
    const authored = before(true);
    const { page, drafted } = await clicked(authored, FORM);
    strict_1.default.match(page, /after an early end, time that was not used is given back/u);
    const [change] = drafted;
    strict_1.default.equal(change?.kind, 'changeSet');
    const [bind, button] = change.patches;
    strict_1.default.deepEqual(bind.timing, {
        time: { when: 'advance', earlyEnd: 'prorateAndRefund' },
    });
    strict_1.default.deepEqual(bind.source, {
        kind: 'bookingPossession',
        slotId: own('slot', 'tools'),
        earlyReturn: { bill: 'actualEnd' },
    });
    strict_1.default.equal(button.label, unused_time_draft_js_1.UNUSED_TIME_LABEL);
    strict_1.default.deepEqual(button.target, {
        kind: 'unusedTime',
        document: `${NS}entity.custom_hire_credit`,
        describe: `${NS}field.custom_hire_credit_lines_item`,
    });
    const after = goneLive(authored, [change]);
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)(after), undefined);
    const { text } = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, canonical_model_1.normalizeApplicationPackage)(authored),
        to: after,
        storage: [],
    });
    strict_1.default.ok(text.includes(unused_time_draft_js_1.UNUSED_TIME_SENTENCE), text.slice(-3000));
    strict_1.default.match(text, /an early end gives back what was not used/u);
});
(0, node_test_1.default)('RHYTHM-CUSTOMER-1, by clicking: a rule in arrears that a customer can ask to be billed ahead', async () => {
    const authored = before(true);
    const { page, drafted } = await clicked(authored, {
        ...FORM,
        timing: 'arrears',
        rhythm: 'ahead',
    });
    strict_1.default.match(page, /How often it is billed follows the record, then its customer, then this rule/u);
    const [change] = drafted;
    const [bind, button] = change.patches;
    strict_1.default.deepEqual(bind.rhythm, { ahead: true });
    strict_1.default.equal(button.label, unused_time_draft_js_1.UNUSED_TIME_LABEL);
    const after = goneLive(authored, [change]);
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)(after), undefined);
    const { text } = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, canonical_model_1.normalizeApplicationPackage)(authored),
        to: after,
        storage: [],
    });
    strict_1.default.match(text, /asked in this order: the Hires, else the Customer, else the company/u);
    strict_1.default.match(text, /No day is billed twice or left out/u);
    strict_1.default.match(text, /Time billed ahead counts from the agreed start, time billed afterwards from the hand-over/u);
    // Without the button the same rule is refused: money nobody could give back.
    strict_1.default.match(String((0, billing_js_1.billingBindingProblem)(goneLive(authored, [bind]))), /needs the button that drafts that credit note on the same record/u);
    const plain = await clicked(before(false), { ...FORM, timing: 'arrears' });
    strict_1.default.doesNotMatch(plain.page, /can also be billed ahead/u);
});
(0, node_test_1.default)('the rule never goes live without its button, nor the button without the rule', async () => {
    const authored = before(true);
    const { drafted } = await clicked(authored, FORM);
    const [bind, button] = drafted[0].patches;
    strict_1.default.match(String((0, billing_js_1.billingBindingProblem)(goneLive(authored, [bind]))), /needs the button that drafts that credit note on the same record/u);
    const alone = (0, index_js_1.applyCustomizationPatches)(authored, [button], undefined, true);
    strict_1.default.equal(alone.status === 'applied', false);
    strict_1.default.match(JSON.stringify(alone), /No price rule of this record bills time ahead/u);
    // A rule that keeps the paid period is no reason for the button either.
    const keeps = structuredClone(goneLive(authored, [drafted[0]]));
    keeps.billingPlans.find((p) => p.id === credit_ahead_plan_js_1.AHEAD_PLAN).components[0].timing.earlyEnd = 'keepPaidPeriod';
    strict_1.default.match(String((0, document_generation_js_1.documentGenerationProblem)(keeps, keeps.documentGenerations.find((g) => g.target.kind === 'unusedTime'))), /No price rule of this record/u);
});
(0, node_test_1.default)('without a credit note for the invoice’s lines the choice is not offered, and is refused in words', async () => {
    const { page, answer, drafted } = await clicked(before(false), FORM);
    strict_1.default.doesNotMatch(page, /time that was not used is given back/u);
    strict_1.default.deepEqual(drafted, []);
    strict_1.default.match(answer, /Add a credit note for Hire invoice first/u);
});
(0, node_test_1.default)('the other choices of the form are what they were: one member, no button', async () => {
    const { drafted } = await clicked(before(true), {
        ...FORM,
        timing: 'arrears',
    });
    const [bind] = drafted;
    strict_1.default.equal(bind.kind, 'bindRatePlan');
    strict_1.default.deepEqual(bind.timing, { time: { when: 'arrears' } });
});
(0, node_test_1.default)('the assistant’s draft is the same change as the form’s', async () => {
    const authored = before(true);
    const { drafted } = await clicked(authored, FORM);
    const { schemaVersion: _version, ...choice } = drafted[0].patches[0];
    void _version;
    const answers = [
        {
            tool: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['bindRatePlan'] },
        },
        { tool: index_js_1.DRAFT_CUSTOMIZATION_TOOL, input: choice },
    ];
    let index = 0;
    const proposal = await (0, index_js_1.draftPatchFromRequest)({
        modelId: 'credit-ahead-scripted',
        next: () => {
            const answer = answers[index++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [
                        {
                            id: `c${String(index)}`,
                            input: answer.input,
                            name: answer.tool,
                        },
                    ]
                    : [],
            });
        },
    }, 'Bill hires 28 days ahead and give back what was not used', (0, index_js_1.customizationTargets)(authored));
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.deepEqual(proposal.patch, drafted[0]);
});
(0, node_test_1.default)('down time and a charge that stops early stay refused beside time billed ahead, whichever comes first', async () => {
    const plain = before(true);
    const rule = (await clicked(plain, FORM)).drafted;
    const attempt = (authored) => (0, index_js_1.applyCustomizationPatches)(authored, rule, undefined, true);
    for (const [records, targets] of [
        [{ downTime: true }, booking_slot_pause_js_1.slotPauseTargets],
        [{ chargeStop: true }, booking_slot_stop_js_1.slotStopTargets],
    ]) {
        const refused = attempt(before(true, records));
        strict_1.default.notEqual(refused.status, 'applied');
        strict_1.default.match(JSON.stringify(refused), /in advance/u);
        const billed = attempt(plain);
        strict_1.default.ok(billed.status === 'applied', JSON.stringify(billed));
        const [target] = targets(billed.authored).filter(({ slotId }) => slotId === own('slot', 'tools'));
        strict_1.default.match(target?.problem ?? '', /in advance/u);
    }
});
