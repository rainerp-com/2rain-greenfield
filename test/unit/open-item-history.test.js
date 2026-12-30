"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const open_item_history_js_1 = require("../../packages/canonical-model/src/open-item-history.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const open_accounts_js_1 = require("../../apps/web/src/open-accounts.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const item = (recordId, overrides = {}) => ({
    key: 'e/' + recordId,
    entityId: 'e',
    recordId,
    partyId: 'aspen',
    partyTitle: 'Aspen',
    label: 'Document',
    number: recordId,
    side: 'debit',
    currency: 'CAD',
    dueDate: '2026-02-01',
    total: 10000n,
    from: '2026-01-02',
    withdrawn: null,
    ...overrides,
});
const bill = item('bill');
const cash = item('cash', {
    side: 'credit',
    total: 4000n,
    from: '2026-02-10',
    dueDate: null,
});
const history = {
    scale: 2,
    items: [bill, cash],
    applications: [
        {
            ends: [cash.key, bill.key],
            amount: 4000n,
            from: '2026-02-05',
            withdrawn: '2026-03-01',
        },
    ],
};
const bands = (0, open_item_history_js_1.ageingBands)([30, 60, 90]);
const open = (day, of = history) => (0, open_item_history_js_1.openItemsAt)(of, day).map((o) => [o.item.recordId, o.open]);
(0, node_test_1.default)('an application counts between its own days and never before both ends', () => {
    strict_1.default.deepEqual(open('2026-01-01'), []);
    strict_1.default.deepEqual(open('2026-02-09'), [['bill', 10000n]], 'a later payment reached an earlier day');
    strict_1.default.deepEqual(open('2026-02-10'), [
        ['bill', 6000n],
        ['cash', 0n],
    ]);
    strict_1.default.deepEqual(open('2026-03-01'), [
        ['bill', 10000n],
        ['cash', 4000n],
    ]);
    strict_1.default.throws(() => (0, open_item_history_js_1.openItemsAt)({
        ...history,
        applications: [{ ...history.applications[0], amount: 10001n }],
    }, '2026-02-10'), /over-applied/u);
});
(0, node_test_1.default)('a withdrawn item stops counting on the day it was withdrawn', () => {
    const gone = {
        ...history,
        items: [item('gone', { withdrawn: '2026-02-03' })],
        applications: [],
    };
    strict_1.default.deepEqual(open('2026-02-02', gone), [['gone', 10000n]]);
    strict_1.default.deepEqual(open('2026-02-03', gone), []);
});
(0, node_test_1.default)('a bill taken back as if it never came lets go of what was on it', () => {
    // MOVE-IN-1: paid for three weeks, then the payment came off and the bill was
    // voided; the books drop it on the day it came in on.
    const never = {
        ...history,
        items: [item('bill', { withdrawn: '2026-01-02' }), cash],
    };
    strict_1.default.deepEqual(open('2026-02-20', never), [['cash', 4000n]]);
});
(0, node_test_1.default)('two currencies are never one total', () => {
    const both = {
        scale: 2,
        applications: [],
        items: [bill, item('usd', { currency: 'USD', total: 500n })],
    };
    const answer = (0, open_item_history_js_1.ageOpenItems)(both, '2026-02-01', bands);
    strict_1.default.deepEqual(answer.map((a) => [a.currency, a.total.net, a.rows.length]), [
        ['CAD', '100.00', 1],
        ['USD', '5.00', 1],
    ], 'two currencies were added');
    strict_1.default.deepEqual((0, open_item_history_js_1.stateOpenItems)(both, 'aspen', '2026-01-01', '2026-02-01').map((s) => [
        s.currency,
        s.closing,
    ]), [
        ['CAD', '100.00'],
        ['USD', '5.00'],
    ]);
});
(0, node_test_1.default)('a charge moves through the chosen bands and credits stay beside them', () => {
    const at = (day) => (0, open_item_history_js_1.ageOpenItems)(history, day, bands)[0].total;
    strict_1.default.deepEqual(at('2026-02-01').bands, ['100.00', '0.00', '0.00', '0.00', '0.00', '0.00'], 'a later payment reached an earlier day');
    strict_1.default.equal(at('2026-02-02').bands[1], '100.00');
    strict_1.default.equal(at('2026-03-03').bands[1], '100.00');
    strict_1.default.equal(at('2026-03-04').bands[2], '100.00');
    strict_1.default.deepEqual([at('2026-03-04').charges, at('2026-03-04').credits, at('2026-03-04').net], ['100.00', '40.00', '60.00']);
    strict_1.default.equal(at('2026-12-01').bands[4], '100.00');
});
(0, node_test_1.default)('the ends of the groups are rising whole days', () => {
    strict_1.default.deepEqual((0, open_item_history_js_1.parseAgeingDays)('15, 45'), [15, 45]);
    for (const wrong of ['', '0', '30,30', '60,30', '1.5', '-1', '1,2,3,4,5,6,7'])
        strict_1.default.equal((0, open_item_history_js_1.parseAgeingDays)(wrong), null, wrong);
});
(0, node_test_1.default)('a statement opens before its first day and closes on its last', () => {
    const [account] = (0, open_item_history_js_1.stateOpenItems)(history, 'aspen', '2026-02-01', '2026-02-28');
    strict_1.default.deepEqual([account.opening, account.credits, account.closing], ['100.00', '40.00', '60.00']);
    strict_1.default.equal(account.lines.length, 1);
    strict_1.default.deepEqual((0, open_item_history_js_1.stateOpenItems)(history, 'birch', '2026-02-01', '2026-02-28'), []);
});
(0, node_test_1.default)('the comparison covers a currency only one side has', () => {
    strict_1.default.deepEqual((0, open_item_history_js_1.compareWithLedger)([{ currency: 'CAD', netUnits: 6000n }], 2, [
        { currency: 'CAD', minor: 5000n, minorUnit: 2 },
        { currency: 'CAD', minor: 500n, minorUnit: 2 },
        { currency: 'JPY', minor: 7n, minorUnit: 0 },
    ]), [
        { currency: 'CAD', listed: '60.00', ledger: '55.00', difference: '5.00' },
        { currency: 'JPY', listed: '0.00', ledger: '7.00', difference: '-7.00' },
    ], 'a ledger difference was not stated');
    strict_1.default.equal((0, open_item_history_js_1.compareWithLedger)([{ currency: null, netUnits: 1n }], 2, [])[0].difference, null);
});
(0, node_test_1.default)('the ledger of a release is every declared item, or a refusal', () => {
    const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({ posting: ['fee_note'] });
    const definition = () => structuredClone((0, index_js_1.normalizeApplicationPackage)(authored));
    const bound = (0, open_item_history_js_1.bindOpenItemLedger)(definition(), 'receivable');
    strict_1.default.deepEqual(bound.populations.map((p) => [
        p.population.counterpartyEntityId,
        p.sources.map((s) => s.item.entityId).sort(),
    ]), [[open_item_fixture_js_1.ACCOUNT, [open_item_fixture_js_1.CREDIT, open_item_fixture_js_1.NOTE, open_item_fixture_js_1.RECEIPT].sort()]]);
    strict_1.default.equal(bound.applications.length, 2);
    strict_1.default.deepEqual([...bound.unposted].sort(), ['Credit note', 'Receipt']);
    strict_1.default.equal((0, open_item_history_js_1.bindOpenItemLedger)(definition(), 'payable'), null);
    const amountless = definition();
    for (const q of amountless.queries)
        if (q.sourceEntity.targetId === bound.applications[0].entityId)
            q.selections = q.selections.filter((s) => s.field.targetId !== bound.applications[0].amountFieldId);
    strict_1.default.throws(() => (0, open_item_history_js_1.bindOpenItemLedger)(amountless, 'receivable'), /application list unavailable/u, 'an earlier day revealed an amount its own list leaves out');
    const narrowed = definition();
    for (const q of narrowed.queries)
        if (q.sourceEntity.targetId === open_item_fixture_js_1.RECEIPT)
            q.selections = q.selections.filter((s) => s.field.targetId !== (0, open_item_fixture_js_1.receipt)('balance'));
    strict_1.default.throws(() => (0, open_item_history_js_1.bindOpenItemLedger)(narrowed, 'receivable'), /operands unavailable/u, 'a type nobody can read whole was left out in silence');
});
(0, node_test_1.default)('the page keeps its words apart from its data', () => {
    strict_1.default.equal((0, open_accounts_js_1.groupedAmount)('-1234567.50'), '-1,234,567.50');
    strict_1.default.equal((0, open_accounts_js_1.groupedAmount)('999'), '999');
    const ask = (0, open_accounts_js_1.readOpenAccountsAsk)(new URL('http://x/?openAccounts=payable&company=c&ends=30'));
    strict_1.default.equal(ask.direction, 'payable');
    strict_1.default.equal((0, open_accounts_js_1.readOpenAccountsAsk)(new URL('http://x/?openAccounts=payable&day=1&day=2')), null);
    const ageing = (0, open_item_history_js_1.ageOpenItems)({
        ...history,
        items: [item('x', { partyTitle: '<b>Birch</b>' })],
        applications: [],
    }, '2026-02-01', bands);
    const { html } = (0, component_registry_js_1.openAccountsBody)(ask, {
        kind: 'accounts',
        direction: 'payable',
        company: 'c',
        day: '2026-02-01',
        today: '2026-02-01',
        zone: 'UTC',
        bands,
        ageing,
        ledger: {
            kind: 'compared',
            rows: (0, open_item_history_js_1.compareWithLedger)(ageing, 2, []),
        },
        unposted: ['Bill'],
        statement: null,
    }, [{ recordId: 'c', label: 'North' }], () => null);
    strict_1.default.match(html, /&lt;b&gt;Birch/u);
    strict_1.default.match(html, /does not equal the ledger.*a difference of 100\.00/u, 'the page hid a ledger difference');
    strict_1.default.match(html, /never post to the ledger.*would cause.*Bill/u);
    // An answer without words was a server error on the page (run 50991575814).
    const refusals = {
        undeclared: 1,
        unlisted: 1,
        unavailable: 1,
        narrow: 1,
        futureDay: 1,
        badDate: 1,
        wrongDays: 1,
        unproven: 1,
        failed: 1,
    };
    for (const kind of Object.keys(refusals))
        strict_1.default.match((0, component_registry_js_1.openAccountsBody)(ask, { kind }, [], () => null).html, new RegExp(`data-open-accounts="${kind}">[A-Z][^<]{20,}`, 'u'), 'a refusal has no words');
});
(0, node_test_1.default)('what linked papers have open is never more than their party owes', () => {
    const linked = item('linked', { total: 31400n });
    const loose = (total, partyId = 'aspen', currency = 'CAD') => item(`loose-${partyId}-${currency}`, {
        side: 'credit',
        dueDate: null,
        total,
        partyId,
        currency,
    });
    const open = (...others) => (0, open_item_history_js_1.openOf)({ scale: 2, items: [linked, ...others], applications: [] }, '2026-03-31', new Set(['linked']));
    strict_1.default.deepEqual(open(), [{ currency: 'CAD', amount: '314.00' }]);
    // Paid or credited, and not put on the paper yet.
    strict_1.default.deepEqual(open(loose(1400n)), [{ currency: 'CAD', amount: '300.00' }]);
    strict_1.default.deepEqual(open(loose(31400n)), [{ currency: 'CAD', amount: '0.00' }]);
    strict_1.default.deepEqual(open(loose(50000n)), [{ currency: 'CAD', amount: '0.00' }]);
    // Another paper of theirs takes the credit; a stranger or a currency does not.
    strict_1.default.deepEqual(open(loose(1400n), item('more', { total: 10000n })), [
        { currency: 'CAD', amount: '314.00' },
    ]);
    strict_1.default.deepEqual(open(loose(1400n, 'birch'), loose(1400n, 'aspen', 'USD')), [
        { currency: 'CAD', amount: '314.00' },
    ]);
});
