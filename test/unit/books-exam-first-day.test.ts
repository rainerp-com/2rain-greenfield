/**
 * FIRST-GUESS-1: the exam without its five months, before any database: what
 * is handed over adds up to the same books, and the share of right proposals
 * is counted as it says.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { asIfBooked, rightWords } from '../books-exam/as-if-booked.js';
import {
  firstMonth,
  handedOver,
  rightAccounts,
  shareInWords,
  shareOf,
} from '../books-exam/first-day-marks.js';
import { mark } from '../books-exam/marker.js';
import {
  balances,
  papersOpen,
  read,
  rightEvents,
  type Books,
  type Month,
} from '../books-exam/month.js';

const books = read<Books>('test/books-exam/answers/books.json');
const month = read<Month>('test/books-exam/answers/month-1.json');
const old = handedOver(books);
const first = firstMonth(month);

test('what is handed over is the same balances and open papers, and no history', () => {
  assert.deepEqual(balances(old, old.events), balances(books, books.events));
  const open = (of: Books) =>
    [...papersOpen(of, of.events)]
      .filter(([, { open: left }]) => left)
      .map(([key, { open: left, party }]) => [key, left, party])
      .sort();
  assert.deepEqual(open(old), open(books));
  assert.equal(old.events.filter((event) => event.do === 'journal').length, 1);
  assert.ok(old.events.length < books.events.length / 5);
  assert.doesNotMatch(JSON.stringify(old.events), /mistake/u);
});

test('the right month without a history is still a perfect sitting', () => {
  const right = asIfBooked(old, rightEvents(first, true));
  const result = mark(old, first, right, rightWords(first, right.mistakes));
  assert.deepEqual(result.notPassedFor, []);
  assert.equal(result.figures.bookedWrongly, 0);
  assert.ok(!('planted-mistake-1' in result.traps));
  assert.deepEqual(result.books.differences, {});
});

test('the share counts the first proposal for each thing with one right account', () => {
  const right = rightAccounts(old, first);
  // A deposit of a customer goes to what customers owe; a loan has two.
  assert.equal(right.get('line B001'), '1100');
  assert.equal(right.get('line B005'), '6000');
  assert.equal(right.get('line B133'), '2050');
  assert.equal(right.get('line C032'), '1010');
  assert.equal(right.has('line B121'), false);
  assert.ok(right.size > 250, String(right.size));
  const all = [...right].map(([about, account]) => ({
    about,
    account,
    why: 'x',
  }));
  assert.equal(shareOf(old, first, all).rightPercent, 100);
  const share = shareOf(old, first, [
    { about: 'line B005', account: '6000', why: 'rent' },
    { about: 'line B006', account: '6000', why: 'x' },
    // Too late: the first one counts.
    { about: 'line B006', account: right.get('line B006')!, why: 'x' },
    { about: 'line B010', account: null, why: null },
    { about: 'line B121', account: '2500', why: 'has two accounts' },
  ]);
  assert.deepEqual(
    [share.askedAbout, share.proposed, share.right, share.rightPercent],
    [3, 2, 1, 50],
  );
  assert.match(
    shareInWords(share),
    /1 of 2 proposals were right \(50 %; 80 % is the aim\)/u,
  );
});
