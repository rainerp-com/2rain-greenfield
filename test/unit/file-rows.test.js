"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// EXCEL-IN-1: a file as rows, each cell as its field reads it; what a column
// leaves open is asked once.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const file_rows_js_1 = require("../../packages/postgres-provider/src/file-rows.js");
const workbook_js_1 = require("../helpers/workbook.js");
const field = (fieldId, kind, more = {}) => ({
    fieldId,
    label: fieldId,
    kind,
    required: false,
    ...more,
});
const FIELDS = [
    field('code', 'textFieldType'),
    field('name', 'textFieldType', { required: true }),
    field('bought', 'dateFieldType'),
    field('price', 'moneyFieldType', { currency: 'CAD' }),
    field('count', 'integerFieldType'),
    field('sold', 'booleanFieldType'),
];
const HEAD = ['Code', 'Name', 'Bought', 'Price', 'Count', 'Sold'];
const MONEY = [null, null, null, 'CAD', null, null];
async function planned(sheets, more = {}) {
    const { sheetAt, headerRow, ...rest } = more;
    const file = await (0, file_rows_js_1.openedFile)(typeof sheets === 'string' ? Buffer.from(sheets) : (0, workbook_js_1.workbook)(sheets), typeof sheets === 'string' ? 'csv' : 'xlsx');
    const sheet = file.sheets[sheetAt ?? 0];
    return (0, file_rows_js_1.plannedFile)({
        fields: FIELDS,
        choices: FIELDS.map(({ fieldId }) => fieldId),
        currencies: MONEY,
        ...rest,
        sheet: {
            ...sheet,
            headerRow: headerRow ?? sheet.headerRow,
            sheets: file.sheets.length,
        },
    }, file.rows.filter((row) => row.sheet === sheet.sheet));
}
const one = (rows) => [{ name: 'Pumps', rows }];
const cells = ({ records }) => records.filter(({ why }) => !why).map(({ rows }) => rows[0].cells);
(0, node_test_1.test)('each cell is read as what its field is, and never by how it looks', async () => {
    const plan = await planned(one([
        ['Pumps of the yard'],
        HEAD,
        [
            { n: '123', format: '00000' },
            'Blue kettle',
            { n: '46082', format: 'dd/mm/yyyy' },
            { n: '1234.567', format: '0.00' },
            { n: '7' },
            { b: true },
        ],
        [],
        [
            'A-2',
            { f: '"x"', v: 'Red kettle', text: true },
            null,
            { f: '10*2', v: '20', format: '"CAD" 0.00' },
            null,
            { b: false },
        ],
    ]));
    strict_1.default.deepEqual(cells(plan), [
        ['00123', 'Blue kettle', '2026-03-01', '1234.567', '7', 'true'],
        ['A-2', 'Red kettle', '', '20', '', 'false'],
    ]);
    // The rows as the spreadsheet counts them.
    strict_1.default.deepEqual(plan.records.map(({ rows }) => rows[0].row), [3, 5]);
    strict_1.default.deepEqual(plan.head.notes, [
        'Row 2 names the columns. 1 row above it was not read.',
        '2 cells are worked out by a formula. The value that the file holds was read; nothing was worked out anew.',
    ]);
});
(0, node_test_1.test)('what a cell cannot give is named by its row and column, and its row stays out', async () => {
    const good = ['A', 'Kettle', null, { n: '1' }, { n: '1' }, null];
    let next = 0;
    const at = (column, cell) => good.map((own, i) => i === column ? cell : i === 0 ? `A-${String(next++)}` : own);
    const plan = await planned(one([
        HEAD,
        good,
        at(3, { f: 'A1*2' }),
        at(3, { e: '#N/A' }),
        at(3, { n: '12', format: '"USD" 0.00' }),
        at(2, { n: '46082' }),
        at(2, { n: '46082.5', format: 'dd/mm/yyyy hh:mm' }),
        at(4, { n: '46082', format: 'dd/mm/yyyy' }),
        at(5, 'perhaps'),
        at(3, 'n/a'),
    ]));
    strict_1.default.deepEqual(plan.head.asks, []);
    strict_1.default.equal(cells(plan).length, 1);
    const said = new Map(plan.records.flatMap(({ rows, why }) => (why ? [[rows[0].row, why]] : [])));
    strict_1.default.equal(said.size, 8);
    for (const [row, words] of [
        [3, /^Price: It is a formula, and the file holds no value/u],
        [4, /^Price: The spreadsheet shows an error here \(#N\/A\)/u],
        [5, /^Price: The file says USD here, and you said .* CAD/u],
        [6, /^Bought: 46082 is a number, not a date/u],
        [7, /^Bought: It holds a time of day too \(2026-03-01 12:00:00\)/u],
        [8, /^Count: It is a date \(2026-03-01\), not a number/u],
        [9, /^Sold: "perhaps" is not Yes or No/u],
        [10, /^Price: "n\/a" is not a number/u],
    ])
        strict_1.default.match(said.get(row), words);
    const merged = await planned([
        {
            name: 'Pumps',
            rows: [HEAD, ['A', 'Kettle'], ['B', null]],
            merges: ['B2:B3'],
        },
    ]);
    strict_1.default.match(merged.records[1].why, /^Name: It is part of merged cells/u);
});
(0, node_test_1.test)('a percentage, and text that reads two ways, are one question for the column', async () => {
    const rows = [
        HEAD,
        ['A', 'Pot', '03/04/2026', '1,234', { n: '0.05', format: '0%' }, null],
        ['B', 'Pan', '05/04/2026', '2,500', { n: '0.12', format: '0%' }, null],
    ];
    const asked = await planned(one(rows));
    strict_1.default.deepEqual(asked.records, []);
    strict_1.default.deepEqual(asked.head.asks.map(({ about, example, row, answers }) => [
        about,
        example,
        row,
        answers.map(({ becomes }) => becomes),
    ]), [
        ['dates', '03/04/2026', 2, ['2026-04-03', '2026-03-04']],
        ['numbers', '1,234', 2, ['1234', '1.234']],
        ['percent', '5%', 2, ['5', '0.05']],
    ]);
    const reads = (own) => [
        null,
        null,
        own[0],
        own[1],
        own[2],
        null,
    ];
    strict_1.default.deepEqual(cells(await planned(one(rows), {
        reads: reads([
            { dates: 'dayFirst' },
            { numbers: 'dot' },
            { percent: 'whole' },
        ]),
    })).map((row) => row.slice(2, 5)), [
        ['2026-04-03', '1234', '5'],
        ['2026-04-05', '2500', '12'],
    ]);
    strict_1.default.deepEqual(cells(await planned(one(rows), {
        reads: reads([
            { dates: 'monthFirst' },
            { numbers: 'comma' },
            { percent: 'fraction' },
        ]),
    }))[0].slice(2, 5), ['2026-03-04', '1.234', '0.05']);
    // One cell that only one way can read answers for its column.
    const sure = await planned('Code,Name,Bought,Price,Count,Sold\nA,Pot,03/04/2026,"1.234",,\nB,Pan,25/04/2026,"1.234,50",,\n');
    strict_1.default.deepEqual(sure.head.asks, []);
    strict_1.default.deepEqual(cells(sure).map((row) => row.slice(2, 4)), [
        ['2026-04-03', '1234'],
        ['2026-04-25', '1234.50'],
    ]);
});
(0, node_test_1.test)('the person chooses the sheet and the row of names; what is wrong with either is said', async () => {
    const sheets = [
        { name: 'Notes', rows: [['Read me']] },
        { name: 'Pumps', rows: [['Our pumps', 'May'], ['Name'], ['Kettle']] },
    ];
    const own = (more) => planned(sheets, {
        sheetAt: 1,
        choices: ['name'],
        currencies: [null],
        ...more,
    });
    strict_1.default.deepEqual(cells(await own({ headerRow: 2 })), [['Kettle']]);
    strict_1.default.match((await own({ headerRow: 2 })).head.notes[0], /“Pumps”, one of 2/u);
    await strict_1.default.rejects(own({ headerRow: 9 }), /names no column/u);
    await strict_1.default.rejects(own({ headerRow: 3 }), /there is no row/u);
    for (const [head, words] of [
        [['Name', null, 'Code'], /Column B has values and no name in row 1/u],
        [['Name', 'Code', 'Name'], /Columns A and C are both called “Name”/u],
    ])
        await strict_1.default.rejects(planned(one([[...head], ['a', 'b', 'c']]), { headerRow: 1 }), words);
});
(0, node_test_1.test)('rows of one key are one record; one wrong row, or two different heads, leave it out whole', async () => {
    const fields = [
        field('number', 'textFieldType', { required: true }),
        field('customer', 'link', { linkTo: 'party' }),
        field('part', 'textFieldType'),
        field('pieces', 'integerFieldType'),
    ];
    const { records } = await planned('Number,Customer,Part,Pieces\nK1,Harbour,Bolt,2\nK2,Yard,Nut,1\nK1,,Nut,3\nK3,Yard,Bolt,x\nK3,Yard,Nut,1\nK4,Yard,Nut,1\nK4,Harbour,Nut,1\n', {
        fields,
        choices: fields.map(({ fieldId }) => fieldId),
        currencies: [null, null, null, null],
        keyed: [{ column: 'number', as: 'text' }],
        lineFields: ['part', 'pieces'],
        unique: [{ fieldId: 'number', folded: true }],
        joined: { all: 'one' },
    });
    strict_1.default.deepEqual(records.map(({ rows, why }) => [rows.map(({ row }) => row), why]), [
        [[2, 4], undefined],
        [[3], undefined],
        [[5, 6], 'Row 5, Pieces: "x" is not a number.'],
        [
            [7, 8],
            'Row 8, Customer: Rows 7 and 8 belong to one record and say two different things.',
        ],
    ]);
});
(0, node_test_1.test)('a record whose rows stand apart, or are there twice, waits for the person’s word', async () => {
    const fields = [
        field('number', 'textFieldType', { required: true }),
        field('part', 'textFieldType'),
        field('pieces', 'integerFieldType'),
    ];
    const read = (rows, joined, totals = []) => planned(`Number,Part,Pieces\n${rows.join('\n')}\n`, {
        fields,
        choices: fields.map(({ fieldId }) => fieldId),
        currencies: [null, null, null],
        keyed: [{ column: 'number', as: 'text' }],
        lineFields: ['part', 'pieces'],
        totals,
        ...(joined && { joined }),
    });
    const kept = ({ records }) => records.map(({ rows, why }) => [
        rows.map(({ row }) => row),
        why === undefined,
    ]);
    // Two lists under each other: K1 whole twice, K2 apart, K3 with two equal lines.
    const file = [
        'K1,Bolt,2',
        'K1,Nut,3',
        'K2,Bolt,1',
        'K3,Pin,5',
        'K3,Pin,5',
        'K4,Cap,1',
        'K4,Rod,1',
        'K1,Bolt,2',
        'K1,Nut,3',
        'K2,Nut,1',
    ];
    const open = await read(file);
    const { of: asked, ...found } = open.head.apart;
    strict_1.default.deepEqual(found, {
        count: 3,
        some: [
            { row: 2, rows: [2, 3, 9, 10], name: 'K1', same: true },
            { row: 4, rows: [4, 11], name: 'K2', same: false },
            { row: 5, rows: [5, 6], name: 'K3', same: true },
        ],
    });
    // Known by its records: the same question for the same ones, another for others.
    strict_1.default.equal((await read(file, { all: 'one' })).head.apart.of, asked);
    strict_1.default.notEqual((await read(file.slice(0, 8))).head.apart.of, asked);
    strict_1.default.deepEqual(open.head.notes, []);
    // Nobody said a word: only what cannot be doubted comes in.
    strict_1.default.deepEqual(kept(open), [
        [[2, 3, 9, 10], false],
        [[4, 11], false],
        [[5, 6], false],
        [[7, 8], true],
    ]);
    strict_1.default.match(open.records[0].why, /^Rows 2, 3, 9, 10 have the same Number/u);
    strict_1.default.match(open.records[1].why, /do not stand together/u);
    strict_1.default.deepEqual(kept(await read(file, { all: 'one' })), [
        [[2, 3, 9, 10], true],
        [[4, 11], true],
        [[5, 6], true],
        [[7, 8], true],
    ]);
    const once = await read(file, { all: 'twice', rows: { 5: 'one' } }, [
        'pieces',
    ]);
    strict_1.default.deepEqual(kept(once), [
        [[2, 3], true],
        // Nothing of it is there twice, so it was not written twice.
        [[4, 11], false],
        [[5, 6], true],
        [[7, 8], true],
    ]);
    strict_1.default.deepEqual(once.head.notes, ['Rows 5 and 6 count as one record.']);
    strict_1.default.deepEqual((await read(file, { all: 'one' })).head.notes, [
        'Rows 2, 3, 9 and 10 count as one record. Rows 4 and 11 count as one record. Rows 5 and 6 count as one record.',
    ], 'nobody is told which rows were joined');
    strict_1.default.deepEqual(once.head.leftOut, [
        { row: 9, kind: 'the same as row 2' },
        { row: 10, kind: 'the same as row 3' },
    ]);
    strict_1.default.equal(once.head.sums.pieces.sum, '19');
    strict_1.default.deepEqual(kept(await read(file, { all: 'one', rows: { 2: 'out' } }))[0], [[2, 3, 9, 10], false]);
    // A list twice over keeps the two equal lines that it has itself.
    for (const [rows, left] of [
        ['A B B A B B', [0, 1, 2]],
        ['A A A', [0]],
        ['A B B', [0, 1]],
        ['A B C A B', [0, 1, 2]],
        ['A B B B B A', [0, 1, 2]],
        ['A B', [0, 1]],
    ])
        strict_1.default.deepEqual((0, file_rows_js_1.onceOf)(rows.split(' ')), left, rows);
});
(0, node_test_1.test)('two rows of one key, and one value that must differ, are named over the whole file', async () => {
    const text = 'Code,Name,Bought,Price,Count,Sold\n' +
        Array.from({ length: 900 }, (_, i) => `C-${String(i)},Pot,,,,`).join('\n') +
        '\nC-3,Pan,,,,\n';
    const unique = await planned(text, {
        unique: [{ fieldId: 'code', folded: true }],
    });
    strict_1.default.match(unique.records.at(-1).why, /^Code: Row 5 has “C-3” too/u);
    const keyed = await planned(text, {
        keyed: [{ column: 'code', as: 'text' }],
    });
    strict_1.default.match(keyed.records.at(-1).why, /The same Code as row 5/u);
});
(0, node_test_1.test)('the worker hands on every row of a large file, and says a refusal', async () => {
    const bytes = (0, workbook_js_1.workbook)(one([
        HEAD,
        ...Array.from({ length: 1300 }, (_, i) => [
            `C-${String(i)}`,
            'Pot',
            null,
            { n: String(i) },
        ]),
    ]));
    const kept = [];
    let sheet;
    await (0, file_rows_js_1.openFileRows)(bytes, 'xlsx', (opened) => {
        sheet = { ...opened.sheets[0], sheets: 1 };
        return Promise.resolve();
    }, (rows) => {
        kept.push(...rows);
        return Promise.resolve();
    });
    strict_1.default.equal(kept.length, 1301);
    let from = 0;
    let count = 0;
    let records = 0;
    await (0, file_rows_js_1.planFileRows)({
        sheet: sheet,
        fields: FIELDS,
        choices: FIELDS.map(({ fieldId }) => fieldId),
        currencies: MONEY,
    }, () => Promise.resolve(kept.slice(from, (from += 700))), (head) => {
        count = head.count;
        return Promise.resolve();
    }, (some) => {
        records += some.length;
        return Promise.resolve();
    });
    strict_1.default.deepEqual([count, records], [1300, 1300]);
    await strict_1.default.rejects((0, file_rows_js_1.openFileRows)(Buffer.from('not a workbook'), 'xlsx', () => Promise.resolve(), () => Promise.resolve()), /./u);
});
