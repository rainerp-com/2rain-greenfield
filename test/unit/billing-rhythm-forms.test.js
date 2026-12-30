"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RHYTHM-CUSTOMER-1: the choice on the forms: which fields it makes, who is
 * asked, what the author and the approver read, what is refused, that a saved
 * change is rebuilt from its choices, and that it waits in the real sign-in.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const billing_rhythm_resolves_js_1 = require("../../packages/canonical-model/src/billing-rhythm-resolves.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const rhythm_hires_js_1 = require("../helpers/rhythm-hires.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const planOf = (authored, id = rhythm_hires_js_1.HIRE.rule) => authored.billingPlans.find((p) => p.id === id);
const labels = (authored, id) => authored.fields
    .filter((f) => f.entity.targetId === id && /^Billed /u.test(String(f.label)))
    .map((f) => f.label);
const at = rhythm_hires_js_1.RHYTHM_STEPS.findIndex((s) => s.name.endsWith('price rule'));
const before = (0, three_in_one_setup_js_1.composeSteps)(rhythm_hires_js_1.RHYTHM_STEPS.slice(0, at)).authored;
(0, node_test_1.default)('the hire is asked, then its customer; each says it in fields of its own', () => {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)(rhythm_hires_js_1.RHYTHM_STEPS);
    const plan = planOf(authored);
    const { rhythm } = plan.bindings;
    strict_1.default.deepEqual([...rhythm.records, rhythm.customer].map((one) => [
        one.name,
        one.entityId,
    ]), [
        ['Hires', (0, three_in_one_setup_js_1.entity)(rhythm_hires_js_1.HIRE.local)],
        ['Customer', (0, three_in_one_setup_js_1.entity)('party')],
    ]);
    const three = [
        'Billed every so many days',
        'Billed monthly, through this day',
        'Billed when it is done',
    ];
    strict_1.default.deepEqual(labels(authored, (0, three_in_one_setup_js_1.entity)('party')), three);
    strict_1.default.deepEqual(labels(authored, (0, three_in_one_setup_js_1.entity)(rhythm_hires_js_1.HIRE.local)), three);
    const def = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.ok((0, billing_rhythm_resolves_js_1.rhythmResolves)(def, plan, (0, three_in_one_setup_js_1.entity)(rhythm_hires_js_1.HIRE.local)));
    // Asked of another record type, or in a field of the wrong kind: refused.
    strict_1.default.ok(!(0, billing_rhythm_resolves_js_1.rhythmResolves)(def, plan, (0, three_in_one_setup_js_1.entity)('party')));
    const swapped = structuredClone(plan);
    swapped.bindings.rhythm.customer.doneFieldId =
        swapped.bindings.rhythm.customer.daysFieldId;
    strict_1.default.ok(!(0, billing_rhythm_resolves_js_1.rhythmResolves)(def, swapped, (0, three_in_one_setup_js_1.entity)(rhythm_hires_js_1.HIRE.local)));
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)([plan]).floor, billing_js_1.BILLING_RHYTHM_SURFACE_READER);
});
(0, node_test_1.default)('a rule without the choice is the same as before', () => {
    const step = rhythm_hires_js_1.RHYTHM_STEPS[at];
    const withIt = step.draft(before);
    const bind = withIt.patches.find((p) => p.kind === 'bindRatePlan');
    strict_1.default.deepEqual(bind.rhythm, {});
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)(several_units_steps_js_1.OPEN_STEPS);
    strict_1.default.equal(planOf(authored, 'Unit rate').bindings.rhythm, undefined);
    strict_1.default.deepEqual(labels(authored, (0, three_in_one_setup_js_1.entity)('party')), []);
    strict_1.default.ok((0, billing_js_1.billingReleaseTerms)(authored.billingPlans).floor <
        billing_js_1.BILLING_RHYTHM_SURFACE_READER);
});
(0, node_test_1.default)('a unit of an order: the unit, its order, then the customer', () => {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([
        ...several_units_steps_js_1.OPEN_STEPS.slice(0, -1),
        {
            name: 'A rule that follows',
            draft: (now) => (0, index_js_3.draftPriceRule)(now, (0, several_units_steps_js_1.priceOf)({ schedule: 'days28', rhythm: {} })),
        },
    ]);
    const { rhythm } = planOf(authored, 'Unit rate').bindings;
    strict_1.default.deepEqual([...rhythm.records, rhythm.customer].map((one) => one.entityId), [(0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.UNIT), (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.ORDER), (0, three_in_one_setup_js_1.entity)('party')]);
});
(0, node_test_1.default)('billed ahead brings the button that gives back what was not used', () => {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)(rhythm_hires_js_1.RHYTHM_AHEAD_STEPS);
    strict_1.default.ok(planOf(authored).bindings.rhythm.customer.aheadFieldId);
    strict_1.default.ok(authored.documentGenerations.some((g) => g.target.kind === 'unusedTime'));
    // Without a credit note for the invoice it is refused, in words.
    strict_1.default.throws(() => (0, three_in_one_setup_js_1.composeSteps)([
        ...rhythm_hires_js_1.RHYTHM_AHEAD_STEPS.filter((s) => !/credit note/u.test(s.name)),
    ]), /Add a credit note for Hire invoice first/u);
});
(0, node_test_1.default)('a saved change is rebuilt from its choices, and waits in the real sign-in', () => {
    const now = (0, three_in_one_setup_js_1.composeSteps)(rhythm_hires_js_1.RHYTHM_AHEAD_STEPS.slice(0, rhythm_hires_js_1.RHYTHM_AHEAD_STEPS.findIndex((s) => s.name.endsWith(': price rule')))).authored;
    for (const rhythm of [{}, { ahead: true }]) {
        const patch = (0, index_js_2.preparePatchForRecording)((0, index_js_3.draftPriceRule)(now, (0, rhythm_hires_js_1.ruleChoice)({ rhythm })));
        strict_1.default.ok((0, index_js_2.matchesPriceRule)(now, patch));
        const everything = new Set([
            'pricedBy',
            'fillGaps',
            'bindRatePlan',
            'addRatePlanVersion',
        ]);
        strict_1.default.ok((0, staff_review_kinds_js_1.partWaits)(patch, everything), 'no name opens it');
    }
});
