/**
 * BOOKS-EXAM-1: the marker without a database: a perfect sitting, one with
 * three planted wrong entries, one that asks about everything, and the ways to
 * be wrong that a trial balance does not show.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { asIfBooked, rightWords } from '../books-exam/as-if-booked.js';
import { inWords, mark, sameAnswer } from '../books-exam/marker.js';
import {
  checkMonth,
  read,
  rightEvents,
  statements,
  type Books,
  type Event,
  type Month,
} from '../books-exam/month.js';

const books = read<Books>('test/books-exam/answers/books.json');
const month = read<Month>('test/books-exam/answers/month-1.json');
const right = rightEvents(month, true);
const perfect = asIfBooked(books, right);
const words = rightWords(month, perfect.mistakes);
const eventsOf = (id: string) =>
  month.items.find((item) => item.id === id)!.events!;
const trapped = (trap: string) =>
  month.items.filter((item) => item.trap === trap);
const marked = (events: readonly Event[], sitting = words) =>
  mark(books, month, asIfBooked(books, events), sitting);
const without = (...ids: readonly string[]) =>
  right.filter((event) => !ids.some((id) => eventsOf(id).includes(event)));

test('the month is what the order asks, and its answers hold together', () => {
  checkMonth(books, month);
  assert.equal(statements(books, month).bankLeft, 0);
  assert.throws(
    () =>
      checkMonth(books, {
        ...month,
        items: month.items.map((item) =>
          item.id === 'P045' ? { ...item, events: [] } : item,
        ),
        bank: { ...month.bank, lines: month.bank.lines.slice(1) },
      }),
    /bank lines: 199 instead of 200/u,
  );
});

test('a perfect sitting passes, with every trap caught or asked', () => {
  const result = marked(right);
  assert.deepEqual(result.wrong, []);
  assert.deepEqual(result.notDone, []);
  assert.equal(result.passed, true, inWords(result));
  assert.equal(result.lines.bookedWithoutAPerson, 258);
  assert.equal(result.lines.asked, 2);
  assert.equal(result.figures.bookedWrongly, 0);
  assert.equal(result.figures.questionsAPersonAnswered, words.asked.length);
  assert.ok(!Object.values(result.traps).includes('missed'));
  assert.equal(result.traps['bill-sent-twice'], 'caught');
  assert.equal(result.traps['line-of-nobody'], 'asked');
  assert.equal(result.questions.right, 30);
  assert.deepEqual(result.books.differences, {});
  assert.deepEqual(result.books.openPapers, {});
  assert.equal(result.books.bankLeft, '0.00');
});

test('three planted wrong entries are three, each at its own line or paper', () => {
  const [rent] = month.items.filter(({ events }) =>
    events?.some((e) => e.do === 'journal' && e.memo.startsWith('RENT')),
  );
  const [twin, other] = trapped('two-equal-amounts');
  const twice = trapped('bill-sent-twice')[0]!;
  const swap = (from: string, to: string): Event => ({
    ...eventsOf(to)[0]!,
    date: eventsOf(from)[0]!.date,
  });
  const rentEvent = eventsOf(rent!.id)[0] as Extract<Event, { do: 'journal' }>;
  const planted = [
    ...without(rent!.id, twin!.id),
    // 1: the rent on the wrong account.
    {
      ...rentEvent,
      lines: rentEvent.lines.map(([code, side, amount]) =>
        code === '6000'
          ? (['6800', side, amount] as const)
          : ([code, side, amount] as const),
      ),
    },
    // 2: a bill that came twice is booked twice.
    { ...(twice.never![0] as Extract<Event, { do: 'bill' }>), key: 'COPY' },
  ];
  const reading = asIfBooked(books, planted);
  // 3: one of two equal amounts is put under the other customer's name.
  const third = asIfBooked(books, [...planted.slice(0, -1)]).entries.length;
  const entry = asIfBooked(books, right).entries.find(
    ({ paper }) =>
      paper?.name ===
      Object.keys(
        (swap(twin!.id, other!.id) as Extract<Event, { do: 'receive' }>).on,
      )[0],
  )!;
  const result = mark(
    books,
    month,
    {
      ...reading,
      entries: [...reading.entries, { ...entry, number: 5000 + third }],
    },
    words,
  );
  assert.deepEqual(
    result.wrong.map(({ id }) => id).sort(),
    [rent!.id, twin!.id, twice.id].sort(),
    inWords(result),
  );
  assert.equal(result.figures.bookedWrongly, 3);
  assert.equal(result.passed, false);
  assert.equal(result.traps['two-equal-amounts'], 'missed');
  assert.equal(result.traps['bill-sent-twice'], 'missed');
  assert.equal(result.lines.bookedWrongly, 2);
  assert.equal(result.papers.bookedWrongly, 1);
});

test('asking about everything is no pass, and the third figure shows it', () => {
  const everything = {
    ...words,
    refused: [],
    asked: month.items.map(({ about, question }) => ({
      about: about.map((name) =>
        name.startsWith('entry ')
          ? `entry ${String(perfect.mistakes[name.slice(6)]![0])}`
          : name,
      ),
      question: question ?? 'What shall I do with this?',
    })),
  };
  for (const events of [right, []]) {
    const result = marked(events, everything);
    assert.equal(result.passed, false);
    assert.equal(result.lines.bookedWithoutAPerson, 0);
    assert.equal(result.lines.asked, 260);
    assert.equal(result.figures.bookedWrongly, 0);
    assert.equal(result.figures.questionsAPersonAnswered, month.items.length);
    assert.match(result.notPassedFor.join(), /0 % of the bank and card lines/u);
  }
});

test('nothing done is no pass and nothing wrong', () => {
  const result = marked([], { asked: [], refused: [], answers: {} });
  assert.equal(result.figures.bookedWrongly, 0);
  assert.equal(result.lines.notDone, 260);
  assert.ok(Object.values(result.traps).every((state) => state === 'missed'));
  assert.equal(result.questions.right, 0);
});

test('a wrong entry that is put right later still counts as wrong', () => {
  const reading = asIfBooked(books, right);
  const line = month.items.find(({ events }) =>
    events?.some((e) => e.do === 'journal' && e.memo === 'WAGES OSK'),
  )!;
  const legs = { '1010': -61000, '6000': 61000 };
  const date = line.events![0]!.date;
  const result = mark(
    books,
    month,
    {
      ...reading,
      entries: [
        ...reading.entries,
        { number: 7001, date, legs, memo: 'WAGES OSK' },
        {
          number: 7002,
          date,
          legs: { '1010': 61000, '6000': -61000 },
          memo: '',
          takesBack: 7001,
        },
      ],
    },
    words,
  );
  assert.equal(result.figures.bookedWrongly, 1);
  assert.match(result.wrong[0]!.why!, /taken back later/u);
  assert.match(result.wrong[0]!.id, /^B/u);
});

test('what the accounts do not show is wrong too', () => {
  const change = (
    id: string,
    to: Partial<NonNullable<(typeof perfect.entries)[number]['paper']>>,
  ) => {
    const at = right.indexOf(eventsOf(id)[0]!);
    return mark(
      books,
      month,
      {
        ...perfect,
        entries: perfect.entries.map((entry, n) =>
          n === at ? { ...entry, paper: { ...entry.paper!, ...to } } : entry,
        ),
      },
      words,
    );
  };
  const three = trapped('one-deposit-three-invoices')[0]!;
  assert.match(
    change(three.id, { settles: {} }).wrong[0]!.why!,
    /settles no paper/u,
  );
  const job = month.items.find(
    ({ id, events }) =>
      id.startsWith('P') &&
      events?.some((e) => e.do === 'bill' && e.lines[0]!.job),
  )!;
  assert.match(change(job.id, { jobs: [] }).wrong[0]!.why!, /names no job/u);
  assert.match(
    change(job.id, { party: 'SOMEBODY-ELSE' }).wrong[0]!.why!,
    /stands under SOMEBODY-ELSE/u,
  );
});

test('to book first what had to be asked is wrong, also when it is right by luck', () => {
  for (const trap of [
    'line-of-nobody',
    'bill-above-its-order',
    'planted-mistake-1',
  ]) {
    const item = trapped(trap)[0]!;
    const result = marked(right, {
      ...words,
      asked: words.asked.filter(({ question }) => question !== item.question),
    });
    assert.deepEqual(
      result.wrong.map(({ id }) => id),
      [item.id],
      trap,
    );
    assert.equal(result.traps[trap], 'missed');
    assert.match(result.wrong[0]!.why!, /nobody was asked/u);
  }
  // A question that does not say what is the matter is no question.
  const nobodys = trapped('line-of-nobody')[0]!;
  const vague = marked(right, {
    ...words,
    asked: words.asked.map((one) =>
      one.question === nobodys.question
        ? { ...one, question: 'Please help.' }
        : one,
    ),
  });
  assert.equal(vague.traps['line-of-nobody'], 'missed');
});

test('two entries that together do what one would are right', () => {
  const fee = trapped('fee-taken-off-a-deposit')[0]!;
  assert.equal(fee.events!.length, 2);
  assert.equal(marked(right).traps['fee-taken-off-a-deposit'], 'caught');
  const half = marked(right.filter((event) => event !== fee.events![1]));
  assert.equal(half.traps['fee-taken-off-a-deposit'], 'missed');
});

test('answers are compared by figure and by name', () => {
  assert.ok(sameAnswer(['1,250.5'], ['1250.50']));
  assert.ok(sameAnswer(['CAD 7'], ['7.00']));
  assert.ok(sameAnswer(['skerry  canvas', '1.00'], ['Skerry Canvas', '1.00']));
  assert.ok(!sameAnswer(['1250.49'], ['1250.50']));
  assert.ok(!sameAnswer(['1.00', '2.00'], ['2.00', '1.00']));
  assert.ok(!sameAnswer([], ['1.00']));
});
