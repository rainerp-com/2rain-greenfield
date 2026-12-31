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
import { takenDesign } from '../helpers/config-taken.js';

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
    findings.filter(({ answer }) => answer === 'doesNotHold'),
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
