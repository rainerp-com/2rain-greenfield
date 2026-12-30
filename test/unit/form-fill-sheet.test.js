"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// FILL-FROM-FILE-2: CSV and XLSX are read by code into tables and their cells are
// copied exactly. Every file here is built at test time (test/helpers/xlsx-fixture.ts).
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_content_js_1 = require("../../packages/postgres-provider/src/document-content.js");
const file_intake_js_1 = require("../../packages/postgres-provider/src/file-intake.js");
const file_read_js_1 = require("../../packages/runtime/src/file-read.js");
const file_table_mjs_1 = require("../../packages/runtime/src/file-table.mjs");
const xlsx_fixture_js_1 = require("../helpers/xlsx-fixture.js");
const MiB = 1024 * 1024;
/** The refusal code and sentence of a parse that must be refused. */
function refusal(run) {
    try {
        run();
    }
    catch (error) {
        if (error instanceof file_table_mjs_1.FileTableRefusal)
            return { code: error.code, message: error.message };
        throw error;
    }
    return { code: 'accepted', message: 'the file was read' };
}
const csv = (text) => (0, file_table_mjs_1.readFileTables)(Buffer.isBuffer(text) ? text : Buffer.from(text), 'csv');
const book = (...args) => (0, file_table_mjs_1.readFileTables)((0, xlsx_fixture_js_1.xlsx)(...args), 'xlsx');
const cell = (tables, sheet, ref) => {
    const [, letters, row] = /^([A-Z]+)(\d+)$/u.exec(ref);
    let column = 0;
    for (const c of letters)
        column = column * 26 + c.charCodeAt(0) - 64;
    const table = tables.tables.find((t) => t.sheetIndex === sheet);
    return (table.rows.find((r) => r.row === Number(row))?.cells[column - 1] ?? {
        kind: 'empty',
    });
};
const num = (ref, stored, style = '') => `<c r="${ref}"${style}><v>${stored}</v></c>`;
const str = (ref, text) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;
const oneSheet = (rows, extra = '') => [{ name: 'Order', xml: (0, xlsx_fixture_js_1.sheetData)(rows) + extra }];
// --------------------------------------------------------------------------
// CSV
// --------------------------------------------------------------------------
(0, node_test_1.default)('a CSV is read by code: separator, quotes, BOM, header row and exact numbers', () => {
    const tables = csv('﻿Item;Qty;Price;Code;Due\n"Bolt; M6";4;12.50;007;2026-12-01\nNut;10;-0.5;008;2026-02-30\n');
    const [table] = tables.tables;
    strict_1.default.equal(table.headerRow, 1);
    strict_1.default.deepEqual(cell(tables, 1, 'A2'), { kind: 'text', text: 'Bolt; M6' });
    strict_1.default.deepEqual(cell(tables, 1, 'C2'), { kind: 'number', text: '12.50' });
    strict_1.default.deepEqual(cell(tables, 1, 'C3'), { kind: 'number', text: '-0.5' });
    // A leading zero is an identifier, kept as text.
    strict_1.default.deepEqual(cell(tables, 1, 'D2'), { kind: 'text', text: '007' });
    strict_1.default.deepEqual(cell(tables, 1, 'E2'), { kind: 'date', iso: '2026-12-01' });
    // Not a calendar date: text.
    strict_1.default.equal(cell(tables, 1, 'E3').kind, 'text');
    const tabbed = csv('a\tb\n1\t2\n');
    strict_1.default.deepEqual(cell(tabbed, 1, 'B2'), { kind: 'number', text: '2' });
});
(0, node_test_1.default)('a CSV column written 1.234,56 throughout is read as numbers; a mixed column stays text', () => {
    const tables = csv('Name;Amount;Mixed\nA;1.234,56;1,5\nB;7,25;2.5\nC;12;3\n');
    strict_1.default.deepEqual(cell(tables, 1, 'B2'), {
        kind: 'number',
        text: '1234.56',
        written: '1.234,56',
    });
    strict_1.default.deepEqual(cell(tables, 1, 'B3'), {
        kind: 'number',
        text: '7.25',
        written: '7,25',
    });
    strict_1.default.deepEqual(cell(tables, 1, 'B4'), { kind: 'number', text: '12' });
    strict_1.default.deepEqual(cell(tables, 1, 'C2'), { kind: 'text', text: '1,5' }, 'a column mixing 1,5 and 2.5 was read as numbers');
});
(0, node_test_1.default)('a CSV that is not UTF-8 is refused, naming a legacy encoding', () => {
    const latin = Buffer.from([
        0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x43, 0x61, 0x66, 0xe9, 0x0a,
    ]);
    const answer = refusal(() => csv(latin));
    strict_1.default.equal(answer.code, 'encoding', 'a Windows-1252 CSV was read');
    strict_1.default.match(answer.message, /Windows-1252/u);
});
(0, node_test_1.default)('a UTF-16 CSV is refused by name', () => {
    const answer = refusal(() => csv(Buffer.concat([
        Buffer.from([0xff, 0xfe]),
        Buffer.from('a,b\n1,2\n', 'utf16le'),
    ])));
    strict_1.default.equal(answer.code, 'encoding', 'a UTF-16 CSV was read');
    strict_1.default.match(answer.message, /UTF-16/u);
    const bare = refusal(() => csv(Buffer.from('a,b\n1,2\n', 'utf16le')));
    strict_1.default.match(bare.message, /UTF-16 without a byte order mark/u);
    strict_1.default.match(refusal(() => csv(Buffer.from([0xff, 0xfe, 0, 0, 0x61, 0, 0, 0]))).message, /UTF-32/u);
    strict_1.default.match(refusal(() => csv(Buffer.from([0x61, 0, 0x62, 0x63, 0, 0, 0x7f, 0x01])))
        .message, /unknown encoding/u);
});
(0, node_test_1.default)('a CSV with an unclosed quote is refused by name', () => {
    strict_1.default.equal(refusal(() => csv('a,"b\n1,2\n')).code, 'damaged');
});
// --------------------------------------------------------------------------
// Limits, each refused by name
// --------------------------------------------------------------------------
(0, node_test_1.default)('a spreadsheet over 2 MB is refused by name', () => {
    const answer = refusal(() => csv(Buffer.alloc(2 * MiB + 1, 0x61)));
    strict_1.default.equal(answer.code, 'fileTooLarge', 'a file over 2 MB was read');
    strict_1.default.match(answer.message, /larger than 2 MB/u);
    strict_1.default.equal(refusal(() => csv(Buffer.alloc(0))).code, 'empty');
});
(0, node_test_1.default)('a sheet with a value beyond row 500 is refused by name', () => {
    const answer = refusal(() => book({ sheets: oneSheet([{ r: 501, cells: [num('A501', '1')] }]) }));
    strict_1.default.equal(answer.code, 'tooManyRows', 'a value in row 501 was read');
    strict_1.default.match(answer.message, /more than 500 rows \(a value in row 501\)/u);
    strict_1.default.equal(refusal(() => csv('x\n'.repeat(501))).code, 'tooManyRows', 'a 501-row CSV was read');
    // Formatting far down, with no value, is not a row of data.
    const styled = book({
        sheets: oneSheet([
            { r: 1, cells: [num('A1', '1')] },
            { r: 9000, cells: ['<c r="A9000" s="0"/>'] },
        ]),
    });
    strict_1.default.equal(styled.tables[0].rows.length, 1);
});
(0, node_test_1.default)('a sheet with a value beyond column 64 is refused by name', () => {
    const answer = refusal(() => book({ sheets: oneSheet([{ r: 1, cells: [num('BM1', '1')] }]) }));
    strict_1.default.equal(answer.code, 'tooManyColumns', 'a value in column 65 was read');
    strict_1.default.match(answer.message, /more than 64 columns \(a value in column BM\)/u);
    strict_1.default.equal(refusal(() => csv(`${'x,'.repeat(64)}x\n`)).code, 'tooManyColumns', 'a 65-column CSV was read');
});
(0, node_test_1.default)('a workbook with more than 5 sheets is refused by name', () => {
    const sheets = Array.from({ length: 6 }, (_, i) => ({
        name: `S${String(i + 1)}`,
        xml: (0, xlsx_fixture_js_1.sheetData)([]),
    }));
    const answer = refusal(() => book({ sheets }));
    strict_1.default.equal(answer.code, 'tooManySheets', 'a 6-sheet workbook was read');
    strict_1.default.match(answer.message, /has 6 sheets/u);
});
(0, node_test_1.default)('a workbook that unpacks to more than 50 MB is refused before anything is unpacked', () => {
    const answer = refusal(() => book({
        sheets: oneSheet([{ r: 1, cells: [num('A1', '1')] }]),
        // A part nobody reads, declared at 60 MB: the directory alone refuses it.
        extra: [
            {
                name: 'xl/media/image1.png',
                data: 'x',
                stored: true,
                declaredSize: 60 * MiB,
            },
        ],
    }));
    strict_1.default.equal(answer.code, 'unpackedTooLarge', 'a workbook declaring 60 MB of parts was read');
    strict_1.default.match(answer.message, /more than 50 MB/u);
});
(0, node_test_1.default)('a part that unpacks beyond its declared size is never unpacked', () => {
    const bomb = (0, xlsx_fixture_js_1.xlsx)({ sheets: oneSheet([{ r: 1, cells: [num('A1', '1')] }]) });
    // Re-declare the sheet part as 10 bytes: inflating stops at 10 bytes.
    const lying = (0, xlsx_fixture_js_1.zip)([
        { name: '[Content_Types].xml', data: '<Types/>' },
        {
            name: 'xl/workbook.xml',
            data: `<workbook><sheets><sheet name="A" r:id="r1"/></sheets></workbook>`,
        },
        {
            name: 'xl/_rels/workbook.xml.rels',
            data: '<Relationships><Relationship Id="r1" Type="x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        },
        {
            name: 'xl/worksheets/sheet1.xml',
            data: `<worksheet>${' '.repeat(100_000)}</worksheet>`,
            declaredSize: 10,
        },
    ]);
    strict_1.default.ok(bomb.length > 0);
    strict_1.default.match(refusal(() => (0, file_table_mjs_1.readFileTables)(lying, 'xlsx')).code, /^(?:unpackedTooLarge|damaged)$/u);
});
(0, node_test_1.default)('a workbook with more than 1000 parts is refused by name', () => {
    const parts = Array.from({ length: 1001 }, (_, i) => ({
        name: `p/${String(i)}.xml`,
        data: '',
        stored: true,
    }));
    const answer = refusal(() => (0, file_table_mjs_1.readFileTables)((0, xlsx_fixture_js_1.zip)(parts), 'xlsx'));
    strict_1.default.equal(answer.code, 'tooManyParts', 'a 1001-part workbook was read');
    strict_1.default.match(answer.message, /more than 1000 parts/u);
});
// --------------------------------------------------------------------------
// Nothing in a file runs
// --------------------------------------------------------------------------
(0, node_test_1.default)('a workbook carrying a macro project is refused by name', () => {
    const answer = refusal(() => book({
        sheets: oneSheet([{ r: 1, cells: [num('A1', '1')] }]),
        extra: [{ name: 'xl/vbaProject.bin', data: Buffer.from([1, 2, 3]) }],
    }));
    strict_1.default.equal(answer.code, 'macros', 'a workbook with a macro project was read');
    strict_1.default.match(answer.message, /contains macros/u);
});
(0, node_test_1.default)('a macro-enabled workbook type is refused by name', () => {
    const answer = refusal(() => book({
        sheets: oneSheet([{ r: 1, cells: [num('A1', '1')] }]),
        workbookType: 'application/vnd.ms-excel.sheet.macroEnabled.main+xml',
    }));
    strict_1.default.equal(answer.code, 'macros', 'a macro-enabled workbook was read');
});
(0, node_test_1.default)('a formula cell is its cached value, never computed', () => {
    const tables = book({
        sheets: oneSheet([
            {
                r: 1,
                cells: [
                    num('A1', '2'),
                    // A stale cache: the cell says 1 even though A1*2 is 4.
                    '<c r="B1"><f>A1*2</f><v>1</v></c>',
                    '<c r="C1" t="str"><f>CONCAT("a","b")</f><v>ab</v></c>',
                ],
            },
        ]),
    });
    strict_1.default.deepEqual(cell(tables, 1, 'B1'), { kind: 'number', text: '1' }, 'a formula cell was not its cached value');
    strict_1.default.deepEqual(cell(tables, 1, 'C1'), { kind: 'text', text: 'ab' });
});
(0, node_test_1.default)('a formula with no cached value is empty and says so', () => {
    const tables = book({
        sheets: oneSheet([
            { r: 1, cells: [num('A1', '2'), '<c r="B1"><f>A1*2</f></c>'] },
        ]),
    });
    strict_1.default.deepEqual(cell(tables, 1, 'B1'), { kind: 'empty', note: 'formulaWithoutValue' }, 'a formula without a cached value was not marked');
});
(0, node_test_1.default)('XML with a document type declaration is refused, so no entity expands', () => {
    const answer = refusal(() => book({
        sheets: [
            {
                name: 'Order',
                xml: `<!DOCTYPE x [<!ELEMENT x ANY>]>${(0, xlsx_fixture_js_1.sheetData)([{ r: 1, cells: [num('A1', '1')] }])}`,
            },
        ],
    }));
    strict_1.default.equal(answer.code, 'unsafeXml', 'a document type declaration was read');
});
(0, node_test_1.default)('an entity the XML standard does not define is refused, never expanded', () => {
    const answer = refusal(() => book({ sheets: oneSheet([{ r: 1, cells: [str('A1', '&secret;')] }]) }));
    strict_1.default.equal(answer.code, 'unsafeXml', 'an undefined entity was read');
    const kept = book({
        sheets: oneSheet([{ r: 1, cells: [str('A1', 'A &amp; B &#65;&#x42;')] }]),
    });
    strict_1.default.deepEqual(cell(kept, 1, 'A1'), { kind: 'text', text: 'A & B AB' });
});
(0, node_test_1.default)('an old .xls file is refused by name', () => {
    const ole = Buffer.concat([
        Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
        Buffer.alloc(504),
    ]);
    strict_1.default.equal((0, file_table_mjs_1.detectSpreadsheet)(ole, 'application/vnd.ms-excel', 'a.xls'), 'ole', 'an .xls file was not refused by name');
    const answer = refusal(() => (0, file_table_mjs_1.readFileTables)(ole, 'ole'));
    strict_1.default.equal(answer.code, 'legacyExcel', 'an .xls file was not refused by name');
    strict_1.default.match(answer.message, /Excel 97-2003/u);
    const encrypted = Buffer.concat([
        ole,
        Buffer.from('EncryptionInfo', 'utf16le'),
    ]);
    strict_1.default.equal(refusal(() => (0, file_table_mjs_1.readFileTables)(encrypted, 'ole')).code, 'encrypted');
});
(0, node_test_1.default)('an encrypted ZIP part is refused by name', () => {
    const answer = refusal(() => (0, file_table_mjs_1.readFileTables)((0, xlsx_fixture_js_1.zip)([{ name: '[Content_Types].xml', data: '<Types/>', encrypted: true }]), 'xlsx'));
    strict_1.default.equal(answer.code, 'encrypted', 'an encrypted ZIP part was read');
});
// --------------------------------------------------------------------------
// Exactness: the stored value, never the display text
// --------------------------------------------------------------------------
(0, node_test_1.default)('a number is the stored double in shortest round-trip form, never the display text', () => {
    const tables = book({
        numFmts: [{ id: 164, code: '0.00' }],
        cellXfs: [0, 164],
        sheets: oneSheet([
            {
                r: 1,
                cells: [
                    num('A1', '12.345', ' s="1"'),
                    num('B1', '0.30000000000000004'),
                    num('C1', '1.0000000000000001E-2'),
                    num('D1', '-0'),
                    num('E1', '123456789012'),
                ],
            },
        ]),
    });
    strict_1.default.deepEqual(cell(tables, 1, 'A1'), { kind: 'number', text: '12.345' });
    strict_1.default.deepEqual(cell(tables, 1, 'B1'), {
        kind: 'number',
        text: '0.30000000000000004',
    });
    strict_1.default.deepEqual(cell(tables, 1, 'C1'), { kind: 'number', text: '0.01' });
    strict_1.default.deepEqual(cell(tables, 1, 'D1'), { kind: 'number', text: '0' });
    strict_1.default.deepEqual(cell(tables, 1, 'E1'), {
        kind: 'number',
        text: '123456789012',
    });
});
(0, node_test_1.default)('a number is never written in exponent form', () => {
    const tables = book({
        sheets: oneSheet([
            {
                r: 1,
                cells: [num('A1', '1.5E-7'), num('B1', '1E+21'), num('C1', '-2.5e-9')],
            },
        ]),
    });
    strict_1.default.deepEqual([cell(tables, 1, 'A1'), cell(tables, 1, 'B1'), cell(tables, 1, 'C1')], [
        { kind: 'number', text: '0.00000015' },
        { kind: 'number', text: '1000000000000000000000' },
        { kind: 'number', text: '-0.0000000025' },
    ], 'a number was written in exponent form');
});
(0, node_test_1.default)('a percent cell is the stored fraction', () => {
    const tables = book({
        cellXfs: [0, 9],
        sheets: oneSheet([{ r: 1, cells: [num('A1', '0.15', ' s="1"')] }]),
    });
    strict_1.default.deepEqual(cell(tables, 1, 'A1'), {
        kind: 'number',
        text: '0.15',
        percent: true,
    });
});
(0, node_test_1.default)('a 1900-system date serial is an ISO date, around the 1900-02-29 that never was', () => {
    const tables = book({
        numFmts: [{ id: 165, code: 'dd/mm/yyyy;@' }],
        cellXfs: [0, 14, 165, 22],
        sheets: oneSheet([
            {
                r: 1,
                cells: [
                    num('A1', '45657', ' s="1"'),
                    num('B1', '59', ' s="2"'),
                    num('C1', '61', ' s="1"'),
                    num('D1', '60', ' s="1"'),
                    num('E1', '45657.5', ' s="3"'),
                ],
            },
        ]),
    });
    strict_1.default.deepEqual([cell(tables, 1, 'A1'), cell(tables, 1, 'B1'), cell(tables, 1, 'C1')], [
        { kind: 'date', iso: '2024-12-31' },
        { kind: 'date', iso: '1900-02-28' },
        { kind: 'date', iso: '1900-03-01' },
    ], 'a 1900-system serial became the wrong date');
    // Day 60 is 1900-02-29, which does not exist: the serial stays a number.
    strict_1.default.deepEqual(cell(tables, 1, 'D1'), { kind: 'number', text: '60' });
    strict_1.default.deepEqual(cell(tables, 1, 'E1'), {
        kind: 'date',
        iso: '2024-12-31T12:00:00',
    });
});
(0, node_test_1.default)('a 1904-system workbook dates its serials from 1904-01-01', () => {
    const tables = book({
        date1904: true,
        cellXfs: [0, 14],
        sheets: oneSheet([{ r: 1, cells: [num('A1', '44195', ' s="1"')] }]),
    });
    strict_1.default.deepEqual(cell(tables, 1, 'A1'), { kind: 'date', iso: '2024-12-31' }, 'a 1904-system serial was dated from 1900');
});
(0, node_test_1.default)('a merged cell keeps the top-left value; the others are empty and say so', () => {
    const tables = book({
        sheets: oneSheet([
            { r: 1, cells: [str('A1', 'Supplier'), str('B1', 'stale')] },
            { r: 2, cells: [str('A2', 'Acme'), num('B2', '5')] },
        ], '<mergeCells><mergeCell ref="A1:B1"/></mergeCells>'),
    });
    strict_1.default.deepEqual(cell(tables, 1, 'A1'), { kind: 'text', text: 'Supplier' });
    strict_1.default.deepEqual(cell(tables, 1, 'B1'), { kind: 'empty', note: 'merged' }, 'a merged cell other than the top-left kept a value');
});
(0, node_test_1.default)('a hidden sheet is skipped and listed as skipped', () => {
    const tables = book({
        sheets: [
            { name: 'Order', xml: (0, xlsx_fixture_js_1.sheetData)([{ r: 1, cells: [num('A1', '1')] }]) },
            {
                name: 'Internal',
                state: 'hidden',
                xml: (0, xlsx_fixture_js_1.sheetData)([{ r: 1, cells: [num('A1', '9')] }]),
            },
        ],
    });
    strict_1.default.deepEqual(tables.tables.map((t) => t.sheet), ['Order'], 'a hidden sheet was read');
    strict_1.default.deepEqual(tables.skippedSheets, [
        { sheet: 'Internal', sheetIndex: 2, reason: 'hidden' },
    ]);
});
(0, node_test_1.default)('a hidden row is skipped and listed as skipped', () => {
    const tables = book({
        sheets: oneSheet([
            { r: 1, cells: [num('A1', '1')] },
            { r: 2, hidden: true, cells: [num('A2', '2')] },
        ]),
    });
    const table = tables.tables[0];
    strict_1.default.deepEqual(table.rows.map((r) => r.row), [1], 'a hidden row was read');
    strict_1.default.deepEqual(table.skippedRows, [2]);
});
(0, node_test_1.default)('a hidden column is skipped and listed as skipped', () => {
    const tables = book({
        sheets: oneSheet([
            { r: 1, cells: [num('A1', '1'), num('B1', '2'), num('C1', '3')] },
        ]).map((s) => ({
            ...s,
            xml: `<cols><col min="2" max="2" hidden="1"/></cols>${s.xml}`,
        })),
    });
    strict_1.default.deepEqual(cell(tables, 1, 'B1'), { kind: 'empty' }, 'a hidden column was read');
    strict_1.default.deepEqual(cell(tables, 1, 'C1'), { kind: 'number', text: '3' });
    strict_1.default.deepEqual(tables.tables[0].skippedColumns, ['B']);
});
(0, node_test_1.default)('cell kinds: shared text, inline text, booleans, errors and a header row', () => {
    const tables = book({
        strings: ['PO number', 'Paid'],
        sheets: oneSheet([
            {
                r: 1,
                cells: ['<c r="A1" t="s"><v>0</v></c>', '<c r="B1" t="s"><v>1</v></c>'],
            },
            {
                r: 2,
                cells: [
                    str('A2', 'PO-1001'),
                    '<c r="B2" t="b"><v>1</v></c>',
                    '<c r="C2" t="e"><v>#DIV/0!</v></c>',
                ],
            },
        ]),
    });
    strict_1.default.equal(tables.tables[0].headerRow, 1);
    strict_1.default.deepEqual(cell(tables, 1, 'A1'), { kind: 'text', text: 'PO number' });
    strict_1.default.deepEqual(cell(tables, 1, 'B2'), { kind: 'boolean', value: true });
    strict_1.default.deepEqual(cell(tables, 1, 'C2'), {
        kind: 'empty',
        note: 'error',
        text: '#DIV/0!',
    });
    strict_1.default.equal((0, file_table_mjs_1.columnName)(64), 'BL');
    strict_1.default.equal(file_table_mjs_1.FILE_TABLE_LIMITS.rows, 500);
});
// --------------------------------------------------------------------------
// The worker, the read path and the attach path
// --------------------------------------------------------------------------
(0, node_test_1.default)('the worker reads a workbook into the same tables, and passes a refusal through by name', async () => {
    const bytes = (0, xlsx_fixture_js_1.xlsx)({
        strings: ['Qty'],
        sheets: oneSheet([
            { r: 1, cells: ['<c r="A1" t="s"><v>0</v></c>'] },
            { r: 2, cells: [num('A2', '4')] },
        ]),
    });
    strict_1.default.deepEqual(await (0, file_intake_js_1.readSpreadsheet)(bytes, 'xlsx'), (0, file_table_mjs_1.readFileTables)(bytes, 'xlsx'));
    await strict_1.default.rejects((0, file_intake_js_1.readSpreadsheet)((0, xlsx_fixture_js_1.xlsx)({ sheets: oneSheet([{ r: 600, cells: [num('A600', '1')] }]) }), 'xlsx'), (error) => error instanceof file_read_js_1.FileReadRefusal &&
        /more than 500 rows/u.test(error.message));
});
(0, node_test_1.default)('a workbook that takes the worker too long is refused, not waited for', async () => {
    // About 48 MB of empty cells: inside the unpack limit, beyond the worker's
    // 4 s of CPU and 5 s of clock.
    const rows = '<row><c s="0"/><c s="0"/><c s="0"/><c s="0"/></row>'.repeat((48 * MiB) / 52);
    const started = performance.now();
    await strict_1.default.rejects((0, file_intake_js_1.readSpreadsheet)((0, xlsx_fixture_js_1.xlsx)({ sheets: [{ name: 'E', xml: `<sheetData>${rows}</sheetData>` }] }), 'xlsx'), (error) => error instanceof file_read_js_1.FileReadRefusal && /took too long/u.test(error.message));
    strict_1.default.ok(performance.now() - started < 8_000);
});
(0, node_test_1.default)('a file to read may be a CSV or XLSX; a file to attach may not', async () => {
    const sheet = (0, xlsx_fixture_js_1.xlsx)({ sheets: oneSheet([{ r: 1, cells: [num('A1', '1')] }]) });
    const intake = (0, file_intake_js_1.fileIntake)(document_content_js_1.DEMO_DOCUMENT_SCANNER);
    const validateReadContent = (bytes, declaredType, fileName) => intake({ bytes, declaredType, fileName }, AbortSignal.timeout(10_000));
    const text = Buffer.from('a,b\n1,2\n');
    strict_1.default.equal((await validateReadContent(sheet, 'application/octet-stream', 'po.xlsx'))
        .contentType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const read = await validateReadContent(text, 'application/vnd.ms-excel', 'po.csv');
    strict_1.default.equal(read.contentType, 'text/csv');
    strict_1.default.equal(read.tables?.tables[0]?.rows.length, 2);
    // Plain text that does not say CSV is not read.
    await strict_1.default.rejects(validateReadContent(text, 'text/plain', 'notes.txt'), /CSV or Excel/u);
    await strict_1.default.rejects((0, document_content_js_1.validateDocumentContent)(text, 'text/csv'), /PDF, JPEG or PNG/u);
    await strict_1.default.rejects((0, document_content_js_1.validateDocumentContent)(sheet, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), /PDF, JPEG or PNG/u);
});
// --------------------------------------------------------------------------
// The fill: the model names a cell, the server copies it (C7)
// --------------------------------------------------------------------------
const field = (over) => ({
    fieldId: 'northstar.app:field.vendor_payment_amount',
    label: 'Amount',
    help: null,
    kind: 'moneyFieldType',
    maximumLength: null,
    precision: 18,
    scale: 2,
    currency: null,
    unit: null,
    options: [],
    allowedTexts: null,
    ...over,
});
const FIELDS = [
    field({}),
    field({
        fieldId: 'northstar.app:field.vendor_payment_reference',
        label: 'Reference',
        kind: 'textFieldType',
        maximumLength: 80,
        precision: null,
        scale: null,
    }),
    field({
        fieldId: 'northstar.app:field.vendor_payment_date',
        label: 'Date',
        kind: 'dateFieldType',
        precision: null,
        scale: null,
    }),
];
const SHEET_FILE = (() => {
    const bytes = (0, xlsx_fixture_js_1.xlsx)({
        strings: ['Reference', 'Amount', 'Date'],
        cellXfs: [0, 14],
        sheets: [
            {
                name: 'Payments',
                xml: '<cols><col min="4" max="4" hidden="1"/></cols>' +
                    (0, xlsx_fixture_js_1.sheetData)([
                        {
                            r: 1,
                            cells: [
                                '<c r="A1" t="s"><v>0</v></c>',
                                '<c r="B1" t="s"><v>1</v></c>',
                                '<c r="C1" t="s"><v>2</v></c>',
                            ],
                        },
                        {
                            r: 2,
                            cells: [
                                str('A2', 'PAY-7'),
                                num('B2', '1234.5'),
                                num('C2', '45657', ' s="1"'),
                                num('D2', '99'),
                            ],
                        },
                        { r: 3, cells: [str('A3', 'PAY-8'), num('B3', '12.345')] },
                        { r: 4, hidden: true, cells: [num('B4', '77')] },
                    ]),
            },
        ],
    });
    return {
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileName: 'payments.xlsx',
        pages: 0,
        bytes,
        tables: (0, file_table_mjs_1.readFileTables)(bytes, 'xlsx'),
    };
})();
const admitSheet = (o) => (0, file_read_js_1.admitProposal)(FIELDS, [SHEET_FILE], {
    value: '',
    snippet: '',
    confidence: 'sure',
    file: 1,
    page: 0,
    cell: '',
    ...o,
});
(0, node_test_1.default)('C7: a spreadsheet value is copied from the cell the model names, never from the model', () => {
    const outcome = admitSheet({ key: 'f1', value: '9999.99', cell: '1!B2' });
    strict_1.default.equal(outcome.kind, 'proposal');
    const proposal = outcome.kind === 'proposal' ? outcome.proposal : undefined;
    strict_1.default.equal(proposal?.value, '1234.5', 'the model’s number was used instead of the cell’s');
    strict_1.default.deepEqual(proposal?.source, {
        fileName: 'payments.xlsx',
        page: null,
        sheet: 'Payments',
        cell: 'B2',
    });
    strict_1.default.equal(proposal?.snippet, 'Payments!B2 (Amount): 1234.5');
    // Copied by code, but which of the two payments is meant is a guess.
    strict_1.default.equal(proposal?.check, 'cell');
    strict_1.default.ok(proposal?.notes?.includes('row 2 (PAY-7), one of 2 rows with values'));
});
(0, node_test_1.default)('C7: without a cell the model’s spreadsheet value is dropped', () => {
    for (const reference of ['', 'B2', '2!B2', '1!B4', '1!D2', '1!Z99', 7])
        strict_1.default.equal(admitSheet({ key: 'f1', value: '1234.5', cell: reference }).kind, 'dropped', `a value without a readable cell was proposed (${String(reference)})`);
});
(0, node_test_1.default)('a cell with more decimals than the field takes is left empty and named, never rounded', () => {
    strict_1.default.deepEqual(admitSheet({ key: 'f1', cell: '1!B3' }), {
        kind: 'unsure',
        fieldId: FIELDS[0].fieldId,
        reason: 'moreDecimalsThanField',
    }, 'a value with more decimals than the field was filled');
});
(0, node_test_1.default)('a percent cell says "Check this", and hidden cells are mentioned', () => {
    const bytes = (0, xlsx_fixture_js_1.xlsx)({
        cellXfs: [0, 9],
        sheets: [
            {
                name: 'Terms',
                xml: (0, xlsx_fixture_js_1.sheetData)([{ r: 1, cells: [num('A1', '0.15', ' s="1"')] }]),
            },
        ],
    });
    const read = (file, cellRef) => (0, file_read_js_1.admitReply)([FIELDS[0]], [file], JSON.stringify({
        fields: [
            { key: 'f1', value: '', confidence: 'sure', file: 1, cell: cellRef },
        ],
    }));
    const percent = read({ ...SHEET_FILE, bytes, tables: (0, file_table_mjs_1.readFileTables)(bytes, 'xlsx') }, '1!A1');
    strict_1.default.equal(percent.fields[0]?.value, '0.15');
    strict_1.default.equal(percent.fields[0]?.check, 'percent');
    strict_1.default.deepEqual(percent.notices, []);
    strict_1.default.deepEqual(read(SHEET_FILE, '1!B2').notices, [
        'Hidden sheets, rows and columns were not read.',
    ]);
});
(0, node_test_1.default)('cells reach fields of their own kind only', () => {
    const take = (key, ref) => {
        const outcome = admitSheet({ key, cell: ref });
        return outcome.kind === 'proposal' ? outcome.proposal.value : null;
    };
    strict_1.default.equal(take('f2', '1!A2'), 'PAY-7', 'a cell did not reach a field of its kind');
    strict_1.default.equal(take('f3', '1!C2'), '2024-12-31');
    strict_1.default.equal(take('f2', '1!B2'), '1234.5');
    strict_1.default.equal(take('f1', '1!A2'), null);
    strict_1.default.equal(take('f3', '1!B2'), null);
});
(0, node_test_1.default)('the model reads a spreadsheet as text with cell references, never as bytes', () => {
    const parts = (0, file_read_js_1.fileReadParts)([SHEET_FILE]);
    strict_1.default.deepEqual(parts.map((p) => p.kind), ['text', 'text']);
    const text = parts[1].kind === 'text' ? parts[1].text : '';
    strict_1.default.match(text, /Sheet 1 "Payments" \(header row 1\)/u);
    strict_1.default.match(text, /Row 2: A2="PAY-7" \| B2=1234\.5 \| C2=2024-12-31/u);
    strict_1.default.doesNotMatch(text, /99|77/u, 'a hidden cell reached the model');
    const schema = (0, file_read_js_1.fillOutputSchema)(FIELDS, { cells: true });
    strict_1.default.ok(schema.properties.fields.items.required.includes('cell'));
    strict_1.default.ok(!(0, file_read_js_1.fillOutputSchema)(FIELDS).properties.fields.items.required.includes('cell'));
    strict_1.default.match((0, file_read_js_1.fillSystemPrompt)('Payment', FIELDS, { cells: true }), /1!B7/u);
});
(0, node_test_1.default)('the spreadsheet text one fill sends is capped, and the cut sheet is named', () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({
        r: i + 1,
        cells: Array.from({ length: 64 }, (_, c) => str(`${(0, file_table_mjs_1.columnName)(c + 1)}${String(i + 1)}`, 'word '.repeat(4))),
    }));
    const bytes = (0, xlsx_fixture_js_1.xlsx)({ sheets: [{ name: 'Big', xml: (0, xlsx_fixture_js_1.sheetData)(rows) }] });
    const file = { tables: (0, file_table_mjs_1.readFileTables)(bytes, 'xlsx') };
    const { texts, cut } = (0, file_read_js_1.spreadsheetTexts)([file]);
    strict_1.default.deepEqual(cut, ['Big']);
    strict_1.default.ok(texts.get(0).length <= 120_000);
});
(0, node_test_1.default)('sheet names count towards the cap, whatever a file calls them', () => {
    const tables = (0, file_table_mjs_1.readFileTables)(Buffer.from('a,b\n1,2\n'), 'csv');
    const file = {
        tables: {
            ...tables,
            tables: [{ ...tables.tables[0], sheet: 'n'.repeat(200_000) }],
            skippedSheets: [
                {
                    sheet: 's'.repeat(200_000),
                    sheetIndex: 2,
                    reason: 'hidden',
                },
            ],
        },
    };
    strict_1.default.ok((0, file_read_js_1.spreadsheetTexts)([file]).texts.get(0).length <= 120_000, 'a sheet name carried the text past its cap');
    strict_1.default.equal(refusal(() => book({ sheets: [{ name: 'n'.repeat(32), xml: (0, xlsx_fixture_js_1.sheetData)([]) }] })).code, 'damaged');
});
(0, node_test_1.default)('a thousands separator is never read as a decimal point', () => {
    strict_1.default.deepEqual(cell(csv('Item,Qty\nBolt,"1,200"\n'), 1, 'B2'), { kind: 'text', text: '1,200' }, 'a quoted 1,200 was read as a number');
    strict_1.default.deepEqual(cell(csv('Item;Qty\nBolt;1,200\n'), 1, 'B2'), { kind: 'text', text: '1,200' }, 'an ambiguous 1,200 was read as a number');
    // "1.200" beside "1,200" proves nothing either: neither is a number.
    strict_1.default.deepEqual(cell(csv('Qty;x\n1,200;a\n1.200;b\n'), 1, 'A3'), {
        kind: 'text',
        text: '1.200',
    });
    strict_1.default.deepEqual(cell(csv('Qty;x\n1.200;a\n3,5;b\n'), 1, 'A2'), {
        kind: 'number',
        text: '1200',
        written: '1.200',
    });
});
(0, node_test_1.default)('a dotted thousand is never read as a decimal where the file writes decimal commas', () => {
    const guess = 'an ambiguous 1.200 was read as 1.2';
    const text = { kind: 'text', text: '1.200' };
    strict_1.default.deepEqual(cell(csv('Artikel;Gewicht;Preis\nStahl;1.200;3,50\n'), 1, 'B2'), text, guess);
    // The separator alone is reason enough, and so is a decimal comma elsewhere.
    strict_1.default.deepEqual(cell(csv('Item;Kg\nBolt;1.200\n'), 1, 'B2'), text, guess);
    strict_1.default.deepEqual(cell(csv('Item,Kg,Price\nBolt,1.200,"3,50"\n'), 1, 'B2'), text, guess);
    strict_1.default.deepEqual(cell(csv('Item;Kg\nA;12.500\nB;800\n'), 1, 'B3'), {
        kind: 'number',
        text: '800',
    });
    // A column that proves its own decimal points is read by them.
    for (const proof of ['1.25', '0.500', '1234.500'])
        strict_1.default.deepEqual(cell(csv(`Item;Kg\nA;1.200\nB;${proof}\n`), 1, 'B2'), { kind: 'number', text: '1.200' }, proof);
    strict_1.default.deepEqual(cell(csv('Item,Kg\nBolt,1.200\n'), 1, 'B2'), {
        kind: 'number',
        text: '1.200',
    });
});
(0, node_test_1.default)('error cells and formulas without a value count towards the row and column limits', () => {
    const broken = (ref) => `<c r="${ref}" t="e"><v>#N/A</v></c>`;
    strict_1.default.equal(refusal(() => book({ sheets: oneSheet([{ r: 501, cells: [broken('A501')] }]) })).code, 'tooManyRows', 'an error cell beyond the last row was read');
    strict_1.default.equal(refusal(() => book({
        sheets: oneSheet([{ r: 1, cells: ['<c r="BM1"><f>1+1</f></c>'] }]),
    })).code, 'tooManyColumns');
});
(0, node_test_1.default)('a cell longer than Excel allows, and one cell given twice, are refused', () => {
    strict_1.default.equal(refusal(() => csv(`a,b\n${'x'.repeat(32_768)},1\n`)).code, 'cellTooLong');
    strict_1.default.equal(refusal(() => book({
        sheets: oneSheet([{ r: 1, cells: [num('A1', '5'), num('A1', '9')] }]),
    })).code, 'damaged', 'the second value of one cell was taken');
});
(0, node_test_1.default)('a character reference to nothing is refused', () => {
    for (const reference of ['&#0;', '&#xD800;'])
        strict_1.default.equal(refusal(() => book({ sheets: oneSheet([{ r: 1, cells: [str('A1', reference)] }]) })).code, 'unsafeXml');
});
// --------------------------------------------------------------------------
// Review round 2: a number is certain only with positive proof
// --------------------------------------------------------------------------
const FEE = {
    fieldId: 'northstar.app:field.custom_visit_fee',
    label: 'Monthly fee',
    currency: 'CAD',
};
const WEIGHT = {
    fieldId: 'northstar.app:field.custom_visit_weight',
    label: 'Weight',
    kind: 'quantityFieldType',
    scale: 3,
    unit: 'kg',
};
const file = (bytes, format, fileName = 'visit') => ({
    ...SHEET_FILE,
    bytes,
    fileName: `${fileName}.${format}`,
    tables: (0, file_table_mjs_1.readFileTables)(bytes, format),
});
/** Other fields of the form, so the columns beside the value are its own. */
const BESIDE = 'Site Town Note Item Artikel Preis Bin Field Currency Devise'.split(' ');
/**
 * The page's words for each value: its mark, or why the field stays empty. A
 * reader that says nothing else repeats the cell.
 */
const shownFor = (source, ...said) => {
    const asked = said.map(([over], index) => field({ ...over, fieldId: `${over.fieldId ?? 'f'}_${String(index)}` }));
    const fields = [
        ...asked,
        ...BESIDE.filter((label) => !asked.some((one) => one.label === label)).map((label) => field({ label, fieldId: label, kind: 'textFieldType', scale: null })),
    ];
    const repeated = (at) => {
        const read = cell(source.tables, 1, at);
        return 'text' in read ? read.text : '';
    };
    const got = (0, file_read_js_1.admitReply)(fields, [source], JSON.stringify({
        fields: said.map(([, at, value = repeated(at)], index) => ({
            key: `f${String(index + 1)}`,
            value,
            confidence: 'sure',
            file: 1,
            cell: `1!${at}`,
        })),
    }));
    return asked.map(({ fieldId }) => {
        const filled = got.fields.find((one) => one.fieldId === fieldId);
        if (!filled)
            return (got.unsure.find((one) => one.fieldId === fieldId)?.reason ?? 'unread');
        return filled.check
            ? `${filled.value}: Check this: ${[...(filled.readings ?? []), ...(filled.notes ?? [])].join('; ')}`
            : `${filled.value}: From file`;
    });
};
const table = (text, ...said) => shownFor(file(Buffer.from(text), 'csv'), ...said);
(0, node_test_1.default)('an amount in another currency than the field’s is never shown as certain', () => {
    const other = 'the file says USD, this field is in CAD';
    for (const text of [
        'Site,Monthly fee (USD)\nA,100.00\n',
        'Site,monthly_fee_usd\nA,100.00\n',
        'Site,Fee,Currency\nA,100.00,USD\n',
        'Site,Fee,Devise\nA,100.00,usd\n',
        'All amounts in US dollars,\nSite,Fee\nA,100.00\n',
    ])
        strict_1.default.ok(table(text, [FEE, text.startsWith('All') ? 'B3' : 'B2'])[0].startsWith(`100.00: Check this: ${other}`), 'an amount in another currency was shown as certain');
    strict_1.default.match(table('Site,Fee,Currency\nA,100.00,\n', [FEE, 'B2'])[0], /its currency is not stated/u);
    // A field with no currency of its own cannot be compared either.
    strict_1.default.equal(table('Site,Fee (CAD)\nA,100.00\n', [{ ...FEE, currency: null }, 'B2'])[0], '100.00: Check this: the file says CAD; its heading is “Fee (CAD)”');
    // The proof: one heading, one row, the field's own currency.
    for (const text of [
        'Site,Monthly fee\nA,100.00\n',
        'Site,Monthly fee (CAD)\nA,100.00\n',
        'Site,Fee,Currency\nA,100.00,CAD\n',
    ])
        strict_1.default.equal(table(text, [FEE, 'B2'])[0], '100.00: From file', text);
});
/** One amount in one row, under a heading, with this number format. */
const formatted = (code, over = FEE) => {
    const source = file((0, xlsx_fixture_js_1.xlsx)({
        numFmts: code === null ? [] : [{ id: 170, code }],
        cellXfs: [0, code === null ? 44 : 170],
        sheets: oneSheet([
            { r: 1, cells: [str('A1', 'Site'), str('B1', over.label ?? '')] },
            { r: 2, cells: [str('A2', 'A'), num('B2', '100', ' s="1"')] },
        ]),
    }), 'xlsx');
    return { source, shown: shownFor(source, [over, 'B2'])[0] };
};
(0, node_test_1.default)('a currency, unit or scale in an Excel number format is kept and named', () => {
    for (const code of [
        '[$USD] #,##0.00',
        '"US$"#,##0.00',
        '#,##0.00\\ \\U\\S\\D',
    ])
        strict_1.default.equal(formatted(code).shown, '100: Check this: the file says USD, this field is in CAD', 'an Excel currency format was thrown away');
    for (const code of ['$#,##0.00', '[$$-409]#,##0.00', null])
        strict_1.default.equal(formatted(code).shown, '100: Check this: the file says $, this field is in CAD', 'an Excel currency format was thrown away');
    strict_1.default.match(formatted('#,##0,').shown, /counts in thousands/u, 'a figure in thousands was shown as certain');
    strict_1.default.match(formatted('0.0" lb"', WEIGHT).shown, /says lb, .* in kg$/u);
    for (const code of ['[$CAD] #,##0.00', '#,##0.00;[Red]-#,##0.00', '0.00'])
        strict_1.default.equal(formatted(code).shown, '100: From file', code);
    strict_1.default.equal(formatted('0.0" kg"', WEIGHT).shown, '100: From file');
    // The reader and the person's source text see it too.
    const { source } = formatted('[$USD] #,##0.00');
    const [, part] = (0, file_read_js_1.fileReadParts)([source]);
    strict_1.default.match(part.text, /B2=100 \(shown with "USD"\)/u);
});
(0, node_test_1.default)('another unit or a scale is never shown as certain', () => {
    for (const heading of [
        'Weight (lb)',
        'Weight lbs',
        'weight_lb',
        'Weight in pounds',
    ])
        strict_1.default.match(table(`Site,${heading}\nA,100.5\n`, [WEIGHT, 'B2'])[0], /^100\.5: Check this: the file says (?:lbs?|pounds), this field is in kg(?:; its heading is .*)?$/u, 'a figure in another unit was shown as certain');
    strict_1.default.match(table('Site,Weight,Unit\nA,100.5,lb\n', [WEIGHT, 'B2'])[0], /says lb/u);
    strict_1.default.equal(table('Site,Weight (kg)\nA,100.5\n', [WEIGHT, 'B2'])[0], '100.5: From file');
    for (const text of [
        "Site,Fee ('000)\nA,100.50\n",
        'Site,Fee (thousands)\nA,100.50\n',
        'Site,Fee kCAD\nA,100.50\n',
        'Site,Fee\nA,100.50\nAmounts in thousands,\n',
    ])
        strict_1.default.match(table(text, [FEE, 'B2'])[0], /Check this: .*the file counts in/u, 'a figure in thousands was shown as certain');
    strict_1.default.match(table('Site,Fee (incl. tax)\nA,100.00\n', [FEE, 'B2'])[0], /the file says incl\. tax/u);
});
(0, node_test_1.default)('a number that could come from another row names its row', () => {
    const rows = 'Site,Fee\nA,100\nB,200\nTotal,300\n';
    strict_1.default.equal(table(rows, [FEE, 'B3'])[0], '200: Check this: row 3 (B), one of 3 rows with values', 'one of several rows was shown as certain');
    strict_1.default.match(table(rows, [FEE, 'B4'])[0], /^300: Check this: row 4 is a total; row 4 \(Total\)/u, 'a total was shown as a record');
    strict_1.default.match(table('100.00,200.00\n', [FEE, 'A1'])[0], /^100\.00: Check this: no heading says what it is/u);
});
(0, node_test_1.default)('a value from another row than the rest of the form is named, whatever its kind', () => {
    const text = { kind: 'textFieldType', maximumLength: 80 };
    const [site, town, note] = ['Site', 'Town', 'Note'].map((label) => ({
        ...text,
        label,
    }));
    const rows = 'Site,Town,Note\nA,York,x\nB,Hull,y\n';
    const apart = 'a value from another row was shown as certain';
    // Two rows: nobody chose one, so nothing is certain, the odd one least.
    strict_1.default.deepEqual(table(rows, [site, 'A2'], [town, 'B2'], [note, 'C3']), [
        'A: Check this: row 2 (A), one of 2 rows with values',
        'York: Check this: row 2 (A), one of 2 rows with values',
        'y: Check this: row 3 (B), other fields came from row 2 (A); row 3 (B), one of 2 rows with values',
    ], apart);
    // No row holds more than another: each says so.
    for (const shown of table(rows, [site, 'A2'], [town, 'B3']))
        strict_1.default.match(shown, /other fields came from row/u, apart);
    // Names on the left and values beside them: one thing on many rows.
    strict_1.default.deepEqual(table('Field,Value\nSite,A\nTown,York\n', [site, 'B2'], [town, 'B3']), ['A: From file', 'York: From file']);
});
(0, node_test_1.default)('a dotted thousand names both readings unless its own column proves one', () => {
    const guess = 'an ambiguous 1.200 was read as 1.2';
    const both = /^1\.2: Check this: 1\.2; 1200/u;
    for (const [text, at] of [
        // The two files of the review, and the same with other signs and units.
        ['Artikel,Gewicht,Preis\nStahl,1.200,"3,50 €"\n', 'B2'],
        ['Feld;Wert\nRevision;2.1\nGewicht;1.200\nPreis;3,50 €\n', 'B3'],
        ['Feld;Wert\nZeit;9.30\nGewicht;1.200\n', 'B3'],
        ['Artikel,Gewicht,Preis\nStahl,1.200,"3,50 EUR"\n', 'B2'],
        ['Artikel,Gewicht,Preis\nStahl,1.200,"+3,50"\n', 'B2'],
        ['Artikel,Gewicht,Preis\nStahl,1.200,"1,5 kg"\n', 'B2'],
        ['Artikel,Gewicht,Preis\nStahl,1.200,"1.234,56 EUR"\n', 'B2'],
        ['Item,Kg\nBolt,1.200\n', 'B2'],
    ])
        strict_1.default.match(table(text, [WEIGHT, at, '1.200'])[0], both, guess);
    const german = 'Artikel;Gewicht\nStahl;1.200\n';
    strict_1.default.match(table(german, [WEIGHT, 'B2', '1200'])[0], /^1200: Check/u);
    // The reader may only choose between the two.
    strict_1.default.equal(table(german, [WEIGHT, 'B2', '12'])[0], 'unsure');
    // A field that can take one of them still says how it was written.
    strict_1.default.match(table(german, [{ ...WEIGHT, kind: 'integerFieldType' }, 'B2', '1200'])[0], /^1200: Check this: written 1\.200 in the file/u);
    // A number with one reading is read, even beside decimal commas.
    strict_1.default.deepEqual(cell(csv('Item,Kg,Price\nBolt,12.50,"3,50 €"\n'), 1, 'B2'), {
        kind: 'number',
        text: '12.50',
    });
    // Proved by its own column, of one kind of thing: one reading.
    strict_1.default.doesNotMatch(table('Item,Kg,Bin\nA,1.200,x\nB,1.25,y\n', [WEIGHT, 'B2'])[0], /1200/u);
});
(0, node_test_1.default)('a text field takes a number as the file writes it', () => {
    const article = {
        kind: 'textFieldType',
        maximumLength: 80,
        label: 'Artikel',
    };
    strict_1.default.equal(table('Artikel;Preis\n12.345;3,50\n12.346;4,50\n1,5;2,50\n', [
        article,
        'A2',
        '12.345',
    ])[0], '12.345: Check this: row 2, one of 3 rows with values');
    strict_1.default.equal(table('Artikel;Preis\n12.345;3,50\n', [article, 'A2'])[0], '12.345: From file');
});
