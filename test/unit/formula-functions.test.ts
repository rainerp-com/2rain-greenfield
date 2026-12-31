import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FORMULA_FAULT_SENTENCES,
  workOut,
  type FormulaValue,
} from '../../packages/canonical-model/src/formula-functions.js';
import {
  roundedTo,
  shared,
} from '../../packages/canonical-model/src/exact-fraction.js';
import { evaluateDerivedField } from '../../packages/canonical-model/src/line-totals.js';
import {
  formulaSampleId,
  formulaText,
  parseFormula,
  previewFormula,
  sampleOf,
  shownFormula,
  type FormulaAggregate,
  type FormulaField,
} from '../../packages/customization/src/formula-text.js';
import {
  FORMULA_TABLE,
  PEBBLES,
  RECORD,
  TABLE_DAY,
  tableFields,
} from '../helpers/formula-table.js';

const id = (label: string) => `demo.stones:field.${label.toLowerCase()}`;
const FIELDS = tableFields(
  id,
  'demo.stones:relation.pebble_stone',
  (label) => `demo.stones:field.pebble_${label.toLowerCase()}`,
  (label) => `demo.stones:option.${label.toLowerCase()}`,
);

/** What the total is over the invented records, as the server adds it up. */
function totalOf(entry: FormulaAggregate): string | null {
  const read = (pebble: (typeof PEBBLES)[number], fieldId: string) =>
    fieldId.endsWith('colour') ? pebble.Colour : pebble.Weight;
  const met = PEBBLES.filter((pebble) =>
    (entry.where ?? []).every(({ fieldId, operator, value }) => {
      const held = read(pebble, fieldId);
      const order = fieldId.endsWith('colour')
        ? held === value
          ? 0
          : 1
        : Math.sign(Number(held) - Number(value));
      return {
        equal: order === 0,
        notEqual: order !== 0,
        lessThan: order < 0,
        lessThanOrEqual: order <= 0,
        greaterThan: order > 0,
        greaterThanOrEqual: order >= 0,
      }[operator];
    }),
  );
  if (entry.operator === 'count') return String(met.length);
  const weights = met.map((pebble) => Number(pebble.Weight));
  if (entry.operator === 'sum')
    return String(weights.reduce((sum, one) => sum + one, 0));
  if (!weights.length) return null;
  return String(
    entry.operator === 'min' ? Math.min(...weights) : Math.max(...weights),
  );
}

function answer(formula: string, scale = 2) {
  const parsed = parseFormula(formula, FIELDS);
  assert.equal(
    parsed.status,
    'parsed',
    `${formula}: ${JSON.stringify(parsed)}`,
  );
  if (parsed.status !== 'parsed') throw new Error('unreachable');
  const samples: Record<string, unknown> = {};
  for (const field of FIELDS) {
    const held = field.collection === undefined ? RECORD[field.label] : null;
    if (held !== null && held !== undefined)
      samples[field.fieldId] =
        typeof held === 'string' ? sampleOf(held, field) : held;
  }
  for (const entry of parsed.aggregates ?? []) {
    const total = totalOf(entry);
    if (total !== null) samples[formulaSampleId(entry.label)] = total;
  }
  const text = parsed.gives === 'text';
  return previewFormula(
    parsed.term,
    {
      precision: parsed.gives ? (text ? 200 : 1) : 18,
      scale: parsed.gives ? 0 : scale,
      ...(parsed.gives ? { holds: parsed.gives } : {}),
    },
    samples,
    TABLE_DAY,
  );
}

test('the fifty everyday functions, three cases each', () => {
  assert.equal(FORMULA_TABLE.length, 50);
  for (const { name, gives, cases } of FORMULA_TABLE)
    for (const { formula, answer: expected } of cases) {
      const parsed = parseFormula(formula, FIELDS);
      assert.equal(
        parsed.status === 'parsed' && (parsed.gives ?? 'number'),
        gives,
        `${name}: ${formula}: ${JSON.stringify(parsed)}`,
      );
      const got = answer(formula);
      assert.deepEqual(
        got.status === 'value' ? got.value : got.status,
        expected === null
          ? 'empty'
          : typeof expected === 'boolean'
            ? expected
              ? 'yes'
              : 'no'
            : expected,
        `${name}: ${formula}: ${JSON.stringify(got)}`,
      );
    }
});

test('a formula is printed so that it reads to the same term again', () => {
  for (const { cases } of FORMULA_TABLE)
    for (const { formula } of cases) {
      const parsed = parseFormula(formula, FIELDS);
      assert.ok(parsed.status === 'parsed');
      const printed = formulaText(parsed.term, FIELDS, parsed.aggregates);
      const again = parseFormula(printed, FIELDS);
      assert.ok(again.status === 'parsed', `${formula} -> ${printed}`);
      assert.equal(
        formulaText(again.term, FIELDS, again.aggregates),
        printed,
        formula,
      );
      assert.deepEqual(again.term, parsed.term, `${formula} -> ${printed}`);
      // And what was typed is what is shown.
      assert.equal(
        shownFormula(parsed.term, formula, FIELDS, parsed.aggregates),
        formula,
      );
    }
});

test('after a rename the names of today are shown, not what was typed', () => {
  const typed = '=UPPER([Code])';
  const parsed = parseFormula(typed, FIELDS);
  assert.ok(parsed.status === 'parsed');
  const renamed = FIELDS.map((field) =>
    field.label === 'Code' ? { ...field, label: 'Mark' } : field,
  );
  assert.equal(shownFormula(parsed.term, typed, renamed), 'upper([Mark])');
});

test('what goes wrong leaves the value empty and says why in one sentence', () => {
  const why = (formula: string) => {
    const got = answer(formula);
    assert.equal(got.status, 'empty', formula);
    return got.status === 'empty' ? got.why : undefined;
  };
  assert.equal(
    why('[Count] / [Nought]'),
    FORMULA_FAULT_SENTENCES.dividedByNothing,
  );
  assert.equal(why('value([Code])'), FORMULA_FAULT_SENTENCES.noNumber);
  assert.equal(why('sqrt([Rest])'), FORMULA_FAULT_SENTENCES.rootOfMinus);
  assert.equal(why('find("z", [Code])'), FORMULA_FAULT_SENTENCES.notFound);
  assert.equal(why('ifs([Count] > 9, "a")'), FORMULA_FAULT_SENTENCES.noCase);
  assert.equal(why('power(10, 60)'), FORMULA_FAULT_SENTENCES.tooLarge);
  assert.equal(
    why('xlookup("red", [Pebbles].[Colour], [Pebbles].[Weight])'),
    FORMULA_FAULT_SENTENCES.severalFit,
  );
  // Only empty is no error: nothing went wrong, and IFERROR leaves it so.
  assert.equal(why('[Unknown] + 5'), undefined);
  assert.equal(why('iferror([Unknown], 7)'), undefined);
  // An error in a condition is an error, not a "no".
  assert.equal(
    why('if([Count] / [Nought] > 1, "a", "b")'),
    FORMULA_FAULT_SENTENCES.dividedByNothing,
  );
  assert.equal(
    why('[Count] / [Nought] > 1'),
    FORMULA_FAULT_SENTENCES.dividedByNothing,
  );
  // One that was put right leaves no trace on what is only empty.
  assert.equal(why('iferror([Count] / [Nought], [Unknown])'), undefined);
});

test('an empty value answers "no" in a formula typed from now on; what stands stays empty', () => {
  const both = (formula: string) =>
    [true, false].map((now) => {
      const parsed = parseFormula(formula, FIELDS, undefined, now);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      const got = previewFormula(parsed.term, { precision: 18, scale: 2 }, {});
      return got.status === 'value' ? got.value : got.status;
    });
  assert.deepEqual(both('if([Unknown] > 0, 1, 0)'), ['0', 'empty']);
  assert.deepEqual(both('ifs([Unknown] > 0, 1, true, 0)'), ['0', 'empty']);
  assert.deepEqual(both('if(isblank([Unknown]), "", 5)'), ['empty', 'empty']);
  // A text was never compared before, so there is one answer.
  assert.deepEqual(both('if([Note] = "x", 1, 0)'), ['0', '0']);
  assert.deepEqual(answer('[Unknown] < 5'), { status: 'value', value: 'no' });
});

test('texts are compared without regard to capitals', () => {
  for (const formula of ['[Code] = "AB-12-CD"', '"STRASSE" = "straße"'])
    assert.deepEqual(answer(formula), { status: 'value', value: 'yes' });
  assert.deepEqual(answer('switch([Code], "AB-12-CD", 7, 0)'), {
    status: 'value',
    value: '7',
  });
});

test('what cannot be is refused with a sentence', () => {
  const refused = (formula: string, fills?: Partial<FormulaField>) => {
    const parsed = parseFormula(formula, FIELDS, fills);
    assert.equal(
      parsed.status,
      'refused',
      `${formula}: ${JSON.stringify(parsed)}`,
    );
    return parsed.status === 'refused' ? parsed.message : '';
  };
  assert.equal(refused('left([Count], 2)'), 'LEFT takes a text and a number.');
  assert.match(
    refused('[Code] + 1'),
    /A text is not a number: make one of it with VALUE/u,
  );
  assert.match(
    refused('[Grade] = "Grand"'),
    /none of the options: “Rough”, “Fine”/u,
  );
  assert.match(
    refused('upper([Grade])'),
    /say what to write for each, with SWITCH/u,
  );
  assert.match(
    refused('[Code] > "a"'),
    /Only numbers and dates are more or less/u,
  );
  assert.match(
    refused('[Start] > "next week"'),
    /Write a date as "2026-12-31"/u,
  );
  assert.match(
    refused('if([Ready], "a", 5)'),
    /Every answer of an if has one kind/u,
  );
  assert.match(refused('text([Count], "wide")'), /TEXT does not know “wide”/u);
  assert.match(refused('"open'), /has no closing "/u);
  assert.match(
    refused('[Shop].[Street].[Name]'),
    /one step along a link\. Calculate \[Street\] on the record \[Shop\] points to first/u,
  );
  assert.match(
    refused('sumif([Pebbles].[Weight], "heavy")'),
    /which is a number/u,
  );
  assert.match(
    refused(
      'if([Ready], "Fine", "Grand")',
      FIELDS.find(({ label }) => label === 'Grade'),
    ),
    /none of the options/u,
  );
});

test('roots and powers are exact to the last place they keep', () => {
  const number = (coefficient: bigint, scale = 0): FormulaValue => ({
    kind: 'number',
    exact: { coefficient, scale },
  });
  const digits = (value: FormulaValue, places: number) => {
    assert.ok(value.kind === 'number', value.kind);
    return roundedTo(value.exact, places);
  };
  assert.equal(
    digits(workOut('sqrt', [number(2n)], 30), 30),
    1_414213562373095048801688724210n,
  );
  assert.equal(
    digits(workOut('power', [number(2n), number(5n, 1)], 30), 30),
    1_414213562373095048801688724210n,
  );
  assert.equal(digits(workOut('power', [number(4n), number(5n, 1)], 0), 0), 2n);
  assert.equal(
    digits(workOut('power', [number(25n, 2), number(5n, 1)], 1), 1),
    5n,
  );
  assert.equal(
    digits(workOut('power', [number(27n), number(3333n, 4)], 6), 6),
    2999670n,
  );
  // e to many places: (1 + 1/10^6)^(10^6)
  assert.equal(
    digits(
      workOut('power', [number(1_000_001n, 6), number(1_000_000n)], 12),
      12,
    ),
    2_718280469319n,
  );
  assert.equal(
    digits(workOut('power', [number(105n, 2), number(-2n)], 10), 10),
    9070294785n,
  );
  assert.equal(
    digits(workOut('average', [number(1n), number(1n), number(2n)], 20), 20),
    133333333333333333333n,
  );
});

/** The formula over these numbers, by the name of a field or a total. */
function over(
  formula: string,
  numbers: Readonly<Record<string, string>>,
  scale = 2,
) {
  const labels = Object.keys(numbers).filter(
    (label) => !label.includes(' of '),
  );
  const parsed = parseFormula(
    formula,
    [
      ...labels.map((label) => ({ fieldId: id(label), label })),
      ...FIELDS.filter(({ collection }) => collection !== undefined),
    ],
    undefined,
    true,
  );
  assert.ok(
    parsed.status === 'parsed',
    `${formula}: ${JSON.stringify(parsed)}`,
  );
  const samples = Object.fromEntries(
    Object.entries(numbers).map(([label, value]) => [
      label.includes(' of ') ? formulaSampleId(label) : id(label),
      value,
    ]),
  );
  const holds = parsed.gives;
  const got = previewFormula(
    parsed.term,
    {
      precision: holds ? (holds === 'text' ? 200 : 1) : 38,
      scale: holds ? 0 : scale,
      ...(holds ? { holds } : {}),
    },
    samples,
    TABLE_DAY,
  );
  return got.status === 'value' ? got.value : got;
}

test('the five examples of the review: an amount is rounded once, at the end', () => {
  // Lines priced 1.00, 1.00 and 1.01.
  assert.equal(
    over('AVERAGE([Pebbles].[Weight]) * [Quantity]', {
      'Sum of Weight (Pebbles)': '3.01',
      'Count of Pebbles': '3',
      Quantity: '5000',
    }),
    '5016.67',
  );
  const three = (a: string, b: string, c: string) => ({ A: a, B: b, C: c });
  assert.equal(
    over('AVERAGE([A]; [B]; [C]) * [Quantity]', {
      ...three('1.00', '1.00', '1.01'),
      Quantity: '5000',
    }),
    '5016.67',
  );
  assert.equal(over('INT([Cases] / 12 * 3)', { Cases: '4' }, 0), '1');
  assert.equal(
    over(
      'ROUNDDOWN(AVERAGE([A]; [B]; [C]) * 3; 2)',
      three('10.00', '10.00', '10.01'),
    ),
    '30.01',
  );
  assert.equal(
    over(
      'ROUNDUP(AVERAGE([A]; [B]; [C]) * 3; 2)',
      three('0.01', '0.01', '0.03'),
    ),
    '0.05',
  );
});

test('whatever cuts, counts, compares or writes a number reads the exact fraction', () => {
  const four = { Cases: '4', Eight: '8', Code: '0' };
  for (const [formula, expected, scale] of [
    ['ROUND([Cases] / 12 * 3, 2, half_even)', '1'],
    ['ROUNDDOWN([Cases] / 12 * 3, 0)', '1'],
    ['ROUNDUP([Cases] / 12 * 3, 0)', '1'],
    ['ROUNDUP([Cases] / 12 * 3.0001, 0)', '2'],
    ['MOD([Cases] / 12 * 3, 1)', '0'],
    ['ABS([Cases] / -12) * 3', '1'],
    ['if([Cases] / 12 * 3 = 1, 10, 20)', '10'],
    ['if([Cases] / 12 * 3 >= 1, 10, 20)', '10'],
    ['ROUNDDOWN(IFERROR([Cases] / 12 * 3, 0), 0)', '1'],
    ['ROUNDDOWN(IFS([Cases] > 9, 0, true, [Cases] / 12 * 3), 0)', '1'],
    ['ROUNDDOWN(MAX([Cases] / 12 * 3, 0.5, 0), 0)', '1'],
    ['CONCAT([Cases] / 12 * 3)', '1'],
    ['CONCAT([Cases] / 12)', '0.333333333333333333'],
    ['LEFT("abc", [Cases] / 12 * 3)', 'a'],
    ['TEXT([Cases] / 12 * 0.015, "0.00")', '0.01'],
    // A root of a square and a whole power are exact, and so is what is made
    // of them; a third as the exponent is a third.
    ['ROUNDDOWN(POWER([Cases], -1) * 12, 0)', '3'],
    ['ROUNDDOWN(POWER([Cases] / 12, 2) * 9, 0)', '1'],
    ['ROUNDDOWN(POWER([Eight], 1 / 3), 0)', '2'],
    ['INT(SQRT([Cases] / 9 * 9))', '2'],
    ['MOD(SQRT([Cases] / 36) * 3, 1)', '0'],
    // Rounded straight to its places by the rounding right around it.
    ['ROUNDDOWN(SQRT([Eight]), 2)', '2.82'],
    ['ROUNDUP(SQRT([Eight]), 2)', '2.83'],
    ['ROUNDUP(IFERROR(SQRT([Eight]), 0), 2)', '2.83'],
    ['ROUNDDOWN([Eight] ^ 0.5, 2)', '2.82'],
    ['ROUNDUP(10 ^ -50.5, 2)', '0.01'],
    // A division that is asked to keep four places keeps four.
    ['ABS(divide([Cases], 12, 4)) * 3', '0.9999', 4],
  ] as const)
    assert.equal(over(formula, four, scale ?? 2), expected, formula);
});

test('a root is rounded on the right side of a half, however near it lies', () => {
  // 1.5 squared and a hair on either side of it.
  const of = (value: string, how: string) =>
    over(`ROUND(SQRT([A]), 0, ${how})`, { A: value }, 0);
  assert.equal(of('2.25', 'half_up'), '2');
  assert.equal(of('2.25', 'half_even'), '2');
  assert.equal(of('6.25', 'half_even'), '2');
  assert.equal(of('6.250000000000000001', 'half_even'), '3');
  assert.equal(of('2.249999999999999999', 'half_up'), '1');
  assert.equal(of('4.000000000000000001', 'up'), '3');
  assert.equal(of('3.999999999999999999', 'down'), '1');
});

test('who asks a formula with TODAY for its value gives the day', () => {
  const parsed = parseFormula('if([Start] < today(), 2, 1)', FIELDS);
  assert.ok(parsed.status === 'parsed');
  const field = { expression: parsed.term as never, precision: 9, scale: 0 };
  assert.throws(
    () => evaluateDerivedField(field, { [id('Start')]: '2026-01-31' }),
    /asks TODAY and no day was given/u,
  );
  // Also where this record's values never lead to it.
  assert.throws(() => evaluateDerivedField(field, {}), /no day was given/u);
});

test('small things people type as in Excel', () => {
  assert.equal(over('[A] * -5%', { A: '200' }), '-10');
  assert.equal(over('-5%', { A: '200' }), '-0.05');
  assert.deepEqual(answer('days([Until], [Start])'), {
    status: 'value',
    value: '43',
  });
  // Printed as it is read, over totals that stand already too.
  const parsed = parseFormula('average([Pebbles].[Weight]) * 2', FIELDS);
  assert.ok(parsed.status === 'parsed');
  assert.equal(
    formulaText(parsed.term, FIELDS, parsed.aggregates),
    'average([Pebbles].[Weight]) * 2',
  );
  assert.equal(
    formulaText(parsed.term, FIELDS),
    '[Sum of Weight (Pebbles)] / [Count of Pebbles] * 2',
  );
});

/** The answer of a formula, and that it came in under a second. */
function inTime(formula: string, scale = 2) {
  // Ran once before, so that only the working out is measured.
  answer('1 + 1');
  const from = performance.now();
  const got = answer(formula, scale);
  const took = performance.now() - from;
  assert.ok(took < 1_000, `${formula.slice(0, 40)} took ${String(took)} ms`);
  return got;
}
const TOO_LARGE_NOW = {
  status: 'empty',
  why: FORMULA_FAULT_SENTENCES.tooLarge,
};

test('a sum of long fractions is stopped at the one limit, under a second', () => {
  // Sums of 16 inside a sum: 1/0.997^1333 and its like share nothing.
  const parts: string[] = [];
  for (let last = 997; last > 2 && parts.length < 144; last -= 6)
    parts.push(`1/0.${String(last).padStart(3, '0')}^1333`);
  const sums: string[] = [];
  for (let at = 0; at < parts.length; at += 16)
    sums.push(`SUM(${parts.slice(at, at + 16).join(';')})`);
  const formula = `SUM(${sums.join(';')})`;
  assert.ok(formula.length > 1_700 && formula.length <= 2_000);
  assert.deepEqual(inTime(formula), TOO_LARGE_NOW);
  // The answer that exists, so IFERROR puts it right as any other.
  assert.deepEqual(inTime(`IFERROR(${sums[0]!}; 7)`), {
    status: 'value',
    value: '7',
  });
});

test('a long exponent of a broken power counts to 36 places, under a second', () => {
  // 1.0003^800 = 1.27120..., and 2 to that.
  const got = inTime('2 ^ (1.0003 ^ 800)', 6);
  assert.ok(got.status === 'value', JSON.stringify(got));
  assert.equal(got.value, (2 ** (1.0003 ** 800)).toFixed(6));
  // One took a third of a second, so a hundred of them half a minute.
  const row = Array.from(
    { length: 16 },
    (_, at) => `2^(1.0003^${String(800 - at)})`,
  ).join(';');
  const many = inTime(`SUM(${Array(6).fill(`SUM(${row})`).join(';')})`);
  assert.equal(many.status, 'value');
  assert.deepEqual(inTime('2 ^ (10 ^ 30 * 10 ^ 30)'), TOO_LARGE_NOW);
  // A third stays a third.
  assert.deepEqual(inTime('ROUNDDOWN(1000 ^ (1 / 3); 12)', 12), {
    status: 'value',
    value: '10',
  });
});

test('a product, a difference and a quotient keep to the same limit', () => {
  for (const formula of [
    '1.0003^800 * 1.0007^800',
    'ABS(1/0.997^1333 - 1/0.991^1333)',
    'ABS(1/0.997^1333 / 1.0007^800)',
    'MOD(1/0.991^1333; 1/0.997^1333)',
  ])
    assert.deepEqual(inTime(formula), TOO_LARGE_NOW, formula);
  // Next to nothing is not too large, however long it would be as a fraction.
  assert.deepEqual(inTime('16 ^ -2000 + 1'), { status: 'value', value: '1' });
});

test('an ordinary loan stays far inside the limit and is exact', () => {
  // 250,000 at 4.99 % a year over 360 months; what is long shortens away.
  const month = '(1 + 0.0499 / 12) ^ 360';
  const rate = 0.0499 / 12;
  const expected = (250_000 * rate) / (1 - (1 + rate) ** -360);
  for (const formula of [
    `ROUND(250000 * (0.0499 / 12 * ${month}) / (${month} - 1); 2)`,
    'ROUND(250000 * (0.0499 / 12) / (1 - (1 + 0.0499 / 12) ^ -360); 2)',
  ])
    assert.deepEqual(inTime(formula), {
      status: 'value',
      value: expected.toFixed(2),
    });
});

test('what two numbers share is found as Euclid finds it', () => {
  const plainly = (a: bigint, b: bigint): bigint => {
    while (b) [a, b] = [b, a % b];
    return a < 0n ? -a : a;
  };
  let seed = 7n;
  const some = (bits: number) => {
    let made = 1n;
    for (let at = 0; at < bits; at += 32) {
      seed = (seed * 6364136223846793005n + 1442695040888963407n) % 2n ** 64n;
      made = (made << 32n) + (seed >> 32n);
    }
    return made >> BigInt(32 - (bits % 32));
  };
  for (let round = 0; round < 400; round += 1) {
    const both = some((round * 37) % 900);
    const [a, b] = [some((round * 53) % 2500), some((round * 101) % 2500)];
    for (const [one, other] of [
      [a * both, b * both],
      [-a * both, both],
      [a, a + 1n],
      [a * both, 0n],
      [2n ** BigInt(round * 9), a << BigInt(round)],
    ] as const)
      assert.equal(shared(one, other), plainly(one, other));
  }
  // Every quotient is 1: the most steps there are.
  let [f, g] = [1n, 1n];
  for (let at = 0; at < 5_000; at += 1) [f, g] = [g, f + g];
  assert.equal(shared(f * 77n, g * 77n), 77n);
});
