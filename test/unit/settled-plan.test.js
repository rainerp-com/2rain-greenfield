"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CHARGE-FAST-1: a rate plan that can never change again is compiled once. The
 * answer is the one a fresh compilation gives, it belongs to that very plan and
 * not to its ID, and a plan that may still change is compiled every time.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_quote_js_1 = require("../../packages/postgres-provider/src/billing-quote.js");
const settled_plan_js_1 = require("../../packages/canonical-model/src/settled-plan.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const copy = () => structuredClone(billing_drafts_fixture_js_1.weeklyPlan);
const deepFrozen = (value) => typeof value !== 'object' ||
    value === null ||
    (Object.isFrozen(value) && Object.values(value).every(deepFrozen));
(0, node_test_1.default)('a settled plan is compiled once, to what a fresh compilation gives', () => {
    const plan = (0, settled_plan_js_1.settledPlan)(copy());
    const first = (0, terms_js_1.compileRatePlan)(plan);
    strict_1.default.deepEqual(first, (0, terms_js_1.compileRatePlan)(copy()));
    strict_1.default.equal((0, terms_js_1.compileRatePlan)(plan), first);
    strict_1.default.ok(deepFrozen(plan) && deepFrozen(first.plan));
    // What came out is compiled again by the calculation: the same plan.
    strict_1.default.deepEqual((0, terms_js_1.compileRatePlan)(first.plan), first);
});
(0, node_test_1.default)('another plan under the same ID is another plan', () => {
    const [one, other] = [copy(), { ...copy(), serviceUnit: 'machine' }].map(settled_plan_js_1.settledPlan);
    strict_1.default.equal(one.id, other.id);
    strict_1.default.notEqual((0, terms_js_1.compileRatePlan)(one).digest, (0, terms_js_1.compileRatePlan)(other).digest, 'the rule of another release was charged by');
    strict_1.default.equal((0, terms_js_1.compileRatePlan)(other).plan.serviceUnit, 'machine');
});
(0, node_test_1.default)('a plan that may still change is never remembered', () => {
    const plan = copy();
    const before = (0, terms_js_1.compileRatePlan)(plan);
    plan.serviceUnit = 'machine';
    strict_1.default.equal((0, terms_js_1.compileRatePlan)(plan).plan.serviceUnit, 'machine');
    strict_1.default.notEqual((0, terms_js_1.compileRatePlan)(plan).digest, before.digest);
    strict_1.default.ok(!Object.isFrozen(plan));
});
(0, node_test_1.default)('the plans of a view are read once; those of a payload that may change, each time', () => {
    const open = { billingPlans: [copy()] };
    strict_1.default.notEqual((0, billing_quote_js_1.billingPlansIn)(open), (0, billing_quote_js_1.billingPlansIn)(open));
    const payload = Object.freeze({ billingPlans: Object.freeze([copy()]) });
    const plans = (0, billing_quote_js_1.billingPlansIn)(payload);
    strict_1.default.equal((0, billing_quote_js_1.billingPlansIn)(payload), plans);
    strict_1.default.deepEqual(plans, (0, billing_quote_js_1.billingPlansIn)(open));
    const next = Object.freeze({
        billingPlans: Object.freeze([{ ...copy(), serviceUnit: 'machine' }]),
    });
    strict_1.default.equal((0, billing_quote_js_1.billingPlansIn)(next)[0].serviceUnit, 'machine');
});
