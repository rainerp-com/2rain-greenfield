/**
 * SAY-1: what the engines of papers state, in the check: a paper that has
 * everything, and one planted fault for each kind, told by its right name. The
 * papers are made up; no code names one. They are pressed in
 * `config-papers.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  together,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import {
  accountFor,
  BOOKS_BEGUN,
  BOOKS_SETTING,
  CURRENCY_NONE,
  CURRENCY_SETTING,
} from '../../packages/canonical-model/src/config-blocks-papers.js';
import { stockActOn } from '../../packages/canonical-model/src/config-blocks-stock-books.js';
import {
  NUMBERS_SETTING,
  STOCK_OUTSIDE,
  STOCK_SETTING,
} from '../../packages/canonical-model/src/config-blocks-goods.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  entity,
  field,
  operation,
  permission,
} from '../helpers/config-made-up.js';
import { marked, markedClerks } from '../helpers/config-marks.js';
import { goodsBillsDesign } from '../helpers/config-goods-bills.js';
import {
  eachLineSays,
  jobsWith,
  kindOfAccount,
  namedJobs,
  oilCredits,
  oilPapers,
  papersDesign,
  signOf,
  wickGoods,
  wickJobs,
  wickPapers,
  withRightsOnly,
  withRole,
} from '../helpers/config-papers.js';

const plain = papersDesign(oilPapers());
const begun = (...kinds: readonly string[]): CheckInput => ({
  companies: [
    {
      name: 'north',
      settings: {
        [BOOKS_SETTING]: BOOKS_BEGUN,
        [CURRENCY_SETTING]: CURRENCY_NONE,
      },
      setUp: [
        CALENDAR.id,
        ...kinds.map((one) => accountFor(kindOfAccount(one))),
      ],
    },
  ],
});
const ALL = begun('expense', 'payable', 'cash');
const ISSUE = operation('oil_bills_action_issue');
/** What is told of an act that is no “nothing found”. */
const told = (design: Row, input: CheckInput, subject = ISSUE) =>
  checkConfig(design, input).findings.filter((one) => one.subject === subject);
const changed = (work: (design: Row) => void, from = plain): Row => {
  const design = structuredClone(from);
  work(design);
  return design;
};

test('a line that has to name a record uses the ledger class of every offered role', () => {
  for (const [invoice, kinds] of [
    [false, ['other_expense', 'bank_fees']],
    [true, ['discounts_given', 'other_income']],
  ] as const) {
    const design = marked({ invoice, sure: true, kinds });
    const issue = invoice ? operation('wick_bills_action_issue') : ISSUE;
    const declared = together(design).acts.get(issue)!;
    assert.ok(
      declared.needs.some(
        ({ refusal }) => refusal === 'ledger.costObjectUnavailable',
      ),
    );
    assert.ok(
      !declared.needs.some(
        ({ refusal }) =>
          refusal === 'openItemPost.costObjectRole' ||
          refusal === 'openItemPost.dimensionRole',
      ),
    );
    assert.deepEqual(
      told(design, ALL, issue).filter(({ answer }) => answer === 'doesNotHold'),
      [],
    );
  }
  const unknown = marked({
    sure: true,
    kinds: ['fixed_asset', 'prepaid_expense'],
  });
  const rule = (unknown.openItemPostings as Row[]).find(
    ({ openItemEntityId }) => openItemEntityId === entity('oil_bills'),
  )!;
  (rule.counterRole as Row).allowedRoleIds = [
    'fixed_asset',
    'unclassified',
  ].map(kindOfAccount);
  const answers = told(unknown, ALL).filter(
    ({ block }) => block === 'named on a line',
  );
  assert.ok(
    answers.some(
      ({ answer, story }) =>
        answer === 'notKnown' && story.includes('kind of account'),
    ),
  );
  assert.ok(!answers.some(({ answer }) => answer === 'doesNotHold'));
});

test('only booking a positive amount asks whoever issues the paper to read the named record', () => {
  const { by } = together(marked({ sure: true })).acts.get(ISSUE)!;
  assert.ok(by.kind === 'person');
  const read = permission('lighthouse_read');
  assert.ok(!by.rights.some(({ permissionId }) => permissionId === read));
  const design = markedClerks([
    ...by.rights.map(({ permissionId }) => permissionId),
    read,
  ]);
  // Somebody else makes the lines and can read the lighthouse, but cannot
  // issue the paper. The clerk must not borrow that person's rights.
  const issues = new Set(
    by.rights
      .filter(({ to }) => to === 'press')
      .map(({ permissionId }) => permissionId),
  );
  const makes = (design.permissions as Row[])
    .map(({ permissionId }) => String(permissionId))
    .filter((id) => !issues.has(id));
  (design.staffRoles as Row[]).push(
    withRightsOnly('maker', 'maker', makes).role,
  );
  const as = (roleKey: string, books?: string) => {
    const findings = told(design, {
      people: [roleKey, 'maker'].map((name) => ({
        name,
        roles: [{ roleKey: name, companies: 'all' }],
      })),
      companies: [
        {
          ...ALL.companies![0]!,
          settings: {
            [CURRENCY_SETTING]: CURRENCY_NONE,
            ...(books ? { [BOOKS_SETTING]: books } : {}),
          },
        },
      ],
    });
    assert.ok(
      !findings.some(
        ({ answer, question }) =>
          answer === 'doesNotHold' && question === 'who',
      ),
      JSON.stringify(findings),
    );
    return findings.filter(({ block }) => block === 'named on a line');
  };
  assert.deepEqual(as('nohouse', 'notBegun'), []);
  assert.deepEqual(as('clerk', BOOKS_BEGUN), []);
  for (const setting of [BOOKS_BEGUN, undefined]) {
    const findings = as('nohouse', setting);
    assert.ok(
      findings.some(
        ({ answer, story }) =>
          answer === 'notKnown' && story.includes('positive amount'),
      ),
      JSON.stringify(findings),
    );
    assert.ok(!findings.some(({ cure }) => /Give|Let .* read/u.test(cure)));
  }
});

test('Issue: nothing is found where the company has said what it set up', () => {
  assert.deepEqual(told(plain, ALL), []);
  assert.deepEqual(
    told(plain, {
      companies: [
        {
          name: 'north',
          settings: {
            [BOOKS_SETTING]: 'notBegun',
            [CURRENCY_SETTING]: CURRENCY_NONE,
          },
          setUp: [CALENDAR.id],
        },
      ],
    }),
    [],
  );
});

test('Issue: what nobody said of the company is “not known”, with where it is set', () => {
  const findings = told(plain, {});
  assert.ok(findings.length > 0);
  assert.ok(findings.every(({ answer }) => answer === 'notKnown'));
  const words = findings.map(({ story }) => story).join('\n');
  for (const one of [
    /Set the first day of the books/u,
    /Add or change an account/u,
    /business calendar/u,
  ])
    assert.match(words, one);
});

test('Issue: a company that told what it set up, and not whether its books have begun, is “not known” and no fault', () => {
  // Before they begin no account is asked for, and it goes (pressed).
  const [company] = begun().companies!;
  const { [BOOKS_SETTING]: books, ...settings } = company!.settings!;
  assert.ok(books);
  const findings = told(plain, { companies: [{ ...company!, settings }] });
  assert.ok(findings.length > 0);
  for (const { answer, story } of findings)
    assert.equal(answer, 'notKnown', story);
});

test('Issue, a planted fault: no account for a kind it books on', () => {
  const [only, ...more] = told(plain, begun('payable'));
  assert.deepEqual(
    [only?.answer, only?.question, only?.of, more.length],
    ['doesNotHold', 'where', accountFor(kindOfAccount('expense')), 0],
  );
});

test('Issue, a planted fault: nobody may add the account that is missing', () => {
  const design = changed((one) => {
    one.operations = (one.operations as Row[]).filter(
      ({ operationId }) =>
        !/bookkeeping_account_put$/u.test(String(operationId)),
    );
  });
  const [only] = told(design, begun('payable'));
  assert.deepEqual([only?.answer, only?.question], ['doesNotHold', 'who']);
});

/** No form of these lines shows this value any more. */
const boxless = (from: Row, lines: string, value: string) =>
  changed((one) => {
    const query = (one.queries as Row[]).find(
      ({ sourceEntity, queryType }) =>
        (sourceEntity as Row).targetId === entity(lines) && queryType === 'get',
    )!;
    for (const surface of one.surfaces as Row[])
      if ((surface.dataSource as Row | undefined)?.targetId === query.queryId)
        surface.form = { ...(surface.form as Row), omit: [value] };
  }, from);
test('Issue, a planted fault: no form shows the amount of a line', () => {
  const amount = field('oil_bills_lines_amount');
  const [only] = told(boxless(plain, 'oil_bills_lines', amount), ALL);
  assert.deepEqual(
    [only?.answer, only?.question, only?.of],
    ['doesNotHold', 'where', amount],
  );
});

test('Issue, a planted fault: nobody holds the right to press it', () => {
  const [only] = told(plain, {
    ...ALL,
    people: [{ name: 'A clerk', roles: [] }],
  });
  assert.deepEqual([only?.answer, only?.question], ['doesNotHold', 'who']);
});

/** Nobody holds this right any more. */
const without = (right: string) =>
  changed((one) => {
    one.permissions = (one.permissions as Row[]).filter(
      ({ permissionId }) => !String(permissionId).endsWith(right),
    );
  });
test('Use and Void: with all there, nothing is found of any of these types', () => {
  const { types, ways } = checkConfig(plain, ALL);
  for (const one of [
    ...['oil_bills', 'oil_bills_lines', 'oil_paid', 'oil_uses'],
  ]) {
    assert.equal(types.get(entity(one)), 'holds', one);
    assert.ok(ways.get(entity(one))!.length > 0, one);
  }
});

test('Use, a planted fault: the money it takes is never issued', () => {
  const design = without('custom_oil_paid_action_issue');
  const { types, findings } = checkConfig(design, ALL);
  assert.notEqual(types.get(entity('oil_uses')), 'holds');
  assert.ok(
    findings.some(
      ({ answer, question, subject }) =>
        answer === 'doesNotHold' &&
        ['who', 'what'].includes(question) &&
        subject === operation('oil_paid_action_issue'),
    ),
  );
});

test('Use and Void, a planted fault: nobody holds the right', () => {
  const nobody = { ...ALL, people: [{ name: 'A clerk', roles: [] }] };
  for (const act of ['oil_uses_create', 'oil_bills_action_void']) {
    const [only] = told(plain, nobody, operation(act));
    assert.deepEqual([only?.answer, only?.question], ['doesNotHold', 'who']);
  }
});

test('Void, a planted fault: the calendar it needs is not set up', () => {
  const [company] = ALL.companies!;
  const [only] = told(
    plain,
    {
      companies: [
        {
          ...company!,
          setUp: company!.setUp!.filter((one) => one !== CALENDAR.id),
        },
      ],
    },
    operation('oil_bills_action_void'),
  );
  assert.deepEqual(
    [only?.answer, only?.question, only?.of],
    ['doesNotHold', 'where', CALENDAR.id],
  );
});

test('a paper with a part that was never pressed stays “not known”, and says which', () => {
  for (const [key, value] of [
    ['dueTerms', { days: 30 }],
    ['heldAs', 'partOfPrice'],
    ['sending', 'marked'],
  ] as const) {
    const design = changed((one) => {
      (one.openItems as Row[])[0]![key] = value;
    });
    const { findings, types } = checkConfig(design, ALL);
    assert.notEqual(types.get(entity('oil_bills')), 'holds');
    assert.ok(findings.some(({ subject }) => subject === `openItems.${key}`));
  }
  for (const change of [
    {
      allowedRoleIds: [kindOfAccount('cash')],
      defaultRoleId: kindOfAccount('cash'),
    },
    { allowedRoleIds: ['expense', 'cash'].map(kindOfAccount) },
  ]) {
    const design = changed((one) => {
      Object.assign(
        (one.openItemPostings as Row[])[0]!.counterRole as Row,
        change,
      );
    });
    assert.ok(
      checkConfig(design, ALL).findings.some(
        ({ subject }) => subject === `books ${entity('oil_bills')}`,
      ),
    );
  }
});

const billed = papersDesign(wickJobs(true));
const SOLD = begun('revenue', 'receivable');
const BILL = operation('wick_jobs_job_bills_generate');
test('a button that bills lines: with all there, nothing is found', () => {
  const { types, ways } = checkConfig(billed, SOLD);
  for (const one of ['wick_jobs', 'wick_calls', 'job_bills', 'call_bills'])
    for (const type of [one, `${one}_lines`]) {
      assert.equal(types.get(entity(type)), 'holds', type);
      assert.ok(ways.get(entity(type))!.length > 0, type);
    }
  // One that names no stages bills in all but those where it was called off.
  const call = together(billed).acts.get(
    operation('wick_calls_call_bills_generate'),
  );
  assert.deepEqual(call?.from, ['northstar.app:state.custom_wick_calls_open']);
});

test('a button that bills lines, planted faults: whom it bills may stay empty, no box, no right', () => {
  const [first] = told(papersDesign(wickJobs()), SOLD, BILL);
  assert.deepEqual(
    [first?.answer, first?.question, first?.block],
    ['doesNotHold', 'marked', 'billed lines'],
  );
  for (const box of ['amount', 'part', 'done_on']) {
    const id = field(`wick_jobs_lines_${box}`);
    const [only] = told(boxless(billed, 'wick_jobs_lines', id), SOLD, BILL);
    assert.deepEqual(
      [only?.answer, only?.question, only?.of],
      ['doesNotHold', 'where', id],
    );
  }
  const [who] = told(
    billed,
    { ...SOLD, people: [{ name: 'A clerk', roles: [] }] },
    BILL,
  );
  assert.deepEqual([who?.answer, who?.question], ['doesNotHold', 'who']);
});

test('a button that bills lines, a part that was never pressed: it and its paper stay “not known”', () => {
  for (const more of [
    { share: { describeFieldId: field('job_bills_lines_item') } },
    { role: { roleId: kindOfAccount('revenue') } },
    { eachCustomer: true },
  ]) {
    const design = changed((one) => {
      const button = (one.documentGenerations as Row[]).find(
        ({ operationId }) => operationId === BILL,
      )!;
      Object.assign((button.target as Row).lines as Row, more);
    }, billed);
    const { types } = checkConfig(design, SOLD);
    for (const one of ['wick_jobs', 'job_bills'])
      assert.equal(types.get(entity(one)), 'notKnown', one);
    assert.ok(
      told(design, SOLD, BILL).every(({ answer }) => answer === 'notKnown'),
    );
  }
});

const credited = papersDesign([...oilPapers(), ...oilCredits()]);
const CREDIT = operation('oil_credits_action_issue');
test('a credit of billed lines: with all there, nothing is found of its acts', () => {
  const { types, findings } = checkConfig(credited, ALL);
  for (const act of ['issue', 'void'])
    assert.deepEqual(
      told(credited, ALL, operation(`oil_credits_action_${act}`)),
      [],
    );
  assert.equal(types.get(entity('oil_bills')), 'holds');
  // What becomes of a credit whose bill is made void, and of all records that
  // its use looks at, the walk does not follow: no answer of the engine's.
  const left = findings.filter(({ entityId }) =>
    String(entityId).includes('custom_'),
  );
  assert.ok(left.length > 0);
  for (const { answer, story } of left) {
    assert.equal(answer, 'notKnown');
    assert.match(story, /is not followed here|is followed/u);
  }
});

test('a credit of billed lines, planted faults: its bill is never issued, no account', () => {
  const never = changed((one) => {
    one.permissions = (one.permissions as Row[]).filter(
      ({ permissionId }) =>
        !String(permissionId).endsWith('custom_oil_bills_action_issue'),
    );
  }, credited);
  assert.ok(
    told(never, ALL, CREDIT).some(({ answer }) => answer === 'doesNotHold'),
  );
  const [only] = told(credited, begun('payable'), CREDIT);
  assert.deepEqual(
    [only?.answer, only?.question, only?.of],
    ['doesNotHold', 'where', accountFor(kindOfAccount('expense'))],
  );
});

test('a credit of a paper whose lines say their kind stays “not known”', () => {
  const design = changed((one) => {
    Object.assign((one.openItemPostings as Row[])[0]!.counterRole as Row, {
      lineRoleFieldId: field('oil_bills_name'),
    });
  }, credited);
  assert.equal(
    checkConfig(design, ALL).types.get(entity('oil_credits')),
    'notKnown',
  );
});

const goods = papersDesign(wickGoods(true));
const RECEIVE = operation('wick_arrivals_action_receive_stock');
const stock = (inBooks?: string): CheckInput => ({
  companies: [
    {
      name: 'north',
      settings: {
        [NUMBERS_SETTING]: 'yes',
        ...(inBooks !== undefined && { [STOCK_SETTING]: inBooks }),
      },
      setUp: [CALENDAR.id],
    },
  ],
});
test('goods that come in: only the check of a line is not followed; stock in the books, or nobody said, is “not known”', () => {
  const [only, ...more] = told(goods, stock(STOCK_OUTSIDE), RECEIVE);
  // What is left is of the line's own check, which an ordinary block states.
  assert.deepEqual([only?.answer, more.length], ['notKnown', 0]);
  // Its limit is held against that check, and what the two leave is not known.
  assert.match(only!.story, /What the save of that record lets in/u);
  // Nobody said whether the stock is in the books: what it needs there is open.
  const unsaid = told(goods, stock(undefined), RECEIVE);
  assert.ok(unsaid.length > 0);
  assert.ok(unsaid.every(({ answer }) => answer === 'notKnown'));
  assert.match(
    unsaid.map(({ story }) => story).join('\n'),
    /stock of the company in its books/u,
  );
  // It is there, and this act was never switched on for it (SAY-2).
  assert.deepEqual(
    told(goods, stock('yes'), RECEIVE).flatMap(({ answer, of }) =>
      answer === 'notKnown' ? [] : [of],
    ),
    [stockActOn(RECEIVE)],
  );
});

test('goods that come in, planted faults: no box for a value, nobody may, no calendar', () => {
  const cost = field('wick_arrivals_lines_unit_cost');
  const design = changed((one) => {
    const line = (one.fields as Row[]).find(({ fieldId }) => fieldId === cost)!;
    line.presence = 'optional';
  }, goods);
  const [where] = told(
    boxless(design, 'wick_arrivals_lines', cost),
    stock(STOCK_OUTSIDE),
    RECEIVE,
  ).filter(({ answer }) => answer === 'doesNotHold');
  assert.deepEqual([where?.question, where?.of], ['where', cost]);
  const [who] = told(
    goods,
    { ...stock(STOCK_OUTSIDE), people: [{ name: 'A clerk', roles: [] }] },
    RECEIVE,
  );
  assert.deepEqual([who?.answer, who?.question], ['doesNotHold', 'who']);
  const [company] = stock(STOCK_OUTSIDE).companies!;
  const [day] = told(
    goods,
    { companies: [{ ...company!, setUp: [] }] },
    RECEIVE,
  ).filter(({ answer }) => answer === 'doesNotHold');
  assert.deepEqual([day?.question, day?.of], ['where', CALENDAR.id]);
});

test('a bill of goods is known where the stock is outside the books, and nowhere else', () => {
  const design = goodsBillsDesign();
  for (const [said, stories] of [
    [STOCK_OUTSIDE, []],
    ['yes', [/the books of the stock/u]],
    [undefined, [/stock of the company in its books/u]],
  ] as const)
    for (const act of ['issue', 'void']) {
      const [company] = ALL.companies!;
      const settings = {
        ...company!.settings,
        ...(said && { [STOCK_SETTING]: said }),
      };
      const found = told(
        design,
        { companies: [{ ...company!, settings }] },
        operation(`oil_bills_action_${act}`),
        // That a line names a delivery the walk does not follow is no answer
        // of the engine's.
      ).filter(({ story }) => !/is not followed here/u.test(story));
      assert.ok(found.every(({ answer }) => answer === 'notKnown'));
      assert.equal(found.length > 0, stories.length > 0, act);
      for (const one of stories)
        assert.match(found.map(({ story }) => story).join('\n'), one);
    }
});

const issued = operation('job_bills_action_issue');
const says = (design: Row, input: CheckInput, subject: string) =>
  told(design, input, subject)
    .map(({ story }) => story)
    .join('\n');
test('a billed line, held in every stage the job can reach, is known; in fewer it is “not known”, and to press once more is no cure', () => {
  const held = papersDesign(
    jobsWith(['open', 'done'], ['open', 'done', 'closed']),
  );
  assert.equal(checkConfig(held, SOLD).types.get(entity('job_bills')), 'holds');
  for (const [gate, hold] of [
    [['closed'], ['open']],
    [['done'], undefined],
    [
      ['open', 'done'],
      ['open', 'done'],
    ],
  ] as const) {
    const design = papersDesign(jobsWith(gate, hold));
    const { types } = checkConfig(design, SOLD);
    assert.equal(types.get(entity('job_bills')), 'notKnown');
    const found = told(design, SOLD, issued);
    assert.ok(found.length > 0);
    assert.ok(found.every(({ answer }) => answer === 'notKnown'));
    assert.match(says(design, SOLD, issued), /does not hold its lines while/u);
    const { cure } = together(design)
      .acts.get(issued)!
      .needs.find(({ want }) => want.kind === 'open')!;
    assert.doesNotMatch(cure, /once more/u);
  }
});

test('a billed line, a planted fault: an action writes what is frozen, where its button is gone', () => {
  const frozen = field('wick_jobs_their_number');
  // It asks for the value, or a step of it writes one.
  for (const [by, more] of [
    [
      'argumentFields',
      { kind: 'fieldReference', schemaVersion: 'v6', targetId: frozen },
    ],
    [
      'linkedSteps',
      {
        setField: { fieldId: frozen, value: { source: 'literal', value: '7' } },
      },
    ],
  ] as const) {
    const design = changed(
      (one) => {
        const close = (one.stateMachines as Row[])
          .flatMap(({ transitions }) => transitions as Row[])
          .find(({ transitionId }) =>
            String(transitionId).endsWith('custom_wick_jobs_close'),
          )!;
        close[by] = [more];
      },
      papersDesign(jobsWith(['open', 'done'], ['open', 'done', 'closed'])),
    );
    assert.match(says(design, SOLD, issued), /writes a value that/u, by);
  }
});

test('goods at a cost: whoever takes them in reads the movements of stock, and all that says a cost', () => {
  const keeps = (more: readonly string[]) => {
    const { by } = together(goods).acts.get(RECEIVE)!;
    assert.ok(by.kind === 'person');
    const all = by.rights.map(({ permissionId }) => permissionId);
    const design = papersDesign([
      ...wickGoods(true),
      withRightsOnly(
        'keeper',
        'Keeper',
        all.filter((right) => !more.some((one) => right.endsWith(one))),
      ),
    ]);
    return checkConfig(design, stock(STOCK_OUTSIDE)).can.find(
      ({ act }) => act.actId === RECEIVE,
    )!.by;
  };
  const keeper = withRole('Keeper');
  assert.ok(keeps([]).includes(keeper));
  assert.ok(!keeps(['inventory_movement_read']).includes(keeper));
  // Goods without a cost ask for none of that, and back the same as in.
  const rightsOf = (design: Row, act: string) =>
    JSON.stringify(together(design).acts.get(act)!.by);
  assert.doesNotMatch(
    rightsOf(papersDesign(wickGoods(false)), RECEIVE),
    /inventory_movement_read/u,
  );
  assert.match(
    rightsOf(
      goodsBillsDesign(true),
      operation('oil_returned_action_move_goods'),
    ),
    /inventory_movement_read/u,
  );
});

/** These settings, and nothing said of this one. */
const unsaidOf = (settings: Readonly<Record<string, string>>, one: string) =>
  Object.fromEntries(Object.entries(settings).filter(([key]) => key !== one));
test('lot and serial numbers: asked of the company where a line has a box for one', () => {
  const [company] = stock(STOCK_OUTSIDE).companies!;
  const settings = unsaidOf(company!.settings!, NUMBERS_SETTING);
  const unsaid = { companies: [{ ...company!, settings }] };
  assert.match(says(goods, unsaid, RECEIVE), /Track lots and serial numbers/u);
  assert.doesNotMatch(
    says(papersDesign(wickGoods(false)), unsaid, RECEIVE),
    /Track lots/u,
  );
});

test('a limit beside a check or a program of the company is “not known”; beside another box it is met', () => {
  const ISSUED = operation('oil_paid_action_issue');
  const below = (owner: string, box: string, of: readonly unknown[]) =>
    papersDesign([...of, signOf(owner, box, 'lessThan')]);
  const open = (design: Row, act: string, input: CheckInput) => {
    const found = told(design, input, act);
    assert.ok(found.length > 0, act);
    assert.ok(found.every(({ answer }) => answer === 'notKnown'));
    assert.match(says(design, input, act), /has a say in “Amount”/u);
  };
  // W3E and W4 of the reader: the check asks for the opposite of what the act
  // takes, and that is a fault by the names of both (CHECK-JOIN-1).
  const never = (design: Row, act: string, input: CheckInput) => {
    const found = told(design, input, act).filter(
      ({ answer }) => answer === 'doesNotHold',
    );
    assert.ok(found.length > 0, act);
    for (const { question, story } of found) {
      assert.equal(question, 'what');
      assert.match(story, /Two checks can never both pass: .*Amount/u);
    }
  };
  never(below('wick_jobs_lines', 'amount', wickJobs(true)), BILL, SOLD);
  const paid = below('oil_paid', 'amount', oilPapers());
  never(paid, ISSUED, ALL);
  // One that asks for the same as the act leaves nothing to say.
  const same = papersDesign([
    ...oilPapers(),
    signOf('oil_paid', 'amount', 'greaterThanOrEqual'),
  ]);
  assert.deepEqual(told(same, ALL, ISSUED), []);
  assert.deepEqual(told(paid, ALL), []);
  open(
    below('oil_uses', 'amount', oilPapers()),
    operation('oil_uses_create'),
    ALL,
  );
  // One that is worked out from it, and a program that reads it.
  const total = field('wick_jobs_lines_twice');
  const amount = field('wick_jobs_lines_amount');
  const worked = changed((one) => {
    const lifecycle = 'active';
    one.derivedDecimals = [
      ...((one.derivedDecimals as Row[] | undefined) ?? []),
      {
        ...{ fieldId: total, lifecycle },
        expression: {
          ...{ kind: 'arithmetic', operator: 'add' },
          left: { kind: 'field', fieldId: amount },
          right: { kind: 'field', fieldId: amount },
        },
      },
    ];
    const rule = structuredClone(
      (
        below('wick_jobs_lines', 'amount', wickJobs(true)).formulaRules as Row[]
      ).at(-1)!,
    );
    one.formulaRules = [
      JSON.parse(JSON.stringify(rule).replaceAll(amount, total)) as Row,
    ];
  }, billed);
  open(worked, BILL, SOLD);
  open(
    changed((one) => {
      one.logicBlocks = [
        {
          ...{ logicBlockId: 'twice', label: 'Twice', inputs: [], outputs: [] },
          uses: [
            {
              entityId: entity('wick_jobs_lines'),
              ...{ inputs: [{ port: 'one', fieldId: amount }], sets: [] },
              guards: [],
            },
          ],
        },
      ];
    }, billed),
    BILL,
    SOLD,
  );
});

test('another currency: every act that books, or uses what was booked, is “not known” by that name', () => {
  const [company] = ALL.companies!;
  for (const said of ['yes', undefined]) {
    const rest = unsaidOf(company!.settings!, CURRENCY_SETTING);
    const input = {
      companies: [
        {
          ...company!,
          settings: said ? { ...rest, [CURRENCY_SETTING]: said } : rest,
        },
      ],
    };
    for (const act of [
      ...['oil_bills_action_issue', 'oil_bills_action_void'],
      ...['oil_paid_action_issue', 'oil_uses_create'],
    ]) {
      const found = told(plain, input, operation(act));
      assert.ok(found.length > 0, act);
      assert.ok(found.every(({ answer }) => answer === 'notKnown'));
      assert.match(says(plain, input, operation(act)), /other currencies/u);
    }
  }
});

test('money that is taken off again: closed books refuse it in another currency, and that is said', () => {
  const { hints } = checkConfig(plain, ALL);
  assert.match(
    JSON.stringify(hints),
    /Take Oil paid off Oil bills again.{0,200}closed through today/u,
  );
});

test('what stands on a bank statement, an account kept for another company, a name that may be empty: each is said', () => {
  const codes = (design: Row, act: string) =>
    new Set(
      together(design)
        .acts.get(operation(act))!
        .needs.map(({ refusal }) => refusal),
    );
  const sells = papersDesign(wickPapers());
  for (const one of ['bank.entryMatched', 'bank.entryFinished']) {
    assert.ok(codes(sells, 'wick_bank_action_void').has(one));
    assert.ok(!codes(sells, 'wick_bills_action_void').has(one));
  }
  const reserved = 'openItemPost.lineAccountReserved';
  assert.ok(!codes(sells, 'wick_bills_action_issue').has(reserved));
  assert.ok(
    codes(
      papersDesign(eachLineSays(wickPapers())),
      'wick_bills_action_issue',
    ).has(reserved),
  );
  const named = (sure: boolean) =>
    together(papersDesign(namedJobs(sure)))
      .acts.get(BILL)!
      .needs.some(({ says }) => /what a line chose has to have/u.test(says));
  assert.deepEqual([named(true), named(false)], [false, true]);
});
