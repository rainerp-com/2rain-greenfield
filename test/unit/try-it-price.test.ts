/**
 * OUTSIDE-1-B2: the question of amounts as the list of questions, the approver
 * and the page see it, and each rule that no question can price. Record types
 * are made up here and named by no code.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { engineQuestions } from '../../packages/canonical-model/src/engine-sources.js';
import {
  sharedRoles,
  TIME_ALSO,
  TIME_WHYS,
} from '../../packages/canonical-model/src/time-price-question.js';
import { firstPageSentences } from '../../packages/customization/src/first-page-words.js';
import { whyNever } from '../../packages/postgres-provider/src/time-price-question-read.js';
import { composeHires } from '../helpers/hire-design.js';
import { pagesThatAsk, questionOf } from '../helpers/try-price-design.js';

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
  assert.equal(why(rule(), rule({ pricedBy: {} })), 'byThing');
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
