"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-AT-CAP-1, "Ready to bill", pure: what a press may do with the amount a
 * person saw, one request for one record of one page, and what the page says.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const ready_to_bill_js_1 = require("../../apps/web/src/ready-to-bill.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const billing_generate_js_1 = require("../../packages/postgres-provider/src/billing-generate.js");
const billing_credited_js_1 = require("../../packages/postgres-provider/src/billing-credited.js");
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const rate_price_words_js_1 = require("../../packages/customization/src/rate-price-words.js");
const charge = (unbilled, due = {}) => ({
    status: 'charge',
    total: unbilled,
    billed: '0.00',
    unbilled,
    currency: 'CAD',
    asOf: '2026-05-19T19:00:00.000Z',
    nothingDueYet: false,
    atEnd: null,
    due: {
        customerId: 'c',
        coverage: '1',
        since: '2026-05-20T01:30:00.000Z',
        zone: 'America/Edmonton',
        drafts: [],
        why: ['The price was reached.'],
        hold: null,
        touched: null,
        ...due,
    },
});
(0, node_test_1.default)('a press bills the amount that was seen, or says why not', () => {
    strict_1.default.equal((0, ready_to_bill_js_1.pressRefusal)(charge('1000.00'), '1000.00', false), null);
    strict_1.default.match((0, ready_to_bill_js_1.pressRefusal)(charge('1200.00'), '1000.00', false) ?? 'billed', /The amount is CAD 1,200\.00 now/u, 'another amount than the one seen is billed');
    strict_1.default.match((0, ready_to_bill_js_1.pressRefusal)(charge('0.00'), '1000.00', true), /billed already/u);
    strict_1.default.match((0, ready_to_bill_js_1.pressRefusal)(undefined, '1.00', false), /cannot be read/u);
    strict_1.default.equal((0, ready_to_bill_js_1.pressRefusal)({ status: 'refused', reason: 'No price.' }, '1.00', false), 'No price.');
    const held = charge('1000.00', { hold: 'Invoice 1042 was voided on 3 Jun.' });
    strict_1.default.match((0, ready_to_bill_js_1.pressRefusal)(held, '1000.00', false), /1042 was voided/u);
    strict_1.default.equal((0, ready_to_bill_js_1.pressRefusal)(held, '1000.00', true), null);
    const touched = charge('1000.00', { touched: 'A person changed it.' });
    for (const again of [false, true])
        strict_1.default.equal((0, ready_to_bill_js_1.pressRefusal)(touched, '1000.00', again), 'A person changed it.');
});
(0, node_test_1.default)('one page’s press for one record is one request', () => {
    strict_1.default.equal((0, ready_to_bill_js_1.pressKey)('page', 'a'), (0, ready_to_bill_js_1.pressKey)('page', 'a'));
    strict_1.default.notEqual((0, ready_to_bill_js_1.pressKey)('page', 'a'), (0, ready_to_bill_js_1.pressKey)('page', 'b'));
    strict_1.default.notEqual((0, ready_to_bill_js_1.pressKey)('page', 'a'), (0, ready_to_bill_js_1.pressKey)('other', 'a'));
    strict_1.default.match((0, ready_to_bill_js_1.pressKey)('page', 'a'), /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/u);
});
const row = (recordId, value) => ({
    recordId,
    revision: 1,
    name: `<b>${recordId}</b>`,
    customer: 'Customer A',
    charge: value,
});
const pageOf = (rows, rest = false) => ({
    rows,
    page: 1,
    from: 0,
    total: 40,
    rest,
});
const links = {
    record: (id) => `/r/${id}`,
    at: (n, rest = []) => `/p/${String(n)}/${rest.join(',')}`,
    draft: (entityId, id) => `/d/${entityId}/${id}`,
    list: '/list',
};
const LATER = 'The records on this page take too long to work out together.';
(0, node_test_1.default)('held records and changed drafts stand apart, and what was not looked at is said', () => {
    const page = pageOf([
        row('one', charge('1000.00')),
        row('two', charge('500.00', { hold: 'Invoice 7 was voided.' })),
        row('three', charge('500.00', { touched: 'A person changed it.' })),
        row('four', charge('0.00')),
        row('five', { status: 'refused', reason: 'No price is published.' }),
    ]);
    const html = (0, surface_runtime_js_1.renderReadyPage)('Orders', page, links, true);
    strict_1.default.match(html, /looked at records 1 to 5 of 40/u);
    strict_1.default.match(html, /35 not looked at yet/u);
    strict_1.default.match(html, /name="bill_one" value="1000\.00"[^>]*checked/u);
    strict_1.default.doesNotMatch(html, /type="checkbox" name="bill_(?:two|three|four)"/u);
    strict_1.default.match(html, /<button[^>]*name="bill_two"[^>]*>Bill this again/u);
    strict_1.default.doesNotMatch(html, /name="bill_three"|\/r\/four|<b>/u);
    strict_1.default.match(html, /No price is published\./u);
    strict_1.default.match(html, /All rows here: CAD 1,000\.00\./u);
    const reader = (0, surface_runtime_js_1.renderReadyPage)('Orders', page, links, false);
    strict_1.default.doesNotMatch(reader, /<form|<button|checkbox/u);
});
(0, node_test_1.default)('only what is known to be due is counted; what is not known is said apart', () => {
    const later = { status: 'refused', reason: LATER, kind: 'later' };
    const html = (0, surface_runtime_js_1.renderReadyPage)('Orders', pageOf([
        row('one', charge('1000.00')),
        row('two', { status: 'refused', reason: 'No price is published.' }),
        row('three', later),
        row('four', later),
        row('five', {
            status: 'refused',
            reason: 'It is a quote.',
            kind: 'stopped',
        }),
    ]), links, true);
    strict_1.default.match(html, /Something is due now on 1 of them\./u, 'an unknown charge is called due');
    strict_1.default.match(html, /3 could not be worked out here: open them/u);
    strict_1.default.match(html, /1 may not be charged as they stand now\./u);
    // The next look begins with the rows left over, and only with those.
    strict_1.default.match(html, /href="\/p\/1\/three,four">Work out the rest: 2</u);
    strict_1.default.match(html, /aria-label="Not charged now"[\s\S]*It is a quote\./u);
    strict_1.default.match(html, /Archived records are left out\./u);
    const rest = (0, surface_runtime_js_1.renderReadyPage)('Orders', pageOf([row('three', charge('5.00')), row('four', charge('0.00'))], true), links, true);
    strict_1.default.match(rest, /only at the 2 left over before\. Something is due now on 1/u);
    strict_1.default.match(rest, /Look at the whole page again/u);
    strict_1.default.doesNotMatch(rest, /Work out the rest|not looked at yet/u);
});
(0, node_test_1.default)('a record billed too much so far stands in a group of its own, with the amount', () => {
    const words = (0, rate_price_words_js_1.overBilledWords)({ cents: '10000', goesOn: true });
    strict_1.default.equal(words, 'Billed 100.00 more than the time costs so far; it is taken off the next bills, or credit it. After a credit, bill that part by hand: the next bills still take it off.');
    strict_1.default.equal((0, rate_price_words_js_1.overBilledWords)({ cents: '10000', goesOn: false }), 'Billed 100.00 more than the time costs; no later bill can take it off, so credit it.');
    // BATCH-258: once a hire has ended, credit notes are taken off the amount.
    const once = { cents: '50000', goesOn: false };
    strict_1.default.deepEqual((0, billing_credited_js_1.stillTooMuch)(once, 0n), once);
    strict_1.default.deepEqual((0, billing_credited_js_1.stillTooMuch)(once, 20000n), { ...once, cents: '30000' });
    strict_1.default.equal((0, billing_credited_js_1.stillTooMuch)(once, 50000n), null);
    strict_1.default.equal((0, billing_credited_js_1.stillTooMuch)(once, 50001n), null);
    const over = (unbilled, due = {}) => ({
        ...charge(unbilled, due),
        billed: '2000.00',
        overBilled: [words],
    });
    const html = (0, surface_runtime_js_1.renderReadyPage)('Orders', pageOf([
        row('one', over('0.00')),
        // Another rule of the same record has something due.
        row('two', over('50.00')),
        row('three', charge('0.00')),
    ]), links, true);
    strict_1.default.match(html, /2 are billed too much so far\./u);
    const group = /aria-label="Billed too much so far">[\s\S]*?<\/section>/u.exec(html)?.[0];
    strict_1.default.ok(group, 'a record billed too much is not on the list');
    strict_1.default.equal(group.split(words).length, 3);
    strict_1.default.ok(group.includes('/r/one') && group.includes('CAD 2,000.00'));
    strict_1.default.doesNotMatch(group, /\/r\/three|<button|checkbox/u);
    strict_1.default.match(html, /name="bill_two" value="50\.00"/u);
});
(0, node_test_1.default)('a draft made before a correction that is owed no more is named, not left out', () => {
    const html = (0, surface_runtime_js_1.renderReadyPage)('Orders', pageOf([row('one', charge('0.00', { outdated: true }))]), links, true);
    strict_1.default.match(html, /aria-label="Not billed from here"[\s\S]*not owed as it stands/u);
    strict_1.default.doesNotMatch(html, /name="bill_one"/u);
});
(0, node_test_1.default)('a row names the draft that stands already, and its day in the business’s own zone', () => {
    const html = (0, surface_runtime_js_1.renderReadyPage)('Orders', pageOf([
        row('one', charge('1000.00', {
            drafts: [
                {
                    entityId: 'invoice',
                    documentId: 'draft',
                    // Still 19 May where the business counts its days.
                    madeAt: '2026-05-20T02:00:00.000Z',
                    cents: '90000',
                },
            ],
        })),
    ]), links, true);
    strict_1.default.match(html, /<a href="\/d\/invoice\/draft">draft invoice of CAD 900\.00 made on 19 May<\/a> stands already/u);
    strict_1.default.match(html, /data-label="Due since">19 May, 19:30</u);
});
(0, node_test_1.default)('one question decides whether a record may be charged at all', async () => {
    const reads = { recordId: 'a' };
    await (0, billing_generate_js_1.refuseStoppedCharge)(reads, []);
    await strict_1.default.rejects((0, billing_generate_js_1.refuseStoppedCharge)(reads, [
        () => Promise.resolve(null),
        (o) => Promise.resolve(`${o.recordId} is a quote.`),
    ]), (error) => (0, billing_generate_js_1.isChargeStopped)(error) &&
        error.message === 'Nothing was drafted. a is a quote.');
    strict_1.default.ok(!(0, billing_generate_js_1.isChargeStopped)(new Error('other')));
    // The list and the charge so far say the stop's own sentence, also where
    // several rules bill the record: it is about the record, not about a rule.
    const stopped = await (0, billing_generate_js_1.refuseStoppedCharge)(reads, [
        () => Promise.resolve('This order is a quote. Approve it first.'),
    ]).catch((error) => error);
    for (const rule of [null, 'Time rates'])
        strict_1.default.equal((0, charge_so_far_js_1.reasonOf)(stopped, rule), 'This order is a quote. Approve it first.', 'the list does not say why a record is not charged');
});
