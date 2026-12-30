"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// RB-2a: the one XLSX writer. Every test opens the produced file (the stored
// ZIP, the workbook, the styles and the sheet XML) and checks what a
// spreadsheet would read, not what the writer meant to write.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const stored_zip_js_1 = require("../../packages/postgres-provider/src/stored-zip.js");
const stored_zip_core_js_1 = require("../../packages/runtime/src/stored-zip-core.js");
const xlsx_writer_js_1 = require("../../packages/runtime/src/xlsx-writer.js");
const xmlText = (s) => s
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&amp;/gu, '&');
// Excel's ST_Xstring decoding: _xHHHH_ is the character HHHH, read left to
// right; hex of either case is decoded (the stricter reader).
const xstring = (s) => xmlText(s).replace(/_x([0-9A-Fa-f]{4})_/gu, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
function openXlsx(bytes) {
    const entries = new Map((0, stored_zip_core_js_1.readStoredZipEntries)(bytes, xlsx_writer_js_1.XLSX_ENTRY_NAME).map((e) => [
        e.name,
        e.data.toString('utf8'),
    ]));
    const get = (name) => {
        const xml = entries.get(name);
        strict_1.default.ok(xml, `the workbook has no ${name}`);
        return xml;
    };
    const types = get('[Content_Types].xml');
    strict_1.default.match(get('_rels/.rels'), /Target="xl\/workbook\.xml"/u);
    const workbook = get('xl/workbook.xml');
    const rels = get('xl/_rels/workbook.xml.rels');
    const styles = get('xl/styles.xml');
    const formats = new Map([
        ...styles.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"\/>/gu),
    ].map((m) => [Number(m[1]), xmlText(m[2])]));
    const cellXfs = /<cellXfs count="(\d+)">(.*?)<\/cellXfs>/u.exec(styles);
    strict_1.default.ok(cellXfs, 'styles.xml has cellXfs');
    const xfs = [...cellXfs[2].matchAll(/<xf ([^>]*)\/>/gu)].map((m) => ({
        numFmtId: Number(/numFmtId="(\d+)"/u.exec(m[1])[1]),
        quotePrefix: /quotePrefix="1"/u.test(m[1]),
    }));
    strict_1.default.equal(xfs.length, Number(cellXfs[1]), 'cellXfs count');
    const sheetNames = [];
    const sheets = [];
    for (const m of workbook.matchAll(/<sheet name="([^"]*)" sheetId="(\d+)" r:id="(rId\d+)"\/>/gu)) {
        sheetNames.push(xmlText(m[1]));
        const target = new RegExp(`Id="${m[3]}" [^>]*Target="([^"]+)"`, 'u').exec(rels);
        strict_1.default.ok(target, `relationship ${m[3]}`);
        const path = `xl/${target[1]}`;
        strict_1.default.ok(types.includes(`PartName="/${path}"`), `content type of ${path}`);
        const cells = new Map();
        for (const c of get(path).matchAll(/<c r="([A-Z]+\d+)"([^>]*)>(.*?)<\/c>/gsu)) {
            const attrs = c[2];
            const style = Number(/ s="(\d+)"/u.exec(attrs)?.[1] ?? 0);
            const xf = xfs[style];
            strict_1.default.ok(xf, `cell ${c[1]} style ${style} exists`);
            const inline = /<is><t[^>]*>(.*?)<\/t><\/is>/su.exec(c[3]);
            cells.set(c[1], {
                type: / t="([^"]+)"/u.exec(attrs)?.[1] ?? null,
                style,
                value: /<v>(.*?)<\/v>/u.exec(c[3])?.[1] ?? null,
                text: inline ? xstring(inline[1]) : null,
                formula: /<f[\s>]/u.test(c[3]),
                numberFormat: xf.numFmtId === 0 ? null : (formats.get(xf.numFmtId) ?? null),
                quotePrefix: xf.quotePrefix,
            });
        }
        sheets.push(cells);
    }
    return { parts: [...entries.keys()], sheetNames, sheets };
}
const text = (t) => ({ kind: 'text', text: t });
const money = (amount, currency = 'CAD', scale = 2) => ({
    kind: 'money',
    amount,
    currency,
    scale,
});
const one = (rows, name = 'Report') => [
    { name, rows },
];
const cellOf = (bytes, ref, sheet = 0) => {
    const cell = openXlsx(bytes).sheets[sheet].get(ref);
    strict_1.default.ok(cell, `cell ${ref} is present`);
    return cell;
};
const refused = (fn, limit, unrefused) => strict_1.default.throws(fn, (e) => {
    strict_1.default.ok(e instanceof xlsx_writer_js_1.XlsxRefusal, `refusal, not ${String(e)}`);
    strict_1.default.equal(e.limit, limit);
    return true;
}, unrefused);
// A fixed-seed generator: the property test is the same run every time.
function* adversarialStrings(count) {
    const alphabet = ['_', 'x', 'X', '0', '0', '4', '1', '5', 'F', 'f', 'D', 'A'];
    const specials = [
        '\r',
        '\u0001',
        '\u001f',
        '&',
        '<',
        '\ud800',
        '\uffff',
        ' ',
    ];
    let seed = 0x2b2a;
    const next = () => {
        seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
        return seed >>> 8;
    };
    for (let i = 0; i < count; i += 1) {
        let out = '';
        const length = next() % 24;
        for (let j = 0; j < length; j += 1) {
            const pick = next() % 10;
            out +=
                pick < 7
                    ? alphabet[next() % alphabet.length]
                    : pick < 9
                        ? specials[next() % specials.length]
                        : `_x${(next() % 0x10000).toString(16).padStart(4, '0')}${next() % 2 ? '_' : ''}`;
        }
        yield out;
    }
}
(0, node_test_1.describe)('RB-2a XLSX writer', () => {
    (0, node_test_1.it)('the same rows give the same bytes; different rows give different bytes', () => {
        const sheets = [
            {
                name: 'CAD',
                rows: [
                    [text('Customer'), text('Amount')],
                    [text('North'), money('10.00')],
                ],
            },
            { name: 'Report', rows: [[text('Company'), text('North')]] },
        ];
        const a = (0, xlsx_writer_js_1.writeXlsx)(sheets);
        strict_1.default.deepEqual((0, xlsx_writer_js_1.writeXlsx)(structuredClone(sheets)), a);
        const b = (0, xlsx_writer_js_1.writeXlsx)([
            { ...sheets[0], rows: [[text('Customer'), money('10.01')]] },
            sheets[1],
        ]);
        strict_1.default.notDeepEqual(b, a);
        const opened = openXlsx(a);
        strict_1.default.deepEqual(opened.sheetNames, ['CAD', 'Report']);
        strict_1.default.deepEqual(opened.parts, [
            '[Content_Types].xml',
            '_rels/.rels',
            'xl/workbook.xml',
            'xl/_rels/workbook.xml.rels',
            'xl/styles.xml',
            'xl/worksheets/sheet1.xml',
            'xl/worksheets/sheet2.xml',
        ]);
    });
    (0, node_test_1.it)('money is a number cell with its currency format, exact to the cent', () => {
        const amounts = [
            '0.10',
            '0.3',
            '-1234.56',
            '999999999999.99',
            '0.00',
            '-0.01',
        ];
        const written = ['0.1', '0.3', '-1234.56', '999999999999.99', '0', '-0.01'];
        const bytes = (0, xlsx_writer_js_1.writeXlsx)(one(amounts.map((a) => [money(a)])));
        amounts.forEach((amount, i) => {
            const cell = cellOf(bytes, `A${i + 1}`);
            strict_1.default.equal(cell.type, null, `${amount} is a number cell`);
            strict_1.default.equal(cell.numberFormat, '#,##0.00 "CAD"');
            // The file carries the decimal digits, never a formatted float.
            strict_1.default.equal(Number(cell.value).toFixed(2), Number(amount).toFixed(2));
            strict_1.default.equal(cell.value, written[i]);
        });
        const yen = cellOf((0, xlsx_writer_js_1.writeXlsx)(one([[money('1500', 'JPY', 0)]])), 'A1');
        strict_1.default.equal(yen.numberFormat, '#,##0 "JPY"');
        strict_1.default.equal(yen.value, '1500');
        const qty = cellOf((0, xlsx_writer_js_1.writeXlsx)(one([[{ kind: 'number', value: '3.125', scale: 3 }]])), 'A1');
        strict_1.default.deepEqual([qty.value, qty.numberFormat], ['3.125', '#,##0.000']);
    });
    (0, node_test_1.it)('a decimal a double cannot carry exactly is text with its exact digits (amendment 2)', () => {
        const exact = '1234567890123.4567'; // 17 significant digits
        const bytes = (0, xlsx_writer_js_1.writeXlsx)(one([
            [money(exact, 'CAD', 4)],
            [{ kind: 'number', value: '1234567890123456' }],
            [money('123456789012.345', 'CAD', 3)],
            [{ kind: 'number', value: '8.000000000000001' }],
        ]));
        const cell = cellOf(bytes, 'A1');
        strict_1.default.equal(cell.type, 'inlineStr', 'a 17-digit sum was written as a float number cell');
        strict_1.default.equal(cell.text, exact);
        strict_1.default.equal(cellOf(bytes, 'A2').type, 'inlineStr');
        strict_1.default.equal(cellOf(bytes, 'A2').text, '1234567890123456');
        // 15 significant digits is the most a double carries exactly: a number.
        strict_1.default.equal(cellOf(bytes, 'A3').type, null);
        strict_1.default.equal(cellOf(bytes, 'A3').value, '123456789012.345');
        // 16 significant digits, 1 integer digit: a double reads 8.000000000000002.
        strict_1.default.equal(cellOf(bytes, 'A4').type, 'inlineStr', 'a 16-digit decimal (8.000000000000001) was written as a number cell');
        strict_1.default.equal(cellOf(bytes, 'A4').text, '8.000000000000001');
    });
    (0, node_test_1.it)('a date is a date serial with a date format; before 1900-03-01 it stays ISO text', () => {
        const bytes = (0, xlsx_writer_js_1.writeXlsx)(one([
            [{ kind: 'date', date: '2026-12-11' }],
            [{ kind: 'date', date: '1900-03-01' }],
            [{ kind: 'date', date: '2024-02-29' }],
            [{ kind: 'date', date: '1899-12-31' }],
            [{ kind: 'date', date: '0026-12-11' }],
            [{ kind: 'date', date: '0001-01-01' }],
            [{ kind: 'date', date: '0099-12-31' }],
        ]));
        const d = cellOf(bytes, 'A1');
        strict_1.default.equal(d.numberFormat, 'yyyy-mm-dd');
        strict_1.default.equal(d.value, '46367', 'Excel serial of 2026-12-11 is 46367');
        strict_1.default.equal(cellOf(bytes, 'A2').value, '61');
        strict_1.default.equal(cellOf(bytes, 'A3').value, '45351');
        strict_1.default.equal(cellOf(bytes, 'A4').type, 'inlineStr');
        strict_1.default.equal(cellOf(bytes, 'A4').text, '1899-12-31');
        // Years 0001-0099 are dates too (no 1900s remap): kept as ISO text.
        for (const [ref, iso] of [
            ['A5', '0026-12-11'],
            ['A6', '0001-01-01'],
            ['A7', '0099-12-31'],
        ]) {
            strict_1.default.equal(cellOf(bytes, ref).type, 'inlineStr');
            strict_1.default.equal(cellOf(bytes, ref).text, iso);
        }
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([[{ kind: 'date', date: '0000-01-01' }]])), 'date-value');
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([[{ kind: 'date', date: '0026-02-29' }]])), 'date-value');
    });
    (0, node_test_1.it)('text that a spreadsheet would read as a formula stays text (C1)', () => {
        const leads = ['=SUM(A1:A9)', '+1+2', '-2+3', '@cmd', '\t=1', '\r=1'];
        const bytes = (0, xlsx_writer_js_1.writeXlsx)(one([leads.map(text), [text('plain = text')]]));
        leads.forEach((lead, i) => {
            const cell = cellOf(bytes, `${String.fromCharCode(65 + i)}1`);
            strict_1.default.equal(cell.formula, false, `${JSON.stringify(lead)} became a formula`);
            strict_1.default.equal(cell.type, 'inlineStr');
            strict_1.default.equal(cell.text, lead);
            strict_1.default.equal(cell.quotePrefix, true, `${JSON.stringify(lead)} lacks the quote prefix`);
        });
        const plain = cellOf(bytes, 'A2');
        strict_1.default.deepEqual([plain.type, plain.quotePrefix], ['inlineStr', false]);
    });
    (0, node_test_1.it)('text reads back exactly: XML, control characters, _xHHHH_ and astral characters', () => {
        const tricky = 'a & b < c > d "e" _x0041_ \u0001 \r\n 🙂 end ';
        const bytes = (0, xlsx_writer_js_1.writeXlsx)(one([[text(tricky)], [text('lone \ud800 x')]]));
        strict_1.default.equal(cellOf(bytes, 'A1').text, tricky);
        strict_1.default.equal(cellOf(bytes, 'A2').text, 'lone \ud800 x');
        strict_1.default.equal(cellOf(bytes, 'A1').formula, false);
        const sheetNamed = (0, xlsx_writer_js_1.writeXlsx)(one([[text('x')]], 'R&D <Q4> "it\'s"'));
        strict_1.default.deepEqual(openXlsx(sheetNamed).sheetNames, ['R&D <Q4> "it\'s"']);
    });
    (0, node_test_1.it)('text reads back exactly over adversarial _xHHHH_ strings (round-trip property)', () => {
        const named = [
            '_x0041_x0042_', // adjacent escapes share an underscore
            '_x0041\r', // a control escape closes a literal "_x0041"
            '_x0041\u0001',
            '_x005F_',
            '_x005f_x005F_',
            '__x0041__',
            '_x00410_',
            '_xD800_ \ud800',
            'x0041_',
            '_x',
            '_',
            '',
        ];
        const cases = [...named, ...adversarialStrings(3000)];
        const bytes = (0, xlsx_writer_js_1.writeXlsx)(one(cases.map((t) => [text(t)])));
        const sheet = openXlsx(bytes).sheets[0];
        cases.forEach((t, i) => {
            const cell = sheet.get(`A${i + 1}`);
            if (t === '' && cell === undefined)
                return;
            strict_1.default.equal(cell?.text, t, `${JSON.stringify(t)} did not read back exactly`);
        });
        // The escape touches only what it must: a plain underscore stays one byte.
        strict_1.default.match((0, stored_zip_core_js_1.readStoredZipEntries)((0, xlsx_writer_js_1.writeXlsx)(one([[text('a_b_x1')]])), xlsx_writer_js_1.XLSX_ENTRY_NAME)
            .find((e) => e.name === 'xl/worksheets/sheet1.xml')
            .data.toString('utf8'), />a_b_x1</u);
    });
    (0, node_test_1.it)('booleans, gaps and wide rows land in the right cells', () => {
        const row = Array.from({ length: 28 }, () => null);
        row[0] = { kind: 'boolean', value: true };
        row[27] = text('AB');
        const bytes = (0, xlsx_writer_js_1.writeXlsx)(one([[], row]));
        strict_1.default.deepEqual([cellOf(bytes, 'A2').type, cellOf(bytes, 'A2').value], ['b', '1']);
        strict_1.default.equal(cellOf(bytes, 'AB2').text, 'AB');
        strict_1.default.equal(openXlsx(bytes).sheets[0].size, 2);
    });
    (0, node_test_1.it)('sheet names Excel would refuse are refused by name', () => {
        for (const name of [
            '',
            'x'.repeat(32),
            'a[1]',
            'a:b',
            'a/b',
            'a\\b',
            'a?',
            'a*',
            "'q",
            "q'",
            'History',
            'tab\tname',
        ])
            refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([[text('x')]], name)), 'sheet-name');
        (0, xlsx_writer_js_1.writeXlsx)(one([[text('x')]], 'x'.repeat(31)));
        refused(() => (0, xlsx_writer_js_1.writeXlsx)([
            { name: 'CAD', rows: [] },
            { name: 'cad', rows: [] },
        ]), 'sheet-name-duplicate');
        refused(() => (0, xlsx_writer_js_1.writeXlsx)([]), 'sheet-count');
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(Array.from({ length: xlsx_writer_js_1.XLSX_LIMITS.sheets + 1 }, (_, i) => ({
            name: `S${i}`,
            rows: [],
        }))), 'sheet-count');
    });
    (0, node_test_1.it)('size limits are refused by name before any byte is returned', () => {
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(one(Array.from({ length: xlsx_writer_js_1.XLSX_LIMITS.rows + 1 }, () => []))), 'row-count');
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([Array.from({ length: xlsx_writer_js_1.XLSX_LIMITS.columns + 1 }, () => null)])), 'column-count');
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([[text('x'.repeat(xlsx_writer_js_1.XLSX_LIMITS.textLength + 1))]])), 'text-length');
        (0, xlsx_writer_js_1.writeXlsx)(one([[text('x'.repeat(xlsx_writer_js_1.XLSX_LIMITS.textLength))]]));
        const big = one(Array.from({ length: 2000 }, (_, i) => [text(`row ${i}`)]));
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(big, { maxBytes: 20_000 }), 'byte-size');
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(one(Array.from({ length: 30_000 }, () => [text('x'.repeat(100))]))), 'byte-size');
    });
    (0, node_test_1.it)('the byte budget is refused unless it is a positive safe integer', () => {
        for (const maxBytes of [NaN, 0, -1, 1.5, Infinity, 2 ** 53, '1000000'])
            refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([[text('x')]]), {
                maxBytes: maxBytes,
            }), 'byte-size', `maxBytes ${String(maxBytes)} was accepted`);
        (0, xlsx_writer_js_1.writeXlsx)(one([[text('x')]]), { maxBytes: 1_000_000 });
    });
    (0, node_test_1.it)('values that are not what the types say are refused at run time, never coerced', () => {
        const untyped = (cell) => (0, xlsx_writer_js_1.writeXlsx)(one([[cell]]));
        refused(() => untyped({ kind: 'money', amount: 1234.5, currency: 'CAD', scale: 2 }), 'number-value', 'a JS number amount was accepted');
        refused(() => untyped({ kind: 'number', value: 1 }), 'number-value', 'a JS number value was accepted');
        refused(() => untyped({ kind: 'formula', text: '=1' }), 'cell-kind', 'an unknown cell kind was accepted');
        refused(() => untyped({ kind: 'text', text: 42 }), 'cell-kind');
        refused(() => untyped({ kind: 'boolean', value: 'yes' }), 'cell-kind');
        refused(() => untyped({ kind: 'date', date: 20261211 }), 'date-value');
        refused(() => untyped({ kind: 'money', amount: '1', currency: ['CAD'], scale: 2 }), 'money-currency');
        refused(() => untyped(7), 'cell-kind');
        refused(() => untyped(undefined), 'cell-kind');
    });
    (0, node_test_1.it)('values that are not what they claim are refused by name', () => {
        for (const value of ['abc', '1e5', '1.', '.5', '', ' 1', '0x10', 'NaN'])
            refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([[{ kind: 'number', value }]])), 'number-value');
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([[money('1.234')]])), 'number-scale');
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([[money('1', 'CAD', 1.5)]])), 'number-scale');
        (0, xlsx_writer_js_1.writeXlsx)(one([[money('1.2300')]]));
        refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([[money('1.00', 'cad')]])), 'money-currency');
        for (const date of ['2026-02-30', '2026-13-01', '26-01-01', '2026-1-1'])
            refused(() => (0, xlsx_writer_js_1.writeXlsx)(one([[{ kind: 'date', date }]])), 'date-value');
    });
    (0, node_test_1.it)('the receipt bundle keeps its flat entry names (amendment 1)', () => {
        const bundle = (0, stored_zip_js_1.writeStoredZip)([
            { name: 'document.pdf', data: Buffer.from('%PDF') },
            { name: 'receipt.json', data: Buffer.from('{}') },
            { name: 'seals.json', data: Buffer.from('[]') },
            { name: 'keys.json', data: Buffer.from('[]') },
        ]);
        strict_1.default.equal((0, stored_zip_js_1.readReceiptBundle)(bundle).receipt.toString(), '{}');
        const nested = (0, stored_zip_core_js_1.writeStoredZipEntries)([
            { name: 'document.pdf', data: Buffer.from('%PDF') },
            { name: 'receipt.json', data: Buffer.from('{}') },
            { name: 'seals.json', data: Buffer.from('[]') },
            { name: 'keys.json', data: Buffer.from('[]') },
            { name: 'xl/workbook.xml', data: Buffer.from('<x/>') },
        ], /^[A-Za-z0-9._/-]{1,64}$/u);
        strict_1.default.throws(() => (0, stored_zip_js_1.readReceiptBundle)(nested), /Not a stored ZIP written by this tool\./u, 'the receipt bundle reader admitted a nested entry name');
        strict_1.default.throws(() => (0, stored_zip_js_1.writeStoredZip)([{ name: 'xl/workbook.xml', data: Buffer.alloc(0) }]));
    });
    (0, node_test_1.it)('the XLSX entry-name rule admits exactly the parts this writer makes', () => {
        const made = [
            '[Content_Types].xml',
            '_rels/.rels',
            'xl/workbook.xml',
            'xl/_rels/workbook.xml.rels',
            'xl/styles.xml',
            ...Array.from({ length: xlsx_writer_js_1.XLSX_LIMITS.sheets }, (_, i) => `xl/worksheets/sheet${i + 1}.xml`),
        ];
        for (const name of made)
            strict_1.default.equal(xlsx_writer_js_1.XLSX_ENTRY_NAME.test(name), true, `refused ${name}`);
        for (const name of [
            'xl/worksheets/anything',
            'xl/..',
            '_rels/..',
            'xl/vbaProject.bin',
            'xl/worksheets/sheet0.xml',
            'xl/worksheets/sheet01.xml',
            'xl/worksheets/sheet33.xml',
            'xl/sharedStrings.xml',
            '_rels/x.rels',
            '../x.xml',
            '/xl/workbook.xml',
            'xl/a/b.xml',
            'docProps/core.xml',
        ])
            strict_1.default.equal(xlsx_writer_js_1.XLSX_ENTRY_NAME.test(name), false, `admitted ${name}`);
    });
    (0, node_test_1.it)('I0: the writer and its zip core import nothing but each other and node:zlib', () => {
        const allowed = new Set([
            './stored-zip-core.js',
            './xlsx-writer.js',
            'node:zlib',
        ]);
        for (const file of ['xlsx-writer.ts', 'stored-zip-core.ts']) {
            const source = (0, node_fs_1.readFileSync)(`packages/runtime/src/${file}`, // tests run from the repository root
            'utf8');
            const specifiers = [
                ...source.matchAll(/^\s*(?:import|export)\b(?:[^;'"]*?\bfrom)?\s*['"]([^'"]+)['"]/gmu),
            ].map((m) => m[1]);
            strict_1.default.ok(specifiers.length > 0, `${file} has its imports parsed`);
            for (const specifier of specifiers)
                strict_1.default.ok(allowed.has(specifier), `${file} imports ${specifier}`);
            strict_1.default.doesNotMatch(source, /\b(?:import|require)\s*\(/u, `${file} loads code at run time`);
        }
    });
});
