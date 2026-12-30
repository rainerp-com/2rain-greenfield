"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-268, the join of PRICE-KIND-1 and REPEAT-BILL-1, pure: a price agreed on
 * a record in the middle of it, while its quantity changes too. Every stretch
 * of days is charged at the quantity it was invoiced for, and at the prices
 * that counted in it. 90, 330 and 840 for a day, a week and 28 days; ten per
 * cent off is 81, 297 and 756. Every figure is worked out by hand.
 *
 * Units are a test case only (rule 17).
 */
const charge_balance_js_1 = require("../../packages/canonical-model/src/charge-balance.js");
const prepared_bills_js_1 = require("../../packages/postgres-provider/src/prepared-bills.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const NS = 'northstar.app:';
const DAY = 86_400_000;
const START = Date.parse('2026-05-04T15:00:00.000Z');
const ID = '00000000-0000-4000-8000-000000000001';
const on = (days) => new Date(START + days * DAY).toISOString();
const named = (entity) => ({
    entityId: `${NS}entity.${entity}`,
    queryId: `${NS}query.${entity}_get`,
    nameFieldId: `${NS}field.${entity}_name`,
});
const bindings = {
    quoteQueryId: 'q',
    evidenceQueryId: 'e',
    agreedInterval: {
        customerFieldId: 'c',
        currencyFieldId: 'm',
        startFieldId: 's',
        endFieldId: 'x',
        zone: 'America/Edmonton',
    },
    arrearsSource: { kind: 'agreedInterval' },
    pricedBy: { group: { relationId: 'kind', ...named('kind') } },
    publishOperationId: 'p',
    overrideOperationId: 'o',
    assignmentOperationId: 'a',
    termsQueryId: 't',
    termsFieldId: 'f',
};
/** A day, a week and 28 days as one stretch, and a percentage of it. */
const drafted = (0, index_js_1.pricePlan)({
    name: 'Rates',
    unit: 'day',
    also: ['week', 'fourWeek'],
    schedule: 'end',
    currency: 'CAD',
});
const RULE = (0, terms_js_1.compileRatePlan)(billing_js_1.BillingPlanSchema.parse({
    ...drafted,
    bindings,
    slots: [...drafted.slots, { id: 'fee', kind: 'percentage', scale: 2 }],
    components: [
        ...drafted.components.map((c) => ({ ...c, timing: { when: 'arrears' } })),
        {
            id: 'service',
            kind: 'percentage',
            base: { componentId: 'rates', stage: 'net' },
            stage: 'afterCapBeforeTax',
            rate: 'fee',
            taxClassification: 'service',
        },
    ],
}));
const FIRST = { day: '90.00', week: '330.00', fourWeek: '840.00', fee: '12' };
const TENTH = { day: '81.00', week: '297.00', fourWeek: '756.00', fee: '12' };
let made = 0;
const set = (selector, values, from = '2026-01-01T07:00:00.000Z') => ({
    schemaVersion: 'northstar.billing-rate-table/v1',
    version: `v${String(++made)}`,
    planDigest: RULE.digest,
    currency: 'CAD',
    effectiveFrom: from,
    selector,
    values,
    publishedAt: from,
});
const KIND = (values) => set({ kind: 'group', groupId: 'g' }, values);
const agreedFrom = (days, values) => set({ kind: 'record', recordId: 'record-1' }, values, on(days));
/** What the time and its percentage come to after some days: `now` units, and
 * the units each stretch of days was invoiced for. */
function comes(tables, days, now, invoiced, more = {}) {
    const evidence = {
        schemaVersion: 'northstar.billing-quote-evidence/v1',
        release: 'r',
        sourceQueryId: 'e',
        sourceRevision: '1',
        cursor: '1',
        serviceId: 'record-1',
        companyId: ID,
        tenantId: ID,
        environmentId: ID,
        customerId: 'customer-1',
        serviceUnit: 'each',
        currency: 'CAD',
        anchor: on(0),
        zone: 'America/Edmonton',
        asOf: on(days),
        serviceEnd: null,
        periodStart: on(0),
        basis: 'agreed',
        bands: [
            {
                id: 'b',
                quantity: now,
                intervals: [{ id: 'i', revision: '1', start: on(0), end: null }],
            },
        ],
        pauses: [],
        usage: [],
        assignments: [],
        tables,
        allocations: [],
        priced: { groupId: 'g' },
        billedQuantities: invoiced.map(([from, to, quantity]) => ({
            componentId: 'rates',
            occurrence: JSON.stringify(['time', 'b']),
            start: on(from),
            end: on(to),
            quantity,
        })),
        ...more,
    };
    const { lines } = (0, quote_js_1.quoteBillingCycle)(RULE.plan, evidence, on(days));
    const of = (id) => lines.find((line) => line.componentId === id)?.entitlementCents;
    return [of('rates'), of('service')];
}
const ADDED = /billing\.quantityAdded/u;
(0, node_test_1.default)('a price agreed in mid-hire: two units throughout come to 1,578.00, invoiced or not', () => {
    const tables = [KIND(FIRST), agreedFrom(7, TENTH)];
    strict_1.default.deepEqual(comes(tables, 28, '1', []), ['78900', '9468']);
    strict_1.default.deepEqual(comes(tables, 28, '2', []), ['157800', '18936']);
    // Every week invoiced for 2; the next bill is asked with 1 and gets nothing.
    strict_1.default.deepEqual(comes(tables, 28, '1', [[0, 28, '2']]), ['157800', '18936']);
});
(0, node_test_1.default)('a unit taken away after it: what was invoiced is rated at the prices it was invoiced at', () => {
    const tables = [KIND(FIRST), agreedFrom(7, TENTH)];
    // 330.00 for the first week, then 789.00 by day 21: twice that is invoiced.
    // The 28 days cost no more, so the last week adds nothing for the one left.
    strict_1.default.deepEqual(comes(tables, 28, '1', [[0, 21, '2']]), ['157800', '18936'], 'an invoiced stretch is rated at the first prices: 51.00 a unit wrong');
    // One week invoiced for 2, then 1: 660.00 and 789.00 less 330.00.
    strict_1.default.deepEqual(comes(tables, 28, '1', [[0, 7, '2']]), ['111900', '13428']);
    // After two weeks: 330.00 and 594.00 less 297.00, times 2, then 162.00.
    strict_1.default.deepEqual(comes(tables, 28, '1', [[0, 14, '2']]), ['141600', '16992']);
});
(0, node_test_1.default)('a percentage whose rate changed counts each stretch at its own quantity and its own rate', () => {
    const tables = [KIND(FIRST), agreedFrom(7, { ...TENTH, fee: '5' })];
    // 12 % of 660.00 and 5 % of 459.00.
    strict_1.default.deepEqual(comes(tables, 28, '1', [[0, 7, '2']]), ['111900', '10215'], 'the parts of the percentage are not counted at their own quantity');
    // 12 % of 660.00, 5 % of 2 x 297.00 and of 162.00.
    strict_1.default.deepEqual(comes(tables, 28, '1', [[0, 14, '2']]), ['141600', '11700']);
});
(0, node_test_1.default)('time that is not charged, entered after 3 units were invoiced for it, is taken off for 3', () => {
    const pauses = [{ id: 'p', revision: '1', start: on(1), end: on(3) }];
    // Two of the first seven days: 330.00 for five days still, then 1 unit has
    // 12 days by day 14, 660.00: nothing comes back, and 330.00 is new.
    strict_1.default.deepEqual(comes([KIND(FIRST)], 14, '1', [[0, 7, '3']], { pauses })[0], '132000');
    // Five of them: two days, 180.00 for 3 units, then 9 days are 510.00.
    strict_1.default.deepEqual(comes([KIND(FIRST)], 14, '1', [[0, 7, '3']], {
        pauses: [{ ...pauses[0], end: on(6) }],
    })[0], '87000');
});
(0, node_test_1.default)('units added: billed where the prices that are offered make every day cost the same, else refused', () => {
    const { day, fee } = FIRST;
    // Only a price for a day is there: 7 x 90.00, then 7 x 90.00 x 3.
    strict_1.default.equal(comes([KIND({ day, fee })], 14, '3', [[0, 7, '1']])[0], '252000');
    const refused = (tables, said) => strict_1.default.throws(() => comes(tables, 21, '3', [[0, 7, '1']]), ADDED, said);
    refused([KIND(FIRST)], 'added units ride on the first ones');
    // A week's price agreed after they were added reaches back to the first day.
    refused([KIND({ day, fee }), agreedFrom(10, FIRST)], 'added units ride on a price agreed after they came');
});
(0, node_test_1.default)('what is left to do by hand and cannot be worked out just now stays, without an amount', () => {
    const one = {
        recordId: 'r',
        reason: 'To do by hand: That is CAD 60.00 too much: give a credit.',
        day: '2026-05-12',
    };
    const left = (charge) => (0, prepared_bills_js_1.stillLeft)(one, new Map([['r', charge]]));
    for (const kind of ['later', 'stopped'])
        strict_1.default.deepEqual(left({ status: 'refused', kind, reason: 'Not now.' }), [
            {
                ...one,
                byHand: true,
                reason: 'What is left to do here could not be worked out just now. Open the record.',
            },
        ], 'a credit that is still owed leaves the list');
    const charge = (more, unbilled = '0.00') => left({ status: 'charge', unbilled, due: more });
    strict_1.default.deepEqual(charge({}), []);
    strict_1.default.deepEqual(charge({}, '30.00'), []);
    // Something else is due as well: what a person has to do stands all the same.
    strict_1.default.equal(charge({ toDo: ['Give it.'] }, '30.00')[0]?.reason, 'Give it.');
    // Never handed over: the reason of now, not the amount of the day it was tried.
    const never = {
        ...one,
        reason: 'It is billed: give a credit for CAD 210.00.',
    };
    strict_1.default.equal((0, prepared_bills_js_1.stillLeft)(never, new Map([['r', { status: 'refused', reason: 'All credited.' }]]))[0]?.reason, 'All credited.');
});
(0, node_test_1.default)('a drafted credit is named, and only what it leaves is asked for', () => {
    const said = (drafted, asked = 6000n) => (0, charge_balance_js_1.creditWords)(asked, {
        invoices: [{ number: 'INV-1', cents: '21000' }],
        loose: [],
        drafted: drafted.map((cents, at) => ({
            entityId: 'credit',
            recordId: String(at),
            cents: String(cents),
        })),
    }, 'CAD');
    strict_1.default.equal(said([]), 'give a credit for CAD 60.00 on INV-1.');
    strict_1.default.equal(said([6000]), 'A credit for CAD 60.00 is drafted, not issued yet.');
    strict_1.default.equal(said([4000]), 'A credit for CAD 40.00 is drafted, not issued yet; give a credit for CAD 20.00 on INV-1.');
    strict_1.default.equal(said([6000, 6000]), 'Credits for CAD 120.00 are drafted, not issued yet: CAD 60.00 more than there is to credit, so lower that before it is issued.');
});
(0, node_test_1.default)('SALES-TAX-T3A: a credit with tax is not taken off an amount before tax', () => {
    const said = (taxed, used = [{ number: 'GW-1', cents: '5700' }]) => (0, charge_balance_js_1.creditWords)(6000n, {
        invoices: [{ number: 'INV-1', cents: '21000' }],
        loose: used,
        ...(taxed && { taxed }),
    }, 'CAD');
    strict_1.default.match(said(), /give a credit for the rest, CAD 3\.00, on INV-1/u);
    strict_1.default.equal(said(true, []), 'give a credit for CAD 60.00 before sales tax on INV-1.');
    strict_1.default.equal(said(true), 'CAD 60.00 before sales tax is to be credited on INV-1. GW-1 CAD 57.00, sales tax included, was used there already and names no line. If that was for this, credit only what is left beside it: compare them with the tax on both.', 'a difference of an amount with tax and one without is named');
});
