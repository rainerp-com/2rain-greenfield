"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * IMPORT-BOOKS-1: what is read from cells copied out of a spreadsheet, for any
 * record type. The cases are those of the page that pasted a budget and of the
 * page for open bills, which this reading took the place of.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const month_js_1 = require("../../packages/runtime/src/import-profile/month.js");
const pasted_table_js_1 = require("../../packages/runtime/src/import-profile/pasted-table.js");
const plan_js_1 = require("../../packages/runtime/src/import-profile/plan.js");
const record_file_read_js_1 = require("../../packages/postgres-provider/src/record-file-read.js");
const row_matches_js_1 = require("../../packages/postgres-provider/src/row-matches.js");
const record_import_mapping_js_1 = require("../../packages/postgres-provider/src/record-import-mapping.js");
const field = (fieldId, kind, more = {}) => ({
    fieldId,
    label: fieldId,
    kind,
    required: true,
    ...more,
});
const PLACE = field('Place', 'textFieldType');
const MONTH = field('Month', 'dateFieldType', { month: true });
const AMOUNT = field('Amount', 'exactDecimalFieldType', { currency: 'CAD' });
const LABELS = ['Place', 'Month', 'Amount'];
const read = async (lines, more = {}) => {
    const { currency = 'CAD', style } = more;
    const pasted = (0, pasted_table_js_1.pastedCsv)(lines.map((l) => l.join('\t')).join('\r\n'), {
        labels: LABELS,
        known: LABELS,
        months: true,
    });
    if ('problem' in pasted)
        return { rows: [], notes: [], said: pasted.problem };
    const fields = [PLACE, MONTH, { ...AMOUNT, currency }];
    const request = {
        bytes: Buffer.from(pasted.csv),
        limits: { records: 300 },
        fields,
        across: { label: 'Month', value: 'Amount', month: true },
        ...(style && { style }),
    };
    const first = await (0, record_file_read_js_1.readRecordFile)(request);
    strict_1.default.ok('read' in first, JSON.stringify(first));
    const { headers } = first.read;
    const choices = headers.map((head) => fields.find((one) => one.label === head)?.fieldId ?? null);
    const answer = await (0, record_file_read_js_1.readRecordFile)({
        ...request,
        choices,
        currencies: choices.map((id) => (id === 'Amount' ? currency : null)),
    });
    strict_1.default.ok('read' in answer);
    const { plan, notes, origins } = answer.read;
    const at = (id) => choices.indexOf(id);
    return {
        asksStyle: plan.asksStyle,
        origins,
        notes,
        rows: plan.read.rows.map(({ cells }) => ['Place', 'Month', 'Amount'].map((id) => cells[at(id)]).join(' ')),
        said: [
            ...plan.read.stops,
            ...plan.read.refused.map(({ row, reason }) => `${String(row)}: ${reason}`),
        ].join('\n'),
    };
};
(0, node_test_1.default)('one row for each place and month, with or without a heading', async () => {
    const rows = [
        ['4000', '2027-04', '12,000.00'],
        ['0600', 'April 2027', '800.00'],
    ];
    for (const lines of [[LABELS, ...rows], [['', '', ''], ...rows], rows]) {
        const p = await read(lines);
        strict_1.default.equal(p.said, '');
        strict_1.default.deepEqual(p.rows, [
            '4000 2027-04-01 12000.00',
            '0600 2027-04-01 800.00',
        ]);
    }
});
(0, node_test_1.default)('one column for each month; totals and empty cells are left out and said', async () => {
    const p = await read([
        ['Place', 'Name', '2027-04', 'May 2027', 'Total'],
        ['4000', 'Income', '12,000.00', '13,500.50', '25,500.50'],
        ['6000', 'Costs', '-', '800.00', '800.00'],
        ['Total', '', '12,000.00', '14,300.50', ''],
    ]);
    strict_1.default.equal(p.said, '');
    strict_1.default.deepEqual(p.rows, [
        '4000 2027-04-01 12000.00',
        '4000 2027-05-01 13500.50',
        '6000 2027-05-01 800.00',
    ]);
    strict_1.default.deepEqual(p.origins, [
        { row: 2, heading: '2027-04' },
        { row: 2, heading: 'May 2027' },
        { row: 3, heading: 'May 2027' },
    ]);
    strict_1.default.match(p.notes.join(), /it is a total: row 4/u);
    strict_1.default.match(p.notes.join(), /1 cell is empty or “-” and not taken, so nothing is saved for: row 3 \(6000\), 2027-04\. Write 0/u, 'a “-” was dropped without a word');
});
(0, node_test_1.default)('a number that can be read two ways is asked about, never guessed', async () => {
    const one = [['4000', '2027-04', '1,200']];
    const asked = await read(one);
    strict_1.default.equal(asked.asksStyle, true);
    strict_1.default.deepEqual(asked.rows, []);
    strict_1.default.deepEqual((await read(one, { style: 'dot' })).rows, [
        '4000 2027-04-01 1200',
    ]);
    strict_1.default.deepEqual((await read(one, { style: 'comma' })).rows, [
        '4000 2027-04-01 1.200',
    ]);
    // Another amount beside it proves how the numbers are written, whatever the
    // person says.
    const proven = [
        ['4000', '2027-04', '1.200'],
        ['6000', '2027-04', '80,50'],
    ];
    for (const more of [{}, { style: 'dot' }])
        strict_1.default.deepEqual((await read(proven, more)).rows, [
            '4000 2027-04-01 1200',
            '6000 2027-04-01 80.50',
        ]);
});
(0, node_test_1.default)('a month that can be read two ways is refused with its way out', async () => {
    strict_1.default.deepEqual((0, month_js_1.monthOf)('2027-4'), { month: '2027-04' });
    strict_1.default.deepEqual((0, month_js_1.monthOf)('04/2027'), { month: '2027-04' });
    strict_1.default.deepEqual((0, month_js_1.monthOf)('2027-04-30'), { month: '2027-04' });
    strict_1.default.deepEqual((0, month_js_1.monthOf)('Sept 2027'), { month: '2027-09' });
    strict_1.default.equal((0, month_js_1.monthOf)('2027-13'), null);
    strict_1.default.equal((0, month_js_1.monthOf)('2027-02-31'), null);
    for (const [cell, way] of [
        ['Jan-27', /2027-01/u],
        ['03/04/2027', /day or month first/u],
    ]) {
        const p = await read([['4000', cell, '10.00']]);
        strict_1.default.deepEqual(p.rows, []);
        strict_1.default.match(p.said, way);
    }
    strict_1.default.match((await read([
        ['Place', 'Jan-27', 'Feb-27'],
        ['4000', '1.00', '2.00'],
    ])).said, /Heading: “Jan-27” can be read two ways/u);
    strict_1.default.match((await read([
        ['Place', '2027-01', 'January 2027'],
        ['4000', '1.00', '2.00'],
    ])).said, /2027-01 stands there twice/u);
});
(0, node_test_1.default)('nothing is rounded or converted', async () => {
    const money = {
        fieldId: 'Amount',
        label: 'Amount',
        signed: true,
        type: { kind: 'exactDecimalFieldType', precision: 12, scale: 2 },
    };
    strict_1.default.throws(() => (0, record_import_mapping_js_1.importRecordValues)([money], ['10.005'], 1, ''), /cannot be represented/u, 'an amount was rounded');
    const p = await read([
        ['4100', '2027-04', 'USD 10.00'],
        ['4200', '2027-04', '10.00'],
        ['4300', '2027-04', 'ten'],
    ]);
    strict_1.default.deepEqual(p.rows, ['4200 2027-04-01 10.00']);
    strict_1.default.match(p.said, /2: The file says USD here.*never converted/u);
    strict_1.default.match(p.said, /4: "ten" is not a number/u);
    const euro = await read([['4000', '2027-04', '$1,200.00']], {
        currency: 'EUR',
    });
    strict_1.default.deepEqual(euro.rows, []);
    strict_1.default.match(euro.said, /does not belong to EUR/u);
    strict_1.default.deepEqual((await read([['4000', '2027-04', '$1,200.00']])).rows, [
        '4000 2027-04-01 1200.00',
    ]);
});
(0, node_test_1.default)('too much, nothing, and text without columns say so', async () => {
    const names = { labels: LABELS, known: LABELS };
    const said = (text, more = names) => {
        const answer = (0, pasted_table_js_1.pastedCsv)(text, more);
        strict_1.default.ok('problem' in answer, JSON.stringify(answer));
        return answer.problem;
    };
    strict_1.default.match(said('x'.repeat(200_001)), /more than one page/u);
    strict_1.default.match(said(' \n'), /Paste the rows first/u);
    strict_1.default.match(said('4000 2027-04 10'), /No columns/u);
    strict_1.default.match(said('A\t1\t5\t7\t9'), /Pasted line 1 has 5 columns, not 3\. Copy these columns, in this order: Place, Month, Amount/u);
    // One that lacks a cell is named by its line, never shifted.
    strict_1.default.match(said('A\t1\t5\r\n\r\nB\t2'), /Pasted line 3 has 2 columns, not 3/u);
    // Without names of a company the headings have to come along.
    strict_1.default.match((0, pasted_table_js_1.pastedCsv)('A\t1\t5', { known: LABELS }).problem, /name the columns/u);
    strict_1.default.match((await read([LABELS].concat(Array.from({ length: 301 }, (_, i) => [
        `P${String(i)}`,
        '2027-04',
        '1.00',
    ]))).catch((error) => ({ said: String(error) }))).said, /too|limit|records/iu);
    // Rows that were typed are the same file.
    strict_1.default.equal((0, pasted_table_js_1.typedCsv)(['A', 'B'], [['1', 'say "x"']]), '"A","B"\r\n"1","say ""x"""\r\n');
});
(0, node_test_1.default)('an empty heading over an amount is named, and a cell in quotes is one cell', async () => {
    strict_1.default.match((await read([
        ['Place', 'Jan 2027', '', 'Mar 2027'],
        ['4000', '1.00', '500.00', '2.00'],
    ])).said, /column 3 has none, and line 2 has “500\.00”/u);
    const quoted = (0, pasted_table_js_1.pastedCsv)('Place\tMonth\n"two\nlines"\t"a ""b"""', {
        known: LABELS,
    });
    strict_1.default.deepEqual(quoted, {
        csv: '"Place","Month"\r\n"two\nlines","a ""b"""\r\n',
    });
});
(0, node_test_1.default)('a first row with two dates is a row, and no heading', () => {
    const labels = ['Who', 'Number', 'Date', 'Due date', 'Left'];
    const row = 'Cedar\t1001\t2025-12-01\t2026-01-30\t450.00';
    const answer = (0, pasted_table_js_1.pastedCsv)(row, { labels, known: labels });
    strict_1.default.ok('csv' in answer);
    strict_1.default.equal(answer.named, true);
    strict_1.default.match(answer.csv, /^"Who".*\r\n"Cedar","1001","2025-12-01"/u);
});
(0, node_test_1.default)('one number is one, whatever spaces it was typed with', () => {
    for (const typed of [
        'INV 71',
        'inv  71',
        ' INV\u00a071',
        'INV\u202f\u200971',
    ])
        strict_1.default.equal((0, row_matches_js_1.foldedKey)(typed), 'inv 71');
    strict_1.default.equal((0, row_matches_js_1.cleanWords)('IN\u200bV-71 '), 'INV-71');
    // Only spaces and capitals: a hyphen is part of the number.
    strict_1.default.notEqual((0, row_matches_js_1.foldedKey)('INV-71'), (0, row_matches_js_1.foldedKey)('INV71'));
    // One amount is one, however its zeros are written.
    strict_1.default.equal((0, row_matches_js_1.comparedAs)('number', '1200.00'), (0, row_matches_js_1.comparedAs)('number', '1200'));
    strict_1.default.notEqual((0, row_matches_js_1.comparedAs)('number', '12.10'), (0, row_matches_js_1.comparedAs)('number', '12.01'));
});
(0, node_test_1.default)('a code that looks like a month stays a code', async () => {
    strict_1.default.deepEqual((await read([['4000-01', '2027-04', '5.00']])).rows, [
        '4000-01 2027-04-01 5.00',
    ]);
});
(0, node_test_1.default)('two signs for less than nothing are no number, and one is', async () => {
    const row = (amount) => [['Quay', '2027-01', amount]];
    for (const amount of ['-100.00', '(100.00)', '100.00-', '(CAD 100.00)'])
        strict_1.default.deepEqual((await read(row(amount))).rows, [
            'Quay 2027-01-01 -100.00',
        ]);
    for (const amount of ['(-100.00)', '--100.00', '-100.00-', '(100.00-)']) {
        const answer = await read(row(amount));
        strict_1.default.deepEqual(answer.rows, [], `${amount} was read as an amount`);
        strict_1.default.match(answer.said, /has two signs for less than nothing, and may be meant either way\. Write one/u);
    }
    strict_1.default.equal((0, plan_js_1.typedNumber)('(-100.00)', 'dot'), null);
});
