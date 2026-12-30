"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-REPORT-1, without a database: a list with sums in it, a reader who asks
 * for some of it, names that stand for a record, and the time it opens with.
 * A ferry line: who travels on which day.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const source_report_read_js_1 = require("../../packages/canonical-model/src/source-report-read.js");
const source_report_words_js_1 = require("../../packages/canonical-model/src/source-report-words.js");
const source_report_js_2 = require("../../packages/runtime/src/source-report.js");
const source_report_rows_js_1 = require("../helpers/source-report-rows.js");
const c = (name) => `invented.ferry:column.${name}`;
const text = { kind: 'text' };
const source = {
    provider: 'invented.ferry',
    companies: 'one',
    sourceId: 'invented.ferry:source.crossings',
    label: 'Crossings',
    row: 'one group on one crossing',
    columns: [
        { columnId: c('harbour'), label: 'Harbour', value: text, empty: true },
        { columnId: c('ship'), label: 'Ship', value: text },
        {
            columnId: c('group'),
            label: 'Group',
            value: {
                kind: 'record',
                typeIds: ['invented.ferry:entity.group', 'invented.ferry:entity.club'],
                title: { columnId: c('name') },
            },
        },
        { columnId: c('name'), label: 'Name', value: text },
        {
            columnId: c('heads'),
            label: 'People',
            value: { kind: 'count', unit: 'people' },
            adds: true,
        },
    ],
    parts: [
        {
            partId: 'invented.ferry:part.all',
            label: 'All',
            rests: { queryIds: ['invented.ferry:query.all'], fieldIds: [] },
        },
    ],
    speaksOf: 'period',
    asks: [{ askId: 'invented.ferry:ask.stowaways', label: 'Stowaways too' }],
    order: [],
    limits: { rows: 100 },
};
const row = (harbour, ship, id, name, heads) => ({
    [c('harbour')]: harbour,
    [c('ship')]: ship,
    [c('group')]: `invented.ferry:entity.group ${id}`,
    [c('name')]: name,
    [c('heads')]: heads,
});
const rows = [
    row('North', 'Gull', 'g1', 'Anglers', '4'),
    row('North', 'Gull', 'g2', 'Anglers', '3'),
    row('North', 'Tern', 'g3', 'Choir', '20'),
    row('South', 'Gull', 'g1', 'Anglers', '1'),
    row(null, 'Tern', 'g4', 'Walkers', '6'),
];
const choices = source_report_js_1.SourceReportChoicesSchema.parse({
    sourceId: source.sourceId,
    rows: {
        kind: 'by',
        columns: ['harbour', 'ship', 'group'].map((name) => ({
            columnId: c(name),
        })),
        sums: [c('harbour'), c('ship')],
        ask: [c('harbour'), c('group')],
    },
    figures: [{ columnId: c('heads'), label: 'People', show: 'net' }],
    opens: 'today',
    total: 'All',
    csv: true,
});
const compose = (only = new Map()) => (0, source_report_read_js_1.composeSourceReport)({
    source,
    choices,
    only,
    readings: [
        {
            sorted: (0, source_report_rows_js_1.sortSourceRows)({ source, choices, today: '2027-06-15', rows }),
        },
    ],
})[0];
const said = (part) => part.rows.map((one) => [
    one.kind,
    ...one.keys,
    one.cells[0][0].amounts.map(({ value }) => value).join('+'),
]);
void (0, node_test_1.default)('a sum stands after what is alike, the inner one first, and none after one row', () => {
    strict_1.default.deepEqual(said(compose()), [
        ['group', 'North', 'Gull', 'Anglers', '4'],
        ['group', 'North', 'Gull', 'Anglers', '3'],
        ['sum', 'North', 'Gull', '', '7'],
        ['group', 'North', 'Tern', 'Choir', '20'],
        ['sum', 'North', '', '', '27'],
        ['group', 'South', 'Gull', 'Anglers', '1'],
        ['group', null, 'Tern', 'Walkers', '6'],
        ['total', null, null, null, '34'],
    ]);
});
void (0, node_test_1.default)('a name stands for its record: two of one name stay two, and each opens', () => {
    const [first, second, sum] = compose().rows;
    const opens = (recordId) => [
        null,
        null,
        { typeId: 'invented.ferry:entity.group', recordId },
    ];
    strict_1.default.deepEqual(first.opens, opens('g1'));
    strict_1.default.deepEqual(second.opens, opens('g2'));
    strict_1.default.equal(sum.opens, undefined);
});
void (0, node_test_1.default)('who asks for one answer sees its rows, their sums, and what has no answer', () => {
    const north = compose(new Map([[c('harbour'), ['North']]]));
    strict_1.default.deepEqual(said(north).map((one) => one.slice(1)), [
        ['North', 'Gull', 'Anglers', '4'],
        ['North', 'Gull', 'Anglers', '3'],
        ['North', 'Gull', '', '7'],
        ['North', 'Tern', 'Choir', '20'],
        ['North', '', '', '27'],
        // It may lie in the north: it is not left out without a word.
        [null, 'Tern', 'Walkers', '6'],
        [null, null, null, '33'],
    ]);
    // The choice still names every answer there is.
    strict_1.default.deepEqual(north.asks?.map(({ answers }) => answers.map(({ label }) => label)), [
        ['North', 'South', 'Not given'],
        ['Anglers', 'Anglers', 'Choir', 'Walkers'],
    ]);
    const one = compose(new Map([[c('group'), ['g1']]]));
    strict_1.default.deepEqual(said(one).map((x) => x.at(-1)), ['4', '1', '5']);
});
void (0, node_test_1.default)('only what was offered can be asked', () => {
    const ask = (parameters) => (0, source_report_js_2.sourceReportAsk)({ choices, source }, parameters);
    const asked = ask({
        only0: ['North'],
        also: 'invented.ferry:ask.stowaways',
        from: '2027-06-01',
    });
    strict_1.default.deepEqual([[...asked.only], [...asked.also]], [[[c('harbour'), ['North']]], ['invented.ferry:ask.stowaways']]);
    strict_1.default.equal(ask({ only2: 'North' }), null);
    strict_1.default.equal(ask({ also: 'invented.ferry:ask.crew' }), null);
    strict_1.default.equal(ask({ from: ['2027-06-01'] }), null);
    strict_1.default.equal(ask({ only0: Array.from({ length: 61 }, () => 'x') }), null);
});
void (0, node_test_1.default)('sums and choices stand on columns of the report; the approver reads them', () => {
    const words = (0, source_report_words_js_1.sourceReportWords)(source, choices).join(' ');
    strict_1.default.match(words, /Adds up the rows that are alike up to Harbour and Ship\./u);
    strict_1.default.match(words, /The reader may choose which Harbour and Group to see\./u);
    strict_1.default.match(words, /Opens with today\./u);
    const problem = (rows) => (0, source_report_js_1.sourceReportProblem)(source_report_js_1.SourceReportChoicesSchema.parse({
        ...choices,
        rows: { ...choices.rows, ...rows },
    }), () => source);
    strict_1.default.equal(problem({}), null);
    strict_1.default.match(problem({ sums: [c('name')] }), /A sum stands after a column/u);
    strict_1.default.match(problem({ ask: [c('name')] }), /the answers of a column/u);
});
