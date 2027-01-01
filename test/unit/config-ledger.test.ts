/**
 * SAY-LEDGER: what the engines of the books state, in the check: a rule that has
 * everything, and one planted fault for each kind, told by its right name. The
 * records are made up; no code names one. They are pressed in
 * `config-ledger.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import { BOOKS_START } from '../../packages/canonical-model/src/config-blocks-books.js';
import { namedAccount } from '../../packages/canonical-model/src/config-blocks-ledger.js';
import {
  CALENDAR,
  type Company,
} from '../../packages/canonical-model/src/config-contract.js';
import {
  cleaningRuleBlock,
  hireBase,
  type Row,
} from '../helpers/company-rule-fixture.js';
import {
  check,
  compare,
  entity,
  field,
  fixed,
  operation,
  own,
} from '../helpers/config-made-up.js';
import {
  costs,
  guarded,
  ledgerDesign,
  pledges,
  repeating,
  splits,
  wages,
} from '../helpers/config-ledger.js';
import { bookkeeping } from '../helpers/config-ledger-world.js';
import {
  DESIGNS as READER,
  KINDS as READER_KINDS,
} from '../helpers/config-ledger-reader.js';
import { kindOfAccount } from '../helpers/config-papers.js';
import { accountFor } from '../../packages/canonical-model/src/config-blocks-papers.js';

const plain = ledgerDesign(pledges(), costs(), splits());
const KINDS = [
  ...['other_current_liability', 'other_income', 'expense'],
  ...['prepaid_expense', 'revenue'],
];
const FULL = bookkeeping(KINDS);
const at = (company: Company): CheckInput => ({ companies: [company] });
const KEEP = operation('lamp_pledge_action_keep_it');
/** What is told of an act that is no “nothing found”. */
const told = (design: Row, input: CheckInput, subject = KEEP) =>
  checkConfig(design, input).findings.filter((one) => one.subject === subject);
const changed = (work: (design: Row) => void, from = plain): Row => {
  const design = structuredClone(from);
  work(design);
  return design;
};
const lacks = (value: string): Company => ({
  ...FULL,
  setUp: FULL.setUp!.filter((one) => one !== value),
});

test('A rule that books: with all there nothing is found of any of these types', () => {
  const { types, ways } = checkConfig(plain, at(FULL));
  for (const one of [
    ...['lamp_pledge', 'lamp_costs', 'lamp_costs_lines', 'lamp_split'],
  ]) {
    assert.equal(types.get(entity(one)), 'holds', one);
    assert.ok(ways.get(entity(one))!.length > 0, one);
  }
});

test('A rule on money, on things that are kept and on costs to come holds too', () => {
  const kinds = ['cash', 'undeposited_funds', 'fixed_asset', 'revenue'];
  const { types } = checkConfig(
    ledgerDesign(guarded()),
    at(bookkeeping([...kinds, 'expense', 'accrued_liability'])),
  );
  for (const one of ['lamp_till', 'lamp_card', 'lamp_press', 'lamp_owed'])
    assert.equal(types.get(entity(one)), 'holds', one);
});

test('A rule that books for a job: it holds, and whoever books has to be able to read jobs', () => {
  const design = ledgerDesign(wages());
  const { types } = checkConfig(design, at(FULL));
  for (const one of ['lamp_job', 'lamp_wages', 'lamp_wages_lines'])
    assert.equal(types.get(entity(one)), 'holds', one);
  const book = operation('lamp_wages_action_book');
  const blind = changed((one) => {
    const get = (one.queries as Row[]).find(
      ({ sourceEntity, queryType }) =>
        (sourceEntity as Row).targetId === entity('lamp_job') &&
        queryType === 'get',
    )!;
    const { targetId } = get.permission as Row;
    one.permissions = (one.permissions as Row[]).filter(
      ({ permissionId }) => permissionId !== targetId,
    );
  }, design);
  const [only] = told(blind, at(FULL), book);
  assert.deepEqual([only?.answer, only?.question], ['doesNotHold', 'who']);
});

const ofReader = (name: string) =>
  checkConfig(
    READER[name]!(),
    at(bookkeeping(READER_KINDS[name]!, { name: 'north' })),
  );
test('The two designs of the reader that are right: nothing is found, and Desk books', () => {
  for (const [name, types] of [
    ['R1', ['bench_deposit']],
    ['R2', ['bench_spent', 'bench_spent_lines', 'bench_hours']],
  ] as const) {
    const report = ofReader(name);
    for (const one of types)
      assert.equal(report.types.get(entity(one)), 'holds', one);
  }
  const { can } = ofReader('R2');
  const by = can.find(
    ({ act }) => act.actId === operation('bench_hours_action_book_it'),
  )!.by;
  assert.ok(by.includes('somebody with the role “Desk”'));
});

test('W1: a rule that can never book beside a check of the company is a fault, by its name', () => {
  const report = ofReader('W1');
  const give = operation('bench_refund_action_give_it');
  const [fault, ...more] = report.findings.filter(
    ({ subject, answer }) => subject === give && answer === 'doesNotHold',
  );
  assert.deepEqual([fault?.question, more.length], ['what', 0]);
  assert.match(
    fault!.story,
    /“Amount” may not be below nothing. Two checks can never both pass/u,
  );
  assert.equal(report.types.get(entity('bench_refund')), 'doesNotHold');
  assert.equal(report.types.get(entity('bench_deposit')), 'holds');
});

test('W2: whoever may not read repairs cannot book hours for one', () => {
  const [book] = ofReader('W2').can.filter(
    ({ act }) => act.actId === operation('bench_hours_action_book_it'),
  );
  assert.ok(book!.by.includes('the owner'));
  assert.ok(!book!.by.includes('somebody with the role “Desk”'));
});

/** Costs with a line for each, and a check of the company on one box. */
const zero = fixed({
  ...{ kind: 'decimal', value: '0', precision: 18, scale: 2 },
  ...{ currency: null, unit: null },
});
test('Beside a check of the company no limit counts as met: of a line as well, whose amount has a name', () => {
  const book = operation('lamp_costs_action_book');
  const above = ledgerDesign(costs(), [
    check(
      'lamp_costs_lines',
      'above_nothing',
      compare(own('lamp_costs_lines_amount'), 'greaterThan', zero),
    ),
  ]);
  const findings = told(above, at(FULL), book);
  assert.ok(findings.length > 0);
  for (const { answer, story } of findings) {
    assert.equal(answer, 'notKnown');
    assert.match(story, /has a say in “Amount” too/u);
  }
});

test('What may not be below nothing is held against the check of the company, whichever way it leans', () => {
  for (const [operator, leaves] of [
    ['greaterThan', true],
    ['greaterThanOrEqual', true],
    ['lessThanOrEqual', true],
    ['lessThan', false],
  ] as const) {
    const design = ledgerDesign(pledges(), [
      check(
        'lamp_pledge',
        'a_side',
        compare(own('lamp_pledge_kept'), operator, zero),
      ),
    ]);
    const below = told(design, at(FULL)).filter(({ story }) =>
      /below nothing/u.test(story),
    );
    assert.deepEqual(
      below.map(({ answer }) => answer),
      leaves ? [] : ['doesNotHold'],
      operator,
    );
  }
});

test('A rule that books for a job is not known where what is made there goes into stock', () => {
  const design = changed((one) => {
    (one.operations as Row[]).push({
      ...{ operationId: 'made', lifecycle: 'active', effect: {} },
      documentPosting: { gathers: {} },
    });
  }, ledgerDesign(wages()));
  const [gap] = told(design, at(FULL), `rule ${entity('lamp_wages')}`);
  assert.equal(gap?.answer, 'notKnown');
  assert.match(gap.story, /stockFinish\.costInStock/u);
});

test('What nobody said of the company is “not known”, including the usable account', () => {
  const findings = told(plain, {});
  assert.ok(findings.length > 0);
  assert.ok(findings.every(({ answer }) => answer === 'notKnown'));
  const words = findings.map(({ story }) => story).join('\n');
  assert.match(words, /Set the first day of the books/u);
  assert.match(words, /business calendar/u);
  assert.match(
    words,
    /either the one named or the only one available for this currency/u,
  );
});

test('Planted faults of the company, each by its right name', () => {
  for (const [company, of] of [
    [lacks(CALENDAR.id), CALENDAR.id],
    [
      lacks(namedAccount(kindOfAccount('other_income'))),
      namedAccount(kindOfAccount('other_income')),
    ],
    [{ ...FULL, settings: { books: 'notBegun' } }, BOOKS_START],
  ] as const) {
    const [only, ...more] = told(plain, at(company));
    assert.deepEqual(
      [only?.answer, only?.question, only?.of, more.length],
      ['doesNotHold', 'where', of, 0],
    );
  }
});

test('A planted fault: no form shows the amount that is booked', () => {
  const kept = field('lamp_pledge_kept');
  const design = changed((one) => {
    const query = (one.queries as Row[]).find(
      ({ sourceEntity, queryType }) =>
        (sourceEntity as Row).targetId === entity('lamp_pledge') &&
        queryType === 'get',
    )!;
    for (const surface of one.surfaces as Row[])
      if ((surface.dataSource as Row | undefined)?.targetId === query.queryId)
        surface.form = { ...(surface.form as Row), omit: [kept] };
  });
  const [only] = told(design, at(FULL));
  assert.deepEqual(
    [only?.answer, only?.question, only?.of],
    ['doesNotHold', 'where', kept],
  );
});

test('A planted fault: nobody holds the right to the action that books', () => {
  const [only] = told(plain, {
    ...at(FULL),
    people: [{ name: 'A clerk', roles: [] }],
  });
  assert.deepEqual([only?.answer, only?.question], ['doesNotHold', 'who']);
});

test('A planted fault: another action leads out of the stage where it is booked', () => {
  const design = ledgerDesign(pledges([['Kept', 'Lost', 'Write it off']]));
  const [only] = told(
    design,
    at(FULL),
    operation('lamp_pledge_action_write_it_off'),
  );
  assert.equal(only?.answer, 'doesNotHold');
  assert.match(only!.story, /only “Give it back” leads on from there/u);
});

test('A rule that ended asks for no account, and what it booked before is told as a hint', () => {
  const design = ledgerDesign(pledges([['Kept', 'Lost', 'Write it off']]), [
    {
      kind: 'endPostingRule',
      schemaVersion: 'v6',
      entity: entity('lamp_pledge'),
    },
  ]);
  const { types, hints } = checkConfig(design, {
    companies: [{ name: 'north', setUp: [CALENDAR.id] }],
  });
  assert.equal(types.get(entity('lamp_pledge')), 'holds');
  assert.ok(
    hints.some(({ story }) =>
      /before it ended: .*Write it off|before it ended/u.test(story),
    ),
  );
});

test('What was never pressed stays “not known”, by its own name', () => {
  const rule = (one: Row) => (one.postingRules as Row[])[0]!;
  for (const [work, subject] of [
    [
      (one: Row) => ((rule(one).legs as Row[])[1]!.dimensionRelationId = 'any'),
      `rule ${entity('lamp_pledge')}`,
    ],
    [
      (one: Row) => {
        one.derivedDecimals = [
          { lifecycle: 'active', fieldId: field('lamp_pledge_kept') },
        ];
      },
      `rule ${entity('lamp_pledge')}`,
    ],
  ] as const) {
    const { types, findings } = checkConfig(
      changed((one) => void work(one)),
      at(FULL),
    );
    assert.equal(types.get(entity('lamp_pledge')), 'notKnown', subject);
    assert.ok(
      findings.some(
        (one) => one.answer === 'notKnown' && one.subject === subject,
      ),
      subject,
    );
  }
});

test('A step that a rule of the company adds to the action counts as a step of it', () => {
  const design = changed((one) => {
    const [rule] = one.postingRules as Row[];
    const [use] = cleaningRuleBlock().uses as Row[];
    const { steps } = use!.proposes as Row;
    const transitionId = rule!.postStepId;
    one.logicBlocks = [
      cleaningRuleBlock({
        use: { proposes: { transitionId, position: 1, steps } },
      }),
    ];
  });
  const [gap] = told(design, at(FULL), `rule ${entity('lamp_pledge')}`);
  assert.equal(gap?.answer, 'notKnown');
  assert.match(gap.story, /does something with an engine as well/u);
});

/** The acts of the ledger, as the application has them: with a button on a page of
 * the company, as Customize puts it there. */
const placed = (kind: string): Row => {
  const design = structuredClone(hireBase());
  const [page] = design.surfaces as Row[];
  page!.popupActions = [
    {
      ...{ status: 'active', label: { source: 'literal', text: kind } },
      target: { kind: 'engineAction', action: kind },
    },
  ];
  return design;
};
const act = (name: string) => `northstar.app:operation.bookkeeping_${name}`;
const ofAct = (design: Row, name: string, company: Company) =>
  told(design, at(company), act(name));
const BANK = [accountFor(kindOfAccount('cash'))];

test('An act of the books that no page has a button for is never called wrong', () => {
  const bare = changed((one) => {
    for (const page of one.surfaces as Row[]) delete page.popupActions;
  }, hireBase());
  for (const name of ['bank_deposit', 'fixed_asset_accounts', 'books_close'])
    assert.deepEqual(ofAct(bare, name, bookkeeping([])), [], name);
});

test('An act of the books with a button: nothing is found with all there, and each thing it lacks is told by name', () => {
  for (const [kind, name] of [
    ['depositReceipts', 'bank_deposit'],
    ['startReconciliation', 'bank_statement'],
  ] as const) {
    const design = placed(kind);
    assert.deepEqual(
      ofAct(design, name, bookkeeping([], { name: 'north', setUp: BANK })),
      [],
      name,
    );
    const [only, ...more] = ofAct(design, name, bookkeeping([]));
    assert.deepEqual(
      [only?.answer, only?.question, only?.of, more.length],
      ['doesNotHold', 'where', BANK[0], 0],
    );
  }
  const closing = placed('closeBooks');
  assert.deepEqual(ofAct(closing, 'books_close', bookkeeping([])), []);
  const [begin] = ofAct(closing, 'books_close', {
    ...bookkeeping([]),
    settings: { books: 'notBegun' },
  });
  assert.deepEqual([begin?.answer, begin?.of], ['doesNotHold', BOOKS_START]);
  const [day] = ofAct(closing, 'books_close', {
    ...bookkeeping([]),
    setUp: [],
  });
  assert.deepEqual([day?.answer, day?.of], ['doesNotHold', CALENDAR.id]);
  const [who] = told(
    closing,
    {
      ...at(bookkeeping([])),
      people: [{ name: 'A clerk', roles: [] }],
    },
    act('books_close'),
  );
  assert.deepEqual([who?.answer, who?.question], ['doesNotHold', 'who']);
});

test('A bank statement that begins before the books: told where it is brought in, and where its line is booked', () => {
  const { hints } = checkConfig(hireBase(), at(bookkeeping([])));
  for (const [name, words] of [
    ['bank_statement', /has to be of the first day of the books or later/u],
    [
      'bank_line_post',
      /may not be of a day before the first day of the books/u,
    ],
  ] as const)
    assert.ok(
      hints.some(
        ({ subject, story }) => subject === act(name) && words.test(story),
      ),
      name,
    );
});

test('An account that was switched off since is one sentence, in every act that books on it', () => {
  const { hints } = checkConfig(hireBase(), at(bookkeeping([])));
  for (const name of [
    ...['bank_deposit', 'bank_deposit_void', 'bank_match', 'bank_line_post'],
    ...['bank_complete', 'fixed_asset_register', 'fixed_asset_run'],
    ...['fixed_asset_dispose', 'draft_post'],
  ])
    assert.ok(
      hints.some(
        ({ subject, story }) =>
          subject === act(name) && /has to be in use still/u.test(story),
      ),
      name,
    );
});

test('What can refuse an act of the books and was never pressed is told by its name', () => {
  const words = checkConfig(hireBase(), at(bookkeeping([])))
    .findings.filter(({ block }) => block === 'act of the books')
    .map(({ answer, story }) => {
      assert.equal(answer, 'notKnown');
      return story;
    })
    .join('\n');
  for (const code of ['booksStartStock', 'lateLines', 'fromStock', 'payout'])
    assert.match(words, new RegExp(code, 'u'));
});

test('A journal by hand: that it can never name its own day to be reversed on is told as a hint', () => {
  const post = act('draft_post');
  const { hints } = checkConfig(hireBase(), at(bookkeeping([])));
  assert.deepEqual(told(hireBase(), at(bookkeeping([])), post), []);
  assert.ok(
    hints.some(
      ({ subject, story }) =>
        subject === post && /“Reverse on” has to stay empty/u.test(story),
    ),
  );
  const [begin] = told(
    hireBase(),
    at({ ...bookkeeping([]), settings: { books: 'notBegun' } }),
    post,
  );
  assert.deepEqual([begin?.answer, begin?.of], ['doesNotHold', BOOKS_START]);
});

test('A journal that repeats: the part is known, and its two other parts ask nothing', () => {
  const design = repeating();
  const { can, findings } = checkConfig(design, at(bookkeeping([])));
  assert.ok(!findings.some(({ subject }) => /repeat|monthly/iu.test(subject)));
  assert.equal(
    can.filter(({ act: { block } }) => block === 'journal that repeats').length,
    2,
  );
  const [begin] = told(
    design,
    at({ ...bookkeeping([]), settings: { books: 'notBegun' } }),
    `repeat ${entity('x').replace('custom_x', 'bookkeeping_draft')} month`,
  );
  assert.deepEqual([begin?.answer, begin?.of], ['doesNotHold', BOOKS_START]);
});
