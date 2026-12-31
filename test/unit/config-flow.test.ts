/**
 * SAY-FLOW: what the making of papers and the workflows state, in the check: a
 * set-up that has everything, and one planted fault for each kind, told by its
 * right name. The types are made up; no code names one. They are pressed in
 * `config-flow.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  eachLine,
  eachLinked,
  lampRoles,
  oneOfItsOwn,
  option,
  stamped,
  whatIsShort,
} from '../helpers/config-flow.js';
import {
  check,
  compare,
  designOf,
  entity,
  fixed,
  operation,
  own,
  type,
  whole,
} from '../helpers/config-made-up.js';

const READY = { companies: [{ name: 'north', setUp: [CALENDAR.id] }] };
/** What is told of a button. */
const told = (design: Row, button: string, input: object = READY) =>
  checkConfig(design, input).findings.filter(
    ({ subject }) => subject === operation(`${button}_generate`),
  );
const says = (found: ReturnType<typeof told>) =>
  found.map(({ answer, of, story }) => `${answer} ${String(of)} ${story}`);

test('a button that makes a record: nothing is found where all is there', () => {
  const design = designOf([
    ...stamped(),
    ...eachLine(),
    ...whatIsShort(),
    ...oneOfItsOwn(),
    ...eachLinked(false),
  ]);
  for (const button of [
    ...['lamp_call_lamp_visit', 'lamp_round_lamp_task'],
    ...['lamp_list_lamp_wish', 'lamp_list_lamp_plan'],
    ...['lamp_need_lamp_work', 'lamp_street_lamp_repair'],
  ])
    assert.deepEqual(says(told(design, button)), [], button);
});

test('a moment that it stamps: not known without a word of the calendar, and a fault without one', () => {
  const design = designOf(stamped());
  const button = 'lamp_call_lamp_visit';
  const [open] = told(design, button, {});
  assert.equal(open?.answer, 'notKnown');
  assert.match(open.story, /business calendar/u);
  const [none] = told(design, button, {
    companies: [{ name: 'north', setUp: [] }],
  });
  assert.equal(none?.answer, 'doesNotHold');
});

test('planted faults: a box that may stay empty, and that the new record cannot do without', () => {
  for (const [patches, button, box, block] of [
    [eachLine(false), 'lamp_round_lamp_task', 'Street', 'button'],
    [whatIsShort(false), 'lamp_list_lamp_plan', 'Who', 'made record'],
    [oneOfItsOwn(false), 'lamp_need_lamp_work', 'has to be', 'made record'],
    [eachLinked(false, false), 'lamp_street_lamp_repair', 'Height', 'button'],
  ] as const) {
    const [first] = told(designOf(patches), button);
    assert.equal(first?.answer, 'doesNotHold', button);
    assert.equal(first.block, block);
    assert.match(first.story, new RegExp(box, 'u'));
  }
});

test('one for each linked record: made as its own button makes it', () => {
  // That one copies lines, and whether a linked record has any is not known.
  const [open, ...more] = told(
    designOf(eachLinked(true)),
    'lamp_street_lamp_repair',
  );
  assert.deepEqual(
    [open?.answer, open?.block, more.length],
    ['notKnown', 'made record', 0],
  );
  // And never, where its own button is not there in those stages.
  const apart = told(
    designOf(eachLinked(true, true, ['old'])),
    'lamp_street_lamp_repair',
  );
  assert.ok(
    apart.some(
      ({ answer, story }) =>
        answer === 'doesNotHold' && /in any of the stages/u.test(story),
    ),
    says(apart).join('\n'),
  );
});

test('whoever presses it for all of them holds the right of their own button too', () => {
  const act = together(
    designOf([...eachLinked(true), ...lampRoles()]),
  ).acts.get(operation('lamp_street_lamp_repair_generate'))!;
  assert.ok(act.by.kind === 'person');
  assert.deepEqual(
    act.by.rights.map(({ permissionId, to }) => [
      permissionId.split('custom_')[1],
      to,
    ]),
    [
      ['lamp_street_lamp_repair_generate', 'press'],
      ['lamp_street_read', 'read'],
      ['lamp_post_read', 'read'],
      ['lamp_post_lamp_repair_generate', 'inside'],
    ],
  );
});

test('nothing to make one from: that no act of the design adds a line is told', () => {
  const design = structuredClone(designOf(eachLine()));
  design.operations = (design.operations as Row[]).filter(
    ({ operationId }) => operationId !== operation('lamp_round_lines_create'),
  );
  const [first] = told(design, 'lamp_round_lamp_task');
  assert.equal(first?.answer, 'notKnown');
  assert.equal(first.block, 'made record');
});

test('an answer without a partner is a hint, and an amount somebody said yes to is not known', () => {
  const act = (design: Row) =>
    together(design).acts.get(operation('lamp_call_lamp_visit_generate'))!;
  const partner = ({ says: words }: { says: string }) =>
    /has no partner for/u.test(words);
  assert.ok(!act(designOf(stamped())).needs.some(partner));
  assert.ok(act(designOf(stamped(true))).needs.some(partner));
});

test('an answer that becomes another one is not taken for the same in the checks of the new record', () => {
  const button = 'lamp_call_lamp_visit';
  const design = structuredClone(
    designOf([
      ...stamped(),
      type('Lamp size', [{ label: 'Wide', type: 'number' }]),
      check(
        'lamp_size',
        'wide',
        compare(own('lamp_size_wide'), 'greaterThan', whole(1)),
      ),
    ]),
  );
  // The same check, of the choice of the new record.
  const rule = (design.formulaRules as Row[]).find(({ targetId }) =>
    String(targetId).endsWith('lamp_size'),
  )!;
  Object.assign(rule, {
    targetId: entity('lamp_visit'),
    boundOperationIds: [operation('lamp_visit_create')],
    predicate: compare(
      own('lamp_visit_order'),
      'equal',
      fixed({ kind: 'text', value: option('lamp_visit_order_first') }),
    ),
  });
  const found = told(design, button);
  assert.deepEqual(
    found.map(({ answer }) => answer),
    ['notKnown'],
    says(found).join('\n'),
  );
});
