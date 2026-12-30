"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SIGN-SLOT-CUSTOMIZE S2 (design note section 4.3, K11): the server's next
 * consent revision. It never proposes a stored revision, and after a
 * re-baseline it steps up in amends C17 accepts, landing on the stored
 * maximum + 1.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
(0, node_test_1.default)('sign-slot-next-revision: max(slot, stored) + 1; an add is one step', () => {
    strict_1.default.deepEqual((0, index_js_1.consentRevisionPlan)(0, 0), { next: 1, steps: [1] });
    strict_1.default.deepEqual((0, index_js_1.consentRevisionPlan)(2, 0), { next: 3, steps: [3] });
    strict_1.default.deepEqual((0, index_js_1.consentRevisionPlan)(2, 4), { next: 5, steps: [5] });
    strict_1.default.deepEqual((0, index_js_1.consentRevisionPlan)(0, 2400), {
        next: 2401,
        steps: [2401],
    });
    // K10: an unknown stored maximum is never read as 0.
    strict_1.default.equal((0, index_js_1.consentRevisionPlan)(2, null), null);
});
(0, node_test_1.default)('sign-slot-step-up: a re-baseline far above the slot steps up by at most 1,000 (K11)', () => {
    const plan = (0, index_js_1.consentRevisionPlan)(1, 2400);
    strict_1.default.deepEqual(plan, { next: 2401, steps: [1001, 2001, 2401] });
    const members = (0, index_js_1.consentAmendMembers)('x:field.f', 1, plan, {
        locale: 'en-CA',
        title: 'T',
        text: 'New words for the agreement.',
    });
    strict_1.default.deepEqual(members.map((m) => [m.fromRevision, m.revision]), [
        [1, 1001],
        [1001, 2001],
        [2001, 2401],
    ]);
    for (const m of members)
        strict_1.default.ok(m.revision - m.fromRevision <= 1000, 'a step exceeds C17');
    // Sixteen members hold up to 16,000; beyond that C10.
    strict_1.default.equal((0, index_js_1.consentRevisionPlan)(1, 16_000)?.steps.length, 16);
    strict_1.default.equal((0, index_js_1.consentRevisionPlan)(1, 16_001), null);
});
