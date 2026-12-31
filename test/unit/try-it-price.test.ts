/**
 * OUTSIDE-1-B2: the question of amounts as the list of questions, the approver
 * and the page see it, and each rule that no question can price. Record types
 * are made up here and named by no code.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { engineQuestions } from '../../packages/canonical-model/src/engine-sources.js';
import { pricedAsks } from '../../packages/canonical-model/src/priced-things.js';
import {
  sharedRoles,
  TIME_ALSO,
  TIME_WHYS,
} from '../../packages/canonical-model/src/time-price-question.js';
import { firstPageSentences } from '../../packages/customization/src/first-page-words.js';
import { whyNever } from '../../packages/postgres-provider/src/time-price-question-read.js';
import { composeHires, VISITS } from '../helpers/hire-design.js';
import { pagesThatAsk, questionOf } from '../helpers/try-price-design.js';
import {
  CAVILS,
  LOANS,
  PAIRS,
  THING_OPTIONS,
  THING_TYPES,
} from '../helpers/try-things-design.js';

const AMBITS = {
  local: 'custom_ambits',
  label: 'Ambits',
  tools: 'Ambs',
  schedule: 'end',
  rule: 'Rule of ambits',
  units: ['day'],
  prices: [],
} as const;

test('one question for each type a rule bills by time, and what it is given', () => {
  const { authored, before } = composeHires([AMBITS], false, {
    last: pagesThatAsk([AMBITS], 3),
  });
  const question = engineQuestions(authored).get(questionOf(AMBITS))!;
  assert.deepEqual(
    [...question.given.once, ...question.given.each.asks].map(
      ({ id, type, required }) => [id, type, required],
    ),
    [
      ['customer', 'record', false],
      ['from', 'minute', true],
      ['until', 'minute', true],
      ['howMany', 'quantity', false],
    ],
  );
  assert.equal(question.amount!.beside, 'before tax');
  // The rights of the rule itself, and of the type.
  assert.ok(question.rests.readQueryIds!.length >= 3);
  // No type without a rule is asked about.
  assert.equal(
    engineQuestions(authored).get(questionOf({ local: 'party' })),
    undefined,
  );
  const [words] = firstPageSentences(
    { ...(before as object), ownPages: undefined, firstPages: undefined },
    authored,
  );
  assert.match(
    words!,
    /an amount and its currency, before tax, or “Ring the yard” with the reason/u,
  );
  assert.match(words!, /more than 3 on one line/u);
  assert.doesNotMatch(words!, /“Yes”|finds how many/u);
});

test('what a rule prices by is a box of each line; one box for one link or booking, whatever the order of the rules', () => {
  const { authored } = composeHires(THING_TYPES, false, THING_OPTIONS);
  const boxes = (type: { readonly local: string }) =>
    engineQuestions(authored)
      .get(questionOf(type))!
      .given.each.asks.map(({ id, label, ofType, required }) => [
        id,
        label,
        ofType?.split('.').at(-1),
        required,
      ]);
  const times = [
    ['from', 'From', undefined, true],
    ['until', 'Until', undefined, true],
    ['howMany', 'How many', undefined, false],
  ];
  // The booked one; a linked one; a kind alone. A rule beside it that prices by
  // nothing brings no box.
  assert.deepEqual(boxes(CAVILS), [
    ['thing', 'Cavs', 'custom_cavs', true],
    ...times,
  ]);
  assert.deepEqual(boxes(LOANS), [
    ['thing', 'Crate', 'custom_crates', true],
    ...times,
  ]);
  assert.deepEqual(boxes(VISITS), [
    ['thing', 'Kind of work', 'custom_work', true],
    ...times,
  ]);

  const about = (type: { readonly local: string }) =>
    engineQuestions(authored).get(questionOf(type))!.about;
  assert.match(about(CAVILS), /priced by the group it is in/u);
  assert.doesNotMatch(about(VISITS), /priced by the group it is in/u);
  // Two of one type: each by its own name, and where they have none, by the
  // rule it is for; never two boxes that read the same.
  assert.deepEqual(
    boxes(PAIRS).map(([, label]) => label),
    ['Front', 'Rear', 'From', 'Until', 'How many'],
  );
  const bare = engineQuestions({ ...authored, surfaces: [] });
  assert.deepEqual(
    bare
      .get(questionOf(PAIRS))!
      .given.each.asks.slice(0, 2)
      .map(({ label }) => label),
    ['Crates, for “Rule of fronts”', 'Crates, for “Rule of rears”'],
  );
  // Something booked is called by its place on the record, not by its type.
  const hold = (
    authored.operations as { label: string; operationId: string }[]
  ).map((one) =>
    one.operationId.endsWith('custom_cavils_cavs_hold')
      ? { ...one, label: 'Hold Front one' }
      : one,
  );
  assert.equal(
    engineQuestions({ ...authored, operations: hold }).get(questionOf(CAVILS))!
      .given.each.asks[0]!.label,
    'Front one',
  );

  const named = { entityId: 'x', queryId: 'q', nameFieldId: 'n' };
  const booked = {
    item: { source: { kind: 'booked', slotId: 's' }, ...named },
  } as const;
  const linked = {
    item: { source: { kind: 'link', relationId: 'r' }, ...named },
  } as const;
  const alone = { group: { relationId: 'g', ...named } } as const;
  const rules = [
    { pricedBy: linked },
    { pricedBy: alone },
    {},
    { pricedBy: booked },
    { pricedBy: linked },
  ];
  const one = pricedAsks(rules);
  const other = pricedAsks([...rules].reverse());
  assert.deepEqual(one.asks, other.asks);
  assert.deepEqual(
    one.asks.map(({ id }) => id),
    ['thing', 'thing2', 'thing3'],
  );
  for (const by of [booked, linked, alone])
    assert.deepEqual(one.askOf(by), other.askOf(by));
  assert.equal(one.askOf(booked).id, 'thing');
  assert.equal(one.askOf(linked).relationId, 'r');
});

test('no reason and no note tells a figure', () => {
  for (const said of [...Object.values(TIME_WHYS), ...Object.values(TIME_ALSO)])
    assert.doesNotMatch(said, /\d|CAD|USD|EUR/u);
});

type Rules = Parameters<typeof whyNever>[0];
const interval = {
  customerFieldId: 'c',
  startFieldId: 's',
  endFieldId: 'e',
  zone: 'UTC',
};
const rule = (
  bindings: object = {},
  plan: object = {},
  read: 'value' | 'instant' = 'value',
) =>
  ({
    plan: { currency: 'CAD', components: [{ kind: 'time' }], ...plan },
    bindings: { agreedInterval: interval, ...bindings },
    roles: { start: { read }, end: { read } },
  }) as unknown as Rules[number];

test('a rule that asks what a question cannot say is refused by its own reason', () => {
  const why = (...rules: Rules[number][]) => whyNever(rules, 'UTC');
  assert.equal(why(rule()), null);
  assert.equal(why(rule(), rule()), null);
  // What it is priced by is asked, line by line.
  assert.equal(why(rule(), rule({ pricedBy: {} })), null);
  assert.equal(why(rule(), rule({ rhythm: {} })), 'byCustomer');
  // A meter without readings rates as no use: it would look like a price.
  assert.equal(why(rule({ meterReadings: [] })), 'meter');
  assert.equal(why(rule({ arrearsSource: { kind: 'periodMeter' } })), 'meter');
  assert.equal(why(rule({}, { components: [{ kind: 'meter' }] })), 'meter');
  assert.equal(why(rule(), rule({}, { currency: 'USD' })), 'currencies');
  for (const one of ['customerFieldId', 'startFieldId', 'endFieldId'])
    assert.equal(
      why(rule(), rule({ agreedInterval: { ...interval, [one]: 'x' } })),
      'unlike',
      one,
    );
  assert.equal(whyNever([rule({}, {}, 'instant')], 'America/Edmonton'), 'zone');
  assert.equal(whyNever([rule({}, {}, 'value')], 'America/Edmonton'), null);
  assert.equal(sharedRoles([]), null);
});
