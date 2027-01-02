/**
 * PICK-2: money used on an open paper, as choices, without a database: what the
 * check finds in the contract, the sums by hand, and each refusal in its place.
 * `paper-money-equals.test.ts` holds the same against the act as it is.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BehaviorRefusal,
  checkAct,
} from '../../packages/canonical-model/src/act-behavior.js';
import { together } from '../../packages/canonical-model/src/config-check.js';
import {
  halfToEven,
  ISSUE_WITH_MONEY,
  issueWithMoney,
  letGoOf,
  TAKE_MONEY_OFF,
  takeMoneyOff,
  USE_MONEY,
  useMoney,
  USES_AT_MOST,
  type AskedUse,
  type MoneyUse,
  type ReadDraft,
  type ReadForUse,
  type ReadPaper,
  type ReadUse,
} from '../../packages/canonical-model/src/paper-money-behavior.js';
import { operation } from '../helpers/config-made-up.js';
import { ALL_WAYS, paperMoneyDesign } from '../helpers/paper-money-world.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const PAYMENT: MoneyUse = {
  ...{ owed: 'toUs', from: 'payment', withinBilled: false, scale: 2 },
};
/** A paper of 100.00 in dollars, worth 135.00 at home unless it says more. */
const paper = (recordId: string, more: Partial<ReadPaper> = {}): ReadPaper => ({
  ...{ recordId, company: 'north', party: 'a buyer', currency: 'USD' },
  ...{ stage: 'open', revision: 2 },
  ...{ total: '100.00', applied: '0', balance: '100.00' },
  booked: {
    ...{ entryId: `entry of ${recordId}`, day: '2026-06-01' },
    ...{ account: 'owed', home: '135.00' },
  },
  ...more,
});
const worth = (recordId: string, home: string, day = '2026-06-03') =>
  paper(recordId, {
    booked: { entryId: `entry of ${recordId}`, day, account: 'owed', home },
  });
const read = (
  papers: readonly ReadPaper[],
  more: Partial<ReadForUse> = {},
  books: Partial<ReadForUse['books']> = {},
): ReadForUse => ({
  ...{ company: 'north', mayPostJournals: true, creditCarriesTax: false },
  paper: (_end, recordId) =>
    Promise.resolve(papers.find((one) => one.recordId === recordId)),
  books: {
    ...{ home: 'CAD', start: '2026-01-01', today: '2026-07-01' },
    results: { gain: 'gained', loss: 'lost' },
    decimalsOf: () => 2,
    inUse: () => true,
    ...books,
  },
  ...more,
});
const on = (one: string, amount: string): AskedUse => ({ paper: one, amount });
const refusal = async (work: Promise<unknown>): Promise<string> => {
  const error = await work.then(
    () => 'it goes',
    (raised: unknown) => raised,
  );
  assert.ok(error instanceof BehaviorRefusal, String(error));
  return `${error.code} ${error.value}`;
};

void test('the contract holds, but for what no page of the act asks for', () => {
  const { faults, combinations } = checkAct(USE_MONEY);
  assert.equal(combinations, 2 * 3 * 2 * 3);
  // Who presses has the right or not, and an account is in use or not: both are
  // set up elsewhere, and the act has no box for either.
  assert.deepEqual(
    faults.map(({ fault, value, smallest }) => [fault, value, smallest]),
    [
      ['hidden must', 'journals', { from: 'writeOff' }],
      ['hidden must', 'accounts', { books: 'abroad' }],
    ],
  );
});

void test('nothing is missing from the other two contracts', () => {
  for (const [contract, all] of [
    [TAKE_MONEY_OFF, 2 * 2 * 3],
    [ISSUE_WITH_MONEY, 2 * 3],
  ] as const) {
    const { faults, combinations } = checkAct(contract);
    assert.deepEqual([faults, combinations], [[], all]);
  }
});

void test('a half goes to the even one, and the last use takes what is left', () => {
  assert.deepEqual(
    [
      [1n, 2n],
      [3n, 2n],
      [5n, 2n],
      [4n, 3n],
      [5n, 3n],
      [0n, 7n],
    ].map(([n, d]) => halfToEven(n!, d!)),
    [0n, 2n, 2n, 1n, 2n, 0n],
  );
  // 1,000.00 at 1.3527, in three parts (docs/execution/packets/CURRENCY-1.md).
  let [carried, open] = [135_270n, 100_000n];
  const gone = [33_333n, 33_333n, 33_334n].map((used) => {
    const one = letGoOf(carried, used, open);
    carried -= one;
    open -= used;
    return one;
  });
  assert.deepEqual([gone, carried], [[45_090n, 45_089n, 45_091n], 0n]);
});

void test('what is gained and what is lost, by who owes it', async () => {
  for (const [owed, home, lines] of [
    ['toUs', '138.00', ['owed D 1.50', 'gained C 1.50']],
    ['toUs', '131.00', ['owed C 2.00', 'lost D 2.00']],
    ['byUs', '138.00', ['owed C 1.50', 'lost D 1.50']],
    ['byUs', '131.00', ['owed D 2.00', 'gained C 2.00']],
    ['toUs', '135.00', []],
  ] as const) {
    const made = await useMoney(
      { ...PAYMENT, owed },
      { money: 'money', uses: [on('one', '50')] },
      read([worth('money', home), paper('one')]),
    );
    assert.deepEqual(
      (made.entry?.lines ?? []).map(
        (one) => `${one.account} ${one.side} ${one.home}`,
      ),
      lines,
    );
    assert.equal(made.entry?.day, lines.length ? '2026-06-03' : undefined);
    assert.deepEqual(made.papers, [
      {
        ...{ recordId: 'money', applied: '50.00', balance: '50.00' },
        ...{ stage: 'partiallySettled', revision: 3 },
      },
      {
        ...{ recordId: 'one', applied: '50.00', balance: '50.00' },
        ...{ stage: 'partiallySettled', revision: 3 },
      },
    ]);
  }
});

void test('on two papers a gain and a loss stand apart, and what is owed moves by both', async () => {
  const made = await useMoney(
    PAYMENT,
    { money: 'money', uses: [on('dear', '50'), on('cheap', '50')] },
    read([
      worth('money', '135.00'),
      worth('dear', '140.00', '2026-06-04'),
      worth('cheap', '120.00'),
    ]),
  );
  assert.deepEqual(
    made.uses.map(({ letGo }) => letGo),
    [
      { money: '67.50', paper: '70.00', result: 'loss' },
      { money: '67.50', paper: '60.00', result: 'gain' },
    ],
  );
  assert.deepEqual(made.entry, {
    ...{ day: '2026-06-04', currency: 'USD', reason: 'settlement.exchange' },
    lines: [
      ['owed', 'control', 'D', '5.00'],
      ['gained', 'gain', 'C', '7.50'],
      ['lost', 'loss', 'D', '2.50'],
    ].map(([account, kind, side, home]) => ({
      ...{ account, kind, side, home },
      amount: '0.00',
    })),
  });
  assert.equal(made.papers[0]!.stage, 'settled');
});

void test('a difference goes to the day of the later paper, or the first that is open', async () => {
  for (const [closedThrough, day] of [
    [undefined, '2026-06-03'],
    ['2026-06-02', '2026-06-03'],
    ['2026-06-30', '2026-07-01'],
  ] as const) {
    const made = await useMoney(
      PAYMENT,
      { money: 'money', uses: [on('one', '50')] },
      read(
        [worth('money', '138.00'), paper('one')],
        {},
        closedThrough ? { closedThrough } : {},
      ),
    );
    assert.equal(made.entry?.day, day);
  }
});

void test('a credit lets go of what its own paper does, and the last of it takes the rest', async () => {
  const credit = paper('money', {
    ...{ total: '33.34', balance: '33.34' },
    booked: {
      ...{ entryId: 'entry of money', day: '2026-06-03', account: 'owed' },
      ...{ home: '45.10', rateOf: 'entry of one' },
    },
  });
  for (const [amount, came, gone, result] of [
    // By what it is worth itself it would be 15.03.
    ['11.11', '15.00', '15.00', null],
    ['33.34', '45.10', '45.01', 'gain'],
  ] as const) {
    const made = await useMoney(
      { ...PAYMENT, from: 'credit' },
      { money: 'money', uses: [on('one', amount)] },
      read([credit, paper('one')]),
    );
    assert.deepEqual(made.uses[0]!.letGo, {
      ...{ money: came, paper: gone, result },
    });
  }
});

/** Each refusal, by what is wrong: the code, and the value it is told of. */
const WRONG: readonly (readonly [
  string,
  readonly AskedUse[],
  ReadForUse,
  Partial<MoneyUse>?,
])[] = (() => {
  const [money, one] = [paper('money'), paper('one')];
  const use = [on('one', '5')];
  const is = (more: Partial<ReadPaper>) => read([money, paper('one', more)]);
  const lost = { from: 'writeOff', withinBilled: true } as const;
  const credited = (amount: string, credit: string, whole: boolean) =>
    is({ credited: [{ credit, whole, amount }] });
  const credit = { from: 'credit', withinBilled: true } as const;
  return [
    ['openItem.invalidOperation paper', [], read([money, one])],
    ['openItem.invalidOperation amount', [{ paper: 'one' }], read([money])],
    ['openItem.invalidOperation amount', [on('one', '-1')], read([money, one])],
    ['openItem.duplicateLine paper', [...use, ...use], read([money, one])],
    ['openItem.recordMissing money', use, read([one])],
    ['openItem.recordMissing paper', use, read([money])],
    ['openItem.companyMismatch paper', use, is({ company: 'south' })],
    [
      'openItem.sourceNotOpen money',
      use,
      read([paper('money', { stage: 'settled' }), one]),
    ],
    ['openItem.targetNotOpen paper', use, is({ stage: 'void' })],
    ['openItem.counterpartyMismatch paper', use, is({ party: 'another' })],
    ['openItem.currencyMismatch paper', use, is({ currency: 'EUR' })],
    ['openItem.amountInvalid amount', [on('one', '0')], read([money, one])],
    [
      'openItem.exceedsBalance amount',
      [on('one', '100.01')],
      read([money, one]),
    ],
    [`${SAID} amount`, use, credited('95.01', 'another', false), credit],
    [`${SAID} amount`, use, credited('100.01', 'money', true), credit],
    [
      'openItemPost.carryInRequired paper',
      use,
      read([money, { ...one, booked: undefined } as never]),
    ],
    [
      'ledger.accountInactive accounts',
      use,
      read([worth('money', '138.00'), one], {}, { inUse: () => false }),
    ],
    [
      `${SAID} journals`,
      use,
      read([money, one], { mayPostJournals: false }),
      lost,
    ],
    [
      `${SAID} money`,
      use,
      read([money, one], { creditCarriesTax: true }),
      lost,
    ],
    [`${SAID} paper`, use, is({ taxed: true }), lost],
  ];
})();
void test('each thing that cannot be is refused by its own code', async () => {
  for (const [told, uses, given, more] of WRONG)
    assert.equal(
      await refusal(
        useMoney({ ...PAYMENT, ...more }, { money: 'money', uses }, given),
      ),
      told,
    );
  assert.equal(
    await refusal(useMoney(PAYMENT, { uses: [on('one', '1')] }, read([]))),
    'MALFORMED_SEMANTIC_OPERATION_REQUEST money',
  );
  // A credit that names the paper counts there whole already: it may be used.
  await useMoney(
    { ...PAYMENT, from: 'credit', withinBilled: true },
    { money: 'money', uses: [on('one', '100')] },
    read([
      paper('money'),
      paper('one', {
        credited: [{ credit: 'money', whole: true, amount: '100' }],
      }),
    ]),
  );
});

void test('what the blocks of a design state of a use is refused here, by the same code', () => {
  const { acts } = together(paperMoneyDesign());
  const here = new Set(WRONG.map(([told]) => told.split(' ')[0]));
  let held = 0;
  for (const way of ALL_WAYS) {
    const act = acts.get(operation(`${way}_create`))!;
    for (const { refusal: code, block } of act.needs) {
      if (block !== 'used money') continue;
      held++;
      assert.ok(
        // The engine says this one in a sentence of its own.
        here.has(code === 'openItemPost.creditUseOverInvoice' ? SAID : code),
        `${way}: ${code}`,
      );
    }
  }
  assert.ok(held >= 30, String(held));
});

/** A use of 10.00 that came for 13.80 on a paper that carried 13.50. */
const used = (useId: string, more: Partial<ReadUse> = {}): ReadUse => ({
  ...{ useId, company: 'north', money: 'money', paper: 'one' },
  amount: '10.00',
  letGo: {
    ...{ money: '13.80', paper: '13.50', result: 'gain' },
    ...{ control: 'owed', account: 'gained', day: '2026-06-03' },
  },
  ...more,
});
const withUses = (
  uses: readonly ReadUse[],
  books: Partial<ReadForUse['books']> = {},
) => ({
  ...read(
    ['money', 'one', 'two'].map((id) =>
      paper(id, { stage: 'settled', applied: '20.00', balance: '0' }),
    ),
    {},
    books,
  ),
  use: (useId: string) =>
    Promise.resolve(uses.find((one) => one.useId === useId)),
});
void test('taken off, a use is turned back as it was written down, on the day it is', async () => {
  const uses = [
    used('a'),
    used('b', { amount: '5.00' }),
    used('c', {
      ...{ paper: 'two', amount: '5.00' },
      letGo: {
        ...{ money: '6.00', paper: '6.75', result: 'loss' },
        ...{ control: 'owed', account: 'lost', day: '2026-08-02' },
      },
    }),
  ];
  const made = await takeMoneyOff(
    PAYMENT,
    { money: 'money', uses: ['a', 'b', 'c'] },
    // An account that is no longer in use is no reason to refuse it.
    withUses(uses, { inUse: () => false }),
  );
  assert.deepEqual(
    made.papers.map((one) => [
      ...[one.recordId, one.applied, one.balance, one.stage, one.revision],
    ]),
    [
      ['money', '0.00', '20.00', 'open', 3],
      ['one', '5.00', '15.00', 'partiallySettled', 3],
      ['two', '15.00', '5.00', 'partiallySettled', 3],
    ],
  );
  assert.deepEqual(
    made.entry?.lines.map((one) => `${one.account} ${one.side} ${one.home}`),
    ['owed D 0.15', 'gained D 0.60', 'lost C 0.75'],
  );
  // Never before the entry that it turns back.
  assert.equal(made.entry?.day, '2026-08-02');
  assert.equal(made.entry?.reason, 'settlement.exchangeBack');
  const one = await takeMoneyOff(
    PAYMENT,
    { money: 'money', uses: ['a'] },
    withUses(uses, { closedThrough: '2026-06-30' }),
  );
  assert.equal(one.entry?.day, '2026-07-01');
});
void test('what cannot be taken off is refused by its own code', async () => {
  const many = Array.from({ length: USES_AT_MOST + 1 }, (_, n) => String(n));
  for (const [told, uses, one, closedThrough] of [
    ['openItem.invalidOperation use', [], used('a')],
    ['openItem.invalidOperation use', many, used('a')],
    ['openItem.duplicateLine use', ['a', 'a'], used('a')],
    ['openItem.recordMissing use', ['a', 'b'], used('a')],
    ['openItem.recordMissing use', ['a'], used('a', { company: 'south' })],
    ['openItem.applicationMismatch use', ['a'], used('a', { money: 'two' })],
    ['ledger.closedBooks use', ['a'], used('a'), '2026-07-01'],
  ] as const)
    assert.equal(
      await refusal(
        takeMoneyOff(
          PAYMENT,
          { money: 'money', uses },
          withUses([one], closedThrough ? { closedThrough } : {}),
        ),
      ),
      told,
    );
  // Where it turns nothing back, no day has to be open.
  const plain = used('a', {
    letGo: { money: '13.50', paper: '13.50', result: null, control: 'owed' },
  });
  const made = await takeMoneyOff(
    PAYMENT,
    { money: 'money', uses: ['a'] },
    withUses([plain], { closedThrough: '2026-07-01' }),
  );
  assert.equal(made.entry, undefined);
});

const draft = (more: Partial<ReadDraft> = {}): ReadDraft => ({
  ...{ recordId: 'new', company: 'north', party: 'a buyer', currency: 'USD' },
  ...{ stage: 'draft', revision: 1, amount: '33.33', day: '2026-06-05' },
  control: { account: 'owed', role: 'receivable' },
  counter: { account: 'bank', role: 'cash' },
  rate: '1.3412',
  ...more,
});
const withDraft = (
  one: ReadDraft | undefined,
  money = worth('money', '136.55'),
  books: Partial<ReadForUse['books']> = {},
) => ({ ...read([money], {}, books), draft: () => Promise.resolve(one) });
void test('a paper issued with its money is settled at once, and booked before the difference', async () => {
  const made = await issueWithMoney(
    PAYMENT,
    { money: 'money', paper: 'new' },
    withDraft(draft()),
  );
  assert.deepEqual(
    made.papers.map((one) => [
      ...[one.recordId, one.applied, one.balance, one.stage, one.revision],
    ]),
    [
      ['money', '33.33', '66.67', 'partiallySettled', 3],
      ['new', '33.33', '0.00', 'settled', 3],
    ],
  );
  const words = (one: { account: string; side: string; home: string }) =>
    `${one.account} ${one.side} ${one.home}`;
  // 33.33 at 1.3412 is 44.70; of the money 45.51 is let go.
  assert.deepEqual(made.issued!.lines.map(words), [
    'bank C 44.70',
    'owed D 44.70',
  ]);
  assert.deepEqual(made.entry!.lines.map(words), [
    'owed D 0.81',
    'gained C 0.81',
  ]);
  assert.deepEqual(
    [made.issued!.day, made.entry!.day],
    ['2026-06-05', '2026-06-05'],
  );
});
void test('what cannot be issued with its money is refused by its own code', async () => {
  const money = worth('money', '136.55');
  for (const [told, one, from, books] of [
    ['openItem.unavailable paper', undefined],
    ['openItem.unavailable paper', draft({ company: 'south' })],
    ['openItem.unavailable paper', draft({ stage: 'settled' })],
    ['openItem.recordMissing money', draft(), { ...money, recordId: 'x' }],
    ['openItem.amountNegative amount', draft({ amount: '-1' })],
    ['openItem.amountInvalid amount', draft({ amount: '0' })],
    ['openItem.postingRequired paper', draft(), money, { start: undefined }],
    ['openItem.sourceNotOpen money', draft(), { ...money, stage: 'void' }],
    [`${SAID} money`, draft(), { ...money, stillHeld: true }],
    ['openItem.counterpartyMismatch paper', draft({ party: 'another' })],
    ['openItem.currencyMismatch paper', draft({ currency: 'EUR' })],
    ['openItem.exceedsBalance amount', draft({ amount: '100.01' })],
  ] as const)
    assert.equal(
      await refusal(
        issueWithMoney(
          PAYMENT,
          { money: 'money', paper: 'new' },
          withDraft(one, from, books as never),
        ),
      ),
      told,
    );
  const empty = draft();
  Reflect.deleteProperty(empty, 'amount');
  for (const [told, asked, one] of [
    ['openItem.unavailable money', { paper: 'new' }, draft()],
    ['MALFORMED_SEMANTIC_OPERATION_REQUEST paper', { money: 'money' }, draft()],
    ['openItem.amountMissing amount', { money: 'money', paper: 'new' }, empty],
  ] as const)
    assert.equal(
      await refusal(issueWithMoney(PAYMENT, asked, withDraft(one))),
      told,
    );
});
