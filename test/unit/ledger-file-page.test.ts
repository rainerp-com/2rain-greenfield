/**
 * LEDGER-FILE-1: how a cell is written, how a report of several pages becomes
 * one file, and what is said where there is none. Everything is invented.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  asksForFile,
  fileHref,
  inquiryCsv,
  readWholeLedgerAsk,
  wholeLedgerRefusal,
} from '../../apps/web/src/ledger-file.js';
import { csvCell, csvSheet } from '../../apps/web/src/list-declaration.js';
import { wholeInquiry } from '../../apps/web/src/record-inquiries.js';
import type { RecordInquiry } from '../../packages/runtime/src/record-inquiry.js';

test('a cell never starts a formula, and a negative amount stays a number', () => {
  for (const text of ['=A1', '+1x', '-x', '@x', '\tx', '-', '-1.', '-1+2'])
    assert.equal(
      csvCell(text),
      `'${text}`,
      `${JSON.stringify(text)} could become a formula`,
    );
  // `csvCell` alone takes every cell for text; `csvSheet` knows a figure.
  assert.equal(csvCell('-5.00'), "'-5.00");
  assert.equal(
    csvSheet([
      ['-5.00', '0.00', '12', '=1+1', '-1+2', '2026-01-31', 'a, "b"'],
      ['+7.00', '-5.00\n', '1,234.50'],
    ]),
    `-5.00,0.00,12,'=1+1,'-1+2,2026-01-31,"a, ""b"""\r\n'+7.00,"'-5.00\n","1,234.50"\r\n`,
  );
});

const page = (rows: string[], next: string | null): RecordInquiry => ({
  title: 'Ledger',
  inputs: [],
  notes: ['Read then'],
  tables: [
    { label: 'Totals', columns: ['Sum'], rows: [{ cells: ['6.00'] }] },
    {
      label: 'Lines',
      paged: true,
      columns: ['Amount'],
      rows: rows.map((cell) => ({ cells: [cell] })),
    },
  ],
  next,
});
const changed: RecordInquiry = { ...page([], null), tables: [] };
const lines = (report: RecordInquiry | string) =>
  typeof report === 'string'
    ? report
    : report.tables[1]!.rows.map(({ cells }) => cells[0]);

test('every page is in the file once, and the totals once', async () => {
  const asked: unknown[] = [];
  const whole = await wholeInquiry(
    (ask) => {
      asked.push(ask);
      return Promise.resolve(
        ask.cursor === 'b' ? page(['2.00'], 'c') : page(['3.00'], null),
      );
    },
    page(['1.00'], 'b'),
    { currency: 'CAD' },
  );
  assert.ok(typeof whole !== 'string');
  assert.deepEqual(asked, [
    { currency: 'CAD', cursor: 'b' },
    { currency: 'CAD', cursor: 'c' },
  ]);
  assert.equal(
    inquiryCsv(whole, '@Company'),
    "\uFEFFLedger,'@Company\r\nRead then\r\n\r\nTotals\r\nSum\r\n6.00\r\n\r\nLines\r\nAmount\r\n1.00\r\n2.00\r\n3.00\r\n",
  );
});

test('when the books change between two pages, all is read again', async () => {
  let turn = 0;
  const again = await wholeInquiry(
    (ask) => {
      turn += 1;
      if (turn === 1) return Promise.resolve(changed);
      return Promise.resolve(
        ask.cursor ? page(['9.00'], null) : page(['8.00'], 'b'),
      );
    },
    page(['1.00'], 'b'),
    {},
  );
  assert.deepEqual(
    lines(again),
    ['8.00', '9.00'],
    'pages of two states of the books are in one file',
  );
  let asked = 0;
  const never = await wholeInquiry(
    (ask) => {
      asked += 1;
      return Promise.resolve(ask.cursor ? changed : page(['1.00'], 'b'));
    },
    page(['1.00'], 'b'),
    {},
  );
  assert.equal(never, 'changed');
  assert.equal(asked, 5);
});

test('where one read has all the lines, they stand in the file, or all is read again', async () => {
  let turn = 0;
  const whole = await wholeInquiry(
    () => Promise.resolve(page(['4.00'], 'b')),
    page(['1.00'], 'b'),
    {},
    () => {
      turn += 1;
      return Promise.resolve(turn === 1 ? null : [['4.00'], ['5.00']]);
    },
  );
  assert.deepEqual(lines(whole), ['4.00', '5.00']);
  assert.equal(turn, 2);
  assert.equal(
    await wholeInquiry(
      () => Promise.resolve(page(['1.00'], 'b')),
      page(['1.00'], 'b'),
      {},
      () => Promise.resolve(null),
    ),
    'changed',
    'a ledger without its last lines was taken for whole',
  );
});

test('a report that takes too long is refused, never cut', async () => {
  let clock = 0;
  const slow = await wholeInquiry(
    () => {
      clock += 20_000;
      return Promise.resolve(page(['1.00'], 'more'));
    },
    page(['1.00'], 'b'),
    {},
    undefined,
    () => clock,
  );
  assert.equal(slow, 'slow');
});

test('the addresses', () => {
  const at = new URL(
    'http://x/?record=a&inquiry=q&inquiry.cursor=c&inquiry.by=shop',
  );
  assert.equal(fileHref(at), '/?record=a&inquiry=q&inquiry.by=shop&export=csv');
  assert.equal(asksForFile(at), false);
  const ask = (query: string) =>
    readWholeLedgerAsk(new URL('http://x/?' + query));
  assert.deepEqual(ask('wholeLedger=csv&company=a&from=&through=2026-01-31'), {
    company: 'a',
    through: '2026-01-31',
  });
  assert.equal(ask('wholeLedger=pdf&company=a'), null);
  assert.equal(ask('wholeLedger=csv&company=a&company=b'), null);
});

test('why there is no file, and the way out', () => {
  const said = wholeLedgerRefusal({
    kind: 'tooMany',
    lines: 61204,
    most: 50000,
    from: '2026-01-01',
    fits: '2026-03-14',
  });
  assert.equal(said.statusCode, 422);
  assert.equal(
    said.sentence,
    'This period has 61,204 lines, and one file holds at most 50,000. Nothing was left out: no file was made. Choose a shorter period: 2026-01-01 to 2026-03-14 fits.',
  );
});

test('files are offered in the local demo and not in the real sign-in', () => {
  const source = (name: string) => readFileSync(`apps/api/src/${name}`, 'utf8');
  assert.doesNotMatch(source('pilot-composition-root.ts'), /ledgerFiles/u);
  assert.match(
    source('composition-root.ts'),
    /identityMode === 'LOCAL_DEMO' && \{\s*ledgerFiles: runtime\.ledgerFiles,\s*\}/u,
  );
});
