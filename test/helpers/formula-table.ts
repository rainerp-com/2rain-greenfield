/**
 * FORMULAS-1: the 50 everyday functions of the order, three cases each, over
 * one invented record. One table, read by the unit test (the evaluator), and
 * by the PostgreSQL test (a calculated field, a rule and a bulk change of a
 * type a company made). `answer` is what the field then holds; `null`: empty.
 */
import type { ReadAs } from '../../packages/canonical-model/src/line-totals-schema.js';
import type { FormulaField } from '../../packages/customization/src/formula-text.js';

export interface FormulaCase {
  readonly formula: string;
  readonly answer: string | boolean | null;
}
export interface FormulaRow {
  readonly name: string;
  readonly gives: 'number' | 'text' | 'yesNo' | 'date';
  readonly cases: readonly [FormulaCase, FormulaCase, FormulaCase];
  /** It reads the records of a collection, so it is a value of its own. */
  readonly overRecords?: true;
  /** It asks what day it is, so no saved field can hold it. */
  readonly today?: true;
}

const row = (
  name: string,
  gives: FormulaRow['gives'],
  cases: readonly [string, string | boolean | null][],
  more: Partial<FormulaRow> = {},
): FormulaRow => ({
  name,
  gives,
  cases: cases.map(([formula, answer]) => ({ formula, answer })) as never,
  ...more,
});
const records = { overRecords: true } as const;

/** What the record holds, by the name of the field. */
export const RECORD: Readonly<Record<string, string | boolean | null>> = {
  Count: '7.5',
  Rest: '-2',
  Nought: '0',
  Unknown: null,
  Code: 'ab-12-cd',
  Digits: '12.50',
  Note: null,
  Start: '2026-01-31',
  Until: '2026-03-15',
  Someday: null,
  Ready: true,
  Asked: null,
  Grade: 'Fine',
};
/** The records of the collection "Pebbles". */
export const PEBBLES: readonly {
  readonly Colour: string;
  readonly Weight: string;
}[] = [
  { Colour: 'red', Weight: '3' },
  { Colour: 'red', Weight: '4.5' },
  { Colour: 'blue', Weight: '10' },
];
export const GRADES = ['Rough', 'Fine'] as const;
export const HOLDS: Readonly<Record<string, ReadAs>> = {
  Code: 'text',
  Digits: 'text',
  Note: 'text',
  Start: 'date',
  Until: 'date',
  Someday: 'date',
  Ready: 'yesNo',
  Asked: 'yesNo',
  Grade: 'choice',
};

/** The day the table is worked out on, where it is not the real day. */
export const TABLE_DAY = '2026-02-10';

export const FORMULA_TABLE: readonly FormulaRow[] = [
  row('SUM', 'number', [
    ['SUM([Count], [Rest], 1)', '6.5'],
    ['sum([Unknown]; 5)', '5'],
    ['Sum([Unknown])', null],
  ]),
  row(
    'COUNT',
    'number',
    [
      ['COUNT([Pebbles])', '3'],
      ['count([Pebbles]) * 2', '6'],
      ['if(count([Pebbles]) > 2, 1, 0)', '1'],
    ],
    records,
  ),
  row('MIN', 'number', [
    ['MIN([Count], [Rest])', '-2'],
    ['min(9; 4; [Count])', '4'],
    ['min([Count], [Unknown])', null],
  ]),
  row('MAX', 'number', [
    ['MAX([Count], [Rest])', '7.5'],
    ['max(1, 2, 3, 4)', '4'],
    ['max([Rest] - 1, 0)', '0'],
  ]),
  row('ROUND', 'number', [
    ['ROUND(2.345, 2)', '2.35'],
    ['round(2.345, 2, half_even)', '2.34'],
    ['round([Count]; 0)', '8'],
  ]),
  row('ROUNDUP', 'number', [
    ['ROUNDUP(1.1, 0)', '2'],
    ['roundup(-1.1, 0)', '-2'],
    ['roundup([Count] / 7, 2)', '1.08'],
  ]),
  row('ROUNDDOWN', 'number', [
    ['ROUNDDOWN(1.9, 0)', '1'],
    ['rounddown(-1.9, 0)', '-1'],
    ['rounddown([Count] / 7, 2)', '1.07'],
  ]),
  row('IF', 'text', [
    ['IF([Count] > 5, "many", "few")', 'many'],
    ['if([Unknown] > 5; "many"; "few")', 'few'],
    ['if([Grade] = "fine", "ok", "")', 'ok'],
  ]),
  row('AND', 'yesNo', [
    ['AND([Count] > 5, [Ready])', true],
    ['and([Count] > 5, [Asked])', false],
    ['and([Ready], [Someday] < [Until])', false],
  ]),
  row('OR', 'yesNo', [
    ['OR([Count] > 50, [Ready])', true],
    ['or([Asked], [Note] = "x")', false],
    ['or([Unknown] > 1, [Rest] < 0)', true],
  ]),
  row(
    'SUMIF',
    'number',
    [
      ['SUMIF([Pebbles].[Colour], "red", [Pebbles].[Weight])', '7.5'],
      ['sumif([Pebbles].[Weight]; ">4")', '14.5'],
      ['sumif([Pebbles].[Colour], "green", [Pebbles].[Weight])', '0'],
    ],
    records,
  ),
  row(
    'COUNTIF',
    'number',
    [
      ['COUNTIF([Pebbles].[Colour], "red")', '2'],
      ['countif([Pebbles].[Weight], ">=4.5")', '2'],
      ['countif([Pebbles].[Colour], "<>red")', '1'],
    ],
    records,
  ),
  row(
    'SUMIFS',
    'number',
    [
      [
        'SUMIFS([Pebbles].[Weight], [Pebbles].[Colour], "red", [Pebbles].[Weight], ">3")',
        '4.5',
      ],
      ['sumifs([Pebbles].[Weight], [Pebbles].[Colour], "blue")', '10'],
      ['sumifs([Pebbles].[Weight]; [Pebbles].[Weight]; 3)', '3'],
    ],
    records,
  ),
  row(
    'COUNTIFS',
    'number',
    [
      ['COUNTIFS([Pebbles].[Colour], "red", [Pebbles].[Weight], "<4")', '1'],
      ['countifs([Pebbles].[Colour], "blue")', '1'],
      ['countifs([Pebbles].[Weight], ">100")', '0'],
    ],
    records,
  ),
  row(
    'VLOOKUP',
    'number',
    [
      ['VLOOKUP("blue", [Pebbles].[Colour], [Pebbles].[Weight], false)', '10'],
      ['vlookup("green", [Pebbles].[Colour], [Pebbles].[Weight])', null],
      ['vlookup("red", [Pebbles].[Colour], [Pebbles].[Weight])', null],
    ],
    records,
  ),
  row(
    'XLOOKUP',
    'number',
    [
      ['XLOOKUP("blue", [Pebbles].[Colour], [Pebbles].[Weight])', '10'],
      ['xlookup(3; [Pebbles].[Weight]; [Pebbles].[Weight])', '3'],
      [
        'iferror(xlookup("red", [Pebbles].[Colour], [Pebbles].[Weight]), 99)',
        '99',
      ],
    ],
    records,
  ),
  row('DAYS', 'number', [
    ['DAYS([Until], [Start])', '43'],
    ['days([Start]; [Until])', '-43'],
    ['days([Someday], [Start])', null],
  ]),
  row('NETWORKDAYS', 'number', [
    ['NETWORKDAYS([Start], [Until])', '30'],
    ['networkdays(date(2026, 2, 2), date(2026, 2, 6))', '5'],
    ['networkdays([Someday], [Start])', null],
  ]),
  row('DATEDIF', 'number', [
    ['DATEDIF([Start], [Until], "d")', '43'],
    ['datedif([Start]; [Until]; "m")', '1'],
    ['datedif(date(2020, 5, 1), [Start], "y")', '5'],
  ]),
  row('DATE PLUS DAYS', 'date', [
    ['[Start] + 1', '2026-02-01'],
    ['[Until] - 15', '2026-02-28'],
    ['[Someday] + 30', null],
  ]),
  row('AVERAGE', 'number', [
    ['AVERAGE([Count], [Rest])', '2.75'],
    ['average([Unknown], 4, 5)', '4.5'],
    ['average(1; 1; 2)', '1.33'],
  ]),
  row('ABS', 'number', [
    ['ABS([Rest])', '2'],
    ['abs([Count])', '7.5'],
    ['abs([Unknown])', null],
  ]),
  row('MOD', 'number', [
    ['MOD([Count], 2)', '1.5'],
    ['mod(-7, 3)', '2'],
    ['mod([Count], [Nought])', null],
  ]),
  row('POWER', 'number', [
    ['POWER([Rest], 3)', '-8'],
    ['2 ^ 0.5', '1.41'],
    ['power(4, -1)', '0.25'],
  ]),
  row('SQRT', 'number', [
    ['SQRT(2)', '1.41'],
    ['sqrt([Count] * 7.5)', '7.5'],
    ['sqrt([Rest])', null],
  ]),
  row('INT', 'number', [
    ['INT([Count])', '7'],
    ['int(-1.2)', '-2'],
    ['int(7 / 4)', '1'],
  ]),
  row('NOT', 'yesNo', [
    ['NOT([Ready])', false],
    ['not([Asked])', true],
    ['not([Count] < 5)', true],
  ]),
  row('IFS', 'text', [
    ['IFS([Count] > 9, "a", [Count] > 5, "b", true, "c")', 'b'],
    ['ifs([Unknown] > 0; "a"; true; "c")', 'c'],
    ['ifs([Count] > 9, "a")', null],
  ]),
  row('SWITCH', 'number', [
    ['SWITCH([Grade], "Rough", 1, "Fine", 2, 0)', '2'],
    ['switch([Code], "x", 1, 5)', '5'],
    ['switch([Count]; 7,5; 10; 3)', '10'],
  ]),
  row('IFERROR', 'number', [
    ['IFERROR([Count] / [Nought], 1)', '1'],
    ['iferror([Count], 1)', '7.5'],
    ['iferror([Unknown], 1)', null],
  ]),
  row('ISBLANK', 'yesNo', [
    ['ISBLANK([Note])', true],
    ['isblank([Code])', false],
    ['[Unknown] = ""', true],
  ]),
  row(
    'AVERAGEIF',
    'number',
    [
      ['AVERAGEIF([Pebbles].[Colour], "red", [Pebbles].[Weight])', '3.75'],
      ['averageif([Pebbles].[Weight], ">4")', '7.25'],
      ['averageif([Pebbles].[Colour], "green", [Pebbles].[Weight])', null],
    ],
    records,
  ),
  row(
    'INDEX/MATCH',
    'number',
    [
      ['INDEX([Pebbles].[Weight], MATCH("blue", [Pebbles].[Colour], 0))', '10'],
      ['index([Pebbles].[Weight]; match("red"; [Pebbles].[Colour]; 0))', null],
      [
        'index([Pebbles].[Weight], match(4.5, [Pebbles].[Weight], 0)) + 1',
        '5.5',
      ],
    ],
    records,
  ),
  row(
    'TODAY',
    'yesNo',
    [
      ['[Start] < TODAY()', true],
      ['today() + 30 < [Start]', false],
      ['[Someday] < today()', false],
    ],
    { today: true },
  ),
  row('YEAR', 'number', [
    ['YEAR([Start])', '2026'],
    ['year([Someday])', null],
    ['year([Start]) * 100 + month([Until])', '202603'],
  ]),
  row('MONTH', 'number', [
    ['MONTH([Until])', '3'],
    ['month([Start] + 1)', '2'],
    ['month([Someday])', null],
  ]),
  row('DAY', 'number', [
    ['DAY([Start])', '31'],
    ['day(eomonth([Start], 1))', '28'],
    ['day(date(2028, 2, 29))', '29'],
  ]),
  row('EDATE', 'date', [
    ['EDATE([Start], 1)', '2026-02-28'],
    ['edate([Until]; -3)', '2025-12-15'],
    ['edate([Someday], 1)', null],
  ]),
  row('EOMONTH', 'date', [
    ['EOMONTH([Until], 0)', '2026-03-31'],
    ['eomonth([Start], 1) + 30', '2026-03-30'],
    ['eomonth([Start], -12)', '2025-01-31'],
  ]),
  row('CONCAT', 'text', [
    ['CONCAT([Code], " ", [Count])', 'ab-12-cd 7.5'],
    ['concat([Note], "x", [Start])', 'x2026-01-31'],
    ['[Code] & "/" & [Ready] & "/" & [Note]', 'ab-12-cd/yes/'],
  ]),
  row('LEFT', 'text', [
    ['LEFT([Code], 2)', 'ab'],
    ['left([Code])', 'a'],
    ['left([Note], 2)', null],
  ]),
  row('RIGHT', 'text', [
    ['RIGHT([Code], 2)', 'cd'],
    ['right([Code]; 99)', 'ab-12-cd'],
    ['right([Code], 0)', null],
  ]),
  row('MID', 'text', [
    ['MID([Code], 4, 2)', '12'],
    ['mid([Code], find("-", [Code]) + 1, 2)', '12'],
    ['mid([Code], 0, 2)', null],
  ]),
  row('UPPER', 'text', [
    ['UPPER([Code])', 'AB-12-CD'],
    ['upper("straße")', 'STRASSE'],
    ['upper([Note])', null],
  ]),
  row('LOWER', 'text', [
    ['LOWER("ABC")', 'abc'],
    ['lower(upper([Code]))', 'ab-12-cd'],
    ['lower([Note])', null],
  ]),
  row('LEN', 'number', [
    ['LEN([Code])', '8'],
    ['len([Note])', '0'],
    ['len("né😀")', '3'],
  ]),
  row('TRIM', 'text', [
    ['TRIM("  a   b ")', 'a b'],
    ['trim(concat([Note], " ", [Code]))', 'ab-12-cd'],
    ['trim("   ")', null],
  ]),
  row('FIND', 'number', [
    ['FIND("-", [Code])', '3'],
    ['find("-", [Code], 4)', '6'],
    ['iferror(find("z"; [Code]); 0)', '0'],
  ]),
  row('SUBSTITUTE', 'text', [
    ['SUBSTITUTE([Code], "-", "")', 'ab12cd'],
    ['substitute([Code], "-", "/", 2)', 'ab-12/cd'],
    ['substitute([Code], "z", "y")', 'ab-12-cd'],
  ]),
  row('TEXT', 'text', [
    ['TEXT([Count] * 1000, "#,##0.00")', '7,500.00'],
    ['text([Start]; "dd-mm-yyyy")', '31-01-2026'],
    ['text(0.125, "0%")', '13%'],
  ]),
];

/** The fields of the record as the formula editor offers them. */
export function tableFields(
  idOf: (label: string) => string,
  relationId: string,
  pebble: (label: string) => string,
  optionId: (label: string) => string,
): readonly FormulaField[] {
  return [
    ...Object.keys(RECORD).map((label) => ({
      fieldId: idOf(label),
      label,
      ...(HOLDS[label] ? { holds: HOLDS[label] } : {}),
      ...(HOLDS[label] === 'choice'
        ? {
            options: GRADES.map((name) => ({
              id: optionId(name),
              label: name,
            })),
          }
        : {}),
    })),
    {
      fieldId: pebble('Colour'),
      label: 'Colour',
      relationId,
      collection: 'Pebbles',
      holds: 'text',
    },
    {
      fieldId: pebble('Weight'),
      label: 'Weight',
      relationId,
      collection: 'Pebbles',
    },
  ];
}
