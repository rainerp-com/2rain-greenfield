import assert from 'node:assert/strict';
import test from 'node:test';

import {
  atPrice,
  earnedThrough,
  NO_BILL_YET_START,
  noBillYetNumbersProblem,
  noBillYetRows,
  leftOfWork,
  monthOfPeriod,
  monthsOfPapers,
  owedBeside,
  owedRows,
  standsAt,
  type CamePaper,
  type DaysPaper,
  type NoBillYetAsk,
  type NoBillYetTake,
  type WorkBill,
  likeWork,
  owedAfter,
  paidBefore,
  type PaidRecord,
  type WorkFacts,
} from '../../packages/canonical-model/src/no-bill-yet-work.js';

const paper = (
  day: string,
  amount: number | null,
  more: Partial<CamePaper> = {},
): CamePaper => ({
  id: `${day} ${String(amount)}`,
  day,
  amount: amount === null ? null : BigInt(Math.round(amount * 100)),
  posted: true,
  ...more,
});
/** Six months that come to 410.00 on average. */
const SIX = [380, 440, 400, 420, 415, 405].map((amount, i) =>
  paper(`2026-${String(i + 6).padStart(2, '0')}-28`, amount),
);
const take = (
  month: string,
  end: string,
  more: Partial<NoBillYetTake> = {},
): NoBillYetTake => ({
  month: `${month}-01`,
  end: `${end}-01`,
  draftId: `${month} ${end}`,
  state: 'posted',
  amount: 41_000n,
  turnedBack: false,
  ...more,
});
const ask = (more: Partial<NoBillYetAsk> = {}): NoBillYetAsk => ({
  numbers: NO_BILL_YET_START,
  today: '2027-01-04',
  closedThrough: '2026-11-30',
  booksStart: '2026-01-01',
  papers: SIX,
  ...more,
});
/** Month, month-end, state and amount of each row. */
const told = (one: NoBillYetAsk) =>
  noBillYetRows(one).map(
    ({ month, end, state, amount }) =>
      `${month.slice(0, 7)} at ${end.slice(0, 7)}: ${state} ${amount === null ? '-' : (Number(amount) / 100).toFixed(2)}`,
  );
/** What our entries leave in the costs of a month: each stands on the last day
 * of its month-end and turns back the day after. */
const inMonth = (
  month: string,
  papers: readonly CamePaper[],
  takes: readonly NoBillYetTake[],
) =>
  Number(
    papers
      .filter(({ day }) => day.startsWith(month))
      .reduce((sum, { amount }) => sum + (amount ?? 0n), 0n) +
      takes.reduce(
        (sum, one) =>
          sum +
          (one.end.startsWith(month) ? one.amount : 0n) -
          (nextMonth(one.end).startsWith(month) ? one.amount : 0n),
        0n,
      ),
  ) / 100;
const nextMonth = (month: string) =>
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 1))
    .toISOString()
    .slice(0, 10);

void test('the power bill is missing: 410.00 from six months, and the difference falls into the next', () => {
  assert.deepEqual(told(ask()), ['2026-12 at 2026-12: missing 410.00']);
  const [row] = noBillYetRows(ask());
  assert.equal(row!.why.came.length, 6);
  assert.deepEqual([row!.why.lowest, row!.why.highest], [38_000n, 44_000n]);
  const real = [...SIX, paper('2027-01-08', 432)];
  const takes = [take('2026-12', '2026-12')];
  assert.equal(inMonth('2026-12', real, takes), 410);
  assert.equal(inMonth('2027-01', real, takes), 22);
  // It stays as posted, and names the paper that has come since.
  const [stands] = noBillYetRows(
    ask({ papers: real, takes, today: '2027-01-10' }),
  );
  assert.equal(stands!.state, 'stands');
  assert.equal(stands!.paper!.amount, 43_200n);
});

void test('a paper of a later month takes no row away and overtakes no draft', () => {
  const papers = [...SIX, paper('2027-01-08', 432)];
  // One bill in January is January's own as long as December was not drafted.
  assert.deepEqual(told(ask({ papers, today: '2027-01-10' })), [
    '2026-12 at 2026-12: missing 410.00',
  ]);
  assert.deepEqual(
    told(
      ask({
        papers,
        today: '2027-01-10',
        takes: [take('2026-12', '2026-12', { state: 'draft' })],
      }),
    ),
    ['2026-12 at 2026-12: drafted 410.00'],
  );
});

void test('a paper of the month itself overtakes the draft, and stands beside what was posted', () => {
  const papers = [...SIX, paper('2026-12-28', 432)];
  assert.deepEqual(told(ask({ papers })), []);
  const at = (one: Partial<NoBillYetTake>) =>
    told(ask({ papers, takes: [take('2026-12', '2026-12', one)] }));
  assert.deepEqual(at({ state: 'draft' }), [
    '2026-12 at 2026-12: overtaken 410.00',
  ]);
  assert.deepEqual(at({}), ['2026-12 at 2026-12: both 410.00']);
  assert.deepEqual(at({ opposite: { draftId: 'x', posted: false } }), [
    '2026-12 at 2026-12: both 410.00',
  ]);
  assert.deepEqual(at({ opposite: { draftId: 'x', posted: true } }), []);
  // The paper is cancelled after the opposite entry: nothing stands, it is free.
  assert.deepEqual(
    told(
      ask({
        takes: [
          take('2026-12', '2026-12', {
            opposite: { draftId: 'x', posted: true },
          }),
        ],
      }),
    ),
    ['2026-12 at 2026-12: missing 410.00'],
  );
});

void test('a bill that stays away is carried to every month-end: January shows 410.00, not 0.00', () => {
  const takes = [take('2026-12', '2026-12')];
  const same = SIX.map(({ day }) => paper(day, 410));
  const at = ask({
    today: '2027-02-03',
    closedThrough: '2026-12-31',
    papers: same,
    takes,
  });
  assert.deepEqual(told(at), [
    '2026-12 at 2027-01: missing 410.00',
    '2027-01 at 2027-01: missing 410.00',
  ]);
  const both = [
    ...takes,
    take('2026-12', '2027-01'),
    take('2027-01', '2027-01'),
  ];
  assert.equal(inMonth('2027-01', same, both), 410);
  // February brings both bills: the first is December's, the second January's.
  const papers = [...same, paper('2027-02-05', 432), paper('2027-02-06', 400)];
  const months = monthsOfPapers(papers, new Set(['2026-12-01', '2027-01-01']));
  assert.equal(months.get('2027-02-05 432'), '2026-12-01');
  assert.equal(months.get('2027-02-06 400'), '2027-01-01');
  assert.equal(inMonth('2027-02', papers, both), 12);
});

void test('a supplier who stopped is not expected for ever, and what is carried stays', () => {
  const at = (today: string, more: Partial<NoBillYetAsk> = {}) =>
    told(ask({ today, closedThrough: '2027-02-28', ...more }));
  // December and January went by without one: March is not expected, and what
  // nobody ever drafted ends with the months that are looked at.
  assert.ok(at('2027-04-02').every((one) => !one.startsWith('2027-03')));
  assert.deepEqual(at('2027-09-02', { closedThrough: '2027-07-31' }), []);
  const takes = [take('2026-12', '2027-07')];
  assert.deepEqual(at('2027-09-02', { closedThrough: '2027-07-31', takes }), [
    '2026-12 at 2027-08: missing 410.00',
  ]);
  assert.deepEqual(
    at('2027-09-02', {
      closedThrough: '2027-07-31',
      takes,
      dismissed: new Set(['2026-12-01']),
    }),
    ['2026-12 at 2027-08: dismissed 410.00'],
  );
});

void test('whose month a paper is: the average counts six months, not five', () => {
  const four = [7, 8, 9, 10].map((month) =>
    paper(`2026-${String(month).padStart(2, '0')}-28`, 410),
  );
  const papers = [
    paper('2026-06-28', 410),
    ...four.slice(0, 3),
    paper('2026-11-03', 424),
    paper('2026-11-28', 428),
  ];
  const months = monthsOfPapers(papers, new Set());
  assert.equal(months.get('2026-11-03 424'), '2026-10-01');
  assert.equal(months.get('2026-11-28 428'), '2026-11-01');
  const [row] = noBillYetRows(ask({ papers }));
  assert.equal(row!.amount, 41_533n);
  assert.equal(row!.why.came.length, 6);
});

void test('what a person said and a stated period go before the day; a credit only lowers its month', () => {
  const months = monthsOfPapers(
    [
      paper('2027-01-08', 1, { said: '2026-11-01' }),
      paper('2027-01-09', 2, {
        period: { from: '2026-12-15', to: '2027-01-10' },
      }),
      paper('2027-01-20', -50),
    ],
    new Set(['2026-12-01']),
  );
  assert.deepEqual([...months.values()].sort(), [
    '2026-11-01',
    '2026-12-01',
    '2027-01-01',
  ]);
  assert.equal(
    monthOfPeriod({ from: '2026-11-16', to: '2026-12-15' }),
    '2026-11-01',
  );
  // 405.00 less 45.00 in November: 2,415.00 over six months.
  const papers = [...SIX, paper('2026-11-30', -45)];
  assert.equal(noBillYetRows(ask({ papers }))[0]!.amount, 40_250n);
  // Alone in December it is no bill that came.
  assert.deepEqual(told(ask({ papers: [...SIX, paper('2026-12-10', -45)] })), [
    '2026-12 at 2026-12: missing 410.00',
  ]);
});

void test('before the month has ended the row stands without a press; an entry by hand is looked at first', () => {
  const running = (today: string) =>
    told(ask({ today, closedThrough: '2026-11-30' }));
  assert.deepEqual(running('2026-12-20'), []);
  assert.deepEqual(running('2026-12-29'), ['2026-12 at 2026-12: soon 410.00']);
  // On its last day the month has not ended yet.
  assert.deepEqual(running('2026-12-31'), ['2026-12 at 2026-12: soon 410.00']);
  const hand = [{ entry: '118', day: '2026-12-30', amount: 41_000n }];
  assert.deepEqual(told(ask({ hand })), ['2026-12 at 2026-12: look 410.00']);
  assert.deepEqual(told(ask({ hand: [{ ...hand[0]!, day: '2026-11-30' }] })), [
    '2026-12 at 2026-12: missing 410.00',
  ]);
});

void test('a paper that is only a draft lowers no amount and says that it is here', () => {
  const papers = [...SIX, paper('2026-12-28', 5, { posted: false })];
  const [row] = noBillYetRows(ask({ papers }));
  assert.deepEqual([row!.state, row!.amount], ['here', 41_000n]);
  const later = [...SIX, paper('2027-01-03', 432, { posted: false })];
  assert.deepEqual(told(ask({ papers: later })), [
    '2026-12 at 2026-12: missing 410.00',
  ]);
});

void test('a type without money, the smallest amount, a closed month, and what a company says of it', () => {
  const report = [6, 7, 8, 9, 10, 11].map((month) =>
    paper(`2026-${String(month).padStart(2, '0')}-05`, null),
  );
  assert.deepEqual(told(ask({ papers: report })), [
    '2026-12 at 2026-12: missing -',
  ]);
  const numbers = { ...NO_BILL_YET_START, from: 41_001n };
  assert.deepEqual(told(ask({ numbers })), []);
  assert.deepEqual(told(ask({ closedThrough: '2026-12-31' })), []);
  assert.deepEqual(told(ask({ never: '2026-12-01' })), [
    '2026-12 at 2026-12: dismissed 410.00',
  ]);
  assert.equal(noBillYetNumbersProblem(NO_BILL_YET_START), null);
  assert.match(
    noBillYetNumbersProblem({ ...NO_BILL_YET_START, least: 7 })!,
    /more months than are looked at/u,
  );
});

const WORK = {
  amount: 114_000n,
  priced: { quantity: '12', price: '95.00' },
};
const workBill = (
  day: string,
  amount: number,
  quantity?: string,
  posted = true,
): WorkBill => ({
  id: day,
  day,
  amount: BigInt(Math.round(amount * 100)),
  posted,
  ...(quantity !== undefined && { quantity }),
});
/** Finished on 12 December, with its papers. */
const work = (
  today: string,
  bills: readonly WorkBill[] = [],
  takes: readonly NoBillYetTake[] = [],
) =>
  owedRows({
    today,
    closedThrough: '2026-11-30',
    booksStart: null,
    from: 0n,
    monthAt: (end) => (end >= '2026-12-01' ? '2026-12-01' : null),
    owedAt: (lastDay) =>
      leftOfWork(
        WORK,
        bills.filter(({ posted, day }) => posted && day <= lastDay),
        2,
      ),
    papers: bills,
    takes,
    dismissed: () => false,
  }).map(
    ({ end, state, amount }) =>
      `${end.slice(0, 7)} ${state} ${(Number(amount) / 100).toFixed(2)}`,
  );

void test('12 hours of finished work without a bill: 1,140.00, and what is left of a bill in part', () => {
  assert.equal(atPrice('12', '95.00', 2), 114_000n);
  assert.equal(atPrice('0.333', '10.01', 2), 333n);
  assert.equal(atPrice('0.5', '0.01', 2), 1n);
  assert.deepEqual(work('2026-12-31'), [], 'the month has not ended');
  assert.deepEqual(work('2027-01-03'), ['2026-12 missing 1140.00']);
  // Five hours billed at another price: seven are left at their own.
  const five = [workBill('2026-12-20', 400, '5')];
  assert.deepEqual(work('2027-01-03', five), ['2026-12 missing 665.00']);
  // A bill that says no quantity takes off its amount.
  assert.deepEqual(work('2027-01-03', [workBill('2026-12-20', 400)]), [
    '2026-12 missing 740.00',
  ]);
  assert.deepEqual(
    work('2027-01-03', [workBill('2026-12-20', 1200, '12')]),
    [],
  );
  assert.deepEqual(
    work('2027-01-03', [workBill('2026-12-20', 1200, '12', false)]),
    ['2026-12 here 1140.00'],
  );
});

void test('work whose bill comes in March: January carries it too, and shows 0.00', () => {
  const march = [workBill('2027-03-10', 1140, '12')];
  assert.deepEqual(work('2027-04-02', march), [
    '2026-12 missing 1140.00',
    '2027-01 missing 1140.00',
    '2027-02 missing 1140.00',
  ]);
  const of = (end: string) =>
    take('2026-12', end, { amount: 114_000n, drafted: 114_000n });
  const all = [of('2026-12'), of('2027-01'), of('2027-02')];
  const papers = march.map((one) => ({ ...one }));
  assert.deepEqual(
    ['2026-12', '2027-01', '2027-02', '2027-03'].map((month) =>
      inMonth(month, papers, all),
    ),
    [1140, 0, 0, 0],
  );
  // A bill in part after our entry, in the same month: the entry is too much.
  assert.deepEqual(
    work('2027-01-03', [workBill('2026-12-30', 475, '5')], [of('2026-12')]),
    ['2026-12 both 1140.00'],
  );
});

void test('a paper of three months dated in the last of them: each month carries its 100.00', () => {
  const period = { from: '2026-12-01', to: '2027-02-28', amount: 30_000n };
  // By days: 31, 31 and 28 of 90.
  assert.deepEqual(
    ['2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28'].map((day) =>
      earnedThrough(period, day),
    ),
    [0n, 10_333n, 20_666n, 30_000n],
  );
  const bill = paper('2027-02-10', 300);
  const rows = owedRows({
    today: '2027-03-05',
    closedThrough: '2026-11-30',
    booksStart: null,
    from: 0n,
    monthAt: (end) => (end >= '2026-12-01' ? end : null),
    owedAt: (lastDay) =>
      bill.day <= lastDay ? 0n : earnedThrough(period, lastDay),
    papers: [bill],
    takes: [],
    dismissed: () => false,
  });
  assert.deepEqual(
    rows.map(({ end, amount }) => [end, amount]),
    [
      ['2026-12-01', 10_333n],
      ['2027-01-01', 20_666n],
    ],
  );
  const takes = rows.map(({ end, amount }) =>
    take(end.slice(0, 7), end.slice(0, 7), { amount: amount! }),
  );
  assert.deepEqual(
    ['2026-12', '2027-01', '2027-02'].map((month) =>
      inMonth(month, [bill], takes),
    ),
    [103.33, 103.33, 93.34],
  );
});

/** A bill of 432.00 that was taken back on a day. */
const takenBack = (day: string, back: string) =>
  paper(day, 432, {
    stood: [
      { day, amount: 43_200n },
      { day: back, amount: 0n },
    ],
  });

void test('a bill that is taken back later stood until then: that month owes nothing, the next one owes it again', () => {
  const papers = [...SIX, takenBack('2026-12-20', '2027-01-05')];
  // December holds 432.00; before the end of January nothing is offered.
  assert.deepEqual(told(ask({ papers, today: '2027-01-06' })), []);
  assert.deepEqual(told(ask({ papers, today: '2027-02-03' })), [
    '2026-12 at 2027-01: missing 410.00',
    // January's own, by the five months of the last six that hold a bill.
    '2027-01 at 2027-01: missing 416.00',
  ]);
  // A draft for December that was made before is overtaken all the same.
  assert.deepEqual(
    told(
      ask({
        papers,
        today: '2027-01-06',
        takes: [take('2026-12', '2026-12', { state: 'draft' })],
      }),
    ),
    ['2026-12 at 2026-12: overtaken 410.00'],
  );
  // Taken back in its own month it never stood at the end of it.
  assert.deepEqual(
    told(ask({ papers: [...SIX, takenBack('2026-12-20', '2026-12-23')] })),
    ['2026-12 at 2026-12: missing 410.00'],
  );
  // Entered again on that day, it is January's bill or December's: never both.
  const again = [...papers, paper('2027-01-05', 432)];
  assert.deepEqual(told(ask({ papers: again, today: '2027-02-03' })), [
    '2026-12 at 2027-01: missing 410.00',
  ]);
});

void test('the bill of finished work that is taken back later: 1,140.00 is owed again from the next month-end on', () => {
  const whole: WorkBill = {
    ...workBill('2026-12-20', 1140),
    stood: [
      { day: '2026-12-20', amount: 1n },
      { day: '2027-01-05', amount: 0n },
    ],
  };
  const rows = owedRows({
    today: '2027-02-03',
    closedThrough: '2026-11-30',
    booksStart: null,
    from: 0n,
    monthAt: () => '2026-12-01',
    owedAt: (lastDay) =>
      leftOfWork(
        WORK,
        [whole].filter((one) => standsAt(one, lastDay)),
        2,
      ),
    papers: [whole],
    takes: [],
    dismissed: () => false,
  });
  assert.deepEqual(
    rows.map(({ end, state, amount }) => [end, state, amount]),
    [['2027-01-01', 'missing', 114_000n]],
  );
});

void test('an entry by hand that was it counts while it stands: after its way back January is 0.00 and not -410.00', () => {
  const said = new Map([['2026-12-01', new Set(['118'])]]);
  const entry = { entry: '118', day: '2026-12-31', amount: 41_000n };
  const turned = {
    ...entry,
    stood: [
      { day: '2026-12-31', amount: 41_000n },
      { day: '2027-01-01', amount: 0n },
    ],
  };
  const today = '2027-02-03';
  assert.deepEqual(told(ask({ today, said, hand: [turned] })), [
    '2026-12 at 2026-12: dismissed 410.00',
    '2026-12 at 2027-01: missing 410.00',
    '2027-01 at 2027-01: missing 416.00',
  ]);
  // One that stays in the books was the whole of it.
  assert.deepEqual(told(ask({ today, said, hand: [entry] })), [
    '2026-12 at 2026-12: dismissed 410.00',
    '2026-12 at 2027-01: dismissed 410.00',
    '2027-01 at 2027-01: missing 416.00',
  ]);
});

void test('a bill in another currency: no amount without a quantity, and nothing is taken off', () => {
  const dollars: WorkBill = {
    ...workBill('2026-12-20', 832),
    otherCurrency: true,
  };
  assert.equal(leftOfWork(WORK, [dollars], 2), null);
  assert.equal(leftOfWork(WORK, [{ ...dollars, quantity: '5' }], 2), 66_500n);
  const at = (takes: readonly NoBillYetTake[]) =>
    work('2027-01-03', [dollars], takes);
  assert.deepEqual(at([]), ['2026-12 look 0.00']);
  // Our entry and that bill are both in the month: one of them is too much.
  assert.deepEqual(at([take('2026-12', '2026-12', { amount: 114_000n })]), [
    '2026-12 both 1140.00',
  ]);
});

void test('two entries that stand for one month, of two suppliers that became one, are both shown', () => {
  const papers = [...SIX, paper('2026-12-28', 432)];
  assert.deepEqual(
    told(
      ask({
        papers,
        takes: [
          take('2026-12', '2026-12'),
          take('2026-12', '2026-12', { draftId: 'other', amount: 9_500n }),
        ],
      }),
    ),
    ['2026-12 at 2026-12: both 410.00', '2026-12 at 2026-12: both 95.00'],
  );
});

void test('a paper that says its days and was entered again: what the old one left in the books is taken off', () => {
  const days = { from: '2026-12-01', to: '2026-12-31' };
  const old = (id: string, more: Partial<DaysPaper> = {}): DaysPaper => ({
    id,
    day: '2026-12-20',
    ...days,
    amount: 62_000n,
    stood: [
      { day: '2026-12-20', amount: 62_000n },
      { day: '2027-01-05', amount: 0n },
    ],
    ...more,
  });
  const again: DaysPaper = {
    id: 'again',
    day: '2027-01-05',
    ...days,
    amount: 65_000n,
  };
  const at = (
    others: readonly DaysPaper[],
    day = '2026-12-31',
    one = again,
  ) => {
    const { owed, papers } = owedBeside(one, [...others, one], day);
    return [owed, ...papers.map(({ id }) => id)];
  };
  assert.deepEqual(at([]), [65_000n]);
  assert.deepEqual(at([old('a')]), [3_000n, 'a']);
  assert.deepEqual(at([old('a')], '2027-01-31'), [0n]);
  assert.deepEqual(
    at([old('a')], '2026-12-31', { ...again, amount: 60_000n }),
    [0n, 'a'],
  );
  // Taken back in its own month, or not at all.
  assert.deepEqual(
    at([
      old('a', {
        stood: [
          { day: '2026-12-20', amount: 62_000n },
          { day: '2026-12-28', amount: 0n },
        ],
      }),
    ]),
    [65_000n],
  );
  assert.deepEqual(at([{ ...old('a'), stood: undefined! }]), [65_000n]);
  // Two old ones, other days, or two new ones: nobody can say which is which.
  assert.deepEqual(at([old('a'), old('b')]), [null, 'a', 'b']);
  assert.deepEqual(at([old('a', { to: '2026-12-20' })]), [null, 'a']);
  assert.deepEqual(at([old('a'), { ...again, id: 'too' }]), [null, 'a']);
  assert.deepEqual(at([old('a', { from: '2026-11-01', to: '2026-11-30' })]), [
    65_000n,
  ]);
});

void test('our own entry for a paper that was taken back stands: the new one is not worked out beside it', () => {
  const days = { from: '2026-12-01', to: '2026-12-31' };
  const old: DaysPaper = {
    id: 'old',
    day: '2027-01-05',
    ...days,
    amount: 62_000n,
    stood: [
      { day: '2027-01-05', amount: 62_000n },
      { day: '2027-01-20', amount: 0n },
    ],
  };
  const again: DaysPaper = {
    id: 'again',
    day: '2027-01-20',
    ...days,
    amount: 65_000n,
  };
  const at = (entry: string, others = [old], day = '2026-12-31') => {
    const { owed, entered = [] } = owedBeside(
      again,
      [...others, again],
      day,
      ({ id }) => id === entry,
    );
    return [owed, ...entered.map(({ id }) => id)];
  };
  assert.deepEqual(at('old'), [null, 'old']);
  assert.deepEqual(at(''), [65_000n]);
  // Its own entry, one of a paper that stands, or of other days.
  assert.deepEqual(at('again'), [65_000n]);
  assert.deepEqual(at('old', [{ ...old, stood: undefined! }]), [65_000n]);
  assert.deepEqual(
    at('old', [{ ...old, from: '2026-11-01', to: '2026-11-30' }]),
    [65_000n],
  );
  assert.deepEqual(at('old', [old], '2027-01-31'), [0n]);
});

void test('work that was entered again: the same day and name are the same work, one of the three alone may be', () => {
  const work = (more: Partial<WorkFacts> = {}): WorkFacts => ({
    id: 'a',
    day: '2026-12-12',
    name: 'Blue tiles',
    amount: 114_000n,
    ...more,
  });
  const like = (one: Partial<WorkFacts>, old: Partial<WorkFacts> = {}) =>
    likeWork(work(one), work(old));
  assert.equal(like({ amount: 95_000n }), 'same');
  assert.equal(like({ day: '2026-12-13' }), 'maybe');
  assert.equal(like({ name: 'Red tiles' }), 'maybe');
  assert.equal(
    like({ day: '2026-12-13', name: 'Red tiles', amount: 1n }),
    null,
  );
  // Without names the amount has to tell it.
  assert.equal(like({ name: null }, { name: null }), 'same');
  assert.equal(like({ name: null, amount: 1n }, { name: null }), 'maybe');
  assert.equal(like({ day: null }, { day: null, name: 'Red tiles' }), 'maybe');
});

void test('what stood of the same work is taken off once, never below 0.00; of two, or where it is not sure, nothing is worked out', () => {
  const stood = (left: bigint | null, sure = true) => ({ left, sure });
  assert.equal(owedAfter(114_000n, []), 114_000n);
  assert.equal(owedAfter(114_000n, [stood(114_000n)]), 0n);
  assert.equal(owedAfter(114_000n, [stood(95_000n)]), 19_000n);
  assert.equal(owedAfter(95_000n, [stood(114_000n)]), 0n);
  assert.equal(owedAfter(114_000n, [stood(114_000n, false)]), null);
  assert.equal(owedAfter(114_000n, [stood(null)]), null);
  assert.equal(owedAfter(114_000n, [stood(1n), stood(1n)]), null);
  assert.equal(owedAfter(0n, [stood(1n), stood(1n)]), 0n);
  assert.equal(owedAfter(null, [stood(1n)]), null);
});

void test('a pay record that was archived in January is asked about, entered again or not: nobody knows by it whether the pay was in the books in December', () => {
  const end = '2026-12-31';
  const old = { through: end, on: end, gone: '2027-01-05' };
  const again = { through: end, on: '2027-01-05' };
  /** Of each that is asked about, how many say the same day now. */
  const at = (
    all: readonly PaidRecord[],
    through: string | undefined = '2026-12-15',
    day = end,
  ) => paidBefore(all, day, through).map((one) => one.again.length);
  assert.deepEqual(at([old, again]), [1]);
  assert.deepEqual(at([old, again], undefined), [1]);
  assert.deepEqual(at([again]), []);
  assert.deepEqual(at([old]), [0]);
  assert.deepEqual(at([old, { ...again, through: '2026-12-30' }]), [0]);
  assert.deepEqual(at([old, again, again]), [2]);
  assert.deepEqual(at([old, old, again]), [1, 1]);
  assert.deepEqual(at([{ ...old, gone: null }, again]), [1]);
  // Archived in December, or in the books later: it was not there at its end.
  assert.deepEqual(at([{ ...old, gone: '2026-12-31' }, again]), []);
  assert.deepEqual(at([{ ...old, on: '2027-01-02' }, again]), []);
  // By what counts today that day is paid.
  assert.deepEqual(at([old, again], end), []);
});

void test('work that was called off nobody knows when is compared by its name or amount only with work of its month or one beside it', () => {
  const work = (day: string, more: Partial<WorkFacts> = {}): WorkFacts => ({
    id: 'a',
    day,
    name: 'Blue tiles',
    amount: 114_000n,
    ...more,
  });
  const like = (day: string, calledOff = true) =>
    likeWork(work(day), { ...work('2026-12-12'), calledOff });
  assert.equal(like('2026-12-12'), 'same');
  assert.equal(like('2026-12-30'), 'maybe');
  assert.equal(like('2027-01-31'), 'maybe');
  assert.equal(like('2026-11-01'), 'maybe');
  assert.equal(like('2027-02-01'), null);
  assert.equal(like('2026-10-31'), null);
  // Of one that was archived the day is known, and is asked elsewhere.
  assert.equal(like('2027-02-01', false), 'maybe');
});

void test('an entry that is posted stands while nobody knows whether something else is the same, and what is taken off whole says so once', () => {
  const posted = {
    month: '2026-12-01',
    end: '2026-12-01',
    draftId: 'entry',
    state: 'posted',
    amount: 114_000n,
    turnedBack: true,
  } as const;
  const told = (more: Partial<Parameters<typeof owedRows>[0]>) =>
    owedRows({
      today: '2027-02-01',
      closedThrough: null,
      booksStart: '2026-12-01',
      from: 0n,
      monthAt: () => '2026-12-01',
      owedAt: () => null,
      without: () => 114_000n,
      papers: [],
      takes: [posted],
      dismissed: () => false,
      ...more,
    }).map(({ end, state, takenOff }) =>
      [end.slice(0, 7), state, ...(takenOff ? ['taken off'] : [])].join(' '),
    );
  assert.deepEqual(told({}), ['2026-12 asks', '2027-01 look']);
  // What is owed is known again: nothing is asked any more.
  assert.equal(told({ owedAt: () => 114_000n })[0], '2026-12 stands');
  // Its own papers left less of it, somebody said that it is the same, or it is
  // in another currency: the entry is too much.
  assert.equal(told({ without: () => 95_000n })[0], '2026-12 both');
  assert.equal(told({ dismissed: () => true })[0], '2026-12 both');
  assert.equal(
    told({ takes: [{ ...posted, otherCurrency: true }] })[0],
    '2026-12 both',
  );
  // A bill in another currency without a quantity is no such question.
  assert.equal(told({ without: () => null })[0], '2026-12 both');
  // A draft is never posted before somebody has looked.
  assert.equal(
    told({ takes: [{ ...posted, state: 'draft' }] })[0],
    '2026-12 overtaken',
  );
  const none = { owedAt: () => 0n, takes: [] };
  assert.deepEqual(told(none), ['2026-12 dismissed taken off']);
  assert.deepEqual(told({ ...none, without: () => null }), []);
  assert.deepEqual(told({ ...none, from: 200_000n }), []);
});

void test('what a person said at one month-end takes nothing off a month-end before it', () => {
  const rows = owedRows({
    today: '2027-02-01',
    closedThrough: null,
    booksStart: '2026-12-01',
    from: 0n,
    monthAt: () => '2026-12-01',
    owedAt: () => 6_000n,
    papers: [],
    takes: [],
    dismissed: (end) => end >= '2027-01-01',
  });
  assert.deepEqual(
    rows.map(({ end, state }) => [end, state]),
    [
      ['2026-12-01', 'missing'],
      ['2027-01-01', 'dismissed'],
    ],
  );
});
