"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STANDARD = exports.planned = exports.PLANS = exports.CALENDAR = exports.standardPlan = exports.hireType = exports.PUMP = exports.INVOICE = void 0;
exports.hireSteps = hireSteps;
/**
 * PROOF-1, SCENARIOS-HIRE.md: the hires of `proof-hire-price` as drafts, by
 * the functions of Customize's forms. No database.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_names_js_1 = require("./proof-names.js");
exports.INVOICE = 'custom_hire_invoice';
exports.PUMP = 'custom_pumps';
const hireType = (label, more = {}) => ({
    label,
    local: `custom_${label.toLowerCase().replaceAll(' ', '_')}`,
    rule: `${label} rate`,
    ...more,
});
exports.hireType = hireType;
/** The price rule "Hire" of the company, with a schedule of its own. */
const standardPlan = (rule, more = {}) => ({
    ...(0, index_js_1.pricePlan)({
        name: rule,
        unit: 'day',
        also: ['week', 'fourWeek'],
        schedule: 'end',
        currency: 'CAD',
    }),
    ...more,
});
exports.standardPlan = standardPlan;
const money = (id) => ({
    kind: 'money',
    id,
    currency: 'CAD',
    scale: 2,
});
const percent = (id) => ({ kind: 'percentage', id, scale: 2 });
const RATES = { day: 'day', week: 'week', fourWeek: 'fourWeek' };
const THREE = [money('day'), money('week'), money('fourWeek')];
const time = (more) => ({
    id: 'rent',
    kind: 'time',
    base: 'serviceInterval',
    stage: 'beforeMinimum',
    taxClassification: 'standard',
    ...more,
});
const arrears = { timing: { when: 'arrears' } };
/** A percentage of the rent, on a line of its own. */
const share = (id) => ({
    id,
    kind: 'percentage',
    stage: 'afterCapBeforeTax',
    taxClassification: 'standard',
    rate: id,
    base: { componentId: 'rent', stage: 'net' },
});
/** Billed at each month end of the calendar, cut at midnight. */
exports.CALENDAR = { kind: 'calendarMonth', boundaryMinutes: 0 };
/** Plans the price form does not make; the rate plan form takes them. */
exports.PLANS = {
    /** Week and 28 days, a part week by its started days, one week at least. */
    parts: {
        slots: [money('week'), money('fourWeek'), money('least')],
        components: [
            time({
                rates: { week: 'week', fourWeek: 'fourWeek' },
                combination: { rule: 'ladder', capAtNextTier: false },
                partial: { week: 'prorate' },
                partialBy: 'startedDays',
                minimumMoney: 'least',
            }),
        ],
    },
    /** One monthly amount, its first and last month by calendar days. */
    monthly: {
        pricingWindow: undefined,
        schedule: exports.CALENDAR,
        slots: [money('month')],
        components: [
            {
                id: 'rent',
                kind: 'fixed',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'standard',
                amount: 'month',
                ...arrears,
                occurrence: {
                    kind: 'recurring',
                    cadence: exports.CALENDAR,
                    feeProration: 'activeCoverage',
                    fixedFeeDuringPause: 'suspend',
                },
            },
        ],
    },
    /** A monthly TIME price for the days used, billed by calendar month. */
    monthTime: {
        pricingWindow: 'calendarMonth',
        schedule: exports.CALENDAR,
        slots: [money('month')],
        components: [
            time({
                rates: { month: 'month' },
                partial: { month: 'prorate' },
                partialBy: 'startedDays',
            }),
        ],
    },
    /** The same two as rules were approved before 25 December 2026: a part by
     * the time used, a month from the day it began. */
    partsBefore: {
        slots: [money('week'), money('fourWeek'), money('least')],
        components: [
            time({
                rates: { week: 'week', fourWeek: 'fourWeek' },
                combination: { rule: 'ladder', capAtNextTier: false },
                partial: { week: 'prorate' },
                minimumMoney: 'least',
            }),
        ],
    },
    monthTimeBefore: {
        pricingWindow: 'month',
        schedule: exports.CALENDAR,
        slots: [money('month')],
        components: [
            time({ rates: { month: 'month' }, combination: { rule: 'prorate' } }),
        ],
    },
    /** The rent with two percentages of it. */
    shares: {
        slots: [...THREE, percent('protection'), percent('environment')],
        components: [
            time({ rates: RATES, ...arrears }),
            share('protection'),
            share('environment'),
        ],
    },
    /** The rent less a percentage. */
    discount: {
        slots: [...THREE, percent('off')],
        components: [
            time({
                rates: RATES,
                ...arrears,
                discount: { kind: 'percent', rate: 'off', reason: 'Agreed' },
            }),
        ],
    },
};
/** A hire type priced by one of these plans. */
const planned = (label, plan) => (0, exports.hireType)(label, {
    plan: JSON.parse(JSON.stringify((0, exports.standardPlan)(`${label} rate`, plan))),
});
exports.planned = planned;
exports.STANDARD = { day: '90', week: '330', fourWeek: '840' };
/** A booked record type, booked only while Agreed, and its price rule. */
function hireSteps(types) {
    return types.flatMap((type, index) => {
        const slotId = `${proof_names_js_1.N}slot.${type.local}_pumps`;
        const roles = {
            customer: (0, proof_names_js_1.relation)(`${type.local}_customer`),
            currency: (0, proof_names_js_1.field)(`${type.local}_currency`),
            start: (0, proof_names_js_1.field)(`${type.local}_starts_at`),
            end: (0, proof_names_js_1.field)(`${type.local}_ends_at`),
            zone: proof_names_js_1.ZONE,
        };
        return [
            {
                name: type.label,
                draft: (authored) => (0, index_js_1.draftBookedRecord)(authored, {
                    label: type.label,
                    customer: { target: (0, proof_names_js_1.entity)('party'), label: 'Customer' },
                    booked: index ? { target: (0, proof_names_js_1.entity)(exports.PUMP) } : { newLabel: 'Pumps' },
                    exchange: true,
                }),
            },
            {
                name: `${type.label}: stages`,
                draft: () => ({
                    kind: 'declareLifecycle',
                    entity: (0, proof_names_js_1.entity)(type.local),
                    initial: 'Draft',
                    states: [
                        { label: 'Draft' },
                        { label: 'Agreed', role: 'inProgress' },
                        { label: 'Closed', role: 'success' },
                        { label: 'Called off', role: 'blocked' },
                    ],
                    transitions: [
                        { label: 'Agree', from: 'Draft', to: 'Agreed' },
                        { label: 'Close', from: 'Agreed', to: 'Closed' },
                        {
                            label: 'Call off',
                            from: 'Draft',
                            to: 'Called off',
                            cancels: true,
                        },
                    ],
                }),
            },
            {
                name: `${type.label}: booked only while Agreed`,
                draft: (authored) => (0, index_js_1.draftBookingStates)((0, index_js_1.bookingStatesTargets)(authored), {
                    kind: 'limitBookingStates',
                    bookingStates: {
                        action: 'limit',
                        slotId,
                        states: ['Agreed'],
                        release: true,
                    },
                })[0],
            },
            ...(type.plan
                ? [
                    {
                        name: `${type.label}: plan`,
                        draft: () => ({
                            kind: 'addRatePlanVersion',
                            schemaVersion: 'v6',
                            ratePlan: type.plan,
                        }),
                    },
                    {
                        name: `${type.label}: bound`,
                        draft: (authored) => {
                            const targets = (0, index_js_1.ratePlanBindingTargets)(authored);
                            const invoice = targets.invoices.find((i) => i.entityId === (0, proof_names_js_1.entity)(exports.INVOICE));
                            return (0, index_js_1.draftRatePlanBinding)(targets, {
                                kind: 'bindRatePlan',
                                plan: { id: type.rule, version: '1' },
                                billedType: (0, proof_names_js_1.entity)(type.local),
                                roles,
                                source: {
                                    kind: 'bookingPossession',
                                    slotId,
                                    earlyReturn: { bill: 'actualEnd' },
                                },
                                drafts: {
                                    documentType: (0, proof_names_js_1.entity)(exports.INVOICE),
                                    ...(invoice.lineTexts?.length && {
                                        wordsField: invoice.lineTexts[0].id,
                                    }),
                                },
                            });
                        },
                    },
                ]
                : [
                    {
                        name: `${type.label}: price rule`,
                        draft: (authored) => (0, index_js_1.draftPriceRule)(authored, {
                            record: (0, proof_names_js_1.entity)(type.local),
                            name: type.rule,
                            unit: 'day',
                            also: ['week', 'fourWeek'],
                            schedule: type.schedule ?? 'end',
                            currency: 'CAD',
                            customer: roles.customer,
                            currencyField: roles.currency,
                            start: roles.start,
                            end: roles.end,
                            zone: proof_names_js_1.ZONE,
                            slot: slotId,
                            early: 'actualEnd',
                            invoice: index
                                ? { target: (0, proof_names_js_1.entity)(exports.INVOICE) }
                                : { newLabel: 'Hire invoice', prefix: 'HI' },
                        }),
                    },
                ]),
        ];
    });
}
