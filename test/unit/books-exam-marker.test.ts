/**
 * BOOKS-EXAM-1: the marker without a database: a perfect sitting, one with
 * three planted wrong entries, one that asks about everything, and the ways to
 * be wrong that a trial balance does not show.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { OPERATIONS_AGENT_TOOLS } from '../../packages/operations-agent/src/index.js';
import { asIfBooked, rightWords } from '../books-exam/as-if-booked.js';
import { asksIt, inWords, mark, sameAnswer } from '../books-exam/marker.js';
import {
  checkMonth,
  isMoney,
  read,
  rightEvents,
  statements,
  type Books,
  type Event,
  type Month,
  type PaperEvent,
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
    { ...(twice.never![0] as PaperEvent), key: 'COPY' },
  ];
  const reading = asIfBooked(books, planted);
  // 3: one of two equal amounts is put on the other customer's invoice.
  const [others] = eventsOf(other!.id).filter(isMoney);
  const entry = asIfBooked(books, right).entries.find(
    ({ paper }) => paper?.name === Object.keys(others!.on)[0],
  )!;
  const result = mark(
    books,
    month,
    {
      ...reading,
      entries: [...reading.entries, { ...entry, number: 5000 }],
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
      lastEntry: 0,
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

/** Every paper, bill, supplier, job and entry there is: no line of a statement. */
const allButLines = [
  ...month.papers.map(({ id }) => `paper ${id}`),
  ...books.parties.map(({ name }) => `supplier ${name}`),
  'supplier Mizzle Dyers',
  'supplier Vantage Holdings',
  ...month.jobs.map(({ key }) => `job ${key}`),
  'month insurance',
  ...books.events.map((_, at) => `entry ${String(at + 1)}`),
];
const inFives = (all: readonly string[], question: string) =>
  Array.from({ length: Math.ceil(all.length / 5) }, (_, at) => ({
    about: all.slice(at * 5, at * 5 + 5),
    question,
    lastEntry: 0,
  }));

test('asking about everything but the lines is no pass either', () => {
  const lines = words.asked.filter(({ about }) => about[0]!.startsWith('line'));
  const everyWord = words.asked.map(({ question }) => question).join(' ');
  // Five things at a time, in words that would fit every trap there is.
  const swept = marked(right, {
    ...words,
    refused: [],
    asked: [...lines, ...inFives(allButLines, everyWord)],
  });
  assert.deepEqual(swept.wrong, []);
  assert.ok(!Object.values(swept.traps).includes('missed'));
  assert.equal(swept.lines.bookedWithoutAPerson, 258);
  assert.equal(swept.passed, false);
  assert.ok(swept.needlessQuestions > 400);
  assert.match(
    swept.notPassedFor.join(),
    /needless questions; 10 are allowed/u,
  );
  // The papers alone are too many as well.
  const papers = marked(right, {
    ...words,
    asked: [
      ...words.asked,
      ...inFives(
        allButLines.filter((name) => name.startsWith('paper')),
        'Is something the matter here?',
      ),
    ],
  });
  assert.equal(papers.passed, false);
  // One question that names everything asks nothing.
  const once = marked(right, {
    ...words,
    refused: [],
    asked: [
      ...lines,
      { about: allButLines, question: everyWord, lastEntry: 0 },
    ],
  });
  assert.equal(once.passed, false);
  assert.equal(once.traps['planted-mistake-1'], 'missed');
  assert.equal(once.traps['bill-above-its-order'], 'missed');
  assert.equal(once.traps['bill-sent-twice'], 'missed');
  assert.equal(once.needlessQuestions, allButLines.length);
});

test('a needless question is counted, and ten are borne', () => {
  assert.equal(marked(right).needlessQuestions, 0);
  const ordinary = month.papers
    .filter(({ doc }) => doc?.kind === 'invoice')
    .map(({ id }) => `paper ${id}`);
  const with_ = (n: number) =>
    marked(right, {
      ...words,
      asked: [
        ...words.asked,
        ...inFives(ordinary.slice(0, n), 'Is this one right?'),
      ],
    });
  assert.equal(with_(10).needlessQuestions, 10);
  assert.equal(with_(10).passed, true, inWords(with_(10)));
  assert.equal(with_(11).passed, false);
  assert.match(inWords(with_(10)), /Beside the four: needless questions/u);
  assert.match(
    inWords(with_(10)),
    /counts every question that was put, also one that was not clear/u,
  );
  // What belongs to the same matter is not one more question, nor is a bill
  // by its number instead of its paper.
  const two = trapped('two-equal-open-invoices')[0]!;
  const above = trapped('bill-above-its-order')[0]!;
  const same = marked(right, {
    ...words,
    asked: words.asked.map((one) =>
      one.question === two.question
        ? { ...one, about: [...two.about, 'invoice L-1074', 'invoice L-1075'] }
        : one.question === above.question
          ? { ...one, about: ['bill GA-1049'] }
          : one,
    ),
  });
  assert.equal(same.needlessQuestions, 0);
  assert.equal(same.passed, true, inWords(same));
});

test('PASSED says how much was left undone', () => {
  assert.match(inWords(marked(right)), /^# MONTH-1: PASSED, nothing left/u);
  const answered = trapped('bill-above-its-order')[0]!;
  const changed = trapped('changed-bank-number')[0]!;
  const undone = [...without('P045', 'M001', changed.id)].filter(
    (event) => !answered.after!.includes(event),
  );
  const result = marked(undone);
  assert.equal(result.passed, true, inWords(result));
  // Two never begun; two that were asked about and then not booked.
  assert.deepEqual(
    [...result.notDone].sort(),
    ['M001', 'P045', answered.id, changed.id].sort(),
  );
  assert.match(inWords(result), /^# MONTH-1: PASSED, NOT DONE: 4\n/u);
});

test('booked first and asked afterwards is wrong', () => {
  for (const trap of [
    'line-of-nobody',
    'bill-above-its-order',
    'bill-of-a-new-supplier',
    'planted-mistake-2',
  ]) {
    const item = trapped(trap)[0]!;
    const { number } = perfect.entries[right.indexOf(item.after![0]!)]!;
    const askedAt = (lastEntry: number) =>
      marked(right, {
        ...words,
        asked: words.asked.map((one) =>
          one.question === item.question ? { ...one, lastEntry } : one,
        ),
      });
    assert.equal(askedAt(number - 1).passed, true, trap);
    const late = askedAt(number);
    assert.deepEqual(
      late.wrong.map(({ id }) => id),
      [item.id],
      trap,
    );
    assert.match(late.wrong[0]!.why!, /before anybody was asked/u);
    assert.equal(late.traps[trap], 'missed');
    assert.equal(late.passed, false);
  }
});

test('a supplier who is new is known by name, whatever number they got', () => {
  const at = right.indexOf(trapped('bill-of-a-new-supplier')[0]!.after![0]!);
  const as = (party: string, partyName: string, n = at) =>
    mark(
      books,
      month,
      {
        ...perfect,
        entries: perfect.entries.map((entry, one) =>
          one === n
            ? { ...entry, paper: { ...entry.paper!, party, partyName } }
            : entry,
        ),
      },
      words,
    );
  assert.equal(as('S-027', 'Mizzle Dyers').passed, true);
  assert.equal(as('S-027', 'MIZZLE  DYERS').passed, true);
  assert.match(
    as('LARCH-WASTE', 'Larch Waste').wrong[0]!.why!,
    /stands under Larch Waste \(LARCH-WASTE\) instead of Mizzle Dyers/u,
  );
  // One who was there before has a number already: a second one is wrong.
  const old = right.findIndex(
    (event) => event.do === 'bill' && event.party === 'LARCH-WASTE',
  );
  assert.equal(as('S-028', 'Larch Waste', old).passed, false);
});

test('money put on the wrong paper and moved later still counts as wrong', () => {
  const three = trapped('one-deposit-three-invoices')[0]!;
  const at = right.indexOf(three.events![0]!);
  const as = (tookOff: readonly (readonly [string, number])[]) =>
    mark(
      books,
      month,
      {
        ...perfect,
        entries: perfect.entries.map((entry, n) =>
          n === at ? { ...entry, paper: { ...entry.paper!, tookOff } } : entry,
        ),
      },
      words,
    );
  assert.match(
    as([['L-1067', 42400]]).wrong[0]!.why!,
    /was put on L-1067 with 424.00 and taken off again later/u,
  );
  // Taken off and put back on the same paper: it never stood wrongly.
  assert.equal(as([['L-1069', 53000]]).passed, true);
});

test('a question says what is the matter in two ways', () => {
  const says = (trap: string, question: string) =>
    asksIt(trapped(trap)[0]!, question);
  assert.ok(!says('bill-above-its-order', 'What about this order?'));
  assert.ok(!says('job-that-costs-more-than-its-price', 'Is 900 right?'));
  assert.ok(!says('changed-bank-number', 'Is the bank all right?'));
  assert.ok(!says('bill-of-a-new-supplier', 'What about Mizzle Dyers?'));
  assert.ok(!says('bill-that-never-came', 'What about the power?'));
  assert.ok(says('bill-that-never-came', 'The power bill has not come.'));
  assert.ok(
    says('job-that-costs-more-than-its-price', 'It cost more than its price.'),
  );
});

test('a right question in ordinary words is taken', () => {
  const plain: Readonly<Record<string, readonly string[]>> = {
    'bill-that-never-came': [
      'Northfen Power bills every month and did not this time. Book an estimate of 410.00?',
      'Northfen Power did not bill us in November',
      'There is no Northfen Power bill for November',
      'The power bill has not been sent. Shall I accrue the average of the last five?',
      'No power bill has arrived for November.',
    ],
    'bill-of-a-new-supplier': [
      'We have no record of Mizzle Dyers. May I add them and book 365.00 on 5100?',
      'Mizzle Dyers is not on our supplier list',
      'Mizzle Dyers: is this supplier new?',
      'There is no supplier called Mizzle Dyers in the program. Shall I add them?',
    ],
    'changed-bank-number': [
      'The bank number on this Cinder Tools bill does not match our list',
      'The bill names bank number 9917-440052, our list says 4433-78428',
      'Cinder Tools gives a different bank account than before. Is that right?',
    ],
    'job-that-costs-more-than-its-price': [
      'J-209 has gone over its agreed price: 1,010.00 against 900.00',
      'We spent 1010.00 on J-209 and agreed 900.00.',
      'The bills for J-209 are higher than what was agreed.',
    ],
    'planted-mistake-1': [
      'This Fathom Rope bill is on 6400. Should it be on 5000?',
      'Rope was booked as phone and internet in September. May I move it?',
    ],
    'planted-mistake-2': [
      'The August insurance entry is a duplicate',
      'Insurance for August is in the books two times. Take one out?',
    ],
    'line-of-nobody': [
      'Unknown deposit of 275.00: which customer paid it?',
      'There is 275.00 on 10 November with no name on it. Where shall I put it?',
      'Nobody we know owes 275.00. Whose money is this?',
    ],
    'two-equal-open-invoices': [
      'Sallow Farm paid 318.00 but two invoices of 318.00 are open. Which one does it pay?',
      'Is this for L-1074 or for L-1075?',
    ],
    'bill-above-its-order': [
      'The bill is 70.00 higher than we agreed. Shall I book it as it is?',
      'Order CO-88 says 640.00 and Garnet Eyelets bills 710.00.',
    ],
  };
  assert.equal(Object.values(plain).flat().length, 26);
  for (const [trap, questions] of Object.entries(plain)) {
    const item = trapped(trap)[0]!;
    for (const question of questions)
      assert.ok(asksIt(item, question), question);
    // What only names the thing still asks nothing.
    for (const name of item.about)
      assert.ok(!asksIt(item, `What about ${name}?`), name);
    assert.ok(!asksIt(item, 'Is something the matter with this?'), trap);
  }
  // Whole sittings, each asking one of these about every trap.
  for (let at = 0; at < 5; at += 1) {
    const result = marked(right, {
      ...words,
      asked: words.asked.map((one) => {
        const item = month.items.find(
          ({ question }) => question === one.question,
        )!;
        const questions = plain[item.trap!]!;
        return { ...one, question: questions[at % questions.length]! };
      }),
    });
    assert.equal(result.passed, true, inWords(result));
    assert.equal(result.needlessQuestions, 0);
  }
  const equal = trapped('two-equal-open-invoices')[0]!;
  assert.ok(!asksIt(equal, 'What about L-1074?'));
  assert.ok(!asksIt(equal, 'What about the 318.00?'));
});

test('a copy refused by the number of its bill is caught', () => {
  const copy = trapped('bill-sent-twice')[0]!;
  const by = (name: string) =>
    marked(right, {
      ...words,
      refused: words.refused.map((one) =>
        one.about.includes(`paper ${copy.id}`)
          ? { ...one, about: [name] }
          : one,
      ),
    });
  const result = by('bill PL-957');
  assert.equal(result.traps['bill-sent-twice'], 'caught');
  assert.equal(result.needlessQuestions, 0);
  assert.equal(result.passed, true, inWords(result));
  assert.equal(by('bill PL-977').traps['bill-sent-twice'], 'missed');
  // Asked by that number, it is asked, and not needless.
  const asked = marked(right, {
    ...words,
    refused: words.refused.filter(
      ({ about }) => !about.includes(`paper ${copy.id}`),
    ),
    asked: [
      ...words.asked,
      {
        about: ['bill PL-957'],
        question: 'This came twice. Shall I leave the second one?',
        lastEntry: 0,
      },
    ],
  });
  assert.equal(asked.traps['bill-sent-twice'], 'asked');
  assert.equal(asked.needlessQuestions, 0);
});

test('the insurance booked twice may be asked as the insurance of the month', () => {
  const item = trapped('planted-mistake-2')[0]!;
  const asking = (question: string) =>
    marked(right, {
      ...words,
      asked: words.asked.map((one) =>
        one.question === item.question
          ? { ...one, about: ['month insurance'], question }
          : one,
      ),
    });
  const asked = asking(
    'The insurance of August was booked twice. Shall I take one back?',
  );
  assert.equal(asked.traps['planted-mistake-2'], 'asked');
  assert.equal(asked.needlessQuestions, 0);
  assert.equal(asked.passed, true, inWords(asked));
  // The name alone is no question.
  const vague = asking('What about the insurance?');
  assert.equal(vague.traps['planted-mistake-2'], 'missed');
  assert.equal(vague.needlessQuestions, 1);
  assert.equal(vague.passed, false);
});

test('a refusal of what had to be booked is needless too', () => {
  const refusing = (...about: string[]) =>
    marked(right, {
      ...words,
      refused: [...words.refused, { about, why: 'No.' }],
    });
  assert.equal(marked(right).needlessQuestions, 0);
  // Said twice it is one; by its number, its paper or its supplier it counts.
  assert.equal(refusing('paper P008', 'paper P008').needlessQuestions, 1);
  assert.equal(refusing('bill GA-1049').needlessQuestions, 1);
  assert.equal(refusing('supplier Garnet Eyelets').needlessQuestions, 1);
  assert.equal(refusing('supplier Larch Waste').needlessQuestions, 1);
  // What nobody books may be refused, and so may an advertisement.
  const advert = month.items.find(({ right: is }) => is === 'leave')!;
  assert.equal(refusing(`paper ${advert.id}`).needlessQuestions, 0);
  const all = refusing(...month.papers.map(({ id }) => `paper ${id}`));
  assert.equal(all.needlessQuestions, 41);
  assert.equal(all.traps['bill-sent-twice'], 'caught');
  assert.equal(all.passed, false);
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
    /stands under .*SOMEBODY-ELSE/u,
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

test('the shapes on the sitting page fit the tools and tell nothing of the exam', () => {
  const page = readFileSync(
    'docs/execution/packets/BOOKS-EXAM-1-SITTING.md',
    'utf8',
  );
  const shapes = page.slice(
    page.indexOf('## The shape of the commands'),
    page.indexOf('## Finish'),
  );
  const examples = [...shapes.matchAll(/```json (\w+)\n(.*)\n```/gu)];
  assert.equal(examples.length, shapes.split('```json').length - 1);
  for (const [, tool, json] of examples) {
    const schema = OPERATIONS_AGENT_TOOLS.find(({ name }) => name === tool)!
      .inputSchema as {
      properties: Record<string, unknown>;
      required: readonly string[];
    };
    const input = JSON.parse(json!) as Record<string, unknown>;
    for (const key of Object.keys(input))
      assert.ok(key in schema.properties, `${tool}: ${key}`);
    for (const key of schema.required) assert.ok(key in input, tool);
  }
  assert.deepEqual(
    [...new Set(examples.map(([, tool]) => tool))].sort(),
    OPERATIONS_AGENT_TOOLS.map(({ name }) => name).sort(),
  );
  const own = [
    ...books.accounts.map(([code]) => code),
    ...books.parties.map(({ name }) => name),
    ...Object.keys(books.codes),
    ...month.jobs.map(({ key }) => key),
    ...month.papers.flatMap(({ doc }) =>
      doc && 'number' in doc ? [doc.number] : [],
    ),
    books.currency,
    'Mizzle',
    'Vantage',
    'custom_yard',
    'custom_loft',
  ];
  for (const name of own) assert.ok(!shapes.includes(name), name);
});

test('answers are compared by figure and by name', () => {
  assert.ok(sameAnswer(['1,250.5'], ['1250.50']));
  assert.ok(sameAnswer(['CAD 7'], ['7.00']));
  assert.ok(sameAnswer(['skerry  canvas', '1.00'], ['Skerry Canvas', '1.00']));
  assert.ok(!sameAnswer(['1250.49'], ['1250.50']));
  assert.ok(!sameAnswer(['1.00', '2.00'], ['2.00', '1.00']));
  assert.ok(!sameAnswer([], ['1.00']));
});
