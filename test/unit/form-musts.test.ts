/**
 * STAR-1: what the contract says of the boxes of a form, and that the script of
 * the page reads it as the server does. Ten made-up forms; test cases only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { recordFormAsks } from '../../apps/web/src/form-boxes.js';
import { FORM_MUSTS_CLIENT_SCRIPT } from '../../apps/web/src/form-musts-client.js';
import { boxMarks, loadFormAsks } from '../../apps/web/src/form-musts.js';
import type { ValueCase } from '../../packages/canonical-model/src/config-contract.js';
import {
  caseHolds,
  formContracts,
  waysHold,
  type FormContract,
} from '../../packages/canonical-model/src/form-musts.js';
import { field, operation, relation } from '../helpers/config-made-up.js';
import {
  formDesign,
  FORMS,
  LINE_STEPS,
  WORDS,
} from '../helpers/form-musts-design.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const contracts = formContracts(formDesign());
const of = (local: string, does = 'create'): FormContract =>
  contracts.get(operation(`${local}_${does}`))!;
/** With these answers in the other boxes: has to be filled in, or is refused. */
const says = (
  form: string,
  box: string,
  typed: Record<string, string>,
  does?: string,
) => {
  const one = of(form, does).boxes.get(box);
  const held = (rules: NonNullable<typeof one>['must'] = []) =>
    rules
      .filter(({ when }) => waysHold(when, (id) => typed[id] ?? ''))
      .map(({ says: words }) => words);
  return { must: held(one?.must), unused: held(one?.unused) };
};
const answer = (one: string) => `northstar.app:option.custom_visit_for_${one}`;

test('a must that an answer brings, and a box that one leaves nothing in', () => {
  const keeper = relation('visit_keeper');
  const where = (one: string) =>
    says('visit', keeper, { [field('visit_for')]: one });
  assert.deepEqual(where(answer('keeper')), {
    must: [WORDS.keeper],
    unused: [],
  });
  assert.deepEqual(where(answer('nobody')), {
    must: [],
    unused: [WORDS.nobody],
  });
  for (const one of [answer('press'), ''])
    assert.deepEqual(where(one), { must: [], unused: [] });
  // An edit takes no link, so it has no box there.
  assert.equal(of('visit', 'update').boxes.size, 0);
});

test('a must above a number, exactly', () => {
  for (const does of ['create', 'update'])
    for (const [barrels, must] of [
      ['100', false],
      ['100.00', false],
      ['101', true],
      ['100.000000000000000001', true],
      ['-5', false],
      ['', false],
      ['many', false],
    ] as const)
      assert.deepEqual(
        says(
          'oil_order',
          field('oil_order_reason'),
          { [field('oil_order_barrels')]: barrels },
          does,
        ).must,
        must ? [WORDS.reason] : [],
        barrels,
      );
});

test('of two, the one is a must while the other is empty', () => {
  const [phone, mail] = [field('contact_phone'), field('contact_mail')];
  assert.deepEqual(says('contact', phone, {}).must, [WORDS.either]);
  assert.deepEqual(says('contact', phone, { [mail]: 'a' }).must, []);
  assert.deepEqual(says('contact', mail, { [phone]: '1' }).must, []);
});

test('a program that reads a box makes it a must; one that only fills in does not', () => {
  for (const does of ['create', 'update']) {
    assert.match(
      says('wick', field('wick_hours'), {}, does).must[0]!,
      /reads/u,
    );
    assert.equal(of('rope', does).boxes.size, 0);
  }
  // What a program writes is no must of a person.
  assert.equal(of('wick').boxes.has(field('wick_length')), false);
});

test('what is not known is not said', () => {
  // It hangs on a value of another record, which stands on no box here.
  assert.equal(of('call').boxes.size, 0);
  for (const local of ['lamp', 'bell', 'voyage'])
    assert.equal(of(local).boxes.size, 0, local);
});

test('what stands elsewhere: a calendar, and a record to choose', () => {
  assert.deepEqual(
    FORMS.filter((local) => of(local).elsewhere.length),
    ['tide'],
  );
  assert.deepEqual(
    [...of('voyage').choices],
    [[relation('voyage_permit'), 'There has to be a Permit to choose.']],
  );
});

test('a line has its own, and so has its header', () => {
  const lines = formContracts(composeSteps(LINE_STEPS).authored);
  assert.deepEqual(
    [...lines.get(operation('mendings_lines_create'))!.boxes.keys()],
    [field('mendings_lines_why')],
  );
  assert.deepEqual(
    [...lines.get(operation('mendings_create'))!.boxes.keys()],
    [field('mendings_reason')],
  );
});

test('the script of the page reads a case as the server does', () => {
  const body = /const NUMBER[\s\S]*?const holds[\s\S]*?\n {2}\};/u.exec(
    FORM_MUSTS_CLIENT_SCRIPT,
  )![0];
  const holds = new Function(`${body}\nreturn holds;`)() as typeof caseHolds;
  const value = 'box';
  const cases: ValueCase[] = [
    { value, filled: true },
    { value, filled: false },
    { value, oneOf: ['a', '100'] },
    { value, above: '100' },
    { value, atLeast: '100' },
    { value, atMost: '100' },
    { value, below: '-0.5' },
    { value, filled: true, above: '-1', below: '2.50' },
  ];
  for (const one of cases)
    for (const typed of [
      ...[
        '',
        ' ',
        'a',
        'b',
        '100',
        '100.0',
        '100.01',
        '99.99',
        '-0.5',
        '-0.51',
      ],
      ...['-1', '2.5', '2.49999999999999999999', '1,5', '1e3', ' 100 ', '٣'],
    ])
      assert.equal(
        holds(one, typed),
        caseHolds(one, typed),
        `${JSON.stringify(one)} of “${typed}”`,
      );
});

const names = {
  nameOf: (id: string) => `value:${id}`,
  valueOf: () => '',
  kept: false,
};
test('a box that this form does not show is no reason to mark another', () => {
  const box = field('oil_order_reason');
  const typed = { ...names, valueOf: () => '500' };
  assert.equal(boxMarks(of('oil_order'), box, typed).now, true);
  const without = boxMarks(of('oil_order'), box, {
    ...typed,
    nameOf: () => undefined,
  });
  assert.deepEqual([without.may, without.holder], [false, '']);
  // Nothing at all where nothing is known.
  assert.equal(boxMarks(undefined, box, typed).holder, '');
  // What nobody touched on a saved record is saved as it stands.
  const empty = {
    ...names,
    valueOf: (id: string) => (id === box ? '' : '500'),
  };
  assert.equal(boxMarks(of('oil_order'), box, empty).now, true);
  assert.equal(
    boxMarks(of('oil_order'), box, { ...empty, kept: true }).now,
    false,
  );
});

test('who is not shown a box that is a must reads whom to ask', async () => {
  const view = { projections: { surface: { payload: {} } } } as never;
  const hours = field('wick_hours');
  const wick = {
    operationId: operation('wick_create'),
    intent: 'create',
    inputFields: [
      { fieldId: field('wick_name'), kind: 'textFieldType', required: true },
      { fieldId: hours, kind: 'integerFieldType', required: false },
    ],
  };
  await loadFormAsks(
    view,
    {
      formAsks: (_, ids) =>
        Promise.resolve(new Map(ids.map((id) => [id, contracts.get(id)!]))),
    },
    [wick],
    null,
  );
  const needs = (withheldFieldIds: readonly string[], record: unknown = null) =>
    recordFormAsks(
      {
        view,
        surface: {
          fieldIds: [field('wick_name')],
          fields: [],
          withheldFieldIds,
        },
      } as never,
      wick as never,
      record as never,
    ).needs(
      (id) => (id === hours ? 'Hours' : 'Name'),
      () => undefined,
    );
  assert.match(
    needs([hours]),
    /“Hours” has to be filled in, and it is not shown to you\. Ask somebody/u,
  );
  assert.match(needs([field('wick_name')]), /“Name” has to be filled in/u);
  assert.equal(needs([field('wick_length')]), '');
  assert.equal(needs([hours], { values: {} }), '');
  assert.equal(needs([]), '');
});
