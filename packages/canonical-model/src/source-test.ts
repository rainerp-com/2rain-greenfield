/**
 * BOOKS-REPORT-1: which rows of a source are meant. It is the language of a
 * saved view (`view-conditions.ts`, SMART-LIST-1) spoken of the columns of a
 * source, with one thing more: "is one of", and "is none of". All of the tests
 * have to hold, or any of them.
 *
 * A test never holds for a value that is not there; only "is none of" does, for
 * a row without an answer has none of the answers.
 */
import { z } from 'zod';

import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from './engine-sources.js';
import {
  boundViewTest,
  compareDecimals,
  MAXIMUM_VIEW_TESTS,
  viewTestProblem,
  viewTestSchema,
  viewTestWords,
  type ComparableValue,
  type ViewTest,
} from './view-conditions.js';

export interface AnswerTest {
  readonly of: string;
  readonly is: 'oneOf' | 'noneOf';
  readonly values: readonly string[];
}
export type SourceTest = ViewTest | AnswerTest;
export interface SourceConditions {
  readonly match: 'all' | 'any';
  readonly tests: readonly SourceTest[];
}
export const MAXIMUM_SOURCE_TESTS = MAXIMUM_VIEW_TESTS;

export const sourceConditionsSchema = (
  columnId: z.ZodType<string>,
): z.ZodType<SourceConditions> =>
  z.strictObject({
    match: z.enum(['all', 'any']),
    tests: z
      .array(
        z.union([
          viewTestSchema(columnId),
          z.strictObject({
            of: columnId,
            is: z.enum(['oneOf', 'noneOf']),
            values: z
              .array(z.string().min(1).max(240))
              .min(1)
              .max(64)
              .refine(
                (all) => new Set(all).size === all.length,
                'Say each answer once.',
              ),
          }),
        ]),
      )
      .min(1)
      .max(MAXIMUM_SOURCE_TESTS),
  }) as unknown as z.ZodType<SourceConditions>;

const YES_NO = [
  { optionId: 'yes', label: 'Yes' },
  { optionId: 'no', label: 'No' },
] as const;
export const answersThereAre = ({
  value,
}: EngineColumnDeclaration):
  | readonly { readonly optionId: string; readonly label: string }[]
  | undefined =>
  value.kind === 'choice'
    ? value.options
    : value.kind === 'yesNo'
      ? YES_NO
      : undefined;

const DAYS = [
  'beforeToday',
  'today',
  'afterToday',
  'thisWeek',
  'thisMonth',
  'lastDays',
  'nextDays',
  'olderThanDays',
  'betweenDays',
] as const;
const NUMBERS = ['moreThan', 'lessThan', 'between'] as const;
const GIVEN = ['empty', 'filled'] as const;

/** A column of a source as something the shared language can compare. */
function comparable(column: EngineColumnDeclaration): ComparableValue {
  const { columnId: of, label, value } = column;
  switch (value.kind) {
    case 'date':
      return { of, label, kind: 'day', tests: [...DAYS, ...GIVEN] };
    case 'money':
      return {
        of,
        label,
        kind: 'money',
        tests: [...NUMBERS, ...GIVEN],
        currency:
          typeof value.currency === 'string'
            ? { kind: 'fixed', code: value.currency }
            : { kind: 'stored', fieldId: value.currency.columnId, codes: [] },
      };
    case 'count':
    case 'quantity':
      return { of, label, kind: 'number', tests: [...NUMBERS, ...GIVEN] };
    default:
      return { of, label, kind: 'text', tests: GIVEN };
  }
}

/** A test as it is stored: an amount beside the column of its currency. */
export const boundSourceTest = (
  source: EngineSourceDeclaration,
  test: SourceTest,
): SourceTest =>
  'values' in test ? test : boundViewTest(source.columns.map(comparable), test);

/** Why a test cannot be asked of this source, in words; null when it can. */
export function sourceTestProblem(
  source: EngineSourceDeclaration,
  test: SourceTest,
): string | null {
  const column = source.columns.find((c) => c.columnId === test.of);
  if (!column)
    return `“${source.label}” no longer has a column this report asks about.`;
  const said = { ...column, label: `“${column.label}”` };
  if ('values' in test) {
    const { kind } = comparable(column);
    if (kind === 'number' || kind === 'money')
      return `${said.label} is a figure. Compare it with a number.`;
    if (kind === 'day')
      return `${said.label} is a date. Compare it with a day.`;
    if (column.value.kind === 'record')
      return `${said.label} is a record. Compare its name, or ask whether it is filled in.`;
    const answers = answersThereAre(column);
    const unknown =
      answers &&
      test.values.find(
        (value) => !answers.some((option) => option.optionId === value),
      );
    return unknown === undefined
      ? null
      : `${said.label} has no answer “${unknown}”.`;
  }
  const value = comparable(said);
  if (value.kind === 'text' && !value.tests.includes(test.is))
    return `${said.label} is a word, not a day or a number: ask whether it is one of some answers, or whether it is filled in.`;
  const problem = viewTestProblem([value], test, {
    recordLabel: `“${source.label}”`,
    oneCompany: true,
  });
  if (problem) return problem;
  return JSON.stringify(boundSourceTest(source, test)) === JSON.stringify(test)
    ? null
    : `${said.label} is compared beside the currency its own row names.`;
}

/** Every column the tests read. */
export const testedColumns = (
  conditions: SourceConditions | undefined,
): readonly string[] =>
  (conditions?.tests ?? []).flatMap((test) => [
    test.of,
    ...('currencyField' in test && test.currencyField !== undefined
      ? [test.currencyField]
      : []),
  ]);

const listed = (parts: readonly string[], last: string) =>
  parts.length < 2
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} ${last} ${parts.at(-1)!}`;

/** All the tests in words, without a full stop. */
export function sourceConditionsWords(
  source: EngineSourceDeclaration,
  { match, tests }: SourceConditions,
): string {
  return listed(
    tests.map((test) => {
      const column = source.columns.find((c) => c.columnId === test.of);
      const label = column?.label ?? test.of;
      if (!('values' in test)) return viewTestWords(label, test);
      const answers = listed(
        test.values.map(
          (value) =>
            (column &&
              answersThereAre(column)?.find((o) => o.optionId === value)
                ?.label) ??
            value,
        ),
        'or',
      );
      return `${label} is ${test.is === 'noneOf' ? 'not ' : ''}${answers}`;
    }),
    match === 'all' ? 'and' : 'or',
  );
}

const days = (day: string, count: number) =>
  new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);
/** The Monday of the week of a day. */
const monday = (day: string) =>
  days(day, -((new Date(day).getUTCDay() + 6) % 7));

function holds(
  row: Readonly<Record<string, string | null>>,
  test: SourceTest,
  today: string,
): boolean {
  const value = row[test.of] || null;
  if (test.is === 'empty') return value === null;
  if (value === null) return test.is === 'noneOf';
  if ('value' in test || 'low' in test) {
    // An amount in another currency is neither more nor less than this one.
    if (
      test.currencyField !== undefined &&
      row[test.currencyField] !== test.currency
    )
      return false;
    const beside = (number: string) => compareDecimals(value, number);
    return 'low' in test
      ? beside(test.low) >= 0 && beside(test.high) <= 0
      : test.is === 'moreThan'
        ? beside(test.value) > 0
        : beside(test.value) < 0;
  }
  switch (test.is) {
    case 'filled':
      return true;
    case 'oneOf':
      return test.values.includes(value);
    case 'noneOf':
      return !test.values.includes(value);
    case 'beforeToday':
      return value < today;
    case 'today':
      return value === today;
    case 'afterToday':
      return value > today;
    case 'thisWeek':
      return monday(value) === monday(today);
    case 'thisMonth':
      return value.slice(0, 7) === today.slice(0, 7);
    case 'lastDays':
      return value <= today && value >= days(today, -test.days);
    case 'nextDays':
      return value >= today && value <= days(today, test.days);
    case 'olderThanDays':
      return value < days(today, -test.days);
    case 'betweenDays':
      return value >= test.from && value <= test.to;
  }
}
/** Whether a row is meant; every row is when nothing is asked. */
export const sourceRowFits = (
  row: Readonly<Record<string, string | null>>,
  conditions: SourceConditions | undefined,
  today: string,
): boolean =>
  conditions === undefined ||
  conditions.tests[conditions.match === 'all' ? 'every' : 'some']((test) =>
    holds(row, test, today),
  );

/** The first test that counts days from today: a reader may ask for others. */
export const daysOf = (
  conditions: SourceConditions | undefined,
): number | null => {
  for (const test of conditions?.tests ?? [])
    if ('days' in test) return test.days;
  return null;
};
/** The same conditions, with other days in that test. */
export function withDays(
  conditions: SourceConditions,
  count: number,
): SourceConditions {
  const at = conditions.tests.findIndex((test) => 'days' in test);
  return {
    ...conditions,
    tests: conditions.tests.map((test, i) =>
      i === at ? ({ ...test, days: count } as SourceTest) : test,
    ),
  };
}
/** Every test as it is stored. */
export const boundConditions = (
  source: EngineSourceDeclaration,
  { match, tests }: SourceConditions,
): SourceConditions => ({
  match,
  tests: tests.map((test) => boundSourceTest(source, test)),
});
