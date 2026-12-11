// RB-2a: the one XLSX writer. Every test opens the produced file (the stored
// ZIP, the workbook, the styles and the sheet XML) and checks what a
// spreadsheet would read, not what the writer meant to write.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  readReceiptBundle,
  writeStoredZip,
} from '../../packages/postgres-provider/src/stored-zip.js';
import {
  readStoredZipEntries,
  writeStoredZipEntries,
} from '../../packages/runtime/src/stored-zip-core.js';
import {
  XLSX_ENTRY_NAME,
  XLSX_LIMITS,
  type XlsxCell,
  XlsxRefusal,
  type XlsxSheet,
  writeXlsx,
} from '../../packages/runtime/src/xlsx-writer.js';

interface OpenedCell {
  type: string | null;
  style: number;
  value: string | null;
  text: string | null;
  formula: boolean;
  numberFormat: string | null;
  quotePrefix: boolean;
}

interface OpenedWorkbook {
  parts: string[];
  sheetNames: string[];
  sheets: Map<string, OpenedCell>[];
}

const xmlText = (s: string) =>
  s
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&amp;/gu, '&');

// Excel's ST_Xstring decoding: _xHHHH_ is the character HHHH.
const xstring = (s: string) =>
  xmlText(s).replace(/_x([0-9A-F]{4})_/gu, (_, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );

function openXlsx(bytes: Buffer): OpenedWorkbook {
  const entries = new Map(
    readStoredZipEntries(bytes, XLSX_ENTRY_NAME).map((e) => [
      e.name,
      e.data.toString('utf8'),
    ]),
  );
  const get = (name: string) => {
    const xml = entries.get(name);
    assert.ok(xml, `the workbook has no ${name}`);
    return xml;
  };
  const types = get('[Content_Types].xml');
  assert.match(get('_rels/.rels'), /Target="xl\/workbook\.xml"/u);
  const workbook = get('xl/workbook.xml');
  const rels = get('xl/_rels/workbook.xml.rels');
  const styles = get('xl/styles.xml');
  const formats = new Map<number, string>(
    [
      ...styles.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"\/>/gu),
    ].map((m) => [Number(m[1]), xmlText(m[2]!)]),
  );
  const cellXfs = /<cellXfs count="(\d+)">(.*?)<\/cellXfs>/u.exec(styles);
  assert.ok(cellXfs, 'styles.xml has cellXfs');
  const xfs = [...cellXfs[2]!.matchAll(/<xf ([^>]*)\/>/gu)].map((m) => ({
    numFmtId: Number(/numFmtId="(\d+)"/u.exec(m[1]!)![1]),
    quotePrefix: /quotePrefix="1"/u.test(m[1]!),
  }));
  assert.equal(xfs.length, Number(cellXfs[1]), 'cellXfs count');
  const sheetNames: string[] = [];
  const sheets: Map<string, OpenedCell>[] = [];
  for (const m of workbook.matchAll(
    /<sheet name="([^"]*)" sheetId="(\d+)" r:id="(rId\d+)"\/>/gu,
  )) {
    sheetNames.push(xmlText(m[1]!));
    const target = new RegExp(`Id="${m[3]}" [^>]*Target="([^"]+)"`, 'u').exec(
      rels,
    );
    assert.ok(target, `relationship ${m[3]}`);
    const path = `xl/${target[1]}`;
    assert.ok(types.includes(`PartName="/${path}"`), `content type of ${path}`);
    const cells = new Map<string, OpenedCell>();
    for (const c of get(path).matchAll(
      /<c r="([A-Z]+\d+)"([^>]*)>(.*?)<\/c>/gsu,
    )) {
      const attrs = c[2]!;
      const style = Number(/ s="(\d+)"/u.exec(attrs)?.[1] ?? 0);
      const xf = xfs[style];
      assert.ok(xf, `cell ${c[1]} style ${style} exists`);
      const inline = /<is><t[^>]*>(.*?)<\/t><\/is>/su.exec(c[3]!);
      cells.set(c[1]!, {
        type: / t="([^"]+)"/u.exec(attrs)?.[1] ?? null,
        style,
        value: /<v>(.*?)<\/v>/u.exec(c[3]!)?.[1] ?? null,
        text: inline ? xstring(inline[1]!) : null,
        formula: /<f[\s>]/u.test(c[3]!),
        numberFormat:
          xf.numFmtId === 0 ? null : (formats.get(xf.numFmtId) ?? null),
        quotePrefix: xf.quotePrefix,
      });
    }
    sheets.push(cells);
  }
  return { parts: [...entries.keys()], sheetNames, sheets };
}

const text = (t: string): XlsxCell => ({ kind: 'text', text: t });
const money = (amount: string, currency = 'CAD', scale = 2): XlsxCell => ({
  kind: 'money',
  amount,
  currency,
  scale,
});
const one = (rows: XlsxCell[][], name = 'Report'): XlsxSheet[] => [
  { name, rows },
];
const cellOf = (bytes: Buffer, ref: string, sheet = 0) => {
  const cell = openXlsx(bytes).sheets[sheet]!.get(ref);
  assert.ok(cell, `cell ${ref} is present`);
  return cell;
};
const refused = (fn: () => unknown, limit: string) =>
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof XlsxRefusal, `refusal, not ${String(e)}`);
    assert.equal(e.limit, limit);
    return true;
  });

describe('RB-2a XLSX writer', () => {
  it('the same rows give the same bytes; different rows give different bytes', () => {
    const sheets: XlsxSheet[] = [
      {
        name: 'CAD',
        rows: [
          [text('Customer'), text('Amount')],
          [text('North'), money('10.00')],
        ],
      },
      { name: 'Report', rows: [[text('Company'), text('North')]] },
    ];
    const a = writeXlsx(sheets);
    assert.deepEqual(writeXlsx(structuredClone(sheets)), a);
    const b = writeXlsx([
      { ...sheets[0]!, rows: [[text('Customer'), money('10.01')]] },
      sheets[1]!,
    ]);
    assert.notDeepEqual(b, a);
    const opened = openXlsx(a);
    assert.deepEqual(opened.sheetNames, ['CAD', 'Report']);
    assert.deepEqual(opened.parts, [
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
  });

  it('money is a number cell with its currency format, exact to the cent', () => {
    const amounts = [
      '0.10',
      '0.3',
      '-1234.56',
      '999999999999.99',
      '0.00',
      '-0.01',
    ];
    const written = ['0.1', '0.3', '-1234.56', '999999999999.99', '0', '-0.01'];
    const bytes = writeXlsx(one(amounts.map((a) => [money(a)])));
    amounts.forEach((amount, i) => {
      const cell = cellOf(bytes, `A${i + 1}`);
      assert.equal(cell.type, null, `${amount} is a number cell`);
      assert.equal(cell.numberFormat, '#,##0.00 "CAD"');
      // The file carries the decimal digits, never a formatted float.
      assert.equal(Number(cell.value).toFixed(2), Number(amount).toFixed(2));
      assert.equal(cell.value, written[i]);
    });
    const yen = cellOf(writeXlsx(one([[money('1500', 'JPY', 0)]])), 'A1');
    assert.equal(yen.numberFormat, '#,##0 "JPY"');
    assert.equal(yen.value, '1500');
    const qty = cellOf(
      writeXlsx(one([[{ kind: 'number', value: '3.125', scale: 3 }]])),
      'A1',
    );
    assert.deepEqual([qty.value, qty.numberFormat], ['3.125', '#,##0.000']);
  });

  it('a decimal a double cannot carry exactly is text with its exact digits (amendment 2)', () => {
    const exact = '1234567890123.4567'; // 17 significant digits
    const bytes = writeXlsx(
      one([
        [money(exact, 'CAD', 4)],
        [{ kind: 'number', value: '1234567890123456' }],
        [money('123456789012.345', 'CAD', 3)],
      ]),
    );
    const cell = cellOf(bytes, 'A1');
    assert.equal(
      cell.type,
      'inlineStr',
      'a 17-digit sum was written as a float number cell',
    );
    assert.equal(cell.text, exact);
    assert.equal(cellOf(bytes, 'A2').type, 'inlineStr');
    assert.equal(cellOf(bytes, 'A2').text, '1234567890123456');
    // 15 significant digits is the most a double carries exactly: a number.
    assert.equal(cellOf(bytes, 'A3').type, null);
    assert.equal(cellOf(bytes, 'A3').value, '123456789012.345');
  });

  it('a date is a date serial with a date format; before 1900-03-01 it stays ISO text', () => {
    const bytes = writeXlsx(
      one([
        [{ kind: 'date', date: '2026-12-11' }],
        [{ kind: 'date', date: '1900-03-01' }],
        [{ kind: 'date', date: '2024-02-29' }],
        [{ kind: 'date', date: '1899-12-31' }],
      ]),
    );
    const d = cellOf(bytes, 'A1');
    assert.equal(d.numberFormat, 'yyyy-mm-dd');
    assert.equal(d.value, '46367', 'Excel serial of 2026-12-11 is 46367');
    assert.equal(cellOf(bytes, 'A2').value, '61');
    assert.equal(cellOf(bytes, 'A3').value, '45351');
    assert.equal(cellOf(bytes, 'A4').type, 'inlineStr');
    assert.equal(cellOf(bytes, 'A4').text, '1899-12-31');
  });

  it('text that a spreadsheet would read as a formula stays text (C1)', () => {
    const leads = ['=SUM(A1:A9)', '+1+2', '-2+3', '@cmd', '\t=1', '\r=1'];
    const bytes = writeXlsx(one([leads.map(text), [text('plain = text')]]));
    leads.forEach((lead, i) => {
      const cell = cellOf(bytes, `${String.fromCharCode(65 + i)}1`);
      assert.equal(
        cell.formula,
        false,
        `${JSON.stringify(lead)} became a formula`,
      );
      assert.equal(cell.type, 'inlineStr');
      assert.equal(cell.text, lead);
      assert.equal(
        cell.quotePrefix,
        true,
        `${JSON.stringify(lead)} lacks the quote prefix`,
      );
    });
    const plain = cellOf(bytes, 'A2');
    assert.deepEqual([plain.type, plain.quotePrefix], ['inlineStr', false]);
  });

  it('text reads back exactly: XML, control characters, _xHHHH_ and astral characters', () => {
    const tricky = 'a & b < c > d "e" _x0041_ \u0001 \r\n 🙂 end ';
    const bytes = writeXlsx(one([[text(tricky)], [text('lone \ud800 x')]]));
    assert.equal(cellOf(bytes, 'A1').text, tricky);
    assert.equal(cellOf(bytes, 'A2').text, 'lone \ud800 x');
    assert.equal(cellOf(bytes, 'A1').formula, false);
    const sheetNamed = writeXlsx(one([[text('x')]], 'R&D <Q4> "it\'s"'));
    assert.deepEqual(openXlsx(sheetNamed).sheetNames, ['R&D <Q4> "it\'s"']);
  });

  it('booleans, gaps and wide rows land in the right cells', () => {
    const row: XlsxCell[] = Array.from({ length: 28 }, () => null);
    row[0] = { kind: 'boolean', value: true };
    row[27] = text('AB');
    const bytes = writeXlsx(one([[], row]));
    assert.deepEqual(
      [cellOf(bytes, 'A2').type, cellOf(bytes, 'A2').value],
      ['b', '1'],
    );
    assert.equal(cellOf(bytes, 'AB2').text, 'AB');
    assert.equal(openXlsx(bytes).sheets[0]!.size, 2);
  });

  it('sheet names Excel would refuse are refused by name', () => {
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
      refused(() => writeXlsx(one([[text('x')]], name)), 'sheet-name');
    writeXlsx(one([[text('x')]], 'x'.repeat(31)));
    refused(
      () =>
        writeXlsx([
          { name: 'CAD', rows: [] },
          { name: 'cad', rows: [] },
        ]),
      'sheet-name-duplicate',
    );
    refused(() => writeXlsx([]), 'sheet-count');
    refused(
      () =>
        writeXlsx(
          Array.from({ length: XLSX_LIMITS.sheets + 1 }, (_, i) => ({
            name: `S${i}`,
            rows: [],
          })),
        ),
      'sheet-count',
    );
  });

  it('size limits are refused by name before any byte is returned', () => {
    refused(
      () =>
        writeXlsx(one(Array.from({ length: XLSX_LIMITS.rows + 1 }, () => []))),
      'row-count',
    );
    refused(
      () =>
        writeXlsx(
          one([Array.from({ length: XLSX_LIMITS.columns + 1 }, () => null)]),
        ),
      'column-count',
    );
    refused(
      () => writeXlsx(one([[text('x'.repeat(XLSX_LIMITS.textLength + 1))]])),
      'text-length',
    );
    writeXlsx(one([[text('x'.repeat(XLSX_LIMITS.textLength))]]));
    const big = one(Array.from({ length: 2000 }, (_, i) => [text(`row ${i}`)]));
    refused(() => writeXlsx(big, { maxBytes: 20_000 }), 'byte-size');
    refused(
      () =>
        writeXlsx(
          one(Array.from({ length: 30_000 }, () => [text('x'.repeat(100))])),
        ),
      'byte-size',
    );
  });

  it('values that are not what they claim are refused by name', () => {
    for (const value of ['abc', '1e5', '1.', '.5', '', ' 1', '0x10', 'NaN'])
      refused(
        () => writeXlsx(one([[{ kind: 'number', value }]])),
        'number-value',
      );
    refused(() => writeXlsx(one([[money('1.234')]])), 'number-scale');
    refused(() => writeXlsx(one([[money('1', 'CAD', 1.5)]])), 'number-scale');
    writeXlsx(one([[money('1.2300')]]));
    refused(() => writeXlsx(one([[money('1.00', 'cad')]])), 'money-currency');
    for (const date of ['2026-02-30', '2026-13-01', '26-01-01', '2026-1-1'])
      refused(() => writeXlsx(one([[{ kind: 'date', date }]])), 'date-value');
  });

  it('the receipt bundle keeps its flat entry names (amendment 1)', () => {
    const bundle = writeStoredZip([
      { name: 'document.pdf', data: Buffer.from('%PDF') },
      { name: 'receipt.json', data: Buffer.from('{}') },
      { name: 'seals.json', data: Buffer.from('[]') },
      { name: 'keys.json', data: Buffer.from('[]') },
    ]);
    assert.equal(readReceiptBundle(bundle).receipt.toString(), '{}');
    const nested = writeStoredZipEntries(
      [
        { name: 'document.pdf', data: Buffer.from('%PDF') },
        { name: 'receipt.json', data: Buffer.from('{}') },
        { name: 'seals.json', data: Buffer.from('[]') },
        { name: 'keys.json', data: Buffer.from('[]') },
        { name: 'xl/workbook.xml', data: Buffer.from('<x/>') },
      ],
      /^[A-Za-z0-9._/-]{1,64}$/u, // the widening the design read refused
    );
    assert.throws(
      () => readReceiptBundle(nested),
      /Not a stored ZIP written by this tool\./u,
      'the receipt bundle reader admitted a nested entry name',
    );
    assert.throws(() =>
      writeStoredZip([{ name: 'xl/workbook.xml', data: Buffer.alloc(0) }]),
    );
    // And the XLSX rule admits only the parts this writer makes.
    for (const name of [
      '../x.xml',
      '/xl/workbook.xml',
      'xl/a/b.xml',
      'docProps/core.xml',
    ])
      assert.equal(XLSX_ENTRY_NAME.test(name), false, name);
  });
});
