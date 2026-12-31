/**
 * SMART-LIST-1: the rows of a form in which a person says a condition, turned
 * into the one language (`condition.ts`). Every form that asks for a condition
 * uses these rows; nothing of them is stored.
 */
import {
  CONDITION_TERMS,
  lineQuestions,
  valueKey,
  type Condition,
  type ConditionOperand,
  type ConditionOperator,
  type ConditionValue,
} from '../../canonical-model/src/condition.js';
import { plainDecimal } from '../../canonical-model/src/taken-billing-words.js';

const schemaVersion = 'v6' as const;
export const CONDITION_ROWS = CONDITION_TERMS;

type Kinds = readonly ConditionValue['kind'][];
const DATED: Kinds = ['day', 'moment'];
const NUMBERS: Kinds = ['number', 'money'];
const SAID: Kinds = ['choice', 'text', 'yesNo'];
/** How a value can be compared, in the words of the form. */
export const CONDITION_HOWS = [
  ['beforeToday', 'is before today', DATED],
  ['today', 'is today', DATED],
  ['afterToday', 'is after today', DATED],
  ['thisWeek', 'is this week', DATED],
  ['thisMonth', 'is this month', DATED],
  ['lastDays', 'is today or in the last … days', DATED],
  ['nextDays', 'is today or in the next … days', DATED],
  ['olderThanDays', 'is more than … days ago', DATED],
  ['laterThanDays', 'is more than … days from today', DATED],
  ['betweenDays', 'is from … to … (days)', DATED],
  ['daysOfMonth', 'is from the … to the … of its month', DATED],
  ['moreThan', 'is more than …', NUMBERS],
  ['lessThan', 'is less than …', NUMBERS],
  ['between', 'is from … to … (numbers)', NUMBERS],
  ['is', 'is …', SAID],
  ['isNot', 'is not …', SAID],
  ['hasWords', 'has the words …', ['text']],
  ['filled', 'is filled in', []],
  ['empty', 'is empty', []],
] as const satisfies readonly (readonly [string, string, Kinds])[];
export type ConditionHow = (typeof CONDITION_HOWS)[number][0];
/** Those that need no company's day. */
const WITHOUT_TODAY: ReadonlySet<string> = new Set([
  'betweenDays',
  'daysOfMonth',
  'hasWords',
  'moreThan',
  'lessThan',
  'between',
  'is',
  'isNot',
  'filled',
  'empty',
]);
/** What a form offers for these values. */
export const conditionHows = (
  values: readonly ConditionValue[],
  ofCompany: boolean,
) =>
  CONDITION_HOWS.filter(
    ([is, , of]) =>
      (ofCompany || WITHOUT_TODAY.has(is)) &&
      (!of.length || values.some(({ kind }) => (of as Kinds).includes(kind))),
  );

export interface ConditionRow {
  readonly of: string;
  readonly is: string;
  readonly a: string;
  readonly b: string;
  readonly currency: string;
}

/** A number as it is stored: "80.00" is 80. Anything else stays as typed, so
 * that it is refused and never guessed ("1,200"). */
const plainNumber = (typed: string) =>
  /^-?\d+(?:\.\d+)?$/u.test(typed) ? plainDecimal(typed) : typed;

/** One row as a condition. What was typed wrongly stays wrong in it, and
 * Customize refuses it in words. */
function rowCondition(
  { is, a, b, currency }: ConditionRow,
  { operand, kind, options }: ConditionValue,
): Condition {
  const compare = (
    operator: ConditionOperator,
    right: ConditionOperand,
  ): Condition => ({
    kind: 'comparison',
    schemaVersion,
    operator,
    left: operand,
    right,
  });
  const both = (low: ConditionOperand, high: ConditionOperand): Condition => ({
    kind: 'all',
    schemaVersion,
    terms: [
      compare('greaterThanOrEqual', low),
      compare('lessThanOrEqual', high),
    ],
  });
  const today = (
    add: number,
    of: 'day' | 'week' | 'month' = 'day',
  ): ConditionOperand => ({ kind: 'today', schemaVersion, of, add });
  const spanOf = (of: 'week' | 'month'): Condition => ({
    kind: 'all',
    schemaVersion,
    terms: [
      compare('greaterThanOrEqual', today(0, of)),
      compare('lessThan', today(1, of)),
    ],
  });
  const days = /^\d{1,5}$/u.test(a) ? Number(a) : Number.NaN;
  const day = (value: string): ConditionOperand => ({
    kind: 'literal',
    schemaVersion,
    scalar: { kind: 'date', value },
  });
  const number = (value: string): ConditionOperand => ({
    kind: 'literal',
    schemaVersion,
    scalar: {
      kind: 'decimal',
      value: plainNumber(value),
      precision: 38,
      scale: 18,
      currency: currency || null,
      unit: null,
    },
  });
  /** A choice by its label or its ID, yes or no, or the text itself. */
  const said = (): ConditionOperand => {
    const typed = a.toLowerCase();
    return {
      kind: 'literal',
      schemaVersion,
      scalar:
        kind === 'yesNo' && (typed === 'yes' || typed === 'no')
          ? { kind: 'boolean', value: typed === 'yes' }
          : {
              kind: 'text',
              value:
                options?.find(
                  ({ optionId, label }) =>
                    optionId === a || label.toLowerCase() === typed,
                )?.optionId ?? a,
            },
    };
  };
  const filled: Condition = { kind: 'required', schemaVersion, operand };
  switch (is as ConditionHow) {
    case 'beforeToday':
      return compare('lessThan', today(0));
    case 'today':
      return compare('equal', today(0));
    case 'afterToday':
      return compare('greaterThan', today(0));
    case 'thisWeek':
      return spanOf('week');
    case 'thisMonth':
      return spanOf('month');
    case 'lastDays':
      return both(today(-days), today(0));
    case 'nextDays':
      return both(today(0), today(days));
    case 'olderThanDays':
      return compare('lessThan', today(-days));
    case 'laterThanDays':
      return compare('greaterThan', today(days));
    case 'betweenDays':
      return both(day(a), day(b || a));
    case 'daysOfMonth': {
      const first = days;
      const last =
        b === '' ? first : /^\d{1,2}$/u.test(b) ? Number(b) : Number.NaN;
      return { kind: 'dayOfMonth', schemaVersion, operand, first, last };
    }
    case 'hasWords':
      return { kind: 'hasWords', schemaVersion, operand, words: a };
    case 'moreThan':
      return compare('greaterThan', number(a));
    case 'lessThan':
      return compare('lessThan', number(a));
    case 'between':
      return both(number(a), number(b));
    case 'is':
      return compare('equal', said());
    case 'isNot':
      return compare('notEqual', said());
    case 'empty':
      return { kind: 'not', schemaVersion, term: filled };
    default:
      return filled;
  }
}

/** Where the parts of a stored condition are written in one order. */
const written = (value: unknown): string =>
  JSON.stringify(value, (_, one: unknown) =>
    typeof one === 'object' && one !== null && !Array.isArray(one)
      ? Object.fromEntries(
          Object.entries(one).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : one,
  );

/** The row that says this condition; null when no row of the form does. */
function rowOf(
  condition: Condition,
  values: readonly ConditionValue[],
  /** The list, for a question about one of its lines. */
  of?: string,
): ConditionRow | null {
  const typed: string[] = [];
  let currency = '';
  JSON.stringify(condition, (key, one: unknown) => {
    if (key === 'scalar') {
      const scalar = one as { value: unknown; currency?: string | null };
      typed.push(String(scalar.value));
      currency = scalar.currency ?? currency;
    }
    if (key === 'words' || key === 'first' || key === 'last')
      typed.push(String(one));
    if (key === 'add' && one !== 0) typed.push(String(Math.abs(Number(one))));
    return one;
  });
  const meant = written(condition);
  for (const value of of
    ? values.filter(({ line }) => line?.relationId === of)
    : values)
    for (const [is] of CONDITION_HOWS) {
      if (!of && value.line) break;
      const [a = '', b = ''] = typed;
      for (const said of [
        { a: '', b: '', currency: '' },
        { a, b: '', currency },
        { a, b, currency },
        { a, b: '', currency: '' },
      ]) {
        const row = { of: valueKey(value), is, ...said };
        if (written(rowCondition(row, value)) === meant)
          return {
            ...row,
            a:
              value.options?.find(({ optionId }) => optionId === row.a)
                ?.label ?? row.a,
          };
      }
    }
  return null;
}

/** The rows a stored condition was said in, so that a form can show it again;
 * null for one that no rows say (one drafted in words, of several levels). */
export function rowsOfCondition(
  condition: Condition,
  values: readonly ConditionValue[],
): {
  readonly match: 'all' | 'any';
  readonly rows: readonly ConditionRow[];
} | null {
  const one = rowOf(condition, values);
  if (one) return { match: 'all', rows: [one] };
  if (
    condition.kind === 'not' ||
    !('terms' in condition || 'term' in condition)
  )
    return null;
  // Rows about one list are one question about the same line.
  const said = (term: Condition): readonly (ConditionRow | null)[] => {
    if (term.kind !== 'someLine') return [rowOf(term, values)];
    const row = rowOf(term.term, values, term.relationId);
    return row
      ? [row]
      : term.term.kind === 'all'
        ? term.term.terms.map((each) => rowOf(each, values, term.relationId))
        : [null];
  };
  const match = condition.kind === 'someLine' ? 'all' : condition.kind;
  const rows = (
    condition.kind === 'someLine' ? [condition] : condition.terms
  ).flatMap(said);
  if (rows.length > CONDITION_ROWS || !rows.every((row) => row !== null))
    return null;
  if (!lineQuestions(condition).length) return { match, rows };
  // Of lines, only where the rows say exactly this again.
  const again = conditionOfRows(rows, match, values);
  return again && written(again) === written(condition)
    ? { match, rows }
    : null;
}

/** The condition the rows say, all of them or any; null when none is filled. */
export function conditionOfRows(
  rows: readonly ConditionRow[],
  match: 'all' | 'any',
  values: readonly ConditionValue[],
): Condition | null {
  const known = new Map(values.map((one) => [valueKey(one), one]));
  const terms: Condition[] = [];
  /** Where the question about each list stands, when all have to be true. */
  const lists = new Map<string, number>();
  const joined = new Set<string>();
  for (const row of rows) {
    const value = known.get(row.of);
    if (!value) continue;
    const said = rowCondition(row, value);
    const relationId = value.line?.relationId;
    if (relationId === undefined) {
      terms.push(said);
      continue;
    }
    const at = lists.get(relationId);
    const before = at === undefined ? undefined : terms[at];
    if (before?.kind === 'someLine') {
      terms[at!] = {
        ...before,
        term: {
          kind: 'all',
          schemaVersion,
          terms: [
            ...(joined.has(relationId) && before.term.kind === 'all'
              ? before.term.terms
              : [before.term]),
            said,
          ],
        },
      };
      joined.add(relationId);
      continue;
    }
    if (match === 'all') lists.set(relationId, terms.length);
    terms.push({ kind: 'someLine', schemaVersion, relationId, term: said });
  }
  if (terms.length === 0) return null;
  // A span alone is already "all of two": it needs no node around it.
  return terms.length === 1 ? terms[0]! : { kind: match, schemaVersion, terms };
}
