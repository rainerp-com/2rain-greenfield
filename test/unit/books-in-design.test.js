"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-IN-1: what a company may say of a list of entries, and how an amount in
 * two columns is read. No database is needed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const file_import_js_1 = require("../../packages/canonical-model/src/file-import.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const declare_file_import_js_1 = require("../../packages/customization/src/change-kinds/declare-file-import.js");
const two_sided_amount_js_1 = require("../../packages/postgres-provider/src/two-sided-amount.js");
const file_plan_js_1 = require("../../packages/operations-agent/src/file-plan.js");
const books_in_designs_js_1 = require("../helpers/books-in-designs.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const f = (name) => `${monthly_books_designs_js_1.NS}:field.bookkeeping_draft_${name}`;
(0, node_test_1.default)('journals take a list only with their lines and their step', () => {
    const base = (0, monthly_books_designs_js_1.booksAuthored)([]);
    const offers = (0, declare_file_import_js_1.fileImportOffers)(base).filter(({ entityId }) => entityId === monthly_books_designs_js_1.DRAFT);
    strict_1.default.deepEqual(offers.map(({ step }) => step?.label), ['Post it with its lines', 'Bring in as the balances when the books start'], 'a journal is offered without being posted, or not at all');
    // What the step or the ledger writes is no column.
    const columns = offers[0].columns.map(({ column }) => column);
    strict_1.default.ok(!columns.includes(f('line_number')));
    strict_1.default.ok(!columns.includes(f('reverse_on')));
    const design = (0, monthly_books_designs_js_1.booksAuthored)([(0, books_in_designs_js_1.entriesPage)()]);
    const [page] = design.fileImports;
    strict_1.default.ok(page?.step && page.lines && page.sides && page.fixed);
    const said = (more) => (0, file_import_js_1.fileImportDesignProblem)(base, { ...page, ...more });
    strict_1.default.equal(said({}), null);
    strict_1.default.match(said({ lines: undefined }), /acts on a record with its lines/u);
    strict_1.default.match(said({ same: undefined }), /by which columns rows belong/u);
    strict_1.default.match(said({ same: { ...page.same, then: 'replace' } }), /not replaced by a row/u);
    strict_1.default.match(said({ fixed: [{ column: f('kind'), value: 'nothing' }] }), /has no “nothing”/u);
    strict_1.default.match(said({
        fixed: [...page.fixed, { column: f('memo'), value: 'Same' }],
    }), /said once and is no column/u);
    strict_1.default.match(said({ sides: { amount: f('line_amount'), side: f('kind') } }), /exactly two choices/u);
    // A step that wants something of each record is none for its lines.
    const sentences = (0, declare_file_import_js_1.fileImportSentences)(base, design).join(' ');
    for (const one of [
        /Every record it makes has: “Kind” Manual/u,
        /“Debit” and “Credit”, or in one column where a minus says the second/u,
        /Then each record does “Post it with its lines”/u,
        /posts the exact opposite of each on its own day/u,
        /can bring in any number of them with one yes, after reading how many there are, what they come to and a few of them as examples/u,
    ])
        strict_1.default.match(sentences, one);
    strict_1.default.doesNotMatch(sentences, /up to 100 at once|after reading every row/u);
    const floors = (source) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(structuredClone(source)));
    strict_1.default.ok(floors(design).includes(file_import_js_1.FILE_IMPORT_ENTRIES_OPERATION_READER));
    strict_1.default.ok(!floors(base).includes(file_import_js_1.FILE_IMPORT_ENTRIES_OPERATION_READER));
    // Taken off, nothing of it stays.
    strict_1.default.equal((0, monthly_books_designs_js_1.booksAuthored)([
        (0, books_in_designs_js_1.entriesPage)(),
        { kind: 'declareFileImport', entity: monthly_books_designs_js_1.DRAFT, take: false },
    ]).fileImports, undefined);
});
(0, node_test_1.default)('a paper with lines is issued from a list, but not one that waits for a second yes', () => {
    const issues = (chain) => (0, declare_file_import_js_1.fileImportOffers)((0, monthly_books_designs_js_1.booksAuthored)(chain)).some(({ entityId, step }) => entityId === monthly_books_designs_js_1.BILL_TYPE && step !== undefined);
    strict_1.default.ok(issues([(0, monthly_books_designs_js_1.supplierTypes)()]));
    strict_1.default.ok(!issues([
        (0, monthly_books_designs_js_1.supplierTypes)(),
        { kind: 'requireApproval', entity: monthly_books_designs_js_1.BILL_TYPE, action: 'Issue' },
    ]), 'one yes over a list would pass the second person by');
});
(0, node_test_1.default)('the card of taking back tells the entries of a closed month from the others', () => {
    const said = (undo) => (0, file_plan_js_1.fileCard)({
        stage: 'job',
        job: {
            jobId: 'j',
            name: 'may.xlsx',
            state: 'shown',
            undo: true,
            total: 7,
            done: 0,
            skipped: 0,
            failed: 0,
            rest: 0,
            madeAt: '',
        },
        undo,
    }, 'journals').sentence;
    strict_1.default.match(said({
        records: 7,
        how: 'Each on its own day.',
        later: { records: 2, day: '2026-06-01', how: 'Posted on 1 June 2026.' },
        moves: [{ currency: 'CAD', total: '70' }],
    }), /back: 7 records\. 5 of them: Each on its own day\. 2 of them stayed because the month was closed: Posted on 1 June 2026\. Together 70 CAD is undone$/u);
    // Without a step the records are archived, as before.
    strict_1.default.match(said({ records: 7 }), /What the file made is archived/u);
});
const SIDES = { amount: 'amount', side: 'side' };
const options = [
    { optionId: 'in', label: 'In' },
    { optionId: 'out', label: 'Out' },
];
const own = [
    { fieldId: 'name', label: 'Name', kind: 'textFieldType', required: true },
    {
        fieldId: 'side',
        label: 'Side',
        kind: 'enumFieldType',
        required: true,
        options,
    },
    {
        fieldId: 'amount',
        label: 'Amount',
        kind: 'moneyFieldType',
        required: true,
        currency: null,
    },
];
const fields = new Map([...own, ...(0, two_sided_amount_js_1.sideFields)(own, SIDES)].map((one) => [one.fieldId, one]));
const read = (rows, choices, currencies, problems = []) => (0, two_sided_amount_js_1.twoSided)({ headers: rows[0], rows: rows.slice(1), words: rows.slice(1), problems }, choices, currencies, SIDES, fields);
(0, node_test_1.default)('two columns, or one with a sign, are one amount and its choice', () => {
    const [first, second, signed] = [
        (0, two_sided_amount_js_1.sideColumn)(SIDES, 0),
        (0, two_sided_amount_js_1.sideColumn)(SIDES, 1),
        (0, two_sided_amount_js_1.sideColumn)(SIDES, 'signed'),
    ];
    strict_1.default.deepEqual((0, two_sided_amount_js_1.sideFields)(own, SIDES).map(({ label, required }) => [label, required]), [
        ['In', false],
        ['Out', false],
        ['Amount, where a minus is Out', false],
    ]);
    const two = read([
        ['Who', 'Got', 'Gave'],
        ['a', '5', '0.00'],
        ['b', '', '7'],
        ['c', '1', '2'],
        ['d', '0', ''],
        ['e', '-3', ''],
    ], ['name', first, second], [null, 'CAD', 'CAD']);
    strict_1.default.deepEqual(two.rows, [
        ['a', 'In', '5'],
        ['b', 'Out', '7'],
        ['c', 'In', '1'],
        ['c', 'Out', '2'],
        ['e', 'In', '-3'],
    ]);
    strict_1.default.deepEqual(two.choices, ['name', 'side', 'amount']);
    strict_1.default.deepEqual(two.currencies, [null, null, 'CAD']);
    strict_1.default.deepEqual(two.none, [3], 'a row with nothing on either side is lost');
    strict_1.default.equal(two.problems.length, 1);
    strict_1.default.match(two.problems[0].reason, /belongs on the other side/u);
    strict_1.default.deepEqual(two.stops, []);
    const one = read([
        ['Who', 'Sum'],
        ['a', '5.5'],
        ['b', '-7'],
    ], ['name', signed]);
    strict_1.default.deepEqual(one.rows, [
        ['a', 'In', '5.5'],
        ['b', 'Out', '7'],
    ]);
    // A cell nobody can read keeps its reason, and is not taken for nothing.
    const odd = read([
        ['Who', 'Got', 'Gave'],
        ['a', 'x', ''],
    ], ['name', first, second], undefined, [{ at: 0, column: 1, reason: 'no number' }]);
    strict_1.default.deepEqual(odd.problems, [{ at: 0, column: 2, reason: 'no number' }]);
    const stops = (...choices) => read([
        ['A', 'B', 'C'],
        ['a', '1', '2'],
    ], choices, [null, 'CAD', 'USD'])?.stops[0];
    strict_1.default.match(stops('name', first, null), /which column holds Out too/u);
    strict_1.default.match(stops('name', signed, first), /said twice/u);
    strict_1.default.match(stops('name', first, second), /in one currency/u);
    strict_1.default.equal(stops('name', 'side', 'amount'), undefined);
    // A total of one side is held against the column that has it.
    strict_1.default.equal((0, two_sided_amount_js_1.placeOfTotal)(['name', first, second], SIDES, second), 2);
    strict_1.default.equal((0, two_sided_amount_js_1.placeOfTotal)(['name', signed], SIDES, second), 1);
    strict_1.default.equal((0, two_sided_amount_js_1.placeOfTotal)(['name', 'side', 'amount'], SIDES, first), 2);
    strict_1.default.equal((0, two_sided_amount_js_1.placeOfTotal)(['name'], SIDES, first), -1);
});
