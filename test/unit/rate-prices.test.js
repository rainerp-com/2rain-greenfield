"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RENTAL-FORMS-1: the price form's words and proposals, pure. What a person
 * reads beside an amount is the unit the plan charges, the stored proposal
 * reads back exactly as typed, and nothing the engine refuses is proposed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booked_record_draft_js_1 = require("../../packages/customization/src/booked-record-draft.js");
const service_evidence_js_1 = require("../../packages/canonical-model/src/service-evidence.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const rate_price_words_js_1 = require("../../packages/customization/src/rate-price-words.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const rate_prices_js_1 = require("../../packages/postgres-provider/src/rate-prices.js");
const NS = 'northstar.app:';
const TERMS = NS + 'query.custom_visit_get';
const ZONE = 'America/Edmonton';
const planOf = (unit, name = 'Daily rate') => ({
    ...(0, booked_record_draft_js_1.pricePlan)({ name, unit, schedule: 'end', currency: 'CAD' }),
    bindings: {
        quoteQueryId: NS + 'query.custom_visit_billing_quote',
        evidenceQueryId: TERMS,
        agreedInterval: {
            customerFieldId: NS + 'relation.custom_visit_customer',
            currencyFieldId: NS + 'field.custom_visit_currency',
            startFieldId: NS + 'field.custom_visit_starts_at',
            endFieldId: NS + 'field.custom_visit_ends_at',
            zone: ZONE,
        },
        termsQueryId: TERMS,
        termsFieldId: NS + 'field.custom_visit_billing_proposal',
        publishOperationId: NS + 'operation.custom_visit_billing_publish',
        overrideOperationId: NS + 'operation.custom_visit_billing_override',
        assignmentOperationId: NS + 'operation.custom_visit_billing_assign',
        arrearsSource: { kind: 'agreedInterval' },
    },
});
const viewOf = (...billingPlans) => ({ projections: { surface: { payload: { billingPlans } } } });
const prices = (0, rate_prices_js_1.ratePrices)(undefined);
const propose = (view, amount, from = '2026-03-01', plan = 'Daily rate') => prices.propose(view, TERMS, plan, { price: amount }, from, 'v1');
(0, node_test_1.default)('every unit is shown in the words of the price the plan charges', () => {
    for (const unit of booked_record_draft_js_1.PRICE_UNITS) {
        const view = viewOf(planOf(unit));
        strict_1.default.deepEqual(prices.plans(view, TERMS)[0].slots, [
            { id: 'price', label: `${booked_record_draft_js_1.PRICE_UNIT_WORDS[unit]} (CAD)` },
        ]);
        const proposal = propose(view, '45');
        strict_1.default.ok('text' in proposal);
        strict_1.default.deepEqual(prices.stored(view, TERMS, 'Daily rate', proposal.text), {
            from: '2026-03-01',
            prices: [`CAD 45.00 ${booked_record_draft_js_1.PRICE_UNIT_WORDS[unit]}`],
        });
    }
});
(0, node_test_1.default)('the amount and unit shown are what one unit is charged', () => {
    // Three agreed days, or the once-only fee, quoted by the billing engine
    // from the very text the form stores.
    for (const [unit, days, cents, words] of [
        ['day', 3, '13500', 'CAD 45.00 per day'],
        ['week', 7, '4500', 'CAD 45.00 per week'],
        ['atEnd', 3, '4500', 'CAD 45.00 once, at the end'],
    ]) {
        const plan = planOf(unit);
        const proposal = propose(viewOf(plan), '45.00', '2026-01-01');
        strict_1.default.ok('text' in proposal);
        const shown = prices.stored(viewOf(plan), TERMS, 'Daily rate', proposal.text);
        strict_1.default.deepEqual(shown.prices, [words], 'shown in another unit than it is charged in');
        // After the March clock change, so seven days are one civil week.
        const anchor = '2026-03-10T16:00:00.000Z';
        const end = new Date(Date.parse(anchor) + days * 86_400_000).toISOString();
        const quote = (0, quote_js_1.quoteBillingService)((0, terms_js_1.compileRatePlan)(plan).plan, {
            schemaVersion: 'northstar.billing-quote-evidence/v1',
            tenantId: '00000000-0000-4000-8000-000000000001',
            environmentId: '00000000-0000-4000-8000-000000000002',
            companyId: '00000000-0000-4000-8000-000000000003',
            serviceId: '00000000-0000-4000-8000-000000000004',
            sourceQueryId: TERMS,
            sourceRevision: '1',
            cursor: '1',
            release: 'r',
            customerId: 'c',
            currency: 'CAD',
            serviceUnit: 'each',
            zone: ZONE,
            anchor,
            periodStart: anchor,
            serviceEnd: end,
            asOf: '2026-04-01T00:00:00.000Z',
            basis: 'agreed',
            bands: [
                {
                    id: 'b',
                    quantity: '1',
                    intervals: [{ id: 'b', revision: '1', start: anchor, end }],
                },
            ],
            pauses: [],
            usage: [],
            tables: [
                {
                    ...JSON.parse(proposal.text),
                    publishedAt: '2026-01-02T00:00:00.000Z',
                },
            ],
            assignments: [],
            allocations: [],
        });
        strict_1.default.deepEqual(quote.lines.map((line) => line.differenceCents), [cents], `${unit}: charged otherwise than ${shown.prices.join()}`);
    }
});
(0, node_test_1.default)('a price for each unit says so, and a plan with other terms is never given a plain unit', () => {
    const daily = planOf('day');
    const fee = planOf('atStart');
    const words = (plan) => prices.plans(viewOf(plan), TERMS)[0].slots[0].label;
    const each = (extra, plan = daily) => ({
        ...plan,
        components: [{ ...plan.components[0], ...extra }],
    });
    strict_1.default.equal(words(each({ perQuantity: true }, fee)), 'per unit, once, at the start (CAD)', 'a fee for each unit is shown as one fee');
    // Time is always charged times the record's own quantity, when it has one.
    const counted = {
        ...daily,
        bindings: {
            ...daily.bindings,
            agreedInterval: {
                ...daily.bindings.agreedInterval,
                quantityFieldId: NS + 'field.custom_visit_seats',
            },
        },
    };
    strict_1.default.equal(words(counted), 'per unit, per day (CAD)');
    const proposal = propose(viewOf(counted), '5');
    strict_1.default.ok('text' in proposal);
    strict_1.default.deepEqual(prices.stored(viewOf(counted), TERMS, 'Daily rate', proposal.text).prices, ['CAD 5.00 per unit, per day']);
    // A release states these two defaults on every time price.
    strict_1.default.equal(words(each({ partialTime: 'wholeStarted', minimumScope: 'perEnrollment' })), 'per day (CAD)');
    for (const richer of [
        each({ partialTime: 'prorateShortestTail' }),
        each({ minimumDuration: { period: 'day', count: 3 } }),
        each({ minimumMoney: 'price' }),
        each({ cap: { rate: 'day', times: 5 } }),
        each({ partial: { day: 'prorate' } }),
        each({ discount: { kind: 'amount', amount: 'price', reason: 'r' } }, fee),
        each({
            timing: { when: 'arrears' },
            minimumTerm: { period: 'month', count: 3 },
            occurrence: {
                kind: 'recurring',
                cadence: { kind: 'anniversary', months: 1 },
            },
        }, fee),
        {
            ...daily,
            bindings: {
                ...daily.bindings,
                arrearsSource: {
                    kind: 'evidenceQuery',
                    queryId: TERMS,
                    protocol: service_evidence_js_1.SERVICE_USE_PROTOCOL,
                    subjectId: 's',
                    earlyReturn: {
                        bill: 'actualEnd',
                        minimumTerm: { period: 'day', count: 3 },
                    },
                },
            },
        },
    ])
        strict_1.default.equal(words(richer), 'for price, with the rule’s other terms (CAD)', 'a plan with other terms is described as a plain price');
});
(0, node_test_1.default)('cents are shown as stored, never dropped or rounded', () => {
    const view = viewOf(planOf('day'));
    for (const [typed, shown] of [
        ['45.5', 'CAD 45.50 per day'],
        ['0.99', 'CAD 0.99 per day'],
        ['1200', 'CAD 1200.00 per day'],
    ]) {
        const proposal = propose(view, typed);
        strict_1.default.ok('text' in proposal);
        strict_1.default.deepEqual(prices.stored(view, TERMS, 'Daily rate', proposal.text).prices, [shown], 'another amount is shown than the one stored');
    }
});
(0, node_test_1.default)('a day is the plan’s own calendar day, also when the clocks have changed', () => {
    const view = viewOf(planOf('day'));
    for (const from of ['2026-01-15', '2026-07-15']) {
        const proposal = propose(view, '1', from);
        strict_1.default.ok('text' in proposal);
        strict_1.default.equal(prices.stored(view, TERMS, 'Daily rate', proposal.text).from, from);
    }
});
(0, node_test_1.default)('an amount or day the engine would misread is refused in words', () => {
    const view = viewOf(planOf('day'));
    const refusal = (amount, from) => {
        const proposal = propose(view, amount, from);
        return 'refusal' in proposal ? proposal.refusal : 'proposed';
    };
    for (const amount of ['', '-5', '45,00', '1e3', '045', '$45', '4 5'])
        strict_1.default.match(refusal(amount), /per day as a number, such as 45\.00/u);
    strict_1.default.match(refusal('45.005'), /at most 2 decimal places\.$/u);
    // A rule that could hold more decimals: the limit is this form's own.
    const fine = planOf('day');
    strict_1.default.deepEqual(propose(viewOf({ ...fine, slots: [{ ...fine.slots[0], scale: 4 }] }), '45.005'), {
        refusal: 'Enter the price per day with at most 2 decimal places. This form takes no more, although this price rule could hold 4.',
    });
    strict_1.default.match(refusal('45', ''), /Choose the day/u);
    strict_1.default.match(refusal('45', '2026-02-30'), /./u);
    strict_1.default.notEqual(refusal('45', '2026-02-30'), 'proposed');
    strict_1.default.deepEqual(prices.propose(view, TERMS, 'Other', {}, '', 'v'), {
        refusal: 'Choose a listed price rule.',
    });
});
(0, node_test_1.default)('a proposal of another rule, currency or form is never shown as this price', () => {
    const day = viewOf(planOf('day'), planOf('week', 'Weekly rate'));
    const weekly = propose(day, '45', '2026-03-01', 'Weekly rate');
    strict_1.default.ok('text' in weekly);
    strict_1.default.equal(prices.stored(day, TERMS, 'Daily rate', weekly.text), null);
    strict_1.default.equal(prices.stored(day, TERMS, 'Daily rate', '{"x":1}'), null);
    strict_1.default.equal(prices.stored(day, TERMS, 'Daily rate', null), null);
    const own = propose(day, '45');
    strict_1.default.ok('text' in own);
    strict_1.default.equal(prices.stored(day, TERMS, 'Daily rate', own.text.replace('{"kind":"base"}', '{"customerId":"c","kind":"customer"}')), null);
});
(0, node_test_1.default)('only the rules priced from this record’s own page are listed', () => {
    strict_1.default.deepEqual(prices.plans(viewOf(planOf('day')), NS + 'query.custom_other_get'), []);
});
(0, node_test_1.default)('PRICE-FORMS-2: a proposal for one customer or a list reads back as that customer, list, amount and days', () => {
    const view = viewOf(planOf('day'));
    const scoped = (scope, amount, until = '') => prices.propose(view, TERMS, 'Daily rate', { price: amount }, '2026-03-01', 'v1', scope, until);
    const customer = scoped({ kind: 'own', customerId: 'c-1' }, '40.5', '2026-03-31');
    strict_1.default.ok('text' in customer);
    const row = {
        customerId: 'c-1',
        list: null,
        from: '2026-03-01',
        until: '2026-03-31',
        prices: ['CAD 40.50 per day'],
    };
    const read = (kind, text) => prices.storedScoped(view, TERMS, 'Daily rate', kind, text);
    strict_1.default.deepEqual(read('own', customer.text), row);
    // The last day is charged whole: the end is the next local midnight.
    strict_1.default.equal(JSON.parse(customer.text).effectiveEnd, '2026-04-01T06:00:00.000Z');
    const list = scoped({ kind: 'list', list: ' trade  a ' }, '30');
    strict_1.default.ok('text' in list);
    strict_1.default.deepEqual(read('list', list.text), {
        ...row,
        customerId: null,
        list: 'TRADE A',
        until: null,
        prices: ['CAD 30.00 per day'],
    });
    const given = scoped({ kind: 'assign', customerId: 'c-1', list: 'Trade A', priority: 3 }, '');
    strict_1.default.ok('text' in given);
    strict_1.default.deepEqual(read('assign', given.text), {
        ...row,
        list: 'TRADE A',
        until: null,
        prices: [],
    });
    // One kind is never read as another, nor as the price for everyone.
    strict_1.default.equal(read('own', list.text), null);
    strict_1.default.equal(read('list', customer.text), null);
    strict_1.default.equal(read('assign', customer.text), null);
    strict_1.default.equal(prices.stored(view, TERMS, 'Daily rate', customer.text), null);
    const plan = planOf('day');
    strict_1.default.equal((0, rate_price_words_js_1.priceProposalWords)(plan, customer.text), 'Last entered here: CAD 40.50 per day for one customer, from 2026-03-01 until 2026-03-31. Published prices are under Show prices.');
    strict_1.default.match((0, rate_price_words_js_1.priceProposalWords)(plan, list.text), /for price list TRADE A,/u);
    strict_1.default.match((0, rate_price_words_js_1.priceProposalWords)(plan, given.text), /price list TRADE A for one customer,/u);
    for (const text of ['x', '{}', '{"values":{}}'])
        strict_1.default.equal((0, rate_price_words_js_1.priceProposalWords)(plan, text), 'Text that is not a price for this rule.');
});
(0, node_test_1.default)('PRICE-FORMS-2: a price stored for one customer is never charged to another', () => {
    const view = viewOf(planOf('day'));
    const table = (amount, scope) => {
        const made = prices.propose(view, TERMS, 'Daily rate', { price: amount }, '2026-01-01', amount, scope);
        strict_1.default.ok('text' in made);
        return {
            ...JSON.parse(made.text),
            publishedAt: '2026-01-02T00:00:00.000Z',
        };
    };
    const tables = [
        table('45'),
        table('40', { kind: 'own', customerId: 'one' }),
        table('1', { kind: 'list', list: 'GOLD' }),
    ];
    const charged = (customer) => (0, terms_js_1.selectTable)(tables, customer, [], Date.parse('2026-03-01'), Date.now())
        .table.values.price;
    strict_1.default.equal(charged('one'), '40');
    strict_1.default.equal(charged('another'), '45', 'one customer’s price was charged to another');
});
(0, node_test_1.default)('PRICE-FORMS-2: a proposal stored for another customer than the record’s is never confirmed, and its words say so', () => {
    const plan = planOf('day');
    const view = viewOf(plan);
    const text = (scope) => {
        const made = prices.propose(view, TERMS, 'Daily rate', { price: '40' }, '2026-03-01', 'v1', scope);
        strict_1.default.ok('text' in made);
        return made.text;
    };
    const stored = {
        own: text({ kind: 'own', customerId: 'c-1' }),
        assign: text({
            kind: 'assign',
            customerId: 'c-1',
            list: 'GOLD',
            priority: 1,
        }),
    };
    const own = (customerId) => ({
        customerId,
        customerName: 'Harbour Clinic',
        rows: [],
        lists: [],
        nextPriority: 1,
        now: '',
        published: () => false,
        after: () => ({ words: 'It applies.', lastDay: null }),
    });
    for (const kind of ['own', 'assign']) {
        const review = (customerId) => (0, surface_runtime_js_1.customerPriceReview)('Daily rate', kind, prices.storedScoped(view, TERMS, 'Daily rate', kind, stored[kind]), own(customerId), stored[kind]);
        strict_1.default.equal(review('c-1')?.rows[0][1], 'Harbour Clinic');
        strict_1.default.equal(review('c-2'), null, 'a price stored for one customer was shown as another’s');
        const said = (customer) => (0, rate_price_words_js_1.priceProposalWords)(plan, stored[kind], customer);
        strict_1.default.match(said('c-1'), / for this record’s customer, from/u);
        strict_1.default.match(said('c-2'), / for another customer, not this record’s customer, from/u, 'another customer’s price reads as this one’s');
        strict_1.default.match(said(null), / for one customer, from/u);
    }
    // The customer is read as the rule reads it, a plain value or a link.
    const customer = NS + 'relation.custom_visit_customer';
    strict_1.default.equal((0, rate_price_words_js_1.billedCustomer)({}, plan, { values: { [customer]: 'c-1' } }), 'c-1');
    strict_1.default.equal((0, rate_price_words_js_1.billedCustomer)({}, plan, { values: {} }), null);
});
