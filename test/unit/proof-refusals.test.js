"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PROOF-1: scenarios that no change of Customize sets up, each with the words
 * it is refused in. The cure turns the test over.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const booking_class_js_1 = require("../../packages/customization/src/booking-class.js");
const proof_hire_designs_js_1 = require("../helpers/proof-hire-designs.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const base = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
/** Why the last step is refused, after the others went through. */
function refusal(steps, last) {
    const { failed } = (0, three_in_one_setup_js_1.tryStepsOn)(base(), [...steps, last]);
    strict_1.default.deepEqual(failed.map(({ name }) => name), [last.name], JSON.stringify(failed));
    return failed[0].why;
}
const HIRES = (0, proof_hire_designs_js_1.hireSteps)([(0, proof_hire_designs_js_1.hireType)('Hires')]);
(0, node_test_1.default)('S5, S7: a hire takes one time price, so no second rhythm and no price for each kind', () => {
    const [plan, bound] = (0, proof_hire_designs_js_1.hireSteps)([
        (0, proof_hire_designs_js_1.hireType)('Hires', {
            rule: 'Second rate',
            plan: (0, proof_hire_designs_js_1.standardPlan)('Second rate', proof_hire_designs_js_1.PLANS.parts),
        }),
    ]).slice(-2);
    strict_1.default.match(refusal([...HIRES, plan], bound), /a second time charge would bill the same days twice\. Put both rates in one plan\./u);
});
(0, node_test_1.default)('S37: rent billed ahead may be given back since CREDIT-AHEAD-1, whose own tests hold the amounts; the plan alone only asks for its source', () => {
    const [rent] = proof_hire_designs_js_1.PLANS.shares.components;
    const steps = (0, proof_hire_designs_js_1.hireSteps)([
        (0, proof_hire_designs_js_1.planned)('Ahead hires', {
            schedule: { kind: 'fixedDays', days: 28 },
            components: [
                { ...rent, timing: { when: 'advance', earlyEnd: 'prorateAndRefund' } },
            ],
        }),
    ]);
    const at = steps.findIndex(({ name }) => name === 'Ahead hires: plan');
    strict_1.default.match(refusal(steps.slice(0, at), steps[at]), /\{"issues":\["ratePlan: Advance billing requires an interval or service-use source"\],"status":"invalid"\}/u);
});
(0, node_test_1.default)('S17: a kind of pump is not booked while pumps are booked by name', () => {
    const kinds = {
        name: 'Kinds',
        draft: () => (0, three_in_one_setup_js_1.recordType)('Kinds', [{ label: 'Name', type: 'text', required: true }]),
    };
    const kindIsPump = {
        name: 'pumps booked by kind',
        draft: (authored) => (0, booking_class_js_1.draftBookingClass)((0, booking_class_js_1.bookingClassTargets)(authored), {
            kind: 'declareBookingClass',
            bookingClass: {
                action: 'declare',
                resource: { entityId: (0, proof_names_js_1.entity)('custom_pumps') },
                member: { entityId: (0, proof_names_js_1.entity)('custom_kinds') },
            },
        }),
    };
    strict_1.default.match(refusal([...HIRES, kinds], kindIsPump), /Pumps is booked by named record; a type is booked either by class or by named record, not both\./u);
});
