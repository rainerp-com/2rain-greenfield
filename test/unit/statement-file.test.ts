import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FILE_TABLE_LIMITS,
  readFileTables,
} from '../../packages/runtime/src/file-table.mjs';
import { keptCell } from '../../packages/runtime/src/import-profile/sheet-table.js';
import {
  layoutFits,
  proposeLayout,
  heldSeen,
  heldText,
  heldTextOfRows,
  ofxText,
  plainMinor,
  readOfx,
  readSeen,
  statementColumns,
  statementDay,
  StatementFileError,
  statementOfTable,
  type StatementLayout,
} from '../../packages/runtime/src/statement-file/index.js';

// BANK-LINES-1: a statement file is read by code, to the cent, or refused by row.

// As the one reader keeps a CSV that is a sheet of cells.
const table = (text: string) =>
  readFileTables(Buffer.from(text.replaceAll('\n', '\r\n')), 'csv', {
    ...FILE_TABLE_LIMITS,
    rows: 30_000,
  }).tables[0]!.rows.map(({ row, cells }) => ({
    row,
    cells: cells.map(keptCell),
  }));
const read = (text: string, layout: StatementLayout, places = 2) =>
  statementOfTable(table(text), layout, places);
const plain: StatementLayout = {
  day: 'Date',
  days: 'yearFirst',
  words: ['Description'],
  amount: 'Amount',
  numbers: 'dot',
};
const amounts = ({ lines }: { lines: readonly { amount: string }[] }) =>
  lines.map(({ amount }) => amount);
const refuses = (work: () => unknown, words: RegExp, row?: number) =>
  assert.throws(
    work,
    (error: unknown) =>
      error instanceof StatementFileError &&
      words.test(error.message) &&
      (row === undefined || error.row === row),
  );

test('one column with a sign: every line in the order of the file, two equal ones are two', () => {
  const file =
    'Date,Description,Amount,Ref\n2026-11-03,Deposit,105.00,D1\n2026-11-03,Deposit,105.00,D2\n2026-11-04,"Fee,  monthly",-4.95,\n2026-11-05,Nothing,0.00,\n';
  assert.deepEqual(proposeLayout(table(file)), {
    layout: plain,
    open: [],
  });
  const found = read(file, { ...plain, number: 'Ref' });
  assert.deepEqual(found.lines, [
    {
      row: 2,
      day: '2026-11-03',
      amount: '10500',
      words: 'Deposit',
      number: 'D1',
    },
    {
      row: 3,
      day: '2026-11-03',
      amount: '10500',
      words: 'Deposit',
      number: 'D2',
    },
    {
      row: 4,
      day: '2026-11-04',
      amount: '-495',
      words: 'Fee, monthly',
      number: null,
    },
  ]);
  // A row of nothing is told, never dropped in silence.
  assert.deepEqual(found.empty, [5]);
});

test('money out and money in; purchases without a sign; several columns of words', () => {
  const file =
    'Posted,Payee,Place,Withdrawals,Deposits\n11/13/2026,Supplier,Hull,250.10,\n11/14/2026,Customer,Leeds,,"1,000.00"\n';
  const { layout, open } = proposeLayout(table(file));
  assert.deepEqual(open, []);
  assert.deepEqual(layout, {
    day: 'Posted',
    days: 'monthFirst',
    words: ['Payee'],
    out: 'Withdrawals',
    in: 'Deposits',
    numbers: 'dot',
  });
  const found = read(file, {
    ...(layout as StatementLayout),
    words: ['Payee', 'Place'],
  });
  assert.deepEqual(amounts(found), ['-25010', '100000']);
  assert.equal(found.lines[0]!.words, 'Supplier Hull');
  assert.deepEqual(
    amounts(
      read(
        'Date,Description,Amount\n2026-11-03,Diesel,12.00\n2026-11-04,Paid,-50\n',
        {
          ...plain,
          plainIsOut: true,
        },
      ),
    ),
    ['-1200', '5000'],
  );
});

test('a file without a heading loses no line, also when every cell is text', () => {
  const bare = '03/14/2026,COFFEE,$5.00\n03/15/2026,FUEL,$41.20\n';
  assert.deepEqual(
    statementColumns(table(bare)).map(({ name }) => name),
    ['Column A', 'Column B', 'Column C'],
  );
  assert.deepEqual(
    amounts(
      read(bare, {
        day: 'Column A',
        days: 'monthFirst',
        words: ['Column B'],
        amount: 'Column C',
        numbers: 'dot',
      }),
    ),
    ['500', '4120'],
  );
});

test('what stands above the heading is no line', () => {
  const file =
    'Account 00123,,\nDate,Description,Amount\n2026-11-03,Rent,-850.00\n';
  assert.deepEqual(amounts(read(file, plain)), ['-85000']);
});

test('a day and a number that can be read two ways are asked', () => {
  const two = 'Date,Description,Amount\n03/04/2026,a,1.00\n04/05/2026,b,2.00\n';
  assert.deepEqual(proposeLayout(table(two)).open, ['days']);
  // Both ways name the same days: there is nothing to ask.
  assert.deepEqual(
    proposeLayout(table('Date,Description,Amount\n04/04/2026,a,1.00\n')).open,
    [],
  );
  assert.deepEqual(
    proposeLayout(table('Date,Description,Amount\n2026-03-04,a,"1,234"\n'))
      .open,
    ['numbers'],
  );
  assert.deepEqual(proposeLayout(table('One,Two\nx,y\n')).open, ['columns']);
});

test('days as they are commonly written, and none that does not exist', () => {
  for (const [text, style, day] of [
    ['2026-02-28', 'dayFirst', '2026-02-28'],
    ['2026-02-29', 'yearFirst', null],
    ['20261103', 'monthFirst', '2026-11-03'],
    ['2026/11/03', 'yearFirst', '2026-11-03'],
    ['11/03/2026', 'monthFirst', '2026-11-03'],
    ['11/03/2026', 'dayFirst', '2026-03-11'],
    ['11.03.26', 'dayFirst', '2026-03-11'],
    ['11/03/2026', 'yearFirst', null],
    ['13/31/2026', 'monthFirst', null],
    ['3 Nov 2026', 'yearFirst', '2026-11-03'],
    ['03-Nov-2026', 'yearFirst', '2026-11-03'],
    ['November 3, 2026', 'yearFirst', '2026-11-03'],
    ['3 Novel 2026', 'yearFirst', null],
    ['2026-11-03 14:05:00', 'yearFirst', '2026-11-03'],
  ] as const)
    assert.equal(statementDay(text, style), day, `${text} ${style}`);
});

test('a row that is no line refuses the file by its row, never reads around it', () => {
  const head = 'Date,Description,Amount\n2026-11-03,ok,1.00\n';
  refuses(
    () => read(`${head}2026-11-04,b,1.001\n`, plain),
    /more than 2 decimals/u,
    3,
  );
  refuses(() => read(`${head}2026-02-30,b,2\n`, plain), /is no day/u, 3);
  refuses(() => read(`${head}2026-11-04,b,\n`, plain), /has no amount/u, 3);
  refuses(() => read(`${head},Total,1.00\n`, plain), /has no day/u, 3);
  refuses(
    () => read(`${head}2026-11-04,b,(-5.00)\n`, plain),
    /is no amount/u,
    3,
  );
  refuses(() => read(head, { ...plain, amount: 'Sum' }), /no column “Sum”/u);
  const split: StatementLayout = {
    day: 'Date',
    days: 'yearFirst',
    words: ['Description'],
    out: 'Out',
    in: 'In',
    numbers: 'dot',
  };
  const sides = 'Date,Description,Out,In\n2026-11-03,a,';
  refuses(
    () => read(`${sides}1,2\n`, split),
    /both money out and money in/u,
    2,
  );
  refuses(() => read(`${sides},-50.00\n`, split), /cannot be told/u, 2);
});

test('0.1 and 0.2 are 30 cents, and a currency without cents has none', () => {
  const file = 'Date,Description,Amount\n2026-11-03,a,0.1\n2026-11-03,b,0.2\n';
  assert.deepEqual(amounts(read(file, plain)), ['10', '20']);
  assert.deepEqual(
    amounts(read('Date,Description,Amount\n2026-11-03,a,500\n', plain, 0)),
    ['500'],
  );
});

test('a number that stands twice in a file is the number of no line', () => {
  const found = read(
    'Date,Description,Amount,Ref\n2026-11-03,a,1,7\n2026-11-03,b,2,7\n2026-11-03,c,3,8\n',
    { ...plain, number: 'Ref' },
  );
  assert.deepEqual(
    found.lines.map(({ number }) => number),
    [null, null, '8'],
  );
});

test('what was said once holds while the file has those columns', () => {
  assert.equal(
    layoutFits(plain, table('Amount,Date,Description,New\n1,2026-11-03,a,b\n')),
    true,
  );
  assert.equal(
    layoutFits(plain, table('Betrag,Date,Description\n1,2026-11-03,a\n')),
    false,
  );
});

const places = (currency: string) => ({ CAD: 2, JPY: 0 })[currency] ?? null;
const HEAD =
  'OFXHEADER:100\r\nDATA:OFXSGML\r\n\r\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>CAD<BANKTRANLIST><DTSTART>20261101<DTEND>20261130';
const END =
  '</BANKTRANLIST><LEDGERBAL><BALAMT>1100.05<DTASOF>20261130120000</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>\r\n';
const ofx = (body: string, end = END, head = HEAD) =>
  readOfx(ofxText(Buffer.from(head + body + end))!, places);
const line = (n: number, more = '') =>
  `<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>2026110${String(n)}120000[-5:EST]<TRNAMT>${String(n)}.00<FITID>T${String(n)}${more}`;

test('OFX: open tags and closed ones, the balance, the number of each line', () => {
  const found = ofx(
    `${line(3, '<NAME>Customer &amp; Co</STMTTRN>')}\r\n<STMTTRN><DTPOSTED>20261104<TRNAMT>-4.95<FITID>A2<CHECKNUM>118<NAME>Fee<MEMO>Monthly`,
  );
  assert.deepEqual(found, {
    currency: 'CAD',
    closing: { amount: '110005', day: '2026-11-30', ends: true },
    empty: [],
    lines: [
      {
        row: 1,
        day: '2026-11-03',
        amount: '300',
        words: 'Customer & Co',
        number: 'T3',
      },
      {
        row: 2,
        day: '2026-11-04',
        amount: '-495',
        words: 'Fee Monthly Cheque 118',
        number: 'A2',
      },
    ],
  });
  // A card says it with other tags.
  assert.equal(
    ofx(
      line(3),
      END.replaceAll('STMTRS>', 'STMTRS>').replace('</STMTRS>', '</CCSTMTRS>'),
      HEAD.replace('<STMTRS>', '<CCSTMTRS>'),
    ).lines.length,
    1,
  );
});

test('OFX: a balance of a later day is no end of the list; a table is no OFX', () => {
  assert.equal(
    ofx(line(3), END.replace('20261130120000', '20261204')).closing?.ends,
    false,
  );
  assert.equal(ofxText(Buffer.from('Date,Amount\n')), null);
  assert.equal(heldTextOfRows([{ cells: ['Date', 'Amount'] }]), null);
  // Older makers write it in the letters of their own system.
  assert.match(
    ofxText(Buffer.from(`${HEAD}<NAME>Caf\u00e9`, 'latin1'))!,
    /Café$/u,
  );
  const text = HEAD + line(1) + END;
  assert.equal(
    heldTextOfRows([
      { cells: [text.slice(0, 200)] },
      { cells: [text.slice(200)] },
    ]),
    text,
  );
});

test('OFX that is cut off, holds two accounts or no currency is refused whole', () => {
  assert.equal(ofx(line(1) + line(2) + line(3)).lines.length, 3);
  refuses(
    () => ofx(`${line(1)}<STMTTRN><DTPOSTED>20261103<TRN`, ''),
    /ends before its end/u,
  );
  refuses(() => ofx(line(1), '</BANKTRANLIST>'), /ends before its end/u);
  refuses(
    () => ofx(line(1), `</BANKTRANLIST>${line(2)}</STMTRS></OFX>`),
    /after the end of the list/u,
  );
  refuses(() => ofx(`${line(1)}<STMTRS>`), /exactly one account/u);
  refuses(
    () => ofx(line(1), END, HEAD.replace('<CURDEF>CAD', '')),
    /does not say its currency/u,
  );
  refuses(
    () => ofx(line(1), END, HEAD.replace('CAD', 'XQZ')),
    /no currency “XQZ”/u,
  );
  refuses(
    () => ofx('<STMTTRN><DTPOSTED>20261103<TRNAMT>1.0055'),
    /is no amount in CAD/u,
    1,
  );
});

test('OFX: what a line says of itself is never passed over', () => {
  const dollars = (tag: string, more = '') =>
    ofx(
      line(3) +
        line(4, `<${tag}><CURRATE>1.37<CURSYM>${more || 'USD'}</${tag}>`),
    );
  refuses(() => dollars('CURRENCY'), /Line 2 is in USD, not in CAD/u, 2);
  refuses(
    () => ofx(line(3, '<CURRENCY><CURRATE>1.37<ORIGCURRENCY><CURSYM>CAD')),
    /a currency of its own/u,
    1,
  );
  // In the currency of the file, or only told what it was before.
  assert.deepEqual(amounts(dollars('CURRENCY', 'cad')), ['300', '400']);
  assert.deepEqual(amounts(dollars('ORIGCURRENCY')), ['300', '400']);
  for (const action of ['REPLACE', 'DELETE'])
    refuses(
      () =>
        ofx(
          line(3) +
            line(4, `<CORRECTFITID>T3<CORRECTACTION>${action}<NAME>Hotel`),
        ),
      /Line 2 corrects or deletes an earlier line \(number T3\)/u,
      2,
    );
  assert.equal(ofx(line(3, '<CORRECTFITID></CORRECTFITID>')).lines.length, 1);
});

test('a thousand is never read as one: 1,200 is refused by its line, or asked', () => {
  const amount = (text: string) => () =>
    ofx(`${line(3)}<STMTTRN><DTPOSTED>20261103<TRNAMT>${text}`);
  for (const text of ['-1,200', '1,200', '1.200', '(1,200)', '$1,200'])
    refuses(amount(text), /Line 2: .* can be read two ways/u, 2);
  assert.deepEqual(amounts(amount('-1,20')()), ['300', '-120']);
  refuses(
    () => ofx(line(3), END.replace('1100.05', '-1,100')),
    /The balance “-1,100” of this file can be read two ways/u,
  );
  for (const [text, decimals, minor] of [
    ['1,200', 2, 'twoWays'],
    ['1.200', 2, 'twoWays'],
    ['1,200', 3, 'twoWays'],
    // A currency of three decimals writes them; thousands never begin with 0.
    ['1.200', 3, 1200n],
    ['0,200', 2, 20n],
    ['1200', 2, 120000n],
    ['1200,500', 2, 120050n],
    ['1,200.00', 2, 120000n],
    ['1,200,000', 2, null],
    ['1,000', 0, 'twoWays'],
  ] as const)
    assert.equal(plainMinor(text, decimals), minor, `${text} ${decimals}`);
});

test('a hostile file of 4 MB is answered within two seconds', () => {
  const size = 4 * 1024 * 1024;
  const full = (piece: string) => piece.repeat(Math.floor(size / piece.length));
  const quick = (what: string, work: () => unknown) => {
    const from = performance.now();
    work();
    const took = performance.now() - from;
    assert.ok(took < 2000, `${what}: ${String(Math.round(took))} ms`);
  };
  const last = '</STMTRS></OFX>';
  // Every tag that is looked for, over and over and never closed.
  for (const tag of ['LEDGERBAL', 'CURRENCY', 'STMTTRN', 'BALAMT', '/OFX'])
    for (const [where, text] of [
      ['in a line', HEAD + line(3) + full(`<${tag}>`) + END],
      [
        'after the list',
        `${HEAD}${line(3)}</BANKTRANLIST>${full(`<${tag}>`)}${last}`,
      ],
    ] as const)
      quick(`${tag} ${where}`, () => {
        try {
          readOfx(text, places);
        } catch (error) {
          assert.ok(error instanceof StatementFileError);
        }
      });
  refuses(
    () =>
      readOfx(
        `${HEAD}${line(3)}</BANKTRANLIST>${full('<LEDGERBAL>')}${last}`,
        places,
      ),
    /says its balance twice/u,
  );
  refuses(
    () => ofx(line(3), END.replace('</STMTRS>', '')),
    /ends before its end/u,
  );
  // Far more rows than a statement has, before any cell is tried.
  const short = Array.from({ length: 1_000_000 }, (_, at) => ({
    row: at + 1,
    cells: ['1', '1'],
  }));
  quick('a million rows', () =>
    refuses(() => proposeLayout(short), /at most 20,000 lines/u),
  );
  // A day that is a whole cell of times, each looking like the end of one.
  const cell = `${' 1:11'.repeat(6000)}\n`;
  const rows = [
    { row: 1, cells: ['Date', 'Description', 'Amount'] },
    ...Array.from({ length: Math.floor(size / cell.length) }, (_, at) => ({
      row: at + 2,
      cells: [cell, cell.slice(0, 5), '1.00'],
    })),
  ];
  quick('a day of times', () => {
    assert.equal(layoutFits(plain, rows), true);
    assert.deepEqual(proposeLayout(rows).open, ['columns']);
    refuses(() => statementOfTable(rows, plain, 2), /is no day/u, 2);
  });
  assert.equal(
    statementDay(`2026-11-03 14:05${' '.repeat(60)}x`, 'yearFirst'),
    null,
  );
});

const PAPER = 'a'.repeat(64);
const seen = (more: object = {}) =>
  JSON.stringify({
    accounts: 1,
    currency: 'cad',
    opening: '1,000.00',
    closing: '900.50',
    lines: [
      { day: '2026-11-03', words: 'Rope  and\nhooks', amount: '-99.50' },
      { day: '2026-11-04', words: 'Nothing', amount: '0' },
    ],
    ...more,
  });

test('what an AI read from a paper: its lines, its balances, and whose paper', () => {
  const held = heldSeen(seen(), PAPER);
  assert.equal(heldText(Buffer.from(held)), held);
  assert.equal(heldTextOfRows([{ cells: [held] }]), held);
  assert.deepEqual(readSeen(held, 'CAD', 2), {
    lines: [
      {
        row: 1,
        day: '2026-11-03',
        amount: '-9950',
        words: 'Rope and hooks',
        number: null,
      },
    ],
    empty: [2],
    currency: 'CAD',
    closing: null,
    sha256: PAPER,
    printed: { opening: '1,000.00', closing: '900.50' },
  });
});

test('a paper is refused whole: a line that cannot be read, two accounts, no answer', () => {
  const at = (more: object) => () =>
    readSeen(heldSeen(seen(more), PAPER), 'CAD', 2);
  const one = { day: '2026-11-03', words: 'Rope', amount: '-1' };
  refuses(
    at({ lines: [one, { ...one, day: '' }] }),
    /Line 2 \(Rope\): its day could not be read/u,
    2,
  );
  refuses(
    at({ lines: [{ ...one, amount: '1.234' }] }),
    /Line 1 \(Rope\): its amount/u,
    1,
  );
  refuses(
    at({ lines: [{ ...one, amount: '-1,200' }] }),
    /Line 1 \(Rope\): its amount “-1,200” can be read two ways/u,
    1,
  );
  assert.equal(at({ closing: '1,200' })().printed.closing, '');
  refuses(at({ accounts: 2 }), /exactly one account/u);
  // A balance that is no figure is none: it is asked, never guessed.
  assert.equal(at({ opening: 'see page 2' })().printed.opening, '');
  for (const wrong of [
    '',
    'null',
    '{}',
    seen({ lines: [1] }),
    seen({ lines: null }),
  ])
    refuses(() => heldSeen(wrong, PAPER), /could not be read/u);
});

test('20,000 lines are read, one more is refused in words', () => {
  const rows = (count: number) =>
    `Date,Description,Amount\n${'2026-11-03,a,1.00\n'.repeat(count)}`;
  assert.equal(read(rows(20_000), plain).lines.length, 20_000);
  refuses(() => read(rows(20_001), plain), /at most 20,000 lines/u);
});
