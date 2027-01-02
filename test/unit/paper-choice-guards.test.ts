/** The discriminating red of each small guard, without installing an app.
 *
 * The owner-authored designs and their actual gateway/row equality are still
 * tested in paper-bill-lines-behavior, paper-undo-behavior and their PostgreSQL
 * suites. These narrower observations are independent of that fixture, so an
 * expected-red run of a guard needs only the canonical model, not the app.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BehaviorRefusal } from '../../packages/canonical-model/src/act-behavior.js';
import { DOCGEN_LINE_CAP } from '../../packages/canonical-model/src/document-generation.js';
import { billNotDescribed } from '../../packages/canonical-model/src/paper-bill-lines-behavior.js';
import {
  exact,
  rounded,
  written,
  type Entry,
  type PaperTerms,
} from '../../packages/canonical-model/src/paper-issue-behavior.js';
import {
  issueWithMoney,
  type ReadBooks as MoneyBooks,
  type ReadDraft,
  type ReadPaper,
} from '../../packages/canonical-model/src/paper-money-behavior.js';
import {
  draftCredit,
  shareUpTo,
  turnedRound,
  voidPaper,
  type CreditButtonTerms,
  type ReadForCredit,
  type ReadForVoid,
} from '../../packages/canonical-model/src/paper-undo-behavior.js';

// A typed owner-defined paper and its credit, not a type named by the model.
const DAY = '2026-06-01';
const TODAY = '2026-06-20';
const LATER = '2026-06-25';
const stages = {
  draft: 'draft',
  open: 'open',
  partiallySettled: 'partial',
  settled: 'settled',
  void: 'void',
} as const;
const boxes = {
  day: 'day',
  party: 'party',
  currency: 'currency',
  number: 'number',
  total: 'total',
  balance: 'balance',
  subtotal: 'subtotal',
  applied: 'applied',
};
const billTerms: PaperTerms = {
  entityId: 'a bill',
  label: 'A bill',
  direction: 'receivable',
  side: 'debit',
  issueOperationId: 'issue bill',
  voidOperationId: 'void bill',
  boxes,
  lines: { relationId: 'its lines', entityId: 'bill lines', amount: 'amount' },
  stages,
  series: { prefix: 'B', digits: 1, start: 1n },
  scale: 2,
  books: {
    first: 'revenue',
    all: ['revenue'],
    ruleId: 'books',
    ruleVersion: 1,
  },
  chosen: {},
  gap: null,
};
const creditTerms: CreditButtonTerms = {
  operationId: 'draft credit',
  label: 'Draft credit',
  gap: null,
  boxes: { name: 'name', quantity: 'quantity', number: 'line number' },
  chosen: { when: 'any', dated: 'yes', tells: 'no' },
  credit: {
    ...billTerms,
    entityId: 'a credit',
    side: 'credit',
    takesBack: { of: billTerms, paper: 'invoice', line: 'invoice line' },
  },
};
type Bill = ReadForCredit['bills'][number];
type Back = ReadForCredit['back'][number];
const bill = (
  id: string,
  day = DAY,
  lines: Bill['lines'] = [
    { id: 'bill line one', of: 'one', quantity: '3', amount: '10' },
  ],
  more: Partial<Bill> = {},
  total = '100.00',
): Bill => ({
  paper: {
    recordId: id,
    values: { day, party: 'mine', currency: 'CAD', number: id, total },
  },
  stage: 'open',
  lines,
  credits: [],
  used: [],
  ...more,
});
const back = (line = 'one', returned = '3', out = '0'): Back => ({
  line,
  returned,
  out,
  parts: [{ ware: 'A ware', unit: 'ea', quantity: returned }],
});
const read: ReadForCredit = {
  name: 'A deal',
  today: TODAY,
  mayRead: true,
  back: [back()],
  bills: [bill('bill')],
};
const credit = (more: Partial<ReadForCredit> = {}) =>
  draftCredit(creditTerms, { ...read, ...more });
const noCredit = (more: Partial<ReadForCredit>, value: string) =>
  assert.rejects(
    credit(more),
    (error: unknown) =>
      error instanceof BehaviorRefusal &&
      error.code === 'SEMANTIC_OPERATION_INPUT_INVALID' &&
      error.value === value,
  );

test('the quantity credit gap is read from the canonical invoice relation', () => {
  const item = { entityId: 'bill A', lines: { amountFieldId: 'money A' } };
  const design = {
    openItems: [
      item,
      { entityId: 'bill B', lines: { amountFieldId: 'money B' } },
      {
        entityId: 'credit A',
        credits: {
          invoiceRelationId: 'for A',
          lineRelationId: 'line A',
          quantityFieldId: 'returned',
        },
      },
    ],
    relations: [{ relationId: 'for A', targetEntity: { targetId: 'bill A' } }],
  };
  const button = (paper: string) => ({
    operationId: 'press',
    sourceEntityId: 'job',
    target: {
      kind: 'bill',
      documentEntityId: paper,
      lines: { kind: 'taken' },
    },
  });
  assert.equal(
    billNotDescribed(design, button('bill A')),
    'goods that were credited',
  );
  assert.equal(billNotDescribed(design, button('bill B')), null);
  const amountOnly = {
    ...design,
    openItems: [
      ...design.openItems.slice(0, 2),
      {
        entityId: 'credit A',
        credits: { invoiceRelationId: 'for A', lineRelationId: 'line A' },
      },
    ],
  };
  assert.equal(billNotDescribed(amountOnly, button('bill A')), null);
});

test('a credit share is rounded once, a half upwards', () => {
  assert.equal(
    written(shareUpTo(exact('0.05'), exact('2'), exact('1'), 2)),
    '0.03',
  );
});

test('the room of the original bill caps a credit after prior credit', async () => {
  const credits = [
    {
      draft: false,
      lines: [{ line: 'bill line one', amount: '4', quantity: '1' }],
    },
  ];
  const [made] = await credit({
    bills: [bill('bill', DAY, undefined, { credits }, '9.5')],
  });
  assert.equal(made!.lines[0]!.amount, '5.5');
});

const olderAndNewer: Partial<ReadForCredit> = {
  back: [back('one'), back('two')],
  bills: [
    bill('older'),
    bill('newer', LATER, [
      { id: 'newer two', of: 'two', quantity: '3', amount: '10' },
    ]),
  ],
};

test('the new credit day is never earlier than its bill', async () => {
  const drafts = await credit(olderAndNewer);
  assert.deepEqual(
    Object.fromEntries(
      drafts.map(({ values }) => [String(values.invoice), values.day]),
    ),
    { older: TODAY, newer: LATER },
  );
});

test('credit drafts are ordered newest bill first', async () => {
  const drafts = await credit(olderAndNewer);
  assert.deepEqual(
    drafts.map(({ values }) => values.invoice),
    ['newer', 'older'],
  );
});

test('money already used on the bill limits the new credit draft', async () => {
  const [made] = await credit({
    bills: [bill('bill', DAY, undefined, { used: ['95'] })],
  });
  assert.equal(made!.lines[0]!.amount, '5');
});

test('credit drafts require the right to read the invoice and its amounts', async () => {
  await noCredit({ mayRead: false }, 'may');
});

test('goods on a draft or void bill cannot create a credit draft', async () => {
  for (const stage of ['draft', 'void'])
    await noCredit(
      { bills: [bill('bill', DAY, undefined, { stage })] },
      'billed',
    );
});

test('goods already sent again do not earn a new credit', async () => {
  await noCredit({ back: [back('one', '1', '3')] }, 'left');
});

test('an open credit draft of another line prevents a second draft', async () => {
  await noCredit(
    {
      back: [back('one', '1')],
      bills: [
        bill('bill', DAY, undefined, {
          credits: [
            { draft: true, lines: [{ line: 'another line', amount: '1' }] },
          ],
        }),
      ],
    },
    'room',
  );
});

test('goods of one source line on several bills are not described', async () => {
  await assert.rejects(
    credit({ bills: [bill('first'), bill('second')] }),
    TypeError,
  );
});

test('an unknown billed quantity earns no draft, without holding up other lines', async () => {
  for (const quantity of [null, '0', '-1']) {
    const unknown = { id: 'bill line one', of: 'one', quantity, amount: '10' };
    await noCredit({ bills: [bill('bill', DAY, [unknown])] }, 'left');
    await noCredit(
      {
        bills: [
          bill('bill', DAY, [unknown], {
            credits: [
              { draft: true, lines: [{ line: unknown.id, amount: '1' }] },
            ],
          }),
        ],
      },
      'left',
    );
    const [made] = await credit({
      back: [back('one'), back('two')],
      bills: [
        bill('bill', DAY, [
          unknown,
          { id: 'bill line two', of: 'two', quantity: '3', amount: '10' },
        ]),
      ],
    });
    assert.deepEqual(
      made!.lines.map((line) => line['invoice line']),
      ['bill line two'],
      'only the line with known billed quantity is credited',
    );
  }
});

test('a single press cannot draft a credit beyond the line cap', async () => {
  const lines = Array.from(
    { length: DOCGEN_LINE_CAP + 1 },
    (_, n) => `line ${String(n)}`,
  );
  await noCredit(
    {
      back: lines.map((line) => back(line, '1')),
      bills: [
        bill(
          'bill',
          DAY,
          lines.map((line) => ({
            id: line,
            of: line,
            quantity: '1',
            amount: '0.5',
          })),
        ),
      ],
    },
    'left',
  );
});

const entry: Entry = {
  day: LATER,
  reason: 'openItem.issue',
  currency: 'CAD',
  rate: null,
  rateDay: null,
  from: null,
  lines: [
    {
      n: 1,
      accountId: 'due',
      role: 'receivable',
      of: null,
      side: 'D',
      amount: '1000',
      home: null,
    },
    {
      n: 2,
      accountId: 'income',
      role: 'revenue',
      of: null,
      side: 'C',
      amount: '1000',
      home: null,
    },
  ],
};
const standing: ReadForVoid = {
  recordId: 'bill',
  values: { total: '10.00' },
  stage: 'open',
  used: [],
  billed: [],
  entry,
  notBooked: null,
  books: { today: TODAY, begun: '2026-01-01' },
  kept: {},
};

test('void turns every posted entry line to its other side', () => {
  assert.deepEqual(
    turnedRound(entry, LATER).lines,
    entry.lines.map((line) => ({
      ...line,
      side: line.side === 'D' ? 'C' : 'D',
    })),
  );
});

test('void cannot post on a day earlier than the issued entry', async () => {
  const gone = await voidPaper(billTerms, standing, { reason: 'Twice' });
  assert.equal(gone.entry!.day, LATER);
});

test('a matched bank entry alone refuses void', async () => {
  await assert.rejects(
    voidPaper(
      billTerms,
      { ...standing, kept: { matched: true } },
      { reason: 'Twice' },
    ),
    (error: unknown) =>
      error instanceof BehaviorRefusal && error.code === 'bank.entryMatched',
  );
});

test('paper tax halves round away from nothing', () => {
  assert.equal(written(rounded(exact('0.125'), 2)), '0.13');
  assert.equal(written(rounded(exact('-0.125'), 2)), '-0.13');
});

// The issued paper's own posting day is checked before the payment's room.
const money: ReadPaper = {
  recordId: 'money',
  company: 'mine',
  party: 'buyer',
  currency: 'CAD',
  stage: 'open',
  revision: 2,
  total: '10',
  applied: '0',
  balance: '10',
  booked: { entryId: 'receipt', account: 'due', day: DAY },
};
const joined = (day: string, more: Partial<MoneyBooks> = {}) => {
  const draft: ReadDraft = {
    recordId: 'draft',
    company: 'mine',
    party: 'buyer',
    currency: 'CAD',
    stage: 'draft',
    revision: 1,
    amount: '5',
    day,
    control: { account: 'due', role: 'receivable' },
    counter: { account: 'bank', role: 'cash' },
  };
  return issueWithMoney(
    { owed: 'toUs', from: 'payment', withinBilled: false, scale: 2 },
    { money: 'money', paper: 'draft' },
    {
      company: 'mine',
      books: {
        home: 'CAD',
        today: TODAY,
        start: DAY,
        decimalsOf: () => 2,
        inUse: () => true,
        ...more,
      },
      paper: () => Promise.resolve(money),
      draft: () => Promise.resolve(draft),
    },
  );
};
const noJoined = (
  day: string,
  code: string,
  value: string,
  books: Partial<MoneyBooks> = {},
) =>
  assert.rejects(
    joined(day, books),
    (error: unknown) =>
      error instanceof BehaviorRefusal &&
      error.code === code &&
      error.value === value,
    code,
  );

test('a joined issue cannot post on a future document day', async () => {
  await noJoined(LATER, 'openItemPost.forwardDate', 'day');
  // A future document day takes precedence even before books begin.
  await noJoined(LATER, 'openItemPost.forwardDate', 'day', { start: LATER });
});

test('a joined issue cannot post on or before the closed-through day', async () => {
  await noJoined(DAY, 'ledger.closedBooks', 'day', { closedThrough: DAY });
  // A closed day is told before a day prior to the start.
  await noJoined('2026-05-31', 'ledger.closedBooks', 'day', {
    closedThrough: DAY,
  });
});

test('a joined issue cannot post before the begun books', async () => {
  await noJoined('2026-05-31', 'ledger.beforeBooksStart', 'day');
  const plan = await joined(DAY);
  assert.equal(plan.issued?.day, DAY);
});

test('a joined issue requires books to have begun by the trusted day', async () => {
  await noJoined(DAY, 'openItem.postingRequired', 'paper', { start: LATER });
});
