"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PRICE-KIND-1, pure: which published set is charged and why, a price a set
 * leaves out, a percentage agreed on one record, and what a pin holds. Every
 * amount is written out by hand; a rule that does not price by anything keeps
 * its bytes and its answers.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const billing_selection_js_1 = require("../../packages/canonical-model/src/billing-selection.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const price_source_words_js_1 = require("../../packages/customization/src/price-source-words.js");
const priced_by_words_js_1 = require("../../packages/customization/src/priced-by-words.js");
const rate_price_words_js_1 = require("../../packages/customization/src/rate-price-words.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const NS = 'northstar.app:';
const DAY = 86_400_000;
const START = '2026-05-04T15:00:00.000Z';
const ID = '00000000-0000-4000-8000-000000000001';
const named = (entity) => ({
    entityId: `${NS}entity.${entity}`,
    queryId: `${NS}query.${entity}_get`,
    nameFieldId: `${NS}field.${entity}_name`,
});
const bindings = (gaps = false) => ({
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
    pricedBy: {
        item: { source: { kind: 'booked', slotId: 'unit' }, ...named('pump') },
        group: { relationId: 'kind', ...named('kind') },
        ...(gaps && { gaps: 'fromList' }),
    },
    publishOperationId: 'p',
    overrideOperationId: 'o',
    assignmentOperationId: 'a',
    termsQueryId: 't',
    termsFieldId: 'f',
});
const drafted = (schedule = 'end') => (0, index_js_1.pricePlan)({
    name: 'Rates',
    unit: 'day',
    also: ['week', 'fourWeek'],
    schedule,
    currency: 'CAD',
});
const planned = (gaps = false, schedule = 'end') => (0, terms_js_1.compileRatePlan)(billing_js_1.BillingPlanSchema.parse({ ...drafted(schedule), bindings: bindings(gaps) }));
let made = 0;
const set = ({ digest }, selector, values, more = {}) => ({
    schemaVersion: 'northstar.billing-rate-table/v1',
    version: `v${String(++made)}`,
    planDigest: digest,
    currency: 'CAD',
    effectiveFrom: '2026-01-01T07:00:00.000Z',
    selector,
    values: values,
    publishedAt: '2026-01-01T07:00:00.000Z',
    ...more,
});
const SMALL = { day: '90.00', week: '330.00', fourWeek: '840.00' };
const LARGE = { week: '600.00', fourWeek: '1500.00' };
const evidence = (tables, days, priced = {
    itemId: 'unit-1',
    groupId: 'large',
}, more = {}) => ({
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
    anchor: START,
    zone: 'America/Edmonton',
    asOf: new Date(Date.parse(START) + days * DAY).toISOString(),
    serviceEnd: new Date(Date.parse(START) + days * DAY).toISOString(),
    periodStart: START,
    basis: 'agreed',
    bands: [
        {
            id: 'b',
            quantity: '1',
            intervals: [
                {
                    id: 'i',
                    revision: '1',
                    start: START,
                    end: new Date(Date.parse(START) + days * DAY).toISOString(),
                },
            ],
        },
    ],
    pauses: [],
    usage: [],
    assignments: [],
    tables,
    allocations: [],
    priced,
    ...more,
});
const quote = ({ plan }, tables, days, priced, more) => {
    const read = evidence(tables, days, priced, more);
    return (0, quote_js_1.quoteBillingCycle)(plan, read, read.asOf);
};
const amount = (...of) => quote(...of).lines[0].entitlementCents;
(0, node_test_1.default)('a price left out is not offered: the brief’s two kinds, by hand', () => {
    const rule = planned();
    const large = set(rule, { kind: 'group', groupId: 'large' }, LARGE);
    const small = set(rule, { kind: 'group', groupId: 'small' }, SMALL);
    // A list price for a day stands beside them and is never mixed in.
    const base = set(rule, { kind: 'base' }, { day: '70.00', week: '300.00' });
    const tables = [large, small, base];
    for (const [kind, days, cents] of [
        ['large', 3, '60000'],
        ['large', 7, '60000'],
        ['large', 7 + 1 / 24, '120000'],
        ['large', 15, '150000'],
        ['large', 30, '210000'],
        ['small', 3, '27000'],
        ['small', 15, '75000'],
        ['small', 16, '84000'],
        ['none', 3, '21000'],
    ])
        strict_1.default.equal(amount(rule, tables, days, { itemId: 'unit-1', groupId: kind }), cents, `${kind}, ${String(days)} days`);
    const three = quote(rule, tables, 3);
    strict_1.default.deepEqual(three.priceSources, [
        {
            componentId: 'rates',
            occurrence: three.lines[0].occurrence,
            selector: { kind: 'group', groupId: 'large' },
            leftOut: ['day'],
            filled: [],
        },
    ]);
    strict_1.default.deepEqual((0, quote_js_1.replayBillingQuote)(JSON.parse(JSON.stringify(three))).lines, three.lines);
});
(0, node_test_1.default)('the closest set wins, whatever was published last', () => {
    const rule = planned();
    const customer = { customerId: 'customer-1' };
    const order = [
        [{ kind: 'record', recordId: 'record-1' }, '10'],
        [{ kind: 'customerItem', ...customer, itemId: 'unit-1' }, '20'],
        [{ kind: 'customerGroup', ...customer, groupId: 'large' }, '30'],
        [{ kind: 'listGroup', listId: 'GOLD', groupId: 'large' }, '40'],
        [{ kind: 'priceList', listId: 'GOLD' }, '50'],
        [{ kind: 'item', itemId: 'unit-1' }, '60'],
        [{ kind: 'group', groupId: 'large' }, '70'],
        [{ kind: 'base' }, '80'],
    ];
    const assignments = [
        {
            publishedAt: '2026-01-01T07:00:00.000Z',
            listId: 'GOLD',
            priority: 1,
            effectiveFrom: '2026-01-01T07:00:00.000Z',
            revision: 'g',
        },
    ];
    // The least close is the newest.
    const tables = order.map(([selector, day], k) => set(rule, selector, { day }, {
        publishedAt: `2026-02-${String(k + 1).padStart(2, '0')}T07:00:00.000Z`,
    }));
    for (let from = 0; from < order.length; from += 1)
        strict_1.default.equal(amount(rule, tables.slice(from), 1, undefined, { assignments }), `${order[from][1]}00`, `the closest of ${String(order.length - from)} was not charged`);
    // Another customer's, record's, unit's or kind's is nobody else's.
    const others = [
        set(rule, { kind: 'record', recordId: 'record-2' }, { day: '1' }),
        set(rule, { kind: 'item', itemId: 'unit-2' }, { day: '1' }),
        set(rule, { kind: 'group', groupId: 'small' }, { day: '1' }),
        set(rule, { kind: 'listGroup', listId: 'GOLD', groupId: 'large' }, { day: '1' }),
        set(rule, { kind: 'customerGroup', customerId: 'customer-2', groupId: 'large' }, { day: '1' }),
    ];
    strict_1.default.equal(amount(rule, [...others, tables[7]], 1), '8000');
});
(0, node_test_1.default)('gaps from the list: only when the rule says so, only the missing price, and both sets are pinned', () => {
    const [without, rule] = [planned(), planned(true)];
    const sets = (of) => [
        set(of, { kind: 'group', groupId: 'large' }, LARGE),
        set(of, { kind: 'base' }, SMALL),
    ];
    strict_1.default.equal(amount(without, sets(without), 3), '60000');
    const tables = sets(rule);
    const three = quote(rule, tables, 3);
    strict_1.default.equal(three.lines[0].entitlementCents, '27000');
    strict_1.default.deepEqual(three.priceSources[0].filled, ['day']);
    // A week is the kind's own 600.00, never the list's 330.00.
    strict_1.default.equal(amount(rule, tables, 7), '60000');
    strict_1.default.equal(three.terms[0].version, `${tables[0].version}+${tables[1].version}`);
    (0, quote_js_1.replayBillingQuote)(JSON.parse(JSON.stringify(three)));
    // Billed once, a later set for either changes nothing.
    const later = [
        ...tables,
        set(rule, { kind: 'base' }, { day: '1' }, {
            publishedAt: '2026-05-05T07:00:00.000Z',
        }),
    ];
    strict_1.default.equal(amount(rule, later, 3, undefined, { termPins: three.terms }), '27000', 'a pinned gap was filled from another list');
    strict_1.default.throws(() => quote(rule, [tables[0]], 3, undefined, { termPins: three.terms }), /Pinned billing terms are no longer published/u);
});
(0, node_test_1.default)('a pinned set stays when the unit is moved to another kind', () => {
    const rule = planned();
    const tables = [
        set(rule, { kind: 'group', groupId: 'large' }, LARGE),
        set(rule, { kind: 'group', groupId: 'small' }, SMALL),
    ];
    const week = quote(rule, tables, 7);
    strict_1.default.equal(amount(rule, tables, 14, { itemId: 'unit-1', groupId: 'small' }, {
        termPins: week.terms,
    }), '120000', 'billed time took the prices of another kind');
});
(0, node_test_1.default)('a percentage agreed on a record: each price half up, and never a figure that does not agree', () => {
    const rule = planned();
    strict_1.default.equal((0, billing_selection_js_1.lessPercent)('330.00', '10', 2), '297.00');
    strict_1.default.equal((0, billing_selection_js_1.lessPercent)('0.05', '10', 2), '0.05');
    strict_1.default.equal((0, billing_selection_js_1.lessPercent)('0.15', '50', 2), '0.08');
    const agreed = (values, percentOff = '10') => set(rule, { kind: 'record', recordId: 'record-1' }, values, {
        agreed: { percentOff, before: SMALL },
    });
    const right = agreed({ day: '81.00', week: '297.00', fourWeek: '756.00' });
    strict_1.default.equal(amount(rule, [right], 16), '75600');
    for (const wrong of [
        agreed({ day: '81.00', week: '297.00', fourWeek: '755.99' }),
        agreed({ day: '81.00', week: '297.00' }),
        agreed({ day: '81.00', week: '297.00', fourWeek: '756.00' }, '101'),
    ])
        strict_1.default.throws(() => amount(rule, [wrong], 16), /The agreed percentage does not give these prices/u);
});
(0, node_test_1.default)('a price agreed for one thing is never charged for another, and never replaced in silence', () => {
    const rule = planned();
    const agreed = set(rule, { kind: 'record', recordId: 'record-1' }, { day: '80' }, { agreedFor: { itemId: 'unit-9', groupId: 'small' } });
    const base = set(rule, { kind: 'base' }, { day: '70' });
    strict_1.default.throws(() => amount(rule, [agreed, base], 1), {
        message: billing_selection_js_1.AGREED_FOR_ANOTHER,
    });
    // Another unit of the same kind is what it was agreed for.
    strict_1.default.equal(amount(rule, [agreed, base], 1, { itemId: 'unit-1', groupId: 'small' }), '8000');
});
(0, node_test_1.default)('with nothing billed any more, a price agreed since wins over the old pins; one taken back does not come back', () => {
    const rule = planned();
    const kind = set(rule, { kind: 'group', groupId: 'large' }, LARGE);
    const { terms } = quote(rule, [kind], 7);
    const record = { kind: 'record', recordId: 'record-1' };
    const agreed = set(rule, record, { week: '500' }, {
        publishedAt: '2026-05-01T07:00:00.000Z',
    });
    const ended = set(rule, record, { week: '500' }, {
        publishedAt: '2026-05-02T07:00:00.000Z',
        takenBack: true,
    });
    const coverage = (termPins) => ({
        revision: 1,
        termPins,
        pinsCustomerId: 'customer-1',
        chargeSets: [],
        lines: [],
    });
    const kept = (pins, tables) => (0, billing_charge_set_js_1.usablePins)(coverage(pins), {}, tables).length;
    strict_1.default.equal(kept(terms, [kind]), 1);
    strict_1.default.equal(kept(terms, [kind, agreed]), 0, 'the agreed price is unused');
    strict_1.default.equal(kept(terms, [kind, agreed, ended]), 1);
    const { terms: own } = quote(rule, [kind, agreed], 7);
    strict_1.default.equal(kept(own, [kind, agreed]), 1);
    strict_1.default.equal(kept(own, [kind, agreed, ended]), 0, 'a price taken back');
    strict_1.default.equal(amount(rule, [kind, agreed, ended], 7), '60000');
});
(0, node_test_1.default)('agreed once a week is billed: it counts from there, and taken back from its own day', () => {
    const rule = planned();
    const kind = set(rule, { kind: 'group', groupId: 'large' }, LARGE);
    const week = quote(rule, [kind], 7);
    const on = (days) => new Date(Date.parse(START) + days * DAY).toISOString();
    const record = { kind: 'record', recordId: 'record-1' };
    const agreed = set(rule, record, { day: '50', week: '300' }, {
        effectiveFrom: on(7),
        publishedAt: on(7.5),
    });
    const then = { termPins: week.terms, pricedAt: START };
    const cents = (tables, days) => amount(rule, tables, days, undefined, then);
    // One week at 600.00 is billed. Then 2 x 50.00, a week 300.00, 300.00 + 50.00.
    strict_1.default.equal(cents([kind, agreed], 7), '60000', 'billed time was repriced');
    strict_1.default.equal(cents([kind, agreed], 9), '70000');
    strict_1.default.equal(cents([kind, agreed], 14), '90000');
    strict_1.default.equal(cents([kind, agreed], 15), '95000');
    const both = quote(rule, [kind, agreed], 15, undefined, then);
    strict_1.default.deepEqual(both.priceSources[0].selector, record);
    // One stretch, counted from the start; its words add up to the cent.
    strict_1.default.deepEqual(both.timeWindows.map((w) => [w.from, w.agreed]), [
        [
            { at: START, kind: 'agreedStart' },
            {
                since: on(7),
                beforeCents: '30000',
                chargedCents: '60000',
                comesToCents: '95000',
            },
        ],
    ]);
    (0, quote_js_1.replayBillingQuote)(JSON.parse(JSON.stringify(both)));
    // Taken back from day 14 on: the kind's price again, less its two weeks.
    const back = set(rule, record, { week: '300' }, {
        effectiveFrom: on(14),
        publishedAt: on(14.5),
        takenBack: true,
    });
    strict_1.default.equal(cents([kind, agreed, back], 14), '90000');
    strict_1.default.equal(cents([kind, agreed, back], 16), '120000', '900 + 1500 - 1200');
});
(0, node_test_1.default)('the prices found at the hand-over stay; what is published later is for others', () => {
    const rule = planned();
    const old = set(rule, { kind: 'group', groupId: 'large' }, LARGE);
    const dearer = set(rule, { kind: 'group', groupId: 'large' }, { week: '900' }, {
        publishedAt: '2026-05-05T07:00:00.000Z',
    });
    const closer = set(rule, { kind: 'item', itemId: 'unit-1' }, { day: '1' }, {
        publishedAt: '2026-05-05T07:00:00.000Z',
    });
    const priced = { itemId: 'unit-1', groupId: 'large', frozenAt: START };
    strict_1.default.equal(amount(rule, [old, dearer, closer], 3, priced), '60000');
    // None was there at the hand-over: the one entered since is charged.
    strict_1.default.equal(amount(rule, [dearer], 3, priced), '90000');
    // One agreed on the record itself is a person's own choice.
    const agreed = set(rule, { kind: 'record', recordId: 'record-1' }, { day: '5' }, {
        publishedAt: '2026-05-05T07:00:00.000Z',
    });
    strict_1.default.equal(amount(rule, [old, dearer, agreed], 3, priced), '1500');
});
(0, node_test_1.default)('a kind with only a week price, billed as soon as 28 days cost no more', () => {
    const rule = planned(false, 'days28Reached');
    const only = set(rule, { kind: 'group', groupId: 'large' }, { week: '600' });
    const both = set(rule, { kind: 'group', groupId: 'large' }, LARGE);
    const early = (table, days) => {
        const at = (n) => new Date(Date.parse(START) + n * DAY).toISOString();
        const read = evidence([table], days, undefined, {
            serviceEnd: null,
            owed: 'priceReached',
            bands: [
                {
                    id: 'b',
                    quantity: '1',
                    intervals: [{ id: 'i', revision: '1', start: START, end: null }],
                },
            ],
        });
        return (0, quote_js_1.quoteBillingCycle)(rule.plan, read, at(28)).lines[0]
            .entitlementCents;
    };
    // The 22nd day begins the fourth week; the 15th a third, dearer than 1,500.
    strict_1.default.equal(early(only, 21.1), '240000');
    strict_1.default.throws(() => early(only, 20.9), /is not reached/u);
    strict_1.default.equal(early(both, 14.1), '150000');
    strict_1.default.throws(() => early(both, 13.9), /is not reached/u);
});
(0, node_test_1.default)('what may be left out, and which prices a rule can hold', () => {
    const rule = planned();
    const plain = (0, terms_js_1.compileRatePlan)(billing_js_1.BillingPlanSchema.parse(drafted()));
    strict_1.default.deepEqual([...(0, billing_selection_js_1.optionalPriceSlots)(rule.plan)].sort(), [
        'day',
        'fourWeek',
        'week',
    ]);
    strict_1.default.equal((0, billing_selection_js_1.optionalPriceSlots)(plain.plan).size, 0);
    const publish = (of, selector, values) => {
        const { publishedAt, ...table } = set(of, selector, values);
        void publishedAt;
        return (0, terms_js_1.publishRateTable)(of.plan, table);
    };
    strict_1.default.throws(() => publish(rule, { kind: 'base' }, {}), /at least one/u);
    strict_1.default.throws(() => publish(plain, { kind: 'base' }, LARGE), /exactly the declared slots/u);
    strict_1.default.throws(() => publish(rule, { kind: 'customer', customerId: 'c' }, SMALL), /names what it is for/u);
    strict_1.default.throws(() => publish(plain, { kind: 'group', groupId: 'g' }, SMALL), /no prices of that kind/u);
    // A price of nothing is a price.
    strict_1.default.equal(amount(rule, [set(rule, { kind: 'group', groupId: 'large' }, { day: '0', week: '1' })], 3), '0');
});
(0, node_test_1.default)('a rule that prices by nothing keeps its reader; one that does needs the new one', () => {
    const floor = (plan) => (0, billing_js_1.billingReleaseTerms)([plan]).floor;
    const { pricedBy, ...rest } = bindings();
    strict_1.default.ok(pricedBy);
    strict_1.default.ok(floor({ ...drafted(), bindings: rest }) < billing_js_1.BILLING_PRICED_BY_SURFACE_READER);
    strict_1.default.equal(floor({ ...drafted(), bindings: bindings() }), billing_js_1.BILLING_PRICED_BY_SURFACE_READER);
    // As before: the customer, then the list, then everyone.
    const plain = (0, terms_js_1.compileRatePlan)(billing_js_1.BillingPlanSchema.parse(drafted()));
    const own = set(plain, { kind: 'customer', customerId: 'c' }, SMALL);
    const base = set(plain, { kind: 'base' }, SMALL);
    const at = Date.parse(START);
    strict_1.default.equal((0, billing_selection_js_1.selectTable)([base, own], 'c', [], at, at).table, own);
    strict_1.default.equal((0, billing_selection_js_1.selectTable)([base, own], 'd', [], at, at).table, base);
});
(0, node_test_1.default)('the words: where a price comes from on the page; nothing private on the invoice', () => {
    const names = { item: 'Pump 7', group: 'Large pumps', customer: 'Acme' };
    const source = {
        selector: { kind: 'customerGroup', customerId: 'c', groupId: 'g' },
        offered: ['week', 'fourWeek'],
        leftOut: ['day'],
        filled: [],
    };
    strict_1.default.equal((0, index_js_1.priceSourceWords)(source, names), 'Price of Acme for Large pumps; it has no daily price, so at least one week is charged.');
    strict_1.default.equal((0, index_js_1.priceSourceOnInvoice)(source, names), 'Agreed price for Large pumps; it has no daily price, so at least one week is charged.');
    const list = { kind: 'priceList', listId: 'SECRET 40' };
    const record = { kind: 'record', recordId: 'r' };
    for (const selector of [list, record])
        strict_1.default.doesNotMatch((0, index_js_1.priceSourceOnInvoice)({ ...source, selector, percentOff: '10', leftOut: [] }, names), /SECRET|10|%|Acme/u);
    strict_1.default.equal((0, index_js_1.priceSourceWords)({ ...source, selector: { kind: 'group', groupId: 'g' } }, {}), 'Price for its kind; it has no daily price, so at least one week is charged.');
});
(0, node_test_1.default)('the form’s key says the same choice back', () => {
    for (const choice of [
        { item: { slotId: `${NS}slot.a` } },
        { item: { slotId: `${NS}slot.a` }, group: `${NS}relation.b` },
        { item: { link: `${NS}relation.a` }, group: `${NS}relation.b` },
        { group: `${NS}relation.b` },
    ])
        strict_1.default.deepEqual((0, index_js_1.pricedByOf)((0, index_js_1.pricedByKey)(choice)), choice);
    strict_1.default.equal((0, index_js_1.pricedByOf)('a|b|c'), null);
});
(0, node_test_1.default)('a rule without the choice quotes what it quoted before this packet, byte for byte', () => {
    const plain = (0, terms_js_1.compileRatePlan)(billing_js_1.BillingPlanSchema.parse(drafted()));
    const table = (version, selector, day) => set(plain, selector, { ...SMALL, day }, { version });
    const { priced, ...read } = evidence([
        table('1', { kind: 'base' }, '90.00'),
        table('2', { kind: 'priceList', listId: 'GOLD' }, '80.00'),
        table('3', { kind: 'customer', customerId: 'customer-1' }, '85.00'),
    ], 37, undefined, {
        assignments: [
            {
                publishedAt: '2026-01-01T07:00:00.000Z',
                listId: 'GOLD',
                priority: 1,
                effectiveFrom: '2026-01-01T07:00:00.000Z',
                revision: 'g',
            },
        ],
    });
    strict_1.default.ok(priced);
    const { lines, terms, planDigest, priceSources } = (0, quote_js_1.quoteBillingCycle)(plain.plan, read, read.asOf);
    // 28 days 840.00, a week 330.00 and 2 x 85.00 of the customer's own.
    strict_1.default.equal(lines[0].entitlementCents, '134000');
    strict_1.default.equal(priceSources, undefined);
    strict_1.default.equal((0, canonicalize_js_1.canonicalizeAndHash)({ lines, terms, planDigest }).contentHash, '73febde833a162b89159fe79369d073c05eae3f1b7533439813b333bec9830ec');
});
const RECORD = { kind: 'record', recordId: 'record-1' };
const on = (days) => new Date(Date.parse(START) + days * DAY).toISOString();
/** Ten per cent off 90, 330 and 840. */
const TENTH = { day: '81.00', week: '297.00', fourWeek: '756.00' };
/** A price agreed on the record, or taken back, from a day, published then. */
const agreedFrom = (rule, days, values, published, more = {}) => set(rule, RECORD, values, {
    effectiveFrom: days === null ? '2000-01-01T00:00:00.000Z' : on(days),
    publishedAt: on(published),
    ...more,
});
(0, node_test_1.default)('a discount agreed in mid-hire: days and weeks never start counting again', () => {
    const rule = planned();
    const kind = set(rule, { kind: 'group', groupId: 'large' }, SMALL);
    const tenth = agreedFrom(rule, 7, TENTH, 7.5);
    const all = (tables, days) => amount(rule, tables, days);
    strict_1.default.equal(all([kind], 28), '84000');
    strict_1.default.equal(all([kind, tenth], 28), '78900', '330.00 and 756.00 less 297.00, never 1,086.00');
    // Back to the first price from day 15: 330 + 297 + (840 - 660).
    const back = agreedFrom(rule, 14, TENTH, 14.5, { takenBack: true });
    strict_1.default.equal(all([kind, tenth, back], 28), '80700');
    // A higher price: 330 + (1000 - 400).
    const higher = agreedFrom(rule, 7, { day: '100', week: '400', fourWeek: '1000' }, 7.5);
    strict_1.default.equal(all([kind, higher], 28), '93000');
    // One that only lowers the day never costs a week in days besides.
    const days = agreedFrom(rule, 4, { day: '10', week: '330', fourWeek: '840' }, 4.5);
    const held = quote(rule, [kind, days], 7);
    strict_1.default.equal(held.lines[0].entitlementCents, '33000');
    strict_1.default.equal(held.timeWindows[0].agreed.held, true);
});
(0, node_test_1.default)('any agreed prices: what is billed stays, and a lower price never costs more', () => {
    const rule = planned();
    // A fixed seed: the same thousand hires on every run.
    let seed = 20261224;
    const random = (below) => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return Math.floor((seed / 2147483648) * below);
    };
    const some = (upTo = {}) => Object.fromEntries(['day', 'week', 'fourWeek'].map((unit, k) => [
        unit,
        (1 +
            random(Number(upTo[unit] ?? [120, 700, 2400][k]) - 1) +
            random(100) / 100).toFixed(2),
    ]));
    /** The same days at one set of prices, as if there were no other. */
    const alone = (values, days) => BigInt(amount(rule, [set(rule, { kind: 'group', groupId: 'large' }, values)], days));
    const isLower = (now, was) => ['day', 'week', 'fourWeek'].every((unit) => Number(now[unit]) <= Number(was[unit]));
    for (let round = 0; round < 120; round += 1) {
        const first = some();
        const second = round % 2 ? some(first) : some();
        const third = round % 3 ? some(second) : first;
        const [from, again] = [1 + random(20), 22 + random(12)];
        const days = again + 1 + random(20);
        const sets = [
            set(rule, { kind: 'group', groupId: 'large' }, first),
            agreedFrom(rule, from, second, from),
            agreedFrom(rule, again, third, again),
        ];
        const comes = (until, k = 2) => {
            if (!k)
                return alone(first, until);
            const [values, was, at] = k === 1 ? [second, first, from] : [third, second, again];
            if (until <= at)
                return comes(until, k - 1);
            const more = alone(values, until) - alone(values, at);
            const now = comes(at, k - 1) + (more > 0n ? more : 0n);
            const without = comes(until, k - 1);
            return isLower(values, was) && without < now ? without : now;
        };
        const said = JSON.stringify({ first, second, third, from, again, days });
        for (const until of [from, again, days])
            strict_1.default.equal(BigInt(amount(rule, sets, until)), comes(until), `${said} until ${String(until)}`);
        if (isLower(second, first))
            strict_1.default.ok(BigInt(amount(rule, sets.slice(0, 2), days)) <= alone(first, days), `a lower price cost more: ${said}`);
    }
});
(0, node_test_1.default)('the newest agreement counts for the days it names; one taken back leaves the others', () => {
    const rule = planned();
    const kind = set(rule, { kind: 'group', groupId: 'large' }, SMALL);
    // Agreed from day 29 while four weeks were billed; that bill was voided,
    // and a fifth less was agreed for the whole record.
    const later = agreedFrom(rule, 28, TENTH, 28.5);
    const fifth = { day: '72.00', week: '264.00', fourWeek: '672.00' };
    const whole = agreedFrom(rule, null, fifth, 29);
    strict_1.default.equal(amount(rule, [kind, later], 56), '159600', '840 + 1512 - 756');
    strict_1.default.equal(amount(rule, [kind, later, whole], 56), '134400', 'an older agreement beat the newest one');
    // Only the one from day 29 is taken back.
    const end = agreedFrom(rule, 28, TENTH, 30, { takenBack: true });
    strict_1.default.equal(amount(rule, [kind, later, end], 56), '168000');
    // The one for the days before is, and that from day 29 stays.
    const before = agreedFrom(rule, null, fifth, 28.2);
    const ended = agreedFrom(rule, null, fifth, 31, {
        takenBack: true,
        effectiveEnd: on(28),
    });
    strict_1.default.equal(amount(rule, [kind, before, later, ended], 56), '159600', 'taking one back took the other with it');
});
(0, node_test_1.default)('a rule priced period by period: the agreed price counts from the day that was said', () => {
    const plan = (0, index_js_1.pricePlan)({
        name: 'Rates',
        unit: 'day',
        schedule: 'days7',
        currency: 'CAD',
    });
    const rule = (0, terms_js_1.compileRatePlan)(billing_js_1.BillingPlanSchema.parse({ ...plan, bindings: bindings() }));
    const daily = (price) => ({ [rule.plan.slots[0].id]: price });
    const kind = set(rule, { kind: 'group', groupId: 'large' }, daily('90'));
    const agreed = agreedFrom(rule, 7, daily('50'), 7.5);
    strict_1.default.notEqual(rule.plan.pricingWindow, 'serviceTerm');
    strict_1.default.equal(amount(rule, [kind, agreed], 14), '98000', '630.00 and 350.00');
    // The next month opens at the agreed price; taken back, at the kind's.
    strict_1.default.equal(amount(rule, [kind, agreed], 40), '228000', '630 + 33 x 50');
    const back = agreedFrom(rule, 14, daily('50'), 14.5, { takenBack: true });
    strict_1.default.equal(amount(rule, [kind, agreed, back], 40), '332000');
});
(0, node_test_1.default)('a percentage agreed later follows its new rate from its day', () => {
    const plain = drafted();
    const timing = { when: 'arrears' };
    const rule = (0, terms_js_1.compileRatePlan)(billing_js_1.BillingPlanSchema.parse({
        ...drafted(),
        bindings: bindings(),
        slots: [...plain.slots, { id: 'fee', kind: 'percentage', scale: 2 }],
        components: [
            ...plain.components.map((c) => ({ ...c, timing })),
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
    const fee = (tables, days) => quote(rule, tables, days).lines.find((l) => l.componentId === 'service')
        .entitlementCents;
    const kind = set(rule, { kind: 'group', groupId: 'large' }, {
        ...SMALL,
        fee: '12',
    });
    const free = agreedFrom(rule, 7, { ...SMALL, fee: '0' }, 7.5);
    strict_1.default.equal(fee([kind], 28), '10080');
    strict_1.default.equal(fee([kind, free], 28), '3960', '12% of the billed 330.00 only');
    // Ten per cent off is off the prices: the rate stays 12, or is refused.
    const off = (rate) => agreedFrom(rule, 7, { ...TENTH, fee: rate }, 7.5, {
        agreed: { percentOff: '10', before: { ...SMALL, fee: '12' } },
    });
    strict_1.default.equal(fee([kind, off('12')], 28), '9468', '12% of 789.00');
    strict_1.default.throws(() => fee([kind, off('10.8')], 28), /The agreed percentage does not give these prices/u);
    // 12% of 330.00 and 5% of 756.00 less 297.00.
    const less = agreedFrom(rule, 7, { ...TENTH, fee: '5' }, 7.5);
    strict_1.default.equal(fee([kind, less], 28), '6255');
});
(0, node_test_1.default)('two prices that stand equal are named, and neither is taken', () => {
    const rule = planned();
    const lists = ['GOLD', 'SILVER'].map((listId) => set(rule, { kind: 'priceList', listId }, SMALL));
    const assignments = ['GOLD', 'SILVER'].map((listId) => ({
        publishedAt: '2026-01-01T07:00:00.000Z',
        listId,
        priority: 1,
        effectiveFrom: '2026-01-01T07:00:00.000Z',
        revision: listId,
    }));
    strict_1.default.throws(() => amount(rule, lists, 3, undefined, { assignments }), (error) => error instanceof billing_selection_js_1.AmbiguousPrices &&
        (0, price_source_words_js_1.equalPricesWords)(error.tables) ===
            '“Price list GOLD” from 2026-01-01 and “Price list SILVER” from 2026-01-01');
});
(0, node_test_1.default)('the words of a record page: what is agreed, what it leaves out, and what it comes to', () => {
    const rule = planned();
    const stored = (table) => {
        const { publishedAt, ...body } = table;
        strict_1.default.ok(publishedAt);
        return (0, rate_price_words_js_1.priceProposalWords)(rule.plan, JSON.stringify(body));
    };
    strict_1.default.equal(stored(set(rule, { kind: 'group', groupId: 'large' }, LARGE)), 'Last entered here: no price per day, CAD 600.00 per week, CAD 1500.00 per 4 weeks (28 days) for one kind, from 2026-01-01. Published prices are under Show prices.');
    strict_1.default.match(stored(agreedFrom(rule, null, LARGE, 1)), /for this record, all of it\./u);
    const now = { total: '789.00', billed: '330.00', next: '459.00' };
    strict_1.default.equal((0, priced_by_words_js_1.agreedAmountWords)('CAD', now, '840.00'), 'With this the record comes to CAD 789.00 for the time until now: CAD 330.00 is on issued invoices, and the next bill for that time is CAD 459.00. Without this it is CAD 840.00.');
    strict_1.default.match((0, priced_by_words_js_1.agreedAmountWords)('CAD', { ...now, total: '330.00', next: '0.00' }, null), /the next bill for that time is CAD 0\.00\. So nothing more is charged for it\.$/u);
});
(0, node_test_1.default)('time that is not charged, beside a price agreed in mid-hire', () => {
    const rule = planned();
    const kind = set(rule, { kind: 'group', groupId: 'large' }, SMALL);
    const tenth = agreedFrom(rule, 7, TENTH, 7.5);
    const down = (from, to) => ({
        pauses: [{ id: 'p', revision: '1', start: on(from), end: on(to) }],
    });
    const comes = (days, pause) => amount(rule, [kind, tenth], days, undefined, pause);
    strict_1.default.equal(comes(28), '78900', 'without a pause');
    // Five of the first seven days, entered later: 180 + (459 - 162), then
    // 180 + 756 - 162.
    strict_1.default.equal(comes(14, down(1, 6)), '47700');
    strict_1.default.equal(comes(28, down(1, 6)), '77400');
    // Across the day the price changes: 330 + (459 - 297), then 330 + 756 - 297.
    strict_1.default.equal(comes(14, down(5, 10)), '49200');
    strict_1.default.equal(comes(28, down(5, 10)), '78900');
});
(0, node_test_1.default)('billed early, a pause that ends after the review: the price of the period is not reached by it', () => {
    const rule = planned(false, 'days28Reached');
    const tables = [
        set(rule, { kind: 'group', groupId: 'large' }, SMALL),
        agreedFrom(rule, 28, TENTH, 28.5),
    ];
    const at = (now, pauses = []) => {
        const read = evidence(tables, 56, undefined, {
            asOf: on(now),
            serviceEnd: null,
            owed: 'priceReached',
            periodStart: on(28),
            pauses,
            bands: [
                {
                    id: 'b',
                    quantity: '1',
                    intervals: [{ id: 'i', revision: '1', start: START, end: null }],
                },
            ],
        });
        return (0, quote_js_1.quoteBillingCycle)(rule.plan, read, on(56)).lines[0]
            .entitlementCents;
    };
    // 16 days of the second 28 cost their price: 840 + 1,512 - 756.
    strict_1.default.equal(at(43.5), '159600');
    // Five days are charged so far, 297.00, and two more after the day it is said
    // to work again cost no more. It may work again sooner: 17 days are 756.00.
    strict_1.default.throws(() => at(44, [{ id: 'p', revision: '1', start: on(33), end: on(54) }]), quote_js_1.PriceNotReached, 'billed early for time that is not charged');
});
(0, node_test_1.default)('the words of a percentage whose rate changed add up', () => {
    strict_1.default.equal((0, rate_price_words_js_1.percentageChargeWords)({
        componentId: 'waiver',
        occurrence: JSON.stringify(['pct', 't']),
        derivation: [
            {
                rate: '12',
                base: 'rates',
                parts: [
                    { rate: '12', baseCents: '33000' },
                    { rate: '5', baseCents: '29700' },
                    { rate: '5', baseCents: '16200' },
                ],
            },
        ],
    }, [{ componentId: 'rates', occurrence: 't', entitlementCents: '78900' }], { before: '3960' }), 'Waiver: 12 % of 330.00 + 5 % of 459.00 for the time charged since the start; 39.60 of this percentage is billed already.');
});
