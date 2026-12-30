"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * REPAIR-EDGES-1: the words of what was invoiced from a record. A withheld
 * amount is said to be withheld and never shown as a number; a cost the
 * ledger did not answer is not shown as 0.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const record_invoiced_js_1 = require("../../apps/web/src/record-invoiced.js");
const ready = {
    status: 'ready',
    totals: [
        {
            currency: 'CAD',
            invoiced: '165.00',
            draft: '12.50',
            credited: '0.00',
            booked: '0.00',
        },
    ],
    invoices: [],
};
const posted = {
    status: 'available',
    cutover: '2026-01-01T00:00:00Z',
    months: [],
    totals: [{ currency: 'CAD', revenue: '0.00', cost: '7.50', margin: '-7.50' }],
};
(0, node_test_1.default)('an amount the reader may not see is withheld in words, never a number', () => {
    const words = (0, record_invoiced_js_1.invoicedWords)({ status: 'withheld' }, posted);
    strict_1.default.match(words.notes.join(' '), /is not shown to you/u);
    strict_1.default.doesNotMatch(JSON.stringify(words), /\d/u, 'a withheld amount is shown as a number');
});
(0, node_test_1.default)('invoiced and drafted amounts stand apart beside the posted cost', () => {
    strict_1.default.deepEqual((0, record_invoiced_js_1.invoicedWords)(ready, posted).rows, [
        ['CAD', '165.00', '12.50', '7.50'],
    ]);
});
(0, node_test_1.default)('a cost is 0.00 only when the ledger answered and holds none', () => {
    strict_1.default.deepEqual((0, record_invoiced_js_1.invoicedWords)(ready, { ...posted, totals: [] }).rows, [
        ['CAD', '165.00', '12.50', '0.00'],
    ]);
    strict_1.default.deepEqual((0, record_invoiced_js_1.invoicedWords)(ready, { status: 'withheld' }).rows, [['CAD', '165.00', '12.50', 'Not shown']], 'a cost nobody answered is shown as an amount');
});
(0, node_test_1.default)('a record nothing was invoiced from says so', () => {
    strict_1.default.deepEqual((0, record_invoiced_js_1.invoicedWords)({ status: 'ready', totals: [], invoices: [] }, posted), { rows: [], notes: ['Nothing is invoiced from this record.'] });
});
(0, node_test_1.default)('an invoice of more records than it lists says how many more', async () => {
    const words = (more) => (0, record_part_pages_js_1.drawnFrom)('northstar.origin:source.raised_from', {
        raisedFrom: () => Promise.resolve({
            records: [{ entityId: 'app:entity.job', record: null }],
            more,
        }),
    });
    strict_1.default.match(await words(30), /A record you cannot open[\s\S]*And 30 more\./u, 'the records left out are not counted');
    strict_1.default.doesNotMatch(await words(0), /more/u);
});
const hours = (amount, missing = 0) => ({
    status: 'shown',
    entries: 1 + missing,
    missing,
    running: 0,
    totals: [{ currency: 'CAD', amount, entries: 1 }],
});
const cost = (spent, revenue = '0.00', more = {}) => ({
    ...posted,
    totals: [{ currency: 'CAD', revenue, cost: spent, margin: `-${spent}` }],
    ...more,
});
const sent = (invoiced, credited = '0.00', booked = '0.00') => ({
    ...ready,
    totals: [{ currency: 'CAD', invoiced, draft: '0.00', credited, booked }],
});
(0, node_test_1.default)('SECTIONS-ONE-BILL-1: 600.00 less 127.00 and 85.50 of labour is one margin of 387.50', () => {
    strict_1.default.deepEqual((0, record_invoiced_js_1.marginWords)({
        posted: cost('127.00'),
        labour: hours('85.50'),
        invoiced: sent('600.00'),
    }).rows, [['CAD', '600.00', '127.00', '85.50', '212.50', '387.50']]);
    // Nothing bills this type: the books' own revenue is what was billed.
    strict_1.default.deepEqual((0, record_invoiced_js_1.marginWords)({
        posted: cost('120.00', '500.00'),
        labour: hours('70.25'),
        invoiced: undefined,
    }).rows, [['CAD', '500.00', '120.00', '70.25', '190.25', '309.75']]);
    // No pay rates: no column for labour.
    strict_1.default.deepEqual((0, record_invoiced_js_1.marginWords)({
        posted: cost('7.50'),
        labour: undefined,
        invoiced: sent('45.00'),
    }).rows, [['CAD', '45.00', '7.50', '7.50', '37.50']]);
});
(0, node_test_1.default)('SECTIONS-ONE-BILL-1: an invoice that is posted to the record counts once, other revenue beside it', () => {
    const billed = (revenue, invoiced) => (0, record_invoiced_js_1.marginWords)({ posted: cost('0.00', revenue), labour: undefined, invoiced })
        .rows[0][1];
    strict_1.default.equal(billed('600.00', sent('600.00', '0.00', '600.00')), '600.00');
    // 50.00 by a posting rule or a journal beside it.
    strict_1.default.equal(billed('650.00', sent('600.00', '0.00', '600.00')), '650.00');
    // The invoice is not in the record's books; one typed by hand for it is.
    strict_1.default.equal(billed('100.00', sent('600.00')), '700.00');
    // Posted, and a journal took 50.00 of it away again: that is real.
    strict_1.default.equal((0, record_invoiced_js_1.marginWords)({
        posted: cost('0.00', '550.00', {
            accounts: [{ currency: 'CAD', class: 'income', accountCode: '4000' }],
            postings: [
                {
                    source: 'document',
                    side: 'credit',
                    amount: '600.00',
                    currency: 'CAD',
                    accountCode: '4000',
                },
            ],
        }),
        labour: undefined,
        invoiced: sent('600.00', '0.00', '600.00'),
    }).rows[0][1], '550.00', 'revenue that was taken away still counts');
    // Its line names the record, but was issued before the books were kept.
    strict_1.default.equal(billed('0.00', sent('600.00', '0.00', '600.00')), '600.00');
});
(0, node_test_1.default)('SECTIONS-ONE-BILL-1: a credit is taken off once, posted to the record or not', () => {
    const margin = (revenue, invoiced) => {
        const [row] = (0, record_invoiced_js_1.marginWords)({
            posted: cost('127.00', revenue),
            labour: hours('85.50'),
            invoiced,
        }).rows;
        return [row[1], row.at(-1)];
    };
    for (const [what, revenue, credit, expected] of [
        [
            'part, posted',
            '500.00',
            sent('600.00', '100.00', '500.00'),
            ['500.00', '287.50'],
        ],
        [
            'part, not posted',
            '0.00',
            sent('600.00', '100.00'),
            ['500.00', '287.50'],
        ],
        [
            'only the invoice posted',
            '600.00',
            sent('600.00', '100.00', '600.00'),
            ['500.00', '287.50'],
        ],
        [
            'only the credit posted',
            '-100.00',
            sent('600.00', '100.00', '-100.00'),
            ['500.00', '287.50'],
        ],
        [
            'in full, posted',
            '0.00',
            sent('600.00', '600.00', '0.00'),
            ['0.00', '-212.50'],
        ],
        [
            'in full, not posted',
            '0.00',
            sent('600.00', '600.00'),
            ['0.00', '-212.50'],
        ],
        [
            'voided credit',
            '600.00',
            sent('600.00', '0.00', '600.00'),
            ['600.00', '387.50'],
        ],
    ])
        strict_1.default.deepEqual(margin(revenue, credit), expected, `a credit is not taken off once: ${what}`);
    strict_1.default.match((0, record_invoiced_js_1.invoicedWords)(sent('600.00', '100.00'), cost('0.00')).notes.join(' '), /Credit notes took back CAD 100\.00 of it; the margin counts that\./u);
});
(0, node_test_1.default)('SECTIONS-ONE-BILL-1: a part without a cost in the books leaves no margin; a put back that waits is said', () => {
    const parts = {
        posted: cost('98.00', '0.00', { partsNotIncluded: 1 }),
        labour: hours('85.50'),
        invoiced: sent('600.00'),
    };
    const words = (0, record_invoiced_js_1.marginWords)(parts);
    strict_1.default.deepEqual(words.rows, [], 'a margin stands beside a cost known to be missing');
    strict_1.default.match(words.notes[0], /1 part line taken from stock for this record has no cost here/u);
    strict_1.default.match((0, record_invoiced_js_1.marginWords)({
        ...parts,
        posted: cost('98.00', '0.00', {
            partsNotIncluded: 0,
            putBacksWaiting: 1,
        }),
    }).notes.join(' '), /Parts that were put back wait to be posted: their cost is still in it\./u);
});
(0, node_test_1.default)('SECTIONS-ONE-BILL-1: a part nobody may see, or an hour without a rate, leaves no margin and no figure', () => {
    const whole = {
        posted: cost('127.00'),
        labour: hours('85.50'),
        invoiced: sent('600.00'),
    };
    for (const [hidden, why] of [
        [{ posted: { status: 'withheld' } }, /the cost is not shown to you/u],
        [{ labour: { status: 'withheld' } }, /recorded time is not shown to you/u],
        [{ invoiced: { status: 'withheld' } }, /invoiced is not shown to you/u],
        [{ invoiced: sent('600.00', null) }, /credited is not shown to you/u],
    ]) {
        const words = (0, record_invoiced_js_1.marginWords)({ ...whole, ...hidden });
        strict_1.default.deepEqual(words.rows, [], 'a hidden part still gives a margin');
        strict_1.default.match(words.notes.join(' '), why);
        strict_1.default.doesNotMatch(JSON.stringify(words), /\d/u);
    }
    const missing = (0, record_invoiced_js_1.marginWords)({ ...whole, labour: hours('85.50', 2) });
    strict_1.default.deepEqual(missing.rows, []);
    strict_1.default.match(missing.notes[0], /2 time entries have no pay rate/u);
});
(0, node_test_1.default)('each currency has its own margin, at its own decimals', () => {
    strict_1.default.deepEqual((0, record_invoiced_js_1.marginWords)({
        posted: {
            ...posted,
            totals: [
                {
                    currency: 'CAD',
                    revenue: '500.00',
                    cost: '120.00',
                    margin: '380.00',
                },
                { currency: 'JPY', revenue: '900', cost: '100', margin: '800' },
            ],
        },
        labour: {
            status: 'shown',
            entries: 2,
            missing: 0,
            running: 1,
            totals: [
                { currency: 'JPY', amount: '1200', entries: 1 },
                { currency: 'USD', amount: '30.00', entries: 1 },
            ],
        },
        invoiced: undefined,
    }).rows, [
        ['CAD', '500.00', '120.00', '0.00', '120.00', '380.00'],
        ['JPY', '900', '100', '1200', '1300', '-400'],
        ['USD', '0.00', '0.00', '30.00', '30.00', '-30.00'],
    ]);
});
const linked = (over = {}) => ({
    entityId: 'app:entity.job',
    status: 'ready',
    records: 2,
    invoiced: [],
    cost: [{ currency: 'CAD', amount: '12.50' }],
    partsNotIncluded: 0,
    putBacksWaiting: 0,
    relationIds: ['app:relation.job_unit'],
    ...over,
});
const LET = {
    ...linked(),
    entityId: 'app:entity.let',
    records: 1,
    invoiced: [{ currency: 'CAD', amount: '70.00' }],
    cost: [{ currency: 'CAD', amount: '2.50' }],
    relationIds: ['app:relation.let_unit'],
};
const own = { invoiced: undefined, posted: { ...posted, totals: [] } };
const label = (id) => ({ job: 'Jobs', let: 'Lets', check: 'Checks', fix: 'Fixes', unit: 'Units' })[id.split('.').at(-1)] ?? 'Linked records';
const linkLabel = (id) => id.endsWith('let_unit') ? 'Rented unit' : 'Unit';
const wordsOf = (types, leftOut = [], beside = own) => (0, record_invoiced_js_1.linkedFiguresWords)(beside, { types, leftOut }, label, linkLabel, 'Units');
const lastOf = (words) => words.rows.at(-1)?.[0];
const COUNTED_HERE = 'Together, of the records counted here';
(0, node_test_1.default)('COST-MANY-1: each linked type has its line, and together counts each once', () => {
    strict_1.default.deepEqual(wordsOf([linked(), LET]).rows, [
        ['This record', 'CAD', '0.00', '0.00', '0.00'],
        ['Jobs (2)', 'CAD', '0.00', '12.50', '-12.50'],
        ['Lets (1)', 'CAD', '70.00', '2.50', '67.50'],
        ['Together', 'CAD', '70.00', '15.00', '55.00'],
    ]);
});
(0, node_test_1.default)('COST-MANY-1: a linked figure that may not be read is not shown, nor any sum of it', () => {
    const hidden = wordsOf([linked({ cost: null }), LET]);
    strict_1.default.deepEqual(hidden.rows.filter(([from]) => from === 'Jobs (2)' || from === 'Together'), [
        ['Jobs (2)', 'CAD', '0.00', 'Not shown', 'Not shown'],
        ['Together', 'CAD', '70.00', 'Not shown', 'Not shown'],
    ], 'a withheld linked cost is shown as an amount');
    strict_1.default.match(hidden.notes.join(' '), /are not shown to you/u);
    for (const status of ['withheld', 'tooMany']) {
        const words = wordsOf([
            linked({ status, records: 0, invoiced: null, cost: null }),
            LET,
        ]);
        strict_1.default.deepEqual(words.rows.at(-1), ['Together', 'CAD', 'Not shown', 'Not shown', 'Not shown'], 'a sum leaves records out without saying so');
        strict_1.default.equal(words.rows.length, 3, 'a type nobody read has its own line');
    }
});
(0, node_test_1.default)('COST-MANY-1: the page always says which records count', () => {
    const said = wordsOf([linked({ relationIds: ['a', 'b_let_unit'] }), LET]);
    strict_1.default.equal(lastOf(said), 'Together');
    const notes = said.notes.join(' ');
    strict_1.default.match(notes, /Jobs: counts only records whose Unit or Rented unit names this record\./u, 'the page does not say which records it counts');
    strict_1.default.match(notes, /Lets: counts only records whose Rented unit names this record\./u);
    strict_1.default.match(notes, /only books this one, names it on a line, or links to/u, 'the page does not say what it leaves out');
    strict_1.default.match(notes, /Records that name another record of Units are counted there\./u, 'the page does not say where a record that names another is counted');
    strict_1.default.match(notes, /an invoice typed by hand is not counted/u);
});
(0, node_test_1.default)('COST-MANY-1: a linked type that is left out is named with its reason, and nothing reads as complete', () => {
    for (const [local, reason, words] of [
        ['check', 'noCost', /Left out: Checks \(they link .* do not collect cost/u],
        ['unit', 'itself', /Left out: Units \(a record that names another of its/u],
        ['fix', 'chain', /Left out: Fixes \(reached only through a linked/u],
        ['check', 'booksOnly', /Left out: Checks \(they book this record but/u],
    ]) {
        const said = wordsOf([LET], [{ entityId: 'app:entity.' + local, reason }]);
        strict_1.default.equal(lastOf(said), COUNTED_HERE, 'a total that leaves a type out reads as complete');
        strict_1.default.match(said.notes.join(' '), words);
    }
});
(0, node_test_1.default)('COST-MANY-1: a booking that names no link here is counted in words, or not known', () => {
    const booked = (known, certain) => wordsOf([{ ...LET, unlinkedBookings: { known, certain } }]);
    strict_1.default.equal(lastOf(booked(0, true)), 'Together');
    for (const [known, certain, words] of [
        [
            1,
            true,
            /names this record; 1 booking of this record names no such link/u,
        ],
        [
            2,
            false,
            /; at least 2 bookings of this record name no such link; some bookings could not be checked\./u,
        ],
        [
            0,
            false,
            /Rented unit names this record; some bookings could not be checked\./u,
        ],
    ]) {
        const said = booked(known, certain);
        strict_1.default.equal(lastOf(said), COUNTED_HERE, 'a total that misses a booking reads as complete');
        strict_1.default.match(said.notes.join(' '), words);
    }
});
(0, node_test_1.default)('COST-MANY-1: where nothing is found, that too is said of the counted records only', () => {
    const none = wordsOf([{ ...LET, records: 0, invoiced: [], cost: [] }]);
    strict_1.default.deepEqual(none.rows, []);
    strict_1.default.match(none.notes[0], /^Nothing is invoiced or posted on this record or on the linked records counted here\.$/u);
    strict_1.default.match(none.notes[1], /counts only records whose Rented unit/u);
});
(0, node_test_1.default)('COST-MANY-1: a put back that waits to post is said for linked records too', () => {
    strict_1.default.match(wordsOf([{ ...LET, putBacksWaiting: 1 }]).notes.at(-1), /^1 put back of stock taken for linked records is waiting to be posted\. The cost here still includes/u, 'a cost that a waiting put back will lower is shown without saying so');
    strict_1.default.doesNotMatch(wordsOf([LET]).notes.join(' '), /waiting/u);
});
(0, node_test_1.default)('BATCH-256: a page says the cost of recorded time is left out, and that invoiced time is not', () => {
    // A job billed CAD 165.00, of which CAD 120.00 is clocked time: that part is
    // in the invoiced figure; what the time cost stands under Labour.
    const one = (0, record_invoiced_js_1.invoicedWords)(ready, posted).notes[0];
    strict_1.default.match(one, /with any recorded time that was invoiced\./u, 'the page does not say that invoiced time is in the figure');
    const unit = wordsOf([linked(), LET]).notes.join(' ');
    strict_1.default.match(unit, /with any recorded time that was invoiced\. Drafts, credits given later and the cost of recorded time, which is not posted, are not/u, 'the unit does not say which part of recorded time is left out');
    for (const words of [one, unit])
        strict_1.default.doesNotMatch(words, /and time recorded are not/u);
});
(0, node_test_1.default)('BATCH-256: a record that links to a line of a counted record is said to be left out', () => {
    strict_1.default.match(wordsOf([LET]).notes.join(' '), /links to one of these records or to a line of one is not counted\./u);
});
