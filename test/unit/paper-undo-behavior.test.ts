/**
 * PICK-2: issuing a paper, making it void and crediting what came back, without a
 * database: what the check says of each contract, the exact sums behind every
 * row, what no PostgreSQL test can bring about, and that they and the blocks of
 * `config-blocks-papers.ts` ask by the same codes. The rows themselves are held
 * against the engine in `test/postgres/paper-*-equals.test.ts`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  BehaviorRefusal,
  checkAct,
} from '../../packages/canonical-model/src/act-behavior.js';
import { together } from '../../packages/canonical-model/src/config-check.js';
import { statedPaperAct } from '../../packages/canonical-model/src/config-blocks-papers.js';
import {
  exact,
  inHomeMoney,
  issuePaper,
  kindOf,
  letGo,
  PAPER_ISSUE,
  PAPER_LINE,
  paperTermsOf,
  rounded,
  sum,
  toTheEven,
  written,
  type ReadAccount,
  type ReadBooks,
  type ReadForIssue,
  type ReadTaxCode,
} from '../../packages/canonical-model/src/paper-issue-behavior.js';
import {
  creditButtonTermsOf,
  draftCredit,
  PAPER_CREDIT,
  PAPER_VOID,
  shareUpTo,
  voidPaper,
  type ReadForCredit,
  type ReadForVoid,
} from '../../packages/canonical-model/src/paper-undo-behavior.js';
import { entity, operation } from '../helpers/config-made-up.js';
import { dealsDesign } from '../helpers/config-taken.js';
import {
  BILLS,
  CREDITS,
  MONEY,
  paperUndoDesign,
} from '../helpers/paper-undo-world.js';

const USED = [
  ...['sold_plain', 'sold_split_taxed'],
  ...['bought_plain_taxed', 'bought_split'],
];
const ways = [
  ...BILLS.filter(({ local }) => USED.includes(local)),
  ...CREDITS.filter(({ of }) => USED.includes(of!)),
  ...MONEY.filter(({ local }) => local === 'sold_bank'),
];
const design = paperUndoDesign(ways, []);
const termsOf = (local: string) => paperTermsOf(design, entity(local));

// ------------------------------------------------------- what a person reads

const DAY = '2026-06-01';
const accounts: readonly ReadAccount[] = (
  [
    ...['revenue 4000', 'revenue 4010', 'other_income 4500', 'expense 6000'],
    ...['receivable 1200', 'payable 2000', 'cash 1000', 'tax_payable 2100'],
    ...['tax_recoverable 1300'],
  ] as const
).map((one) => {
  const [kind, code] = one.split(' ') as [string, string];
  return { id: `id ${code}`, code, kind: kindOf(kind), active: true };
});
const books: ReadBooks = {
  ...{ today: '2026-06-20', begun: '2026-01-01', home: 'CAD' },
  digits: (currency) => ({ CAD: 2, USD: 2, JPY: 0 })[currency],
  accounts,
  map: [
    { kind: kindOf('revenue'), accountId: 'id 4000' },
    ...['a', 'b'].flatMap((of) => [
      { kind: kindOf('tax_payable'), of, accountId: 'id 2100' },
      { kind: kindOf('tax_recoverable'), of, accountId: 'id 1300' },
    ]),
  ],
  others: { currencies: ['USD'], days: 7 },
  rates: (currency) =>
    currency === 'USD'
      ? [{ day: DAY, rate: '1.3725', own: true, revision: 1 }]
      : [],
};
const codes: readonly ReadTaxCode[] = [
  {
    ...{ code: 'BOTH', active: true },
    versions: [
      {
        ...{ version: 1, from: '2020-01-01' },
        parts: [
          { tax: 'a', place: 'here', rate: '5', claimed: '100' },
          { tax: 'b', place: 'there', rate: '9.975', claimed: '0' },
        ],
      },
    ],
  },
];
const numberOf = (local: string) => (n: string) =>
  `${termsOf(local).series.prefix}-${n.padStart(6, '0')}`;
/** A paper of this type with these lines, or this amount. */
const read = (
  local: string,
  says: readonly (readonly [
    amount: string,
    kind?: string | undefined,
    account?: string,
  ])[],
  more: Partial<ReadForIssue> = {},
  values: Readonly<Record<string, string>> = {},
): ReadForIssue => {
  const { boxes, lines } = termsOf(local);
  return {
    paper: {
      recordId: 'paper',
      values: {
        ...{ [boxes.party]: 'somebody', [boxes.currency]: 'CAD' },
        [boxes.day!]: DAY,
        ...(boxes.amount ? { [boxes.amount]: says[0]![0] } : {}),
        ...values,
      },
    },
    lines: lines
      ? says.map(([amount, kind, account], n) => ({
          recordId: `line ${String(n)}`,
          values: {
            [lines.amount]: amount,
            ...(lines.code ? { [lines.code]: 'BOTH' } : {}),
            ...(lines.kind && kind ? { [lines.kind]: kindOf(kind) } : {}),
            ...(lines.account && account ? { [lines.account]: account } : {}),
          },
        }))
      : [],
    ...{ numbers: ['9', '10'].map(numberOf(local)), books, codes, agreed: {} },
    taxNumbers: ['here', 'there'].map((place) => ({
      ...{ place, from: '2020-01-01' },
    })),
    ...more,
  };
};
type Issued = Awaited<ReturnType<typeof issuePaper>>;
const told = ({ entry }: Issued) =>
  entry!.lines.map(({ accountId, of, side, amount, home }) =>
    [side, accountId.slice(3), of, amount, home]
      .filter((one) => one !== null)
      .join(' '),
  );
const refused = (act: Promise<unknown>, code: string, value?: string) =>
  assert.rejects(
    act,
    (error: unknown) =>
      error instanceof BehaviorRefusal &&
      error.code === code &&
      (value === undefined || error.value === value),
  );

// ----------------------------------------------------------------- the tests

test('the check finds what no page asks for, and nothing else', () => {
  const found = [PAPER_ISSUE, PAPER_LINE, PAPER_VOID, PAPER_CREDIT].map(
    (one) => [
      one.act,
      checkAct(one).faults.map(({ fault, value }) => `${fault}: ${value!}`),
    ],
  );
  assert.deepEqual(found, [
    ['paper.issue', ['hidden must: calendar']],
    ['paper.issue/line', []],
    [
      'paper.void',
      ['open', 'billed', 'calendar', 'booked'].map(
        (one) => `hidden must: ${one}`,
      ),
    ],
    [
      'paper.credit',
      [...['calendar', 'back', 'may', 'billed', 'room', 'left'], 'stage'].map(
        (one) => `hidden must: ${one}`,
      ),
    ],
  ]);
});

test('numbers stay whole: a half goes away from nothing, or to the even one', () => {
  for (const [given, to, is] of [
    ['0.125', 2, '0.13'],
    ['-0.125', 2, '-0.13'],
    ['0.1249999999999999999999', 2, '0.12'],
    ['90071992547409931.005', 2, '90071992547409931.01'],
    ['7', 2, '7.00'],
  ] as const)
    assert.equal(written(rounded(exact(given), to)), is);
  assert.deepEqual(
    [5n, 15n, 25n, 26n].map((n) => toTheEven(n, 10n)),
    [0n, 2n, 2n, 3n],
  );
  assert.equal(written(sum([exact('0.1'), exact('0.20'), exact('3')])), '3.30');
  assert.throws(() => exact('1e3'), TypeError);
  // What is let go of in parts comes to the whole.
  let [open, carried] = [1000n, 1373n];
  for (const used of [333n, 333n, 333n, 1n]) {
    const gone = letGo(carried, used, open);
    [open, carried] = [open - used, carried - gone];
  }
  assert.deepEqual([open, carried], [0n, 0n]);
});

test('both sides of an entry are worth the whole of it in the money of the books', () => {
  const line = (n: number, side: 'D' | 'C', amount: string) => ({
    ...{ n, side, amount, accountId: 'id', role: 'role', of: null },
  });
  for (const whole of [1n, 2n, 7n, 1000n, 1373n]) {
    const all = inHomeMoney(
      [
        line(1, 'C', '333'),
        line(2, 'C', '333'),
        line(3, 'D', '1000'),
        line(4, 'C', '334'),
      ],
      whole,
    );
    for (const side of ['D', 'C'])
      assert.equal(
        all
          .filter((one) => one.side === side)
          .reduce((total, { home }) => total + BigInt(home!), 0n),
        whole,
      );
  }
});

test('a paper is issued: its number, its figures, its tax and its entry', async () => {
  const sold = await issuePaper(
    termsOf('sold_split_taxed'),
    read('sold_split_taxed', [
      ['10.05', 'other_income'],
      ['0.33', undefined, '4010'],
      ['7.77', 'revenue'],
    ]),
  );
  const { boxes } = termsOf('sold_split_taxed');
  assert.deepEqual(
    [boxes.number, boxes.subtotal, boxes.tax!, boxes.total, boxes.balance].map(
      (one) => sold.values[one],
    ),
    [numberOf('sold_split_taxed')('11'), '18.15', '2.72', '20.87', '20.87'],
  );
  assert.deepEqual(told(sold), [
    ...['C 4500 1005', 'D 1200 2087', 'C 4000 777', 'C 4010 33'],
    ...['C 2100 a 91', 'C 2100 b 181'],
  ]);
  // What nobody claims back is a part of what the line cost.
  const bought = await issuePaper(
    termsOf('bought_plain_taxed'),
    read('bought_plain_taxed', [['10.05'], ['0.33'], ['7.77']]),
  );
  assert.deepEqual(told(bought), [
    ...['D 6000 1996', 'C 2000 2087', 'D 1300 a 91'],
  ]);
  const money = await issuePaper(
    termsOf('sold_bank'),
    read('sold_bank', [['0.00']]),
  );
  assert.deepEqual(
    [money.entry, money.notBooked, money.stage],
    [null, 'zeroTotal', termsOf('sold_bank').stages.settled],
  );
});

test('another money is turned once, at the rate of its day', async () => {
  const { boxes } = termsOf('sold_plain');
  const dollars = { [boxes.currency]: 'USD' };
  const plain = (more: Partial<ReadForIssue>, values = dollars) =>
    issuePaper(
      termsOf('sold_plain'),
      read('sold_plain', [['10.01'], ['0.03']], more, values),
    );
  const { entry } = await plain({});
  assert.deepEqual(
    [entry!.rate, entry!.rateDay, entry!.from],
    ['1.3725', DAY, 'rate'],
  );
  assert.deepEqual(
    entry!.lines.map(({ home }) => home),
    ['1378', '1378'],
  );
  // A currency whose coins are larger than the digits of the paper.
  await refused(
    plain({}, { [boxes.currency]: 'JPY' }),
    'openItemPost.scaleExceedsCurrency',
  );
  await refused(
    plain({}, { [boxes.currency]: 'XYZ' }),
    'ledger.unknownCurrency',
  );
  await refused(
    plain({ books: { ...books, rates: () => [] } }),
    'ledger.rateMissing',
  );
  // Their first day is still to come: nothing is booked, and nothing asked.
  const early = await plain({
    books: { ...books, begun: '2026-07-01', rates: () => [] },
  });
  assert.deepEqual([early.entry, early.notBooked], [null, 'booksNotStarted']);
});

const standing = (
  issued: Issued,
  more: Partial<ReadForVoid> = {},
): ReadForVoid => ({
  ...{ recordId: 'paper', values: issued.values, stage: issued.stage },
  ...{ used: [], billed: [], books, kept: {} },
  entry: issued.entry ?? undefined,
  notBooked: issued.notBooked,
  taxed: issued.taxed ?? undefined,
  ...more,
});
test('a void turns the entry round, on the later of both days', async () => {
  const terms = termsOf('sold_split_taxed');
  const issued = await issuePaper(
    terms,
    read('sold_split_taxed', [['33.35', 'revenue']]),
  );
  const gone = await voidPaper(terms, standing(issued), { reason: 'Twice' });
  assert.deepEqual(
    [gone.values[terms.boxes.balance], gone.stage, gone.withdrawn],
    ['0.00', terms.stages.void, true],
  );
  assert.deepEqual(
    [gone.entry!.reason, gone.entry!.day, gone.entry!.from],
    ['openItem.void', '2026-06-20', null],
  );
  const left = new Map<string, bigint>();
  for (const { accountId, side, amount } of [
    ...issued.entry!.lines,
    ...gone.entry!.lines,
  ])
    left.set(
      accountId,
      (left.get(accountId) ?? 0n) + BigInt(amount) * (side === 'D' ? 1n : -1n),
    );
  assert.ok([...left.values()].every((one) => one === 0n));
  const later = await voidPaper(
    terms,
    standing(issued, { entry: { ...issued.entry!, day: '2026-06-25' } }),
  );
  assert.deepEqual([later.entry!.day, later.said], ['2026-06-25', null]);
});

test('a void is refused for what stands on the paper, the first thing first', async () => {
  const terms = termsOf('sold_split_taxed');
  const issued = await issuePaper(
    terms,
    read('sold_split_taxed', [['33.35', 'revenue']]),
  );
  const no = (code: string, more: Partial<ReadForVoid>, says = {}) =>
    refused(
      voidPaper(terms, standing(issued, more), { reason: 'Twice', ...says }),
      code,
    );
  const shut = { books: { ...books, closedThrough: '2026-06-20' } };
  const credited = { credits: ['one'] };
  await no('openItem.voidInput', { used: ['1'] }, { reason: ' ' });
  await no('openItem.voidNothingDue', { used: ['1'] }, { again: 'notBilled' });
  await no('openItem.notOpen', { used: ['0.01'], ...credited, ...shut });
  await no('openItem.notOpen', { stage: terms.stages.settled, ...shut });
  await no('SEMANTIC_OPERATION_INPUT_INVALID', { ...credited, ...shut });
  await no('ledger.closedBooks', { ...shut, kept: { matched: true } });
  await no('bank.entryMatched', { kept: { matched: true } });
  await no('bank.entryMatched', { kept: { matched: true, asset: true } });
  await no('bank.entryFinished', { kept: { finishedThrough: '2026-06-20' } });
  const none = { entry: undefined, notBooked: 'booksNotStarted' } as const;
  await no('openItemPost.voidTaxBeforeBooks', none);
  await no('openItemPost.voidBeforeBooks', {
    ...none,
    notBooked: 'undeclared',
  });
  // Its work stays billed where that is said.
  const billed = [{ line: 'line 0', of: 'a job' }];
  for (const again of ['bill', 'notBilled'] as const) {
    const { free, said } = await voidPaper(
      terms,
      standing(issued, { billed }),
      { reason: ' Twice ', again },
    );
    assert.deepEqual(free.work, again === 'bill' ? ['a job'] : []);
    assert.deepEqual(said, { reason: 'Twice', again });
  }
});

test('shares of a price come to the whole of it, in any parts', () => {
  for (const [amount, whole, parts] of [
    ['10', '3', ['1', '1', '1']],
    ['0.01', '7', ['1', '2', '4']],
    ['99.99', '2.5', ['0.3', '0.7', '1.5']],
  ] as const) {
    let before = exact('0');
    let total = exact('0');
    for (const part of parts) {
      const upTo = (n: typeof before) =>
        shareUpTo(exact(amount), exact(whole), n, 2);
      const next = sum([before, exact(part)]);
      total = sum([total, { n: upTo(next).n - upTo(before).n, scale: 2 }]);
      before = next;
    }
    assert.equal(Number(written(total)), Number(amount));
  }
  assert.equal(
    written(shareUpTo(exact('0.05'), exact('2'), exact('1'), 2)),
    '0.03',
  );
});

test('a credit is drafted for each bill, the newest first', async () => {
  const deals = dealsDesign();
  const terms = creditButtonTermsOf(
    deals,
    operation('wick_deals_deal_credits_generate'),
  );
  const { of } = terms.credit.takesBack!;
  const bill = (
    id: string,
    day: string,
    lines: readonly (readonly [of: string, quantity: string, amount: string])[],
    more: Partial<ReadForCredit['bills'][number]> = {},
    total = '100.00',
  ): ReadForCredit['bills'][number] => ({
    paper: {
      recordId: id,
      values: {
        ...{ [of.boxes.day!]: day, [of.boxes.total]: total },
        ...{ [of.boxes.currency]: 'CAD', [of.boxes.party]: 'somebody' },
        [of.boxes.number]: `DB-${id}`,
      },
    },
    ...{ stage: of.stages.open, credits: [], used: [] },
    lines: lines.map(([line, quantity, amount]) => ({
      ...{ id: `${id} ${line}`, of: line, quantity, amount },
    })),
    ...more,
  });
  const back = (
    line: string,
    returned: string,
    numbers: readonly (string | undefined)[] = [undefined],
  ): ReadForCredit['back'][number] => ({
    ...{ line, returned, out: '0' },
    parts: numbers.map((number) => ({
      ...{ ware: 'A ware', unit: 'ea', number },
      quantity: numbers.length > 1 ? '1' : returned,
    })),
  });
  const base = {
    ...{ name: 'A deal', today: '2026-06-20', mayRead: true },
  };
  const drafts = await draftCredit(terms, {
    ...base,
    back: [back('one', '2', ['S1', 'S2', 'S3']), back('two', '3')],
    bills: [
      bill('1', '2026-06-01', [['one', '3', '10']]),
      bill('2', '2026-06-25', [['two', '3', '9.99']]),
    ],
  });
  const say = (one: (typeof drafts)[number]) => [
    one.values[terms.credit.takesBack!.paper],
    one.values[terms.credit.boxes.day!],
    ...one.lines.map((line) =>
      [
        line[terms.credit.lines!.amount],
        line[terms.boxes.quantity],
        line[terms.boxes.words!],
      ].join(' | '),
    ),
  ];
  assert.deepEqual(drafts.map(say), [
    // Never before its own bill.
    ['2', '2026-06-25', '9.99 | 3 | 3 ea of A ware came back'],
    ['1', '2026-06-20', '6.67 | 2 | 2 ea of A ware came back (number S1, S2)'],
  ]);
  // One is credited already, for more than its share; and little is left of all.
  const credits = [
    {
      draft: false,
      lines: [{ line: '1 one', amount: '4', quantity: '1' }],
    },
  ];
  const next = async (total: string) =>
    (
      await draftCredit(terms, {
        ...base,
        back: [back('one', '3', ['S1', 'S2', 'S3'])],
        bills: [
          bill('1', '2026-06-01', [['one', '3', '10']], { credits }, total),
        ],
      })
    ).map(say);
  assert.deepEqual(await next('100'), [
    ['1', '2026-06-20', '6 | 2 | 2 ea of A ware came back (number S2, S3)'],
  ]);
  const description = (await next('9.5'))[0]![2];
  assert.ok(typeof description === 'string');
  assert.equal(description.split(' | ')[0], '5.5');
  // One more of six: its own share, which is not that of the first one.
  const [second] = await draftCredit(terms, {
    ...base,
    back: [back('one', '2')],
    bills: [
      bill('1', DAY, [['one', '6', '10']], {
        credits: [
          {
            draft: false,
            lines: [{ line: '1 one', amount: '1.67', quantity: '1' }],
          },
        ],
      }),
    ],
  });
  assert.equal(second!.lines[0]![terms.credit.lines!.amount], '1.66');
  await refused(next('4'), 'SEMANTIC_OPERATION_INPUT_INVALID', 'left');
  // Money already used on this bill takes room, even when it names no line.
  const [paid] = await draftCredit(terms, {
    ...base,
    back: [back('one', '3')],
    bills: [bill('1', DAY, [['one', '3', '10']], { used: ['95'] })],
  });
  assert.equal(paid!.lines[0]![terms.credit.lines!.amount], '5');

  const plainBill = bill('1', DAY, [['one', '3', '10']]);
  const noCredit = (more: Partial<ReadForCredit>, why: string) =>
    refused(
      draftCredit(terms, {
        ...base,
        back: [back('one', '1')],
        bills: [plainBill],
        ...more,
      }),
      'SEMANTIC_OPERATION_INPUT_INVALID',
      why,
    );
  await noCredit({ mayRead: false }, 'may');
  await noCredit(
    { bills: [{ ...plainBill, stage: of.stages.draft }] },
    'billed',
  );
  await noCredit(
    { bills: [{ ...plainBill, stage: of.stages.void }] },
    'billed',
  );
  await noCredit({ back: [{ ...back('one', '1'), out: '3' }] }, 'left');
  // A draft for any line of that bill prevents a second draft of the bill.
  await noCredit(
    {
      bills: [
        {
          ...plainBill,
          credits: [{ draft: true, lines: [{ line: '1 two', amount: '1' }] }],
        },
      ],
    },
    'room',
  );
  const many = Array.from({ length: 101 }, (_, n) => `line ${String(n)}`);
  await refused(
    draftCredit(terms, {
      ...base,
      back: many.map((line) => back(line, '1')),
      bills: [
        bill(
          '1',
          DAY,
          many.map((line) => [line, '1', '0.5'] as const),
        ),
      ],
    }),
    'SEMANTIC_OPERATION_INPUT_INVALID',
  );
  await assert.rejects(
    draftCredit(terms, {
      ...base,
      back: [back('one', '1')],
      bills: ['1', '2'].map((id) => bill(id, DAY, [['one', '1', '1']])),
    }),
    TypeError,
  );
});

test('the blocks of the setup ask by codes that these know too', () => {
  const source = (name: string) =>
    readFileSync(resolve('packages/canonical-model/src', name), 'utf8');
  const issue = source('paper-issue-behavior.ts');
  const undo = source('paper-undo-behavior.ts');
  const { acts } = together(design);
  const open = new Set<string>();
  let asked = 0;
  for (const { local } of ways) {
    const { issueOperationId, voidOperationId } = termsOf(local);
    for (const [act, known] of [
      [issueOperationId, issue],
      [voidOperationId!, undo],
    ] as const) {
      if (!statedPaperAct(design, act)) {
        open.add(local);
        continue;
      }
      for (const { refusal } of acts.get(act)!.needs) {
        // Who may press it has no code: the gateway says it.
        if (refusal === undefined) continue;
        assert.ok(known.includes(`'${refusal}'`), `${act}: ${refusal}`);
        asked++;
      }
    }
  }
  assert.ok(asked > 40, String(asked));
  // What no block states yet: tax, and lines that say an account themselves.
  assert.deepEqual(
    [...open].sort(),
    ['bought_plain_taxed', 'bought_split', 'sold_split_taxed'].flatMap(
      (one) => [one, `${one}_back`],
    ),
  );
});
