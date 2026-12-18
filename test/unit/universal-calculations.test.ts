/**
 * UNIVERSAL-CALCULATIONS-1: one calculation language (the derived-value
 * terms) with least, greatest, explicit rounding, if/else and weekday and
 * weekend-day counts; the Customize formula editor's text, the compile's
 * typing and cycle refusal, and the three proofs evaluated by the server's
 * own evaluator. Silent-harm claims carry expected-red controls
 * (test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CALCULATION_OPERATION_READER,
  countDays,
  declaresCalculation,
  roundExact,
} from '../../packages/canonical-model/src/derived-calculation.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindLineTotals,
  canonicalDecimalText,
  evaluateDerivedChain,
  exactOf,
} from '../../packages/canonical-model/src/line-totals.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  formulaText,
  parseFormula,
  previewFormula,
  renderReleaseDiff,
  type DerivedValueTerm,
} from '../../packages/customization/src/index.js';
import type { LiteralValidationTarget } from '../../packages/customization/src/validation-draft.js';
import {
  formulaForm,
  formulaSelector,
  formulaSubmission,
} from '../../apps/web/src/customize-formula.js';
import type { Authored } from '../helpers/line-totals-fixture.js';
import {
  applyCalculations,
  calculationsAuthored,
  CONTRACT,
  CURRENCY_CREATE_ONLY,
  field,
  FORMULAS,
  formulaMember,
  formulaMembers,
  h,
  HEADER_LIFECYCLE,
  HEADER_PICKER,
  l,
  LINE_PICKER,
  LINES,
} from '../helpers/universal-calculations-fixture.js';

type Json = Record<string, unknown>;
const bind = (authored: Authored) =>
  bindLineTotals(normalizeApplicationPackage(authored));
const fixture = calculationsAuthored();
const bound = (() => {
  const result = bind(fixture);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  return result.binding;
})();

const round = (
  text: string,
  scale: number,
  mode: Parameters<typeof roundExact>[2],
) => canonicalDecimalText(roundExact(exactOf(text)!, scale, mode), scale);

// ----------------------------------------------------------- the language

test('explicit rounding: half even rounds a tie to the even neighbour; the other modes as named', () => {
  assert.equal(round('2.345', 2, 'halfEven'), '2.34');
  assert.equal(round('2.355', 2, 'halfEven'), '2.36');
  assert.equal(round('-2.345', 2, 'halfEven'), '-2.34');
  assert.equal(round('2.3451', 2, 'halfEven'), '2.35');
  assert.equal(round('153.945', 2, 'halfEven'), '153.94');
  assert.equal(round('153.945', 2, 'halfAwayFromZero'), '153.95');
  assert.equal(round('-153.945', 2, 'halfAwayFromZero'), '-153.95');
  assert.equal(round('2.301', 2, 'ceiling'), '2.31');
  assert.equal(round('-2.309', 2, 'ceiling'), '-2.3');
  assert.equal(round('2.309', 2, 'floor'), '2.3');
  assert.equal(round('-2.301', 2, 'floor'), '-2.31');
  assert.equal(round('2.5', 0, 'halfEven'), '2');
  assert.equal(round('3.5', 0, 'halfEven'), '4');
  assert.equal(round('7', 2, 'halfEven'), '7');
});

test('weekdays and weekend days in [from, to) match a day-by-day count', () => {
  const day = (text: string) => Date.parse(`${text}T00:00:00Z`) / 86_400_000;
  // Friday 18 December 2026 to Monday 21 December: Fri, Sat, Sun.
  assert.equal(countDays(day('2026-12-18'), day('2026-12-21'), 'weekdays'), 1);
  assert.equal(
    countDays(day('2026-12-18'), day('2026-12-21'), 'weekendDays'),
    2,
  );
  assert.equal(countDays(day('2026-12-21'), day('2026-12-18'), 'weekdays'), 0);
  for (let from = day('2026-01-01'); from < day('2026-01-15'); from += 1)
    for (let length = 0; length < 40; length += 1) {
      let weekend = 0;
      for (let d = from; d < from + length; d += 1) {
        const weekday = new Date(d * 86_400_000).getUTCDay();
        if (weekday === 0 || weekday === 6) weekend += 1;
      }
      assert.equal(countDays(from, from + length, 'weekendDays'), weekend);
      assert.equal(
        countDays(from, from + length, 'weekdays'),
        length - weekend,
      );
    }
});

// ------------------------------------------------------------- the editor

test('the formula editor reads every proof and prints it back to the same term', () => {
  for (const [entity, target, text] of FORMULAS) {
    const picker = entity === LINES ? LINE_PICKER : HEADER_PICKER;
    const parsed = parseFormula(text, picker);
    assert.equal(
      parsed.status,
      'parsed',
      `${target}: ${JSON.stringify(parsed)}`,
    );
    const term = (parsed as { term: DerivedValueTerm }).term;
    const again = parseFormula(formulaText(term, picker), picker);
    assert.deepEqual(again, parsed, target);
  }
  assert.deepEqual(parseFormula('max([Hours] - 8, 0)', HEADER_PICKER), {
    status: 'parsed',
    term: {
      kind: 'greatest',
      left: {
        kind: 'arithmetic',
        operator: 'subtract',
        left: { kind: 'field', fieldId: h('hours') },
        right: { kind: 'decimalLiteral', value: '8' },
      },
      right: { kind: 'decimalLiteral', value: '0' },
    },
  });
});

test('the formula editor refuses with sentences an owner can act on', () => {
  const refused = (text: string) => {
    const parsed = parseFormula(text, HEADER_PICKER);
    assert.equal(parsed.status, 'refused', text);
    return (parsed as { message: string }).message;
  };
  assert.match(
    refused('[Hourz] * 2'),
    /There is no field named “Hourz”\. You can use \[Customer discount\], \[Revenue\]/u,
  );
  assert.equal(refused('min([Hours], 8'), 'Expected “)” at the end.');
  assert.equal(refused('min([Hours])'), 'min() takes 2 values.');
  assert.equal(
    refused('round([Hours], 2, nearest)'),
    'round() rounds half_even, half_up, up or down at character 19.',
  );
  assert.match(
    refused('if([Hours], 1, 2)'),
    /A condition compares two values with =, <>, <, <=, > or >=/u,
  );
  assert.match(refused('sqrt([Hours])'), /“sqrt” is not a function/u);
  assert.equal(
    refused('[Hours] $ 2'),
    '“$” at character 9 is not part of a formula.',
  );
  assert.equal(refused(''), 'Type a formula.');
  assert.match(
    refused('header[Hours]'),
    /The header has no number named “Hours”/u,
  );
});

test('the visual editor and the AI drafter propose the same change: one member, one placed declaration', () => {
  // What a drafter returns as JSON for "overtime = hours over 8".
  const drafted = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: CONTRACT,
    value: {
      kind: 'derived',
      fieldId: h('overtime_hours'),
      expression: {
        kind: 'greatest',
        left: {
          kind: 'arithmetic',
          operator: 'subtract',
          left: { kind: 'field', fieldId: h('hours') },
          right: { kind: 'decimalLiteral', value: '8' },
        },
        right: { kind: 'decimalLiteral', value: '0' },
      },
    },
  };
  const typed = formulaMember([
    CONTRACT,
    'Overtime hours',
    'max([Hours] - 8, 0)',
  ]);
  assert.deepEqual(typed, drafted);
  const a = applyCalculations([drafted]);
  const b = applyCalculations([typed]);
  assert.equal(a.status, 'applied');
  assert.deepEqual(a, b);
});

// ------------------------------------------------------------ the compile

test('a release with a calculation takes rung 127; the binder orders the chain', () => {
  assert.equal(declaresCalculation(fixture), true);
  assert.ok(
    postingOperationReaderFloors(fixture).includes(
      CALCULATION_OPERATION_READER,
    ),
  );
  assert.ok(CALCULATION_OPERATION_READER <= OPERATION_READER_MAXIMUM);
  const order = [...bound.derived.get(LINES)!].map((entry) => entry.fieldId);
  assert.deepEqual(
    order.indexOf(l('weekend_days')) < order.indexOf(l('billable_weekdays')),
    true,
  );
  assert.deepEqual(
    order.indexOf(l('rental_gross')) < order.indexOf(l('rental_net')),
    true,
  );
});

test('the compile refuses a calculation it cannot type, with the owner sentence', () => {
  const refusedWith = (members: readonly unknown[], message: RegExp) => {
    const applied = applyCalculations([CURRENCY_CREATE_ONLY, ...members]);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    const result = bind((applied as { authored: Authored }).authored);
    assert.equal(result.status, 'refused', JSON.stringify(members));
    assert.match((result as { message: string }).message, message);
  };
  refusedWith(
    [
      formulaMember([
        CONTRACT,
        'Labour',
        'if([Hours] > 8, [Labour rate], [Hours])',
      ]),
    ],
    /Both results of an if\/else have the same currency/u,
  );
  refusedWith(
    [formulaMember([CONTRACT, 'Labour', 'max([Labour rate], [Hours])'])],
    /The smaller or larger of two values compares amounts of the same currency/u,
  );
  refusedWith(
    [formulaMember([CONTRACT, 'Commission', 'round([Revenue], 3, half_even)'])],
    /A rounding is applied once: round to no more than the 2 decimal places/u,
  );
  refusedWith(
    [
      formulaMember([
        CONTRACT,
        'Labour',
        'if([Revenue] > [Hours], [Labour rate], 0)',
      ]),
    ],
    /A condition compares amounts of the same currency/u,
  );
});

test('a cycle of formulas is refused by name, never evaluated', () => {
  const applied = applyCalculations([
    CURRENCY_CREATE_ONLY,
    formulaMember([CONTRACT, 'Regular hours', 'min([Overtime hours], 8)']),
    formulaMember([CONTRACT, 'Overtime hours', 'max([Regular hours] - 8, 0)']),
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const result = bind((applied as { authored: Authored }).authored);
  assert.equal(result.status, 'refused', 'a cycle of formulas was accepted');
  assert.match(
    (result as { message: string }).message,
    /Derived values cannot read each other in a circle: \S+_(regular|overtime)_hours -> \S+_(regular|overtime)_hours -> \S+_(regular|overtime)_hours\./u,
  );
});

// ------------------------------------------------------------- the proofs

const evaluate = (entity: string, values: Record<string, unknown>) =>
  evaluateDerivedChain([...bound.derived.get(entity)!], values).values;

test('weekend rental: minimum duration, weekend rate and the header customer discount, half even', () => {
  const values = evaluate(LINES, {
    [l('start')]: '2026-12-18', // Friday
    [l('end')]: '2026-12-21', // Monday: Fri + Sat + Sun
    [l('minimum_days')]: '5',
    [l('weekday_rate')]: '40.35',
    [l('weekend_rate')]: '25',
    [h('customer_discount')]: '10',
  });
  assert.equal(values[l('weekend_days')], '2');
  // max(1 weekday, 5 minimum - 2 weekend days) = 3
  assert.equal(values[l('billable_weekdays')], '3');
  assert.equal(values[l('rental_gross')], '171.05');
  assert.equal(values[l('discount_share')], '0.1');
  // 171.05 x 0.9 = 153.945: half even keeps 153.94 (half up would be 153.95)
  assert.equal(values[l('rental_net')], '153.94');
  const longer = evaluate(LINES, {
    [l('start')]: '2026-12-14', // Monday
    [l('end')]: '2026-12-28', // two full weeks
    [l('minimum_days')]: '5',
    [l('weekday_rate')]: '40',
    [l('weekend_rate')]: '25',
    [h('customer_discount')]: '0',
  });
  assert.equal(longer[l('billable_weekdays')], '10');
  assert.equal(longer[l('rental_net')], '500');
});

test('commission is a percent of the margin, zero when the margin is not positive', () => {
  const positive = evaluate(CONTRACT, {
    [h('revenue')]: '1000.5',
    [h('cost')]: '600.25',
    [h('commission_rate')]: '0.1',
  });
  assert.equal(positive[h('margin')], '400.25');
  assert.equal(positive[h('commission')], '40.02'); // 40.025, half even
  const loss = evaluate(CONTRACT, {
    [h('revenue')]: '1000.5',
    [h('cost')]: '1200',
    [h('commission_rate')]: '0.1',
  });
  assert.equal(loss[h('margin')], '-199.5');
  assert.equal(loss[h('commission')], '0');
  const unknown = evaluate(CONTRACT, { [h('commission_rate')]: '0.1' });
  assert.equal(
    unknown[h('commission')],
    null,
    'an empty margin is never a silent 0',
  );
});

test('labour: hours x rate with overtime at 1.5 after 8 hours', () => {
  const overtime = evaluate(CONTRACT, {
    [h('hours')]: '10.5',
    [h('labour_rate')]: '30.33',
  });
  assert.equal(overtime[h('regular_hours')], '8');
  assert.equal(overtime[h('overtime_hours')], '2.5');
  // The overtime rate is stored at cents (45.495 -> 45.5) and read as stored.
  assert.equal(overtime[h('overtime_rate')], '45.5');
  assert.equal(overtime[h('labour')], '356.39'); // 242.64 + 113.75
  const short = evaluate(CONTRACT, {
    [h('hours')]: '6',
    [h('labour_rate')]: '30.33',
  });
  assert.equal(short[h('overtime_hours')], '0');
  assert.equal(short[h('labour')], '181.98');
});

test('the live sample result is the stored value: the preview evaluates the placed declaration', () => {
  const samples = {
    [h('revenue')]: '1000.5',
    [h('cost')]: '600.25',
    [h('commission_rate')]: '0.1',
    [h('margin')]: '400.25',
  };
  const stored = evaluate(CONTRACT, samples)[h('commission')];
  const parsed = parseFormula(
    'round(if([Margin] > 0, [Margin] * [Commission rate], 0), 2, half_even)',
    HEADER_PICKER,
  );
  assert.equal(parsed.status, 'parsed');
  assert.deepEqual(
    previewFormula(
      (parsed as { term: DerivedValueTerm }).term,
      { precision: 18, scale: 2 },
      samples,
    ),
    { status: 'value', value: stored },
  );
  // A division nested in a larger formula keeps the places Customize gives
  // it (the value's places plus the literal multiplier's), in the preview too.
  const nested = parseFormula('[Revenue] / [Cost] * 100', HEADER_PICKER);
  assert.deepEqual(
    previewFormula(
      (nested as { term: DerivedValueTerm }).term,
      { precision: 18, scale: 2 },
      samples,
    ),
    { status: 'value', value: '166.68' },
  );
});

test('the release review names each calculation in words', () => {
  const before = applyCalculations([HEADER_LIFECYCLE, CURRENCY_CREATE_ONLY]);
  const diff = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: (before as { authored: Json }).authored as never,
    storage: [],
    to: fixture as never,
  }).text;
  assert.match(diff, /the larger of \(“Hours” − 8\) and 0/u);
  assert.match(diff, /rounded half to even to 2 decimal places/u);
  assert.match(diff, /if “Margin” is more than 0 then/u);
  assert.match(
    diff,
    /the weekend days \(Saturday and Sunday\) from “Start” up to “End”/u,
  );
  void field;
  void formulaMembers;
});

// ------------------------------------------------------------ the screen

test('the Customize formula editor checks with samples, then drafts one addDerivedValue member', () => {
  const target = {
    entityId: CONTRACT,
    label: 'Contract',
    operationIds: [],
    fields: [
      {
        fieldId: h('hours'),
        label: 'Hours',
        valueType: {
          kind: 'decimal',
          precision: 18,
          scale: 2,
          currency: null,
          unit: null,
        },
      },
      {
        fieldId: h('overtime_hours'),
        label: 'Overtime hours',
        valueType: {
          kind: 'decimal',
          precision: 18,
          scale: 2,
          currency: null,
          unit: null,
        },
      },
      { fieldId: h('name'), label: 'Name', valueType: { kind: 'text' } },
    ],
  } as const satisfies LiteralValidationTarget;
  assert.match(formulaSelector([target]), /name="formula"/u);
  const form = formulaForm(target);
  assert.match(form, /<code>\[Hours\]<\/code>/u);
  assert.doesNotMatch(
    form,
    /\[Name\]/u,
    'a text field is not offered to a formula',
  );
  const input = {
    entity: CONTRACT,
    fieldId: h('overtime_hours'),
    formula: 'max([Hours] - 8, 0)',
    [`sample:${h('hours')}`]: '10.5',
  };
  const checked = formulaSubmission(target, { ...input, step: 'check' });
  assert.equal(checked.status, 'form');
  assert.match(
    (checked as { html: string }).html,
    /data-formula-sample="2\.5"/u,
  );
  const wrong = formulaSubmission(target, {
    ...input,
    formula: '[Hourz]',
    step: 'draft',
  });
  assert.equal(wrong.status, 'form');
  assert.match(
    (wrong as { html: string }).html,
    /There is no field named “Hourz”/u,
  );
  const drafted = formulaSubmission(target, { ...input, step: 'draft' });
  assert.equal(drafted.status, 'draft');
  assert.deepEqual(
    (drafted as { member: unknown }).member,
    formulaMember([CONTRACT, 'Overtime hours', 'max([Hours] - 8, 0)']),
  );
  assert.match(
    (drafted as { preview: string }).preview,
    /Overtime hours = max\(\[Hours\] - 8, 0\)/u,
  );
});
