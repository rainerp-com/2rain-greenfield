/**
 * BANK-RULES-1: two things more that every condition can ask: a text has these
 * words, and a day is from the first to the seventh of its month.
 * `condition-words` on PostgreSQL asks the same rows in SQL.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  conditionMisses,
  conditionProblem,
  conditionTruth,
  conditionWords,
  parseBoundCondition,
  type Condition,
  type ConditionValue,
} from '../../packages/canonical-model/src/condition.js';
import {
  conditionOfRows,
  rowsOfCondition,
} from '../../packages/customization/src/condition-draft.js';
import {
  conditionIn,
  rowsOf,
} from '../../apps/web/src/customize-source-condition.js';
import { dayOfMonth, hasWords } from '../helpers/condition-words-rows.js';
import {
  all,
  compare,
  DUE,
  LEFT,
  NOTE,
  number,
  value,
} from '../helpers/view-condition-fixture.js';

const values: readonly ConditionValue[] = [
  { operand: value(NOTE), label: 'Words', kind: 'text' },
  { operand: value(DUE), label: 'Day', kind: 'day' },
  {
    operand: value(LEFT),
    label: 'Amount',
    kind: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
  },
] as never;
const reader =
  (words: string | null, day: string | null, amount = '850') =>
  (operand: ConditionValue['operand']) =>
    operand.kind !== 'field'
      ? null
      : operand.fieldId === NOTE
        ? words === null
          ? null
          : ({ kind: 'text', value: words } as const)
        : operand.fieldId === DUE
          ? day === null
            ? null
            : ({ kind: 'date', value: day } as const)
          : ({
              kind: 'decimal',
              value: amount,
              precision: 38,
              scale: 18,
              currency: 'CAD',
              unit: null,
            } as const);
const asked = (one: Condition, words: string | null, day: string | null) =>
  conditionTruth(one, reader(words, day), null);

test('words stand whole and in order, whatever their case, accents and signs', () => {
  const rent = hasWords('RENT');
  assert.equal(asked(rent, 'Rent, June', null), 'true');
  assert.equal(asked(rent, 'JUNE-RENT/4', null), 'true');
  assert.equal(asked(rent, 'CURRENT ACCOUNT', null), 'false');
  assert.equal(asked(rent, 'RENTAL', null), 'false');
  assert.equal(asked(rent, '', null), 'false');
  assert.equal(asked(rent, null, null), 'unknown');
  assert.equal(asked(hasWords('cafe'), 'CAFÉ DU PORT', null), 'true');
  assert.equal(asked(hasWords('june rent'), 'rent june', null), 'false');
});

test('a day of its month, also of a short one', () => {
  assert.equal(asked(dayOfMonth(1, 7), null, '2026-06-07'), 'true');
  assert.equal(asked(dayOfMonth(1, 7), null, '2026-06-08'), 'false');
  assert.equal(asked(dayOfMonth(28, 31), null, '2026-02-28'), 'true');
  assert.equal(asked(dayOfMonth(1, 7), null, null), 'unknown');
});

test('what a row does not meet is told, so that an almost is one thing', () => {
  const rule = all(
    hasWords('rent'),
    compare(value(LEFT), 'equal', number('850', 'CAD')),
    dayOfMonth(1, 7),
  );
  const misses = (words: string, day: string, amount: string) =>
    conditionMisses(rule, reader(words, day, amount), null).map((one) =>
      conditionWords(one, values),
    );
  assert.deepEqual(misses('RENT', '2026-06-02', '850.00'), []);
  assert.deepEqual(misses('RENT', '2026-06-02', '851.00'), [
    'Amount is CAD 850',
  ]);
  assert.deepEqual(misses('FUEL', '2026-06-20', '850.00'), [
    'Words has “rent”',
    'Day is from day 1 to 7 of its month',
  ]);
});

test('it is said, stored and drafted as every condition is', () => {
  const problem = (one: Condition) =>
    conditionProblem(one, values, { rowLabel: 'Bank line', ofCompany: true });
  assert.equal(problem(hasWords('rent')), null);
  assert.equal(
    problem(hasWords('--')),
    'Say which words Words has: a letter or a number at least.',
  );
  assert.equal(
    problem({ ...hasWords('rent'), operand: value(DUE) } as Condition),
    'Day is not a text, so it has no words.',
  );
  assert.equal(
    problem({ ...dayOfMonth(1, 7), operand: value(NOTE) } as Condition),
    'Words is not a date, so it is no day of a month.',
  );
  assert.ok(
    parseBoundCondition({ where: all(hasWords('a'), dayOfMonth(1, 7)) }),
  );
  for (const wrong of [
    hasWords(''),
    hasWords('x'.repeat(101)),
    dayOfMonth(0, 7),
    dayOfMonth(7, 1),
    dayOfMonth(1, 32),
  ])
    assert.equal(parseBoundCondition({ where: wrong }), null);
  const typed = all(hasWords('rent'), dayOfMonth(1, 7), dayOfMonth(5, 5));
  const rows = rowsOfCondition(typed, values)!;
  assert.deepEqual(
    rows.rows.map(({ is, a, b }) => [is, a, b]),
    [
      ['hasWords', 'rent', ''],
      ['daysOfMonth', '1', '7'],
      // One day alone needs no second box.
      ['daysOfMonth', '5', ''],
    ],
  );
  assert.deepEqual(conditionOfRows(rows.rows, rows.match, values), typed);
});

test('a report asks for them in the form it has, and reads them back', () => {
  const source = {
    label: 'Lines',
    columns: [
      {
        columnId: 'made.up:column.words',
        label: 'Words',
        value: { kind: 'text' },
      },
      { columnId: 'made.up:column.day', label: 'Day', value: { kind: 'date' } },
    ],
  } as never;
  const typed = (of: string, how: string, answers: string) => ({
    'keep0.column': of,
    'keep0.how': how,
    'keep0.answers': answers,
  });
  const words = conditionIn(
    source,
    typed('made.up:column.words', 'hasWords', 'Rent, May'),
    'keep',
  );
  assert.deepEqual(rowsOf(source, words)?.rows, [
    { of: 'made.up:column.words', is: 'hasWords', answers: 'Rent, May' },
  ]);
  const days = conditionIn(
    source,
    typed('made.up:column.day', 'daysOfMonth', '1, 7'),
    'keep',
  );
  assert.deepEqual(rowsOf(source, days)?.rows, [
    { of: 'made.up:column.day', is: 'daysOfMonth', answers: '1, 7' },
  ]);
  for (const wrong of ['', '7, 1', 'first'])
    assert.throws(
      () =>
        conditionIn(
          source,
          typed('made.up:column.day', 'daysOfMonth', wrong),
          'keep',
        ),
      /from which day of the month to which/u,
    );
});
