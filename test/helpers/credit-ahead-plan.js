"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AHEAD = exports.BRINGS_INVOICE = exports.AHEAD_RATES = exports.AHEAD_PLAN = void 0;
exports.aheadPlan = aheadPlan;
/**
 * CREDIT-AHEAD-1: 28 days billed ahead at the cheapest of a day, a week and a
 * 28-day price, with a percentage beside it. `keeps`: the same rule keeping
 * the paid period, as before the packet.
 */
const service_evidence_js_1 = require("../../packages/canonical-model/src/service-evidence.js");
exports.AHEAD_PLAN = 'Ahead rates';
exports.AHEAD_RATES = {
    day: '100',
    week: '400',
    fourWeek: '1000',
    waiver: '12',
};
function aheadPlan({ keeps, minimumDays, bound = true, }) {
    return {
        schemaVersion: 'v6',
        id: exports.AHEAD_PLAN,
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        schedule: { kind: 'fixedDays', days: 28 },
        pricingWindow: 'serviceTerm',
        ...(bound && {
            bindings: {
                quoteQueryId: 'quote',
                evidenceQueryId: 'source',
                agreedInterval: {
                    customerFieldId: 'customer',
                    currencyFieldId: 'currency',
                    startFieldId: 'start',
                    endFieldId: 'end',
                    zone: 'America/Edmonton',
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
            },
        }),
        slots: [
            ...['day', 'week', 'fourWeek'].map((id) => ({
                id,
                kind: 'money',
                currency: 'CAD',
                scale: 2,
            })),
            { id: 'waiver', kind: 'percentage', scale: 2 },
        ],
        components: [
            {
                id: 'time',
                taxClassification: 'time',
                kind: 'time',
                base: 'serviceInterval',
                stage: 'beforeMinimum',
                rates: { day: 'day', week: 'week', fourWeek: 'fourWeek' },
                partialTime: 'wholeStarted',
                ...(minimumDays && {
                    minimumDuration: { period: 'day', count: minimumDays },
                    minimumScope: 'perEnrollment',
                }),
                // A percentage asks every rule for its timing; a binding then sets it.
                timing: bound
                    ? {
                        when: 'advance',
                        earlyEnd: keeps ? 'keepPaidPeriod' : 'prorateAndRefund',
                    }
                    : { when: 'arrears' },
            },
            {
                id: 'waiver',
                taxClassification: 'waiver',
                kind: 'percentage',
                stage: 'afterCapBeforeTax',
                rate: 'waiver',
                base: { componentId: 'time', stage: 'net' },
            },
        ],
    };
}
/** Its price rule only brings the invoice type. */
exports.BRINGS_INVOICE = {
    local: 'custom_loans',
    label: 'Loans',
    tools: 'Saws',
    schedule: 'end',
    rule: 'Loan rates',
    units: ['day'],
    prices: ['100'],
};
exports.AHEAD = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28',
    rule: exports.AHEAD_PLAN,
    units: ['day', 'week', 'fourWeek'],
    prices: [],
    ahead: {},
};
