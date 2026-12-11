import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BankStatementFileError,
  parseBankCsv,
  parseBankDate,
  parseBankOfx,
  parseMinorUnits,
  readBankCsvHeaders,
  suggestBankCsvMapping,
} from '../../packages/postgres-provider/src/bank-statement-file.js';
import { suggestMatches } from '../../packages/postgres-provider/src/bank-statement-match.js';

// ACCT-BANK-1 slice 1: a statement file is read by code, never by AI, and every
// amount is exact to the cent by string arithmetic.

test('money text becomes exact signed minor units or is refused', () => {
  const cases: [string, bigint | null | undefined][] = [
    ['105.00', 10500n],
    ['105', 10500n],
    ['0.1', 10n],
    ['-12.34', -1234n],
    ['12.34-', -1234n],
    ['(12.34)', -1234n],
    ['$1,234.56', 123456n],
    ['-$1,234.56', -123456n],
    ['+7.05', 705n],
    ['  ', null],
    ['0.29', 29n],
    ['1.005', undefined],
    ['1,23.00', undefined],
    ['12e3', undefined],
    ['1.2.3', undefined],
    ['abc', undefined],
    ['9999999999999999.99', 999999999999999999n],
    ['99999999999999999.99', undefined],
  ];
  for (const [text, expected] of cases)
    assert.equal(parseMinorUnits(text), expected, `parse of "${text}"`);
  // Parentheses with a sign are two negations; refused, never read as +5.00.
  for (const text of ['(-5.00)', '(5.00-)', '(+5.00)', '($-5.00)'])
    assert.equal(
      parseMinorUnits(text),
      undefined,
      `parentheses with a sign were read: "${text}"`,
    );
  // A float sum would drift; minor units do not: 0.1 + 0.2 is exactly 30.
  assert.equal(parseMinorUnits('0.1')! + parseMinorUnits('0.2')!, 30n);
});

test('dates are refused unless they exist in the named format', () => {
  assert.equal(parseBankDate('2026-02-28', 'YYYY-MM-DD'), '2026-02-28');
  assert.equal(parseBankDate('2026-02-29', 'YYYY-MM-DD'), null);
  assert.equal(parseBankDate('2028-02-29', 'YYYY-MM-DD'), '2028-02-29');
  assert.equal(parseBankDate('11/03/2026', 'MM/DD/YYYY'), '2026-11-03');
  assert.equal(parseBankDate('11/03/2026', 'DD/MM/YYYY'), '2026-03-11');
  assert.equal(parseBankDate('13/31/2026', 'MM/DD/YYYY'), null);
  assert.equal(parseBankDate('20261103', 'YYYYMMDD'), '2026-11-03');
  assert.equal(parseBankDate('2026-11-3', 'YYYY-MM-DD'), null);
});

const csv = (text: string) => Buffer.from(text.replaceAll('\n', '\r\n'));

test('a CSV with one signed amount column parses in file order', async () => {
  const file = csv(
    'Date,Description,Amount,Ref\n2026-11-03,Deposit,105.00,D1\n2026-11-03,Deposit,105.00,D2\n2026-11-04,"Fee, monthly",-4.95,\n',
  );
  const preview = await readBankCsvHeaders(file);
  assert.deepEqual(preview.headers, ['Date', 'Description', 'Amount', 'Ref']);
  const suggested = suggestBankCsvMapping(preview.headers, preview.sample);
  assert.deepEqual(suggested, {
    date: 'Date',
    dateFormat: 'YYYY-MM-DD',
    amount: 'Amount',
    description: 'Description',
    reference: 'Ref',
  });
  const parsed = await parseBankCsv(file, {
    date: 'Date',
    dateFormat: 'YYYY-MM-DD',
    amount: 'Amount',
    description: 'Description',
    reference: 'Ref',
  });
  // Two same-day, same-amount deposits are two lines, never one.
  assert.deepEqual(
    parsed.lines.map((l) => [l.lineNumber, l.postedOn, l.amount, l.reference]),
    [
      [1, '2026-11-03', '10500', 'D1'],
      [2, '2026-11-03', '10500', 'D2'],
      [3, '2026-11-04', '-495', null],
    ],
  );
  assert.equal(parsed.lines[2]!.description, 'Fee, monthly');
  assert.match(parsed.sha256, /^[0-9a-f]{64}$/u);
});

test('withdrawal and deposit columns, inverted signs and refusals', async () => {
  const file = csv(
    'Posted,Payee,Withdrawals,Deposits\n11/03/2026,Supplier,250.10,\n11/04/2026,Customer,,1000\n',
  );
  const parsed = await parseBankCsv(file, {
    date: 'Posted',
    dateFormat: 'MM/DD/YYYY',
    withdrawal: 'Withdrawals',
    deposit: 'Deposits',
    description: 'Payee',
  });
  assert.deepEqual(
    parsed.lines.map((l) => l.amount),
    ['-25010', '100000'],
  );
  const inverted = await parseBankCsv(
    csv('Date,Memo,Amount\n2026-11-03,Card,12.00\n'),
    {
      date: 'Date',
      dateFormat: 'YYYY-MM-DD',
      amount: 'Amount',
      description: 'Memo',
      invertSign: true,
    },
  );
  assert.equal(inverted.lines[0]!.amount, '-1200');
  const refuses = async (text: string, code: string, row: number) =>
    assert.rejects(
      parseBankCsv(csv(text), {
        date: 'Date',
        dateFormat: 'YYYY-MM-DD',
        amount: 'Amount',
        description: 'Memo',
      }),
      (e: unknown) =>
        e instanceof BankStatementFileError && e.code === code && e.row === row,
    );
  await refuses(
    'Date,Memo,Amount\n2026-11-03,a,1.001\n',
    'bank.invalidAmount',
    1,
  );
  await refuses(
    'Date,Memo,Amount\n2026-11-03,a,1\n2026-02-30,b,2\n',
    'bank.invalidDate',
    2,
  );
  await refuses(
    'Date,Memo,Amount\n2026-11-03,a,0.00\n',
    'bank.invalidAmount',
    1,
  );
  await refuses('Date,Memo,Amount\n2026-11-03,a,\n', 'bank.invalidAmount', 1);
  await assert.rejects(
    parseBankCsv(csv('Date,Memo,Amount\n2026-11-03,a,1\n'), {
      date: 'Date',
      dateFormat: 'YYYY-MM-DD',
      amount: 'Total',
      description: 'Memo',
    }),
    (e: unknown) =>
      e instanceof BankStatementFileError && e.code === 'bank.invalidMapping',
  );
  await assert.rejects(
    parseBankCsv(csv('Date,Memo,Out,In\n2026-11-03,a,1,2\n'), {
      date: 'Date',
      dateFormat: 'YYYY-MM-DD',
      withdrawal: 'Out',
      deposit: 'In',
      description: 'Memo',
    }),
    (e: unknown) =>
      e instanceof BankStatementFileError && e.code === 'bank.invalidAmount',
  );
});

test('a negative in a withdrawal or deposit column is refused, not guessed', async () => {
  const split = (text: string) =>
    parseBankCsv(csv(text), {
      date: 'Date',
      dateFormat: 'YYYY-MM-DD',
      withdrawal: 'Out',
      deposit: 'In',
      description: 'Memo',
    });
  for (const row of [
    '2026-11-03,reversal,,-50.00',
    '2026-11-03,refund,-50.00,',
  ])
    await assert.rejects(
      split(`Date,Memo,Out,In\n2026-11-02,ok,,1.00\n${row}\n`),
      (e: unknown) =>
        e instanceof BankStatementFileError &&
        e.code === 'bank.invalidAmount' &&
        e.row === 2,
      `a negative split amount was imported: ${row}`,
    );
});

test('a date format is suggested only when exactly one fits the sample', () => {
  const headers = ['Date', 'Description', 'Amount'];
  assert.equal(
    suggestBankCsvMapping(headers, [
      ['03/11/2026', 'a', '1'],
      ['04/12/2026', 'b', '2'],
    ]).dateFormat,
    undefined,
    'an ambiguous day and month was given a format',
  );
  assert.equal(
    suggestBankCsvMapping(headers, [
      ['03/11/2026', 'a', '1'],
      ['04/13/2026', 'b', '2'],
    ]).dateFormat,
    'MM/DD/YYYY',
  );
});

test('an OFX statement (SGML) yields lines, currency and ledger balance', () => {
  const ofx = Buffer.from(
    [
      'OFXHEADER:100',
      'DATA:OFXSGML',
      '',
      '<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>CAD',
      '<BANKTRANLIST><DTSTART>20261101<DTEND>20261130',
      '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261103120000<TRNAMT>105.00<FITID>A1<NAME>Customer &amp; Co</STMTTRN>',
      '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261104<TRNAMT>-4.95<FITID>A2<NAME>Fee<MEMO>Monthly</STMTTRN>',
      '</BANKTRANLIST><LEDGERBAL><BALAMT>1100.05<DTASOF>20261130</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>',
    ].join('\r\n'),
  );
  const parsed = parseBankOfx(ofx);
  assert.equal(parsed.currency, 'CAD');
  assert.deepEqual(parsed.closing, { amount: '110005', on: '2026-11-30' });
  assert.deepEqual(
    parsed.lines.map((l) => [
      l.lineNumber,
      l.postedOn,
      l.amount,
      l.description,
      l.reference,
    ]),
    [
      [1, '2026-11-03', '10500', 'Customer & Co', 'A1'],
      [2, '2026-11-04', '-495', 'Fee · Monthly', 'A2'],
    ],
  );
});

const ofxFile = (transactions: string, tail: string) =>
  Buffer.from(
    'OFXHEADER:100\r\nDATA:OFXSGML\r\n\r\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>CAD<BANKTRANLIST>' +
      transactions +
      tail,
  );
const TXN = (n: number) =>
  `<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>2026110${String(n)}<TRNAMT>${String(n)}.00<FITID>T${String(n)}</STMTTRN>`;
const END =
  '</BANKTRANLIST><LEDGERBAL><BALAMT>6.00<DTASOF>20261130</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>\r\n';
const invalidOfx = (bytes: Buffer, message: string) =>
  assert.throws(
    () => parseBankOfx(bytes),
    (e: unknown) =>
      e instanceof BankStatementFileError && e.code === 'bank.invalidOfx',
    message,
  );

test('an OFX file cut off in transit is refused whole, never partly read', () => {
  assert.equal(
    parseBankOfx(ofxFile(TXN(1) + TXN(2) + TXN(3), END)).lines.length,
    3,
  );
  // Cut inside the last transaction: three opened, two complete.
  invalidOfx(
    ofxFile(
      TXN(1) + TXN(2) + '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261103<TRN',
      '',
    ),
    'a file cut inside a transaction was partly imported',
  );
  // Cut right after a complete transaction: the list and the file never close.
  invalidOfx(
    ofxFile(TXN(1) + TXN(2), ''),
    'a file cut after a whole transaction was partly imported',
  );
  // A transaction opened that no rule can close is not silently dropped.
  invalidOfx(
    ofxFile(
      TXN(1) + TXN(2),
      '</BANKTRANLIST><STMTTRN><TRNAMT>9.00</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>',
    ),
    'an unread transaction was dropped',
  );
  // No currency named: refused, never assumed to be the account's.
  invalidOfx(
    Buffer.from(
      ofxFile(TXN(1), END).toString('utf8').replace('<CURDEF>CAD', ''),
    ),
    'an OFX file with no CURDEF was read',
  );
});

test('suggestions: exact single lines first, then exact sets; never a near sum', () => {
  const c = (n: number, amount: bigint, day = '2026-11-03') => ({
    entryId: `e${String(n)}`,
    lineNumber: 1,
    entryNumber: String(n),
    accountingDate: day,
    amount,
  });
  const found = suggestMatches(
    {
      amount: 30000n,
      postedOn: '2026-11-04',
      reference: null,
      description: 'Deposit',
    },
    [
      c(1, 10000n),
      c(2, 20000n),
      c(3, 30000n, '2026-11-01'),
      c(4, 29999n),
      c(5, 1n),
    ],
  );
  assert.deepEqual(
    found.map((s) => s.lines.map((l) => l.entryNumber)),
    [['3'], ['2', '1'], ['4', '5']],
  );
  assert.ok(found.every((s) => s.total === 30000n));
  // A withdrawal is matched by absolute amount; a reference naming an entry ranks it first.
  const ranked = suggestMatches(
    {
      amount: -500n,
      postedOn: '2026-11-04',
      reference: 'JE 7',
      description: '',
    },
    [c(6, 500n), c(7, 500n, '2026-10-30')],
  );
  assert.deepEqual(
    ranked.map((s) => s.lines[0]!.entryNumber),
    ['7', '6'],
  );
  assert.equal(ranked[0]!.referenceHit, true);
  assert.deepEqual(
    suggestMatches(
      {
        amount: 100n,
        postedOn: '2026-11-04',
        reference: null,
        description: '',
      },
      [c(8, 60n), c(9, 30n)],
    ),
    [],
  );
});
