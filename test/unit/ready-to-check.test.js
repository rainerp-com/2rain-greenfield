"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * REPEAT-BILL-1, the pure parts: the total for each currency, the words of a
 * prepared draft, which invoice a renewed period goes onto, where preparing stops
 * for a person, and that a run lists a record by what its charges are made of.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const prepared_bills_words_js_1 = require("../../packages/postgres-provider/src/prepared-bills-words.js");
const tick_actions_js_1 = require("../../apps/web/src/tick-actions.js");
const prepare_due_action_js_1 = require("../../packages/postgres-provider/src/prepare-due-action.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const billing_generate_js_1 = require("../../packages/postgres-provider/src/billing-generate.js");
const prepared_bills_js_1 = require("../../packages/postgres-provider/src/prepared-bills.js");
const ZONE = 'America/Edmonton';
const charge = (over = {}) => ({
    entityId: 'e',
    recordId: 'r',
    rule: 'Monthly amount',
    from: '2026-01-01T07:00:00.000Z',
    to: '2026-02-01T07:00:00.000Z',
    cents: '25000',
    currency: 'CAD',
    earnedThrough: '2026-01-31',
    draftedAt: '2026-02-01T12:00:00.000Z',
    billed: 'end',
    prepared: true,
    ...over,
});
const draft = (charges, over = {}) => ({
    documentId: 'd',
    charges,
    person: 'Ann',
    byRun: true,
    draftedAt: '2026-02-01T12:00:00.000Z',
    zone: ZONE,
    changed: false,
    stale: false,
    ...over,
});
(0, node_test_1.default)('two currencies are two totals, never one sum', () => {
    const amount = (unit, value) => ({
        unit,
        value,
        money: true,
    });
    strict_1.default.deepEqual((0, tick_actions_js_1.tickTotals)([
        amount('CAD', '250.00'),
        amount('USD', '1000.01'),
        amount('CAD', '0.05'),
    ]).map(({ unit, value }) => [unit, Number(value)]), [
        ['CAD', 250.05],
        ['USD', 1000.01],
    ]);
});
(0, node_test_1.default)('a draft says which period, why now, by whom and for which rule', () => {
    strict_1.default.equal((0, prepared_bills_words_js_1.periodWords)(charge(), ZONE), '1 Jan to 1 Feb');
    strict_1.default.equal((0, prepared_bills_words_js_1.whyNow)(draft([charge()])), 'Its period ended on 1 Feb.');
    strict_1.default.equal((0, prepared_bills_words_js_1.whyNow)(draft([charge({ earnedThrough: '2026-01-15' })])), 'The price of its whole period was reached on 15 Jan.');
    const early = draft([
        charge({ draftedAt: '2026-01-01T12:00:00.000Z', billed: 'start' }),
    ]);
    strict_1.default.equal((0, prepared_bills_words_js_1.whyNow)(early), 'Its period began on 1 Jan and is billed at its start.');
    // CLOSED-WORDS-1: a month that is billed when it has ended never says that it
    // is billed at its start; a rule that is gone says neither.
    const drafted = { draftedAt: '2026-01-20T12:00:00.000Z' };
    strict_1.default.equal((0, prepared_bills_words_js_1.whyNow)(draft([charge({ ...drafted, billed: 'end' })])), 'Its period ends on 1 Feb and is billed at its end.');
    strict_1.default.equal((0, prepared_bills_words_js_1.whyNow)(draft([charge({ ...drafted, billed: null })])), 'Its period is 1 Jan to 1 Feb.');
    strict_1.default.equal((0, prepared_bills_words_js_1.madeByWords)(draft([charge()])), 'Prepared by the system on 1 Feb for price rule “Monthly amount”, in the name of Ann.');
    strict_1.default.match((0, prepared_bills_words_js_1.madeByWords)(draft([charge(), charge({ prepared: false })], { byRun: false })), /when Ann pressed “Prepare what is due”\. A person added charges to it\.$/u);
});
(0, node_test_1.default)('the result of preparing never says that nothing was due when something was refused', () => {
    strict_1.default.equal((0, prepare_due_action_js_1.preparedWords)(0, 0), 'Nothing was due that is not billed already.');
    strict_1.default.equal((0, prepare_due_action_js_1.preparedWords)(0, 2), 'Nothing was prepared. 2 records could not be prepared.');
    strict_1.default.equal((0, prepare_due_action_js_1.preparedWords)(3, 1), 'Drafts were prepared for 3 records. 1 record could not be prepared.');
    strict_1.default.equal((0, prepare_due_action_js_1.preparedWords)(1, 0), 'Drafts were prepared for 1 record.');
});
(0, node_test_1.default)('a charge billed at the start of its period waits for the day the books take it, and says it', () => {
    strict_1.default.match((0, prepared_bills_words_js_1.notYet)(draft([charge()]), '2026-01-01') ?? 'offered', /from 2026-01-31 on/u);
    strict_1.default.equal((0, prepared_bills_words_js_1.notYet)(draft([charge()]), '2026-01-31'), null);
});
const line = (month, document, componentId = 'a') => ({
    lineId: `${document}-${componentId}-${String(month)}`,
    documentId: document,
    componentId,
    periodEnd: `2026-0${String(month + 1)}-01T07:00:00.000Z`,
});
const supply = (month, { old = [], componentId = 'a', } = {}) => ({
    due: { cycle: { end: `2026-0${String(month + 1)}-01T07:00:00.000Z` } },
    set: { withdraw: old.map((l) => l.lineId) },
    storedLines: old,
    lines: [line(month, 'new', componentId)],
});
(0, node_test_1.default)('one invoice for each period, oldest first; two rules of one period share it', () => {
    const [march, january, fee] = [
        supply(3),
        supply(1),
        supply(3, { componentId: 'fee' }),
    ];
    const made = (0, billing_generate_js_1.invoicePerPeriod)([march, january, fee], new Set());
    strict_1.default.deepEqual(made.map((invoice) => invoice.supplies), [[january], [march, fee]]);
});
(0, node_test_1.default)('a renewed period goes onto its own draft again, never onto another period’s', () => {
    const old = [line(1, 'jan'), line(2, 'feb')];
    const made = (0, billing_generate_js_1.invoicePerPeriod)([supply(2, { old }), supply(3)], new Set(['jan', 'feb']));
    strict_1.default.deepEqual(made.map(({ documentIds }) => documentIds), [['feb'], []], 'a period is put on the draft of another one');
    strict_1.default.deepEqual(made.flatMap(({ withdraw }) => withdraw).sort(), ['feb-a-2', 'jan-a-1'], 'a line that is no longer owed stays on a draft, or is taken off twice');
});
const period = (terms, pins, over = {}) => {
    const pin = ([opening, version]) => ({
        opening,
        version,
        tableDigest: version,
    });
    return {
        coverage: { termPins: pins.map(pin) },
        due: { quote: { terms: terms.map(pin) } },
        set: { supplements: over.supplements ?? [] },
        reviewed: {
            evidence: {
                tables: ['v1', 'v2'].map((version) => ({
                    version,
                    selector: { kind: over.kind ?? 'base' },
                })),
            },
        },
    };
};
(0, node_test_1.default)('preparing stops at the first period that is a person’s to decide', () => {
    const january = period([['01', 'v1']], []);
    const february = period([['02', 'v1']], [['01', 'v1']]);
    const march = period([['03', 'v2']], [
        ['01', 'v1'],
        ['02', 'v1'],
    ]);
    strict_1.default.deepEqual((0, billing_generate_js_1.preparedPeriods)([january, february, march]), [january, february], 'a new price list reaches a running record by itself');
    strict_1.default.throws(() => (0, billing_generate_js_1.preparedPeriods)([march]), /Another price list applies now/u);
    const own = period([['03', 'v2']], [['02', 'v1']], { kind: 'customer' });
    strict_1.default.deepEqual((0, billing_generate_js_1.preparedPeriods)([own]), [own]);
    strict_1.default.throws(() => (0, billing_generate_js_1.preparedPeriods)([
        period([['02', 'v1']], [['01', 'v1']], { supplements: ['jan'] }),
    ]), /days that are invoiced already/u);
    strict_1.default.ok(billing_js_1.MOST_PERIODS >= 12);
});
(0, node_test_1.default)('a record that was billed and moved to a stage that is not billed is named while something is open', () => {
    const stopped = {
        status: 'refused',
        kind: 'stopped',
        reason: 'Returned is not a billed stage.',
    };
    const open = (billed, unbilled) => ({
        status: 'charge',
        billed,
        unbilled,
        currency: 'CAD',
        due: { coverage: 'c1', since: '2026-02-01T07:00:00.000Z' },
    });
    strict_1.default.match((0, prepared_bills_js_1.whyListed)(4, stopped, open('250.00', '250.00')) ?? 'not listed', /^revision 4, charges c1, since 2026-02-01/u, 'its last period is left out and nobody is told');
    // All of it is billed, or none ever was: a quotation is not an open bill.
    strict_1.default.equal((0, prepared_bills_js_1.whyListed)(4, stopped, open('500.00', '0.00')), null);
    strict_1.default.equal((0, prepared_bills_js_1.whyListed)(4, stopped, open('0.00', '250.00')), null);
    strict_1.default.equal((0, prepared_bills_js_1.whyListed)(4, stopped), null);
    strict_1.default.match((0, prepared_bills_js_1.whyListed)(4, open('0.00', '250.00')) ?? '', /^revision 4/u);
});
