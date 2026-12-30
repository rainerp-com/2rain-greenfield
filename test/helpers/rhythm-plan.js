"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.answered = void 0;
exports.followingPlan = followingPlan;
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const service_evidence_js_1 = require("../../packages/canonical-model/src/service-evidence.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const asked = (name, ahead) => ({
    name,
    entityId: name,
    daysFieldId: `${name}.days`,
    dayFieldId: `${name}.day`,
    doneFieldId: `${name}.done`,
    ...(ahead && { aheadFieldId: `${name}.ahead` }),
});
function followingPlan(schedule = 'days28', { ahead = false, more = {} } = {}) {
    const plan = (0, index_js_1.pricePlan)({
        name: 'Time rates',
        unit: 'day',
        also: ['week', 'fourWeek'],
        schedule,
        currency: 'CAD',
    });
    return billing_js_1.BillingPlanSchema.parse({
        ...plan,
        bindings: {
            quoteQueryId: 'quote',
            evidenceQueryId: 'source',
            agreedInterval: {
                customerFieldId: 'customer',
                currencyFieldId: 'currency',
                startFieldId: 'start',
                endFieldId: 'end',
                zone: 'America/Denver',
            },
            arrearsSource: {
                kind: 'evidenceQuery',
                queryId: 'usage',
                protocol: service_evidence_js_1.SERVICE_USE_PROTOCOL,
                subjectId: 'slot',
                earlyReturn: { bill: 'actualEnd' },
            },
            publishOperationId: 'publish',
            overrideOperationId: 'override',
            assignmentOperationId: 'assign',
            termsQueryId: 'terms',
            termsFieldId: 'termsField',
            rhythm: {
                records: [asked('Hire', ahead)],
                customer: asked('Customer', ahead),
            },
        },
        ...more,
    });
}
const answered = (plan, answer) => (answer ? (0, billing_js_1.withRhythm)(plan, answer) : plan);
exports.answered = answered;
