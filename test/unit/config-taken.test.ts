/**
 * SAY-2: what the engine of lines that take stock states, in the check: orders
 * that have everything, and one planted fault for each kind, told by its right
 * name. The orders are made up; no code names one. They are pressed in
 * `config-taken.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  together,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import {
  STOCK_OUTSIDE,
  STOCK_SETTING,
} from '../../packages/canonical-model/src/config-blocks-goods.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  entity,
  field,
  id,
  operation,
  relation,
} from '../helpers/config-made-up.js';
import { stockActOn } from '../../packages/canonical-model/src/config-blocks-stock-books.js';
import {
  dealsDesign,
  listDesign,
  takenDesign,
} from '../helpers/config-taken.js';

const made = takenDesign();
const ALL: CheckInput = {
  companies: [
    {
      name: 'north',
      settings: { [STOCK_SETTING]: STOCK_OUTSIDE, books: 'notBegun' },
      setUp: [CALENDAR.id],
    },
  ],
};
const TYPES = ['wick_sales', 'wick_calls', 'wick_waits'] as const;
const TAKE = (type: string) => operation(`${type}_lines_stock_draft_take`);
const told = (design: Row, subject: string, input = ALL) =>
  checkConfig(design, input).findings.filter((one) => one.subject === subject);
const changed = (work: (design: Row) => void): Row => {
  const design = structuredClone(made);
  work(design);
  return design;
};
/** A design whose first take that is of this type says this as well. */
const saying = (type: string, more: (host: Row) => void) =>
  changed((design) => {
    const op = (design.operations as Row[]).find(
      ({ operationId }) => operationId === TAKE(type),
    )!;
    more((op.lineStock as Row).host as Row);
  });

test('lines that take stock: with all there, no act of the orders is a fault', () => {
  const { findings } = checkConfig(made, ALL);
  assert.deepEqual(
    findings.filter(
      ({ answer, subject }) =>
        answer === 'doesNotHold' && /custom_/u.test(subject),
    ),
    [],
  );
  for (const type of TYPES) assert.deepEqual(told(made, TAKE(type)), []);
});

test('a slip begins where nobody can say it yet: so it stays “not known”, by that name', () => {
  const { types, findings } = checkConfig(made, ALL);
  for (const type of TYPES)
    for (const paper of ['slip', 'return']) {
      const one = entity(`${type}_lines_stock_${paper}`);
      assert.equal(types.get(one), 'notKnown');
      const [found] = findings.filter(
        ({ subject }) => subject === `begins ${one}`,
      );
      assert.match(found!.story, /later stage than its first/u);
    }
});

test('every act of a slip is there with its own stage, and takes the rights of all it names', () => {
  const { acts } = together(made);
  const at = (one: string) => acts.get(operation(one))!;
  const state = (one: string) => id(`state.custom_${one}`);
  assert.deepEqual(at('wick_sales_lines_stock_draft_take').from, [
    state('wick_sales_open'),
  ]);
  // One that names no stages takes in all but those that call it off.
  assert.deepEqual(at('wick_calls_lines_stock_draft_take').from, [
    state('wick_calls_open'),
  ]);
  assert.deepEqual(at('wick_sales_lines_stock_slip_take').from, [
    state('wick_sales_lines_stock_slip_ready'),
  ]);
  const { by } = at('wick_sales_lines_stock_slip_take');
  assert.ok(by.kind === 'person');
  for (const right of [
    ...[
      'custom_wick_sales_read',
      'custom_wick_sales_lines_stock_slip_lines_read',
    ],
    ...['item_read', 'location_read'],
  ])
    assert.ok(
      by.rights.some(
        ({ permissionId }) => permissionId === id(`permission.${right}`),
      ),
      right,
    );
});

test('planted faults: no place, no box, nobody may, no calendar', () => {
  // The place may stay empty, and nothing says that taking needs it.
  const shelf = relation('wick_sales_shelf');
  const loose = changed((design) => {
    const link = (design.relations as Row[]).find(
      ({ relationId }) => relationId === shelf,
    )!;
    link.cardinality = 'manyToOne';
    link.presence = 'optional';
    delete link.required;
  });
  const [marked] = told(loose, TAKE('wick_sales'));
  assert.deepEqual(
    [marked?.answer, marked?.question, marked?.of],
    ['doesNotHold', 'marked', shelf],
  );

  for (const [type, box] of [
    ['wick_calls', relation('wick_calls_lines_shelf')],
    ['wick_sales', field('wick_sales_lines_asked')],
  ] as const) {
    const design = changed((one) => {
      for (const row of [...(one.fields as Row[]), ...(one.relations as Row[])])
        if ([row.fieldId, row.relationId].includes(box))
          row.presence = 'optional';
      const query = (one.queries as Row[]).find(
        ({ sourceEntity, queryType }) =>
          (sourceEntity as Row).targetId === entity(`${type}_lines`) &&
          queryType === 'get',
      )!;
      for (const surface of one.surfaces as Row[])
        if ((surface.dataSource as Row | undefined)?.targetId === query.queryId)
          surface.form = { ...(surface.form as Row), omit: [box] };
    });
    const [only] = told(design, TAKE(type));
    assert.deepEqual(
      [only?.answer, only?.question, only?.of],
      ['doesNotHold', 'where', box],
    );
  }

  const [who] = told(made, TAKE('wick_sales'), {
    ...ALL,
    people: [{ name: 'A clerk', roles: [] }],
  });
  assert.deepEqual([who?.answer, who?.question], ['doesNotHold', 'who']);

  const [company] = ALL.companies!;
  const [day] = told(made, TAKE('wick_sales'), {
    companies: [{ ...company!, setUp: [] }],
  });
  assert.deepEqual(
    [day?.answer, day?.question, day?.of],
    ['doesNotHold', 'where', CALENDAR.id],
  );
});

test('a planted fault: it takes in a stage that no order gets to', () => {
  const design = changed((one) => {
    one.permissions = (one.permissions as Row[]).filter(
      ({ permissionId }) =>
        permissionId !== id('permission.custom_wick_sales_action_open'),
    );
  });
  const { findings } = checkConfig(design, ALL);
  assert.ok(
    findings.some(
      ({ answer, subject }) =>
        answer === 'doesNotHold' &&
        subject === operation('wick_sales_action_open'),
    ),
  );
  assert.notEqual(
    checkConfig(design, ALL).types.get(entity('wick_sales')),
    'holds',
  );
});

test('a part that was never pressed: the orders stay “not known”, and which part is said', () => {
  const some = id('operation.custom_wick_sales_action_open');
  for (const [part, more] of [
    ['limitPerSlip', { limitPerSlip: field('wick_sales_lines_asked') }],
    ['linesFollow', { linesFollow: { held: true } }],
    ['costPlan', { costPlan: { state: 'a', states: ['b'] } }],
    ['costFor', { costFor: { relation: 'a', part: 'b' } }],
    ['itemLater', { itemLater: { setBy: some, words: 'b' } }],
    ['sets', { sets: { lines: 'a' } }],
  ] as const) {
    const design = saying('wick_sales', (host) => Object.assign(host, more));
    const { types, findings } = checkConfig(design, ALL);
    assert.equal(types.get(entity('wick_sales')), 'notKnown', part);
    const [found] = findings.filter(
      ({ subject }) => subject === `takes ${entity('wick_sales')}`,
    );
    assert.match(found!.story, new RegExp(`yet: ${part}`, 'u'));
    assert.ok(
      findings.some(
        ({ subject }) => subject === `operations.lineStock.host.${part}`,
      ),
      part,
    );
  }
  for (const part of ['waitingStates', 'approvedMoves', 'declineMoves']) {
    const design = saying('wick_waits', (host) => {
      host.hold = { ...(host.hold as Row), [part]: [some] };
    });
    assert.ok(
      checkConfig(design, ALL).findings.some(
        ({ subject }) => subject === `takes ${entity('wick_waits')}`,
      ),
      part,
    );
  }
});

const deals = dealsDesign();
const CREDIT = operation('wick_deals_deal_credits_generate');
/** Nobody holds this right any more. */
const without = (from: Row, right: string): Row => {
  const design = structuredClone(from);
  design.permissions = (design.permissions as Row[]).filter(
    ({ permissionId }) => !String(permissionId).endsWith(right),
  );
  return design;
};
test('a credit for what came back: with all there, nothing is found; planted faults', () => {
  assert.deepEqual(told(deals, CREDIT), []);
  // Nobody confirms what comes back, or nobody issues the bill: that act is the
  // fault, and the button is in nobody's reach with it.
  for (const act of [
    'custom_wick_deals_lines_stock_return_put_back',
    'custom_deal_bills_action_issue',
  ]) {
    const { can, findings } = checkConfig(without(deals, act), ALL);
    assert.ok(!can.some(({ act: one }) => one.actId === CREDIT), act);
    assert.ok(
      findings.some(
        ({ answer, question, subject }) =>
          answer === 'doesNotHold' &&
          question === 'who' &&
          subject === id(`operation.${act}`),
      ),
      act,
    );
  }
  // One of its clerks may not open the bills: then it is not theirs to press.
  const { by } = checkConfig(deals, ALL).can.find(
    ({ act }) => act.actId === CREDIT,
  )!;
  const may = (role: string) => by.includes(`somebody with the role “${role}”`);
  assert.deepEqual(['Clerk', 'Handless clerk', 'Billless clerk'].map(may), [
    true,
    true,
    false,
  ]);
  const [company] = ALL.companies!;
  const [day] = told(deals, CREDIT, {
    companies: [{ ...company!, setUp: [] }],
  });
  assert.deepEqual(
    [day?.answer, day?.question, day?.of],
    ['doesNotHold', 'where', CALENDAR.id],
  );
});

test('a credit for what came back, with a part that was never pressed, stays “not known”', () => {
  const design = structuredClone(deals);
  const button = (design.documentGenerations as Row[]).find(
    ({ operationId }) => operationId === CREDIT,
  )!;
  button.readyStateIds = [id('state.custom_wick_deals_open')];
  const { findings, types } = checkConfig(design, ALL);
  assert.ok(findings.some(({ subject }) => subject === `credits ${CREDIT}`));
  assert.equal(types.get(entity('wick_deals')), 'notKnown');
});

test('orders from a list: nothing is found; one that needs what the list does not put in is a fault', () => {
  const ORDERS = `orders into ${entity('wick_buys')}`;
  assert.deepEqual(told(listDesign(), ORDERS), []);
  const [must, ...more] = told(listDesign(true), ORDERS);
  assert.deepEqual(
    [must?.answer, must?.question, more.length],
    ['doesNotHold', 'what', 0],
  );
  assert.match(must!.story, /“Asked by” has to be filled in/u);
  const [who] = told(
    without(listDesign(), 'custom_wick_buys_lines_create'),
    ORDERS,
  );
  assert.deepEqual([who?.answer, who?.question], ['doesNotHold', 'who']);
});

test('stock in the books: each act is asked whether it is switched on, and outside nothing comes in again', () => {
  const acts = [
    ...['oil_arrivals_action_receive_stock', 'oil_returned_action_move_goods'],
    ...['oil_again_action_move_goods', 'wick_deals_lines_stock_slip_take'],
    'wick_deals_lines_stock_return_put_back',
  ].map(operation);
  const company = (stock: string | undefined, on: readonly string[]) => ({
    companies: [
      {
        name: 'north',
        settings: {
          books: 'begun',
          ...(stock === undefined ? {} : { [STOCK_SETTING]: stock }),
        },
        setUp: [CALENDAR.id, ...on.map(stockActOn)],
      },
    ],
  });
  const faults = (input: CheckInput) =>
    checkConfig(deals, input).findings.filter(
      ({ answer, subject }) =>
        answer === 'doesNotHold' && acts.includes(subject),
    );
  assert.deepEqual(faults(company('yes', acts)), []);
  for (const act of acts) {
    const [only, ...more] = faults(
      company(
        'yes',
        acts.filter((one) => one !== act),
      ),
    );
    assert.deepEqual(
      [only?.subject, only?.question, only?.of, more.length],
      [act, 'where', stockActOn(act), 0],
    );
    assert.match(only!.story, /Choose the accounts of stock/u);
  }
  const [outside, ...more] = faults(company(STOCK_OUTSIDE, []));
  assert.deepEqual(
    [outside?.subject, more.length],
    [operation('oil_again_action_move_goods'), 0],
  );
  // Nobody said: it is “not known”, and with all switched on no fault besides.
  assert.ok(
    told(deals, acts[0]!, company(undefined, acts)).some(({ story }) =>
      /stock of the company in its books/u.test(story),
    ),
  );
  // One that keeps no cost is offered nowhere on that page; where nobody told
  // anything of the company, that is no fault.
  const slip = operation('wick_calls_lines_stock_slip_take');
  assert.ok(
    told(made, slip, company('yes', [slip])).some(
      ({ answer, story }) =>
        answer === 'doesNotHold' && /keeps a quantity alone/u.test(story),
    ),
  );
  assert.ok(told(made, slip, {}).every(({ answer }) => answer === 'notKnown'));
});
