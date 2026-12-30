"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const plan_js_1 = require("../../packages/runtime/src/import-profile/plan.js");
const record_file_read_js_1 = require("../../packages/postgres-provider/src/record-file-read.js");
const record_import_csv_js_1 = require("../../packages/postgres-provider/src/record-import-csv.js");
const record_import_mapping_js_1 = require("../../packages/postgres-provider/src/record-import-mapping.js");
const field = (label, kind = 'textFieldType', more = {}) => ({
    fieldId: 'f.' + label.toLowerCase().replaceAll(' ', '_'),
    label,
    kind,
    required: false,
    ...more,
});
const grid = (text) => {
    const [headers, ...rows] = text
        .trim()
        .split('\n')
        .map((line) => line.trim().split('|'));
    return {
        headers: headers,
        rows,
        profile: (0, plan_js_1.profileCsv)(headers, rows, 'CAD'),
    };
};
(0, node_test_1.default)('a column goes to the one field of its name; every other column gets an ordinary added field or a reason', () => {
    const { profile } = grid(`
    Trading  name|Bays|Opened|Active|Gate code|Rent|Password|Blank|Code
    Apex|4|31/12/2025|Yes|A-17|1200.50|hunter2||007
    North|12|15/01/2026|No|B-02|900.00|letmein||008`);
    strict_1.default.deepEqual((0, plan_js_1.proposeColumns)(profile.columns, [field('Trading name'), field('Code')]), [
        { kind: 'field', fieldId: 'f.trading_name', by: 'name' },
        { kind: 'newField', label: 'Bays', type: 'number' },
        { kind: 'newField', label: 'Opened', type: 'date' },
        { kind: 'newField', label: 'Active', type: 'yesNo' },
        { kind: 'newField', label: 'Gate code', type: 'text' },
        { kind: 'none', reason: 'amount' },
        { kind: 'none', reason: 'secret' },
        { kind: 'none', reason: 'empty' },
        { kind: 'field', fieldId: 'f.code', by: 'name' },
    ]);
    // The ordinary form's own words count too, after the field's own name.
    strict_1.default.deepEqual((0, plan_js_1.proposeColumns)(profile.columns.slice(8), [
        { ...field('Location code'), formLabel: 'Code' },
    ]), [{ kind: 'field', fieldId: 'f.location_code', by: 'formName' }]);
    // Two fields of one name: the person chooses, nothing is proposed.
    strict_1.default.deepEqual((0, plan_js_1.proposeColumns)(profile.columns.slice(8), [
        field('Code'),
        { ...field('CODE'), fieldId: 'f.other' },
    ]), [{ kind: 'none', reason: 'noName' }]);
});
(0, node_test_1.default)('cells are read exactly or refused with a reason; total rows are left out by name', () => {
    const file = grid(`
    Name|Bays|Opened|Kind|Active
    Apex|1,250|31/12/2025|warehouse|yes
    North|4.5.6|15/01/2026|Shed|maybe
    Total|1,250|||`);
    const choices = [
        field('Name'),
        field('Bays', 'integerFieldType'),
        field('Opened', 'dateFieldType'),
        field('Kind', 'enumFieldType', {
            options: [{ optionId: 'option.warehouse', label: 'Warehouse' }],
        }),
        field('Active', 'booleanFieldType'),
    ];
    const read = (0, plan_js_1.readRows)(file.headers, file.rows, file.profile, choices);
    strict_1.default.deepEqual(read.refused.filter((r) => r.row === 3).map((r) => r.header), ['Bays', 'Kind', 'Active']);
    strict_1.default.ok(read.rows.every((r) => r.row !== 3 && r.row !== 4));
    const clean = grid(`
    Name|Amount
    Apex|1,250.10
    North|2,000.20
    Total|3,250.30`);
    const money = [
        field('Name'),
        field('Amount', 'moneyFieldType', { currency: 'CAD' }),
    ];
    const good = (0, plan_js_1.readRows)(clean.headers, clean.rows, clean.profile, money, [
        null,
        'CAD',
    ]);
    strict_1.default.deepEqual(good, {
        rows: [
            { row: 2, cells: ['Apex', '1250.10'] },
            { row: 3, cells: ['North', '2000.20'] },
        ],
        refused: [],
        stops: [],
        leftOut: [{ row: 4, kind: 'total row' }],
    });
    const totals = (0, plan_js_1.sumAmounts)((0, plan_js_1.fileAmounts)(clean.headers, clean.rows, clean.profile, money, [null, 'CAD']), new Set([2, 3]));
    strict_1.default.equal((0, plan_js_1.toDecimalString)(totals[0].sum), '3250.30');
});
const cad = field('Amount', 'moneyFieldType', { currency: 'CAD' });
/** The person said CAD for every column of amounts, unless told otherwise. */
const said = (text, choices, currency = 'CAD') => {
    const file = grid(text);
    return (0, plan_js_1.readRows)(file.headers, file.rows, file.profile, choices, choices.map((one) => (one?.currency === undefined ? null : currency)));
};
(0, node_test_1.default)('a total that disagrees stops the file; an unproved separator or date order refuses the row', () => {
    // A total row with cells left empty, and one that fills every column.
    for (const [text, choices] of [
        [
            `Name|Town|Amount
       Apex|Leduc|10.00
       North|Nisku|20.00
       Total||31.00`,
            [field('Name'), field('Town'), cad],
        ],
        [
            `Name|Amount
       Apex|10.00
       North|20.00
       Total|31.00`,
            [field('Name'), cad],
        ],
    ]) {
        const wrong = said(text, [...choices]);
        strict_1.default.equal(wrong.stops.length, 1, JSON.stringify(wrong));
        strict_1.default.match(wrong.stops[0], /Row 4 is (?:a total that does not equal|called a total and is not the sum)/u);
    }
    strict_1.default.match(said(`Name|Weight\nApex|1,250`, [
        field('Name'),
        field('Weight', 'exactDecimalFieldType'),
    ]).refused[0].reason, /comma or the point/u);
    strict_1.default.match(said(`Name|Opened\nApex|01/02/2026`, [
        field('Name'),
        field('Opened', 'dateFieldType'),
    ]).refused[0].reason, /day or the month/u);
});
const DEPOT = [
    field('Code'),
    field('Site name'),
    field('Monthly fee', 'moneyFieldType', { currency: 'CAD' }),
];
(0, node_test_1.default)('nobody guesses a currency: unsaid, or another than the field has, nothing of the file is offered', () => {
    const file = `Code|Site name|Monthly fee\nD-1|A|100.00`;
    strict_1.default.match(said(file, DEPOT, null).stops[0], /Say in which currency/u);
    strict_1.default.match(said(file, DEPOT, 'USD').stops[0], /are in USD, and Monthly fee is in CAD.*never converted/u);
    strict_1.default.deepEqual(said(file, DEPOT).stops, []);
    strict_1.default.deepEqual(said(file, DEPOT).refused, []);
});
(0, node_test_1.default)('one reader names the currencies of a text, whatever its case and separators', () => {
    for (const [text, ...codes] of [
        ['Monthly fee (USD)', 'USD'],
        ['monthly_fee_usd', 'USD'],
        ['Fee (usd)', 'USD'],
        ['USD FEE', 'USD'],
        ['FEE (USD) PER MONTH', 'USD'],
        ['Fee (US$)', 'USD'],
        ['fee-c$', 'CAD'],
        ['Total USD', 'USD'],
        ['€ 5', 'EUR'],
        ['Fee $'],
        ['Monthly fee'],
        ['Euromast'],
    ])
        strict_1.default.deepEqual([...(0, plan_js_1.currenciesNamed)(text)], codes, text);
});
(0, node_test_1.default)('another currency anywhere in the file is refused: heading, cell, currency column, total', () => {
    // Headings, as most systems write them in an export.
    for (const heading of [
        'monthly_fee_usd',
        'Fee (usd)',
        'USD FEE',
        'Fee (US$)',
    ])
        strict_1.default.match(said(`Code|Site name|${heading}\nD-1|A|100.00`, DEPOT).stops[0] ?? '', /the heading names USD/u, heading);
    // A total's label.
    strict_1.default.match(said(`Code|Site name|Monthly fee
       D-1|A|100.00
       D-2|B|200.00
       Total USD||300.00`, DEPOT).stops[0] ?? '', /a total in USD/u);
    // A column that says it row by row, matched to a field or not.
    for (const [heading, us, ca] of [
        ['Currency', 'USD', 'CAD'],
        ['Devise', 'usd', 'cad'],
    ])
        for (const other of [null, field('Devise')]) {
            const read = said(`Code|Site name|Monthly fee|${heading}
         D-1|A|100.00|${us}
         D-2|B|200.00|${ca}
         D-3|C|50.00|?
         D-4|D|60.00|`, [...DEPOT, other]);
            strict_1.default.deepEqual(read.refused.map(({ row, header }) => [row, header]), [
                [2, 'Monthly fee'],
                [4, 'Monthly fee'],
                [5, 'Monthly fee'],
            ], heading);
            strict_1.default.match(read.refused[0].reason, /says USD.*in CAD/u);
            strict_1.default.deepEqual(read.rows.map(({ row }) => row), [3]);
        }
    // The amount itself.
    strict_1.default.match(said(`Code|Site name|Monthly fee\nD-1|A|EUR 10.00`, DEPOT).refused[0]
        .reason, /says EUR/u);
    // "$" names no country, and the person has said which it is.
    strict_1.default.deepEqual(said(`Code|Site name|Monthly fee ($)\nD-1|A|$10.00`, DEPOT).refused, []);
});
(0, node_test_1.default)('a long run of spaces in a cell costs no more than its length', () => {
    const run = (unit, end = 'x') => '1' + unit.repeat(16_000 / unit.length) + end;
    const started = performance.now();
    for (const text of [
        run(' '),
        run('0'),
        run('-'),
        run('1,'),
        run(' ', 'CAD x'),
        run('sub '),
        run('total '),
        run('a.'),
    ]) {
        const rows = Array.from({ length: 15 }, () => [text]);
        const profile = (0, plan_js_1.profileCsv)(['Amount'], rows, 'CAD');
        (0, plan_js_1.readRows)(['Amount'], rows, profile, [DEPOT[2]]);
        // A heading is a cell too.
        (0, plan_js_1.profileCsv)([text], [['1'], ['2']], 'CAD');
    }
    const ms = performance.now() - started;
    strict_1.default.ok(ms < 1_000, 'reading a small file took too long: ' + String(ms));
});
(0, node_test_1.default)('a record type that names its own currency needs the column that says it, and one currency for the file', () => {
    const fee = field('Fee', 'moneyFieldType', {
        currency: null,
        currencyFieldId: 'f.currency',
    });
    const text = `
    Code|Fee|Currency
    D-1|100.00|USD
    D-2|200.00|CAD`;
    const read = said(text, [field('Code'), fee, field('Currency')], 'USD');
    strict_1.default.deepEqual(read.stops, []);
    strict_1.default.deepEqual(read.rows.map(({ row }) => row), [2]);
    const file = grid(text);
    strict_1.default.deepEqual((0, plan_js_1.sumAmounts)((0, plan_js_1.fileAmounts)(file.headers, file.rows, file.profile, [field('Code'), fee, field('Currency')], [null, 'USD', null]), new Set([2])).map((t) => [t.currency, (0, plan_js_1.toDecimalString)(t.sum)]), [['USD', '100.00']]);
    for (const other of [null, field('Note')])
        strict_1.default.match(said(text, [field('Code'), fee, other], 'USD').stops[0], /names its own currency/u);
});
(0, node_test_1.default)('a numbered column is not a total; words that look like a currency column are not one', () => {
    const read = (text, ...choices) => said(text, choices);
    const count = field('No', 'integerFieldType');
    strict_1.default.deepEqual(read(`No|Name\n1|A\n2|B\n3|C\n4|D`, count, field('Name')).refused, []);
    strict_1.default.deepEqual(read(`Name|Bays\nA|1\nB|2\nC|3`, field('Name'), count).refused, []);
    // Without a label and without the count it is still asked about.
    const unlabelled = read(`Name|Bays\nA|4\nB|2\nC|6`, field('Name'), count);
    strict_1.default.match(unlabelled.refused[0].reason, /first row under/u);
    strict_1.default.equal(read(`Name|Bays\nA|1\nB|2\nTotal|3`, field('Name'), count).leftOut.length, 1);
    strict_1.default.deepEqual(read(`Site name|Monthly fee\nTop|1.00\nAll|2.00`, DEPOT[1], DEPOT[2])
        .refused, []);
    strict_1.default.deepEqual(read(`Monthly fee|Currency rate\n5.00|1.35`, DEPOT[2], null).refused, []);
});
(0, node_test_1.default)('rows that repeat inside one file are named in groups', () => {
    strict_1.default.deepEqual((0, plan_js_1.repeatedRows)([
        ['a', '1'],
        ['b', '1'],
        ['a', '1'],
        ['a', '1 '],
        ['b', '1'],
    ], [2, 3, 4, 5, 6]), [
        [2, 4],
        [3, 6],
    ]);
});
(0, node_test_1.default)('a long run of zeros in a cell costs no more than its length', () => {
    const started = performance.now();
    const zeros = '0.' + '0'.repeat(16_000) + '1';
    for (let i = 0; i < 15; i++)
        strict_1.default.throws(() => (0, record_import_mapping_js_1.importRecordValues)([
            {
                fieldId: 'f.amount',
                label: 'Amount',
                signed: true,
                type: { kind: 'exactDecimalFieldType', precision: 18, scale: 2 },
            },
        ], [zeros], 1, ''), /cannot be represented/u);
    const ms = performance.now() - started;
    strict_1.default.ok(ms < 1_000, 'reading a small file took too long: ' + String(ms));
});
(0, node_test_1.default)('a file is read in a worker that is ended when its time is up', async () => {
    const request = {
        bytes: Buffer.from('Code,Monthly fee\nD-1,5.00\n'),
        limits: {},
        fields: DEPOT,
        choices: ['f.code', 'f.monthly_fee'],
        currencies: [null, 'CAD'],
    };
    const read = await (0, record_file_read_js_1.boundedFileRead)(request);
    strict_1.default.deepEqual(read.plan?.read.rows, [{ row: 2, cells: ['D-1', '5.00'] }]);
    strict_1.default.equal((await (0, record_file_read_js_1.boundedFileRead)({ ...request, choices: ['f.code', 'f.code'] })).plan, null);
    await strict_1.default.rejects((0, record_file_read_js_1.boundedFileRead)({ ...request, bytes: Buffer.from('A,A\n1,2\n') }), (error) => error instanceof record_import_csv_js_1.RecordImportInputError &&
        error.code === 'import.invalidHeader');
    strict_1.default.equal(await (0, record_file_read_js_1.boundedFileRead)(request, 1).then(() => 'read without a limit', (error) => error instanceof record_file_read_js_1.FileReadExpired ? 'ended' : String(error)), 'ended');
});
(0, node_test_1.default)('the reason column of a file given back is no column of the file', async () => {
    const read = await (0, record_file_read_js_1.boundedFileRead)({
        bytes: Buffer.from('Code,Why it was not saved\nD-1,"Code: x"\n'),
        limits: {},
        fields: DEPOT,
    });
    strict_1.default.deepEqual([read.headers, read.rows], [['Code'], [['D-1']]]);
});
(0, node_test_1.default)('EXCEL-IN-1: words come in unquoted, also when the reason column was deleted first', async () => {
    for (const [head, last] of [
        ['Code,Name', ''],
        ['Code,Name,Why it was not saved', ',"Code: x"'],
    ]) {
        const read = await (0, record_file_read_js_1.boundedFileRead)({
            bytes: Buffer.from(`${head}\n'+1 555 0101,'@home${last}\nO'Brien,''=A1${last}\n`),
            limits: {},
            fields: DEPOT,
        });
        strict_1.default.deepEqual([read.headers, read.rows], [
            ['Code', 'Name'],
            [
                ['+1 555 0101', '@home'],
                ["O'Brien", "'=A1"],
            ],
        ]);
    }
});
