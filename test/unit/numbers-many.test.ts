// unit-suite: unit
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderSeries } from '../../apps/web/src/control-semantics.js';
import {
  amountBesideNumbers,
  listedNumbersWords,
  numberSeries,
  readNumbers,
  submittedNumbers,
  typedNumbers,
} from '../../apps/web/src/stock-numbers.js';

const series = (first: string, count: string) => {
  const read = numberSeries(first, count);
  return 'numbers' in read ? read.numbers : read.problem;
};

test('NUMBERS-MANY-1: a first number and how many are counted on, never guessed', () => {
  assert.deepEqual(series('F-001', '5'), [
    'F-001',
    'F-002',
    'F-003',
    'F-004',
    'F-005',
  ]);
  assert.deepEqual(series('F-98', '4'), ['F-98', 'F-99', 'F-100', 'F-101']);
  assert.deepEqual(series('2026/0099', '2'), ['2026/0099', '2026/0100']);
  // Longer than a number JavaScript counts exactly.
  assert.deepEqual(series('99999999999999999998', '3'), [
    '99999999999999999998',
    '99999999999999999999',
    '100000000000000000000',
  ]);
  assert.deepEqual(series('A-7B', '1'), ['A-7B']);
  assert.match(series('A-7B', '2') as string, /does not end in a digit/u);
  assert.match(series('F-1', '0') as string, /how many/u);
  assert.match(series('F-1', '2.5') as string, /how many/u);
  assert.match(series('F-1', '') as string, /how many/u);
  assert.match(series('', '5') as string, /first number/u);
  assert.match(series('F-1', '201') as string, /at most 200 numbers/u);
  assert.equal((series('F-1', '200') as string[]).length, 200);
  assert.deepEqual(series('', ''), []);
});

test('NUMBERS-MANY-1: pasted and counted numbers are one list against the quantity', () => {
  const sent = { k: 'F-009\r\nF-010', 'k+first': 'F-001', 'k+count': '3' };
  const read = typedNumbers('k', sent);
  assert.ok('text' in read);
  assert.equal(submittedNumbers('k', sent), read.text);
  const against = (text: string, quantity: string) => {
    const said = readNumbers(text, 'unit', quantity);
    return 'entries' in said
      ? said.entries.map(({ number }) => number).join(' ')
      : said.problem;
  };
  assert.equal(against(read.text, '5'), 'F-009 F-010 F-001 F-002 F-003');
  assert.match(against(read.text, '6'), /add up to 5, and the quantity is 6/u);
  assert.match(against(read.text, '4'), /add up to 5, and the quantity is 4/u);
  assert.equal(against('F-001\nf-001', '2'), 'Number f-001 is here twice.');
  // A series that cannot be counted leaves what was typed as it was.
  assert.ok('problem' in typedNumbers('k', { k: 'X', 'k+first': 'Y' }));
  assert.equal(submittedNumbers('k', { k: 'X', 'k+first': 'Y' }), 'X');
});

test('NUMBERS-MANY-1: the two boxes are named after their line and escaped', () => {
  const html = renderSeries('a"b', 'Line 1');
  assert.match(html, /name="a&quot;b\+first"/u);
  assert.match(html, /aria-label="Line 1, how many"/u);
});

test('NUMBERS-MANY-1: what stays behind is said, and an amount is never multiplied', () => {
  const five = numberSeries('F-1', '2');
  assert.ok('numbers' in five);
  const entries = five.numbers.map((number) => ({ number, quantity: '1' }));
  assert.match(
    listedNumbersWords(entries, false),
    /^2 numbers: F-1, F-2\. .*with what else this line says\.$/u,
  );
  assert.match(
    listedNumbersWords(entries, true),
    /A value of this line that you may not see stays on the first of them only\.$/u,
  );
  // One number is one line: nothing stays behind.
  assert.doesNotMatch(listedNumbersWords(entries.slice(0, 1), true), /see/u);
  assert.match(
    amountBesideNumbers('Freight', '100', 5),
    /also says Freight 100, and it would stand on each of the 5 lines/u,
  );
});
