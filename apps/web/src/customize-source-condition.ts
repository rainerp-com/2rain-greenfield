/**
 * BOOKS-REPORT-1: the rows of a form in which a person says which rows of a
 * source are meant, and what they are read back into. The condition is the one
 * language (`condition.ts`), its rows are those of a saved view
 * (`condition-draft.ts`); a report also asks for one of several answers at once,
 * and for a day that is over or comes soon.
 */
import {
  CONDITION_ROWS,
  conditionHows,
  conditionOfRows,
  type ConditionRow,
} from '../../../packages/customization/src/condition-draft.js';

import {
  conditionProblem,
  operandKey,
  parseBoundCondition,
  type BoundCondition,
  type Condition,
  type ConditionOperator,
  type ConditionValue,
} from '../../../packages/canonical-model/src/condition.js';
import type { EngineSourceDeclaration } from '../../../packages/canonical-model/src/engine-sources.js';
import {
  answersThereAre,
  isDueWithin,
  sourceConditionWords,
  sourceValues,
} from '../../../packages/canonical-model/src/source-condition.js';
import { escapeHtml as h } from './html.js';

type Form = Readonly<Record<string, string>>;
/** One row as it is typed: the answers stand in one field, commas between. */
interface Typed {
  readonly of: string;
  readonly is: string;
  readonly answers: string;
}
const DUE = 'dueWithin';
const MATCH = [
  ['all', 'All of them hold'],
  ['any', 'Any of them holds'],
] as const;
const schemaVersion = 'v6' as const;

// ---- A list in one field ----------------------------------------------------
/** Names with commas between, quoted when a name has a comma of its own. */
export const listText = (names: readonly string[]) =>
  names
    .map((name) =>
      /[",]/u.test(name) ? `"${name.replaceAll('"', '""')}"` : name,
    )
    .join(', ');
export const listOf = (typed: string) =>
  [...typed.matchAll(/\s*(?:"((?:[^"]|"")*)"|([^,]+))/gu)]
    .map((found) => (found[1]?.replaceAll('""', '"') ?? found[2] ?? '').trim())
    .filter((name) => name !== '');

// ---- From the stored condition to rows --------------------------------------
type Comparison = Extract<Condition, { kind: 'comparison' }>;
const columnIn = (one: Comparison) => operandKey(one.left);
const isComparison = (one: Condition | undefined): one is Comparison =>
  one?.kind === 'comparison';

/** The answer an equality names, as the form shows it. */
function answerIn(
  source: EngineSourceDeclaration,
  one: Condition,
): string | null {
  if (!isComparison(one) || one.right.kind !== 'literal') return null;
  const { scalar } = one.right;
  if (scalar.kind === 'boolean') return scalar.value ? 'Yes' : 'No';
  if (scalar.kind !== 'text') return null;
  const column = source.columns.find((c) => c.columnId === columnIn(one));
  return (
    (column &&
      answersThereAre(column)?.find((o) => o.optionId === scalar.value)
        ?.label) ??
    scalar.value
  );
}
function answersIn(
  source: EngineSourceDeclaration,
  terms: readonly Condition[],
  operator: ConditionOperator,
): Typed | null {
  const [first] = terms;
  if (
    !isComparison(first) ||
    !terms.every(
      (one) =>
        isComparison(one) &&
        one.operator === operator &&
        columnIn(one) === columnIn(first),
    )
  )
    return null;
  const said = terms.map((one) => answerIn(source, one));
  return said.includes(null)
    ? null
    : {
        of: columnIn(first),
        is: operator === 'equal' ? 'is' : 'isNot',
        answers: listText(said as string[]),
      };
}
const amountIn = (one: Comparison) =>
  one.right.kind === 'literal' && one.right.scalar.kind === 'decimal'
    ? one.right.scalar
    : null;
const DAY_ROWS: Partial<Record<ConditionOperator, string>> = {
  lessThan: 'beforeToday',
  equal: 'today',
  greaterThan: 'afterToday',
};

/** The row a condition was, or null when no row of the form says it. */
function rowOf(source: EngineSourceDeclaration, one: Condition): Typed | null {
  switch (one.kind) {
    case 'required':
      return { of: operandKey(one.operand), is: 'filled', answers: '' };
    case 'hasWords':
      return { of: operandKey(one.operand), is: one.kind, answers: one.words };
    case 'dayOfMonth':
      return {
        of: operandKey(one.operand),
        is: 'daysOfMonth',
        answers: `${String(one.first)}, ${String(one.last)}`,
      };
    case 'not': {
      const { term } = one;
      if (term.kind === 'required')
        return { of: operandKey(term.operand), is: 'empty', answers: '' };
      return null;
    }
    case 'any':
      return answersIn(source, one.terms, 'equal');
    case 'comparison': {
      const { operator, right } = one;
      const of = columnIn(one);
      if (right.kind === 'today' && right.of === 'day') {
        const { add } = right;
        if (operator === 'lessThanOrEqual' && add >= 0)
          return { of, is: DUE, answers: String(add) };
        if (add === 0 && DAY_ROWS[operator])
          return { of, is: DAY_ROWS[operator], answers: '' };
        if (operator === 'lessThan' && add < 0)
          return { of, is: 'olderThanDays', answers: String(-add) };
        return operator === 'greaterThan' && add > 0
          ? { of, is: 'laterThanDays', answers: String(add) }
          : null;
      }
      const amount = amountIn(one);
      if (amount && (operator === 'lessThan' || operator === 'greaterThan'))
        return {
          of,
          is: operator === 'lessThan' ? 'lessThan' : 'moreThan',
          answers: `${amount.currency ? `${amount.currency} ` : ''}${amount.value}`,
        };
      return operator === 'equal' || operator === 'notEqual'
        ? answersIn(source, [one], operator)
        : null;
    }
    case 'someLine':
    case 'linkedHas':
      return null;
    default: {
      const none = answersIn(source, one.terms, 'notEqual');
      if (none) return none;
      const [low, high] = one.terms;
      if (
        one.terms.length !== 2 ||
        !isComparison(low) ||
        !isComparison(high) ||
        low.operator !== 'greaterThanOrEqual' ||
        columnIn(low) !== columnIn(high)
      )
        return null;
      const of = columnIn(low);
      const [from, to] = [low.right, high.right];
      if (from.kind === 'today' && to.kind === 'today') {
        if (high.operator === 'lessThan')
          return from.of === to.of &&
            from.of !== 'day' &&
            from.add === 0 &&
            to.add === 1
            ? {
                of,
                is: from.of === 'week' ? 'thisWeek' : 'thisMonth',
                answers: '',
              }
            : null;
        if (from.of !== 'day' || to.of !== 'day') return null;
        if (to.add === 0)
          return { of, is: 'lastDays', answers: String(-from.add) };
        return from.add === 0
          ? { of, is: 'nextDays', answers: String(to.add) }
          : null;
      }
      if (high.operator !== 'lessThanOrEqual') return null;
      const [a, b] = [amountIn(low), amountIn(high)];
      if (a && b && a.currency === b.currency)
        return {
          of,
          is: 'between',
          answers: `${a.currency ? `${a.currency} ` : ''}${a.value}, ${b.value}`,
        };
      return from.kind === 'literal' &&
        to.kind === 'literal' &&
        from.scalar.kind === 'date' &&
        to.scalar.kind === 'date'
        ? {
            of,
            is: 'betweenDays',
            answers: `${from.scalar.value}, ${to.scalar.value}`,
          }
        : null;
    }
  }
}
/** The rows a stored condition fills in; null when the form cannot say it. */
export function rowsOf(
  source: EngineSourceDeclaration,
  condition: BoundCondition | undefined,
): { readonly match: 'all' | 'any'; readonly rows: readonly Typed[] } | null {
  if (!condition) return { match: 'all', rows: [] };
  const { where } = condition;
  const alone = rowOf(source, where);
  if (alone) return { match: 'all', rows: [alone] };
  if (where.kind !== 'all' && where.kind !== 'any') return null;
  const rows = where.terms.map((term) => rowOf(source, term));
  return rows.includes(null)
    ? null
    : { match: where.kind, rows: rows as Typed[] };
}

// ---- The form ---------------------------------------------------------------
const option = (value: string, text: string, chosen: string) =>
  `<option value="${h(value)}"${value === chosen ? ' selected' : ''}>${h(text)}</option>`;
/** The rows of one condition, filled in as it stands, and some empty ones. */
export function conditionInputs(
  source: EngineSourceDeclaration,
  name: string,
  condition: BoundCondition | undefined,
  empty: number,
): string {
  const values = sourceValues(source);
  const hows = [
    ...conditionHows(values, true).map(([is, words]) => [is, words] as const),
    ...(values.some(({ kind }) => kind === 'day')
      ? [[DUE, 'is over, or comes within … days'] as const]
      : []),
  ];
  const now = rowsOf(source, condition);
  const rows = now?.rows ?? [];
  const row = (i: number) => {
    const one = rows[i];
    return `<p><label>Where <select name="${name}${String(i)}.column"><option value="">Nothing asked</option>${values
      .map(({ operand, label }) =>
        option(operandKey(operand), label, one?.of ?? ''),
      )
      .join(
        '',
      )}</select></label> <label>How <select name="${name}${String(i)}.how">${hows
      .map(([is, words]) => option(is, words, one?.is ?? 'is'))
      .join(
        '',
      )}</select></label> <label>Answers <input name="${name}${String(i)}.answers" value="${h(one?.answers ?? '')}" maxlength="2000"></label></p>`;
  };
  const kept =
    condition && !now
      ? `<p>It stays as it is: ${h(sourceConditionWords(source, condition))}. Fill in a row to say something else instead.</p><input type="hidden" name="${name}.kept" value="${h(JSON.stringify(condition))}">`
      : '';
  return `${kept}${Array.from(
    { length: Math.min(CONDITION_ROWS, rows.length + empty) },
    (_, i) => row(i),
  ).join(
    '',
  )}<label>When there are several <select name="${name}.match">${MATCH.map(
    ([value, text]) => option(value, text, now?.match ?? 'all'),
  ).join('')}</select></label>`;
}
export const CONDITION_HINT =
  'Answers: names with commas between; a number of days; two days or two numbers with a comma between, such as 2027-01-01, 2027-01-31; two days of the month, such as 1, 7; the words as they stand in the text; an amount after its currency, such as CAD 100.';

// ---- What the form sent -----------------------------------------------------
/** One row as conditions of the one language; several answers are "any of". */
function sent(
  source: EngineSourceDeclaration,
  { of, is, answers }: Typed,
  values: readonly ConditionValue[],
): Condition {
  const value = values.find(({ operand }) => operandKey(operand) === of);
  const column = source.columns.find((c) => c.columnId === of);
  if (!value || !column) throw new Error('Choose one of the offered columns.');
  const wrong = (words: string) => new Error(`“${column.label}”: ${words}`);
  const one = (row: Partial<ConditionRow>): Condition =>
    conditionOfRows(
      [{ of, is, a: '', b: '', currency: '', ...row }],
      'all',
      values,
    )!;
  const typed = answers.trim();
  if (is === DUE) {
    if (value.kind !== 'day')
      throw wrong('it is not a date. Do not compare it with a day.');
    if (!/^\d{1,4}$/u.test(typed)) throw wrong('enter a number of days.');
    return isDueWithin(of, Number(typed));
  }
  if (is === 'is' || is === 'isNot') {
    const names = listOf(typed);
    if (!names.length) throw wrong('name at least one answer.');
    const offered = answersThereAre(column);
    const key = (name: string) => name.normalize('NFKC').toLowerCase();
    const equal = names.map((name) => {
      if (
        offered &&
        !offered.some((o) => key(o.label) === key(name) || o.optionId === name)
      )
        throw new Error(
          `“${column.label}” has no answer “${name}”. The form lists the answers there are.`,
        );
      return one({ is, a: name });
    });
    if (equal.length === 1) return equal[0]!;
    if (equal.length > CONDITION_ROWS)
      throw wrong(
        `name at most ${String(CONDITION_ROWS)} answers, and give the others a line of their own.`,
      );
    return { kind: is === 'is' ? 'any' : 'all', schemaVersion, terms: equal };
  }
  // A comma is one more sign between two words.
  if (is === 'hasWords') return one({ a: typed });
  const [, currency = '', numbers = typed] =
    /^([A-Z]{3})\s+(.*)$/u.exec(typed) ?? [];
  const [a = '', b = '', more] = numbers.split(',').map((part) => part.trim());
  if (more !== undefined) throw wrong('enter two of them, not more.');
  return one({ a, b, currency });
}
/** The condition under one name, or undefined when nothing is asked. What does
 * not hold is said back in words. */
export function conditionIn(
  source: EngineSourceDeclaration,
  form: Form,
  name: string,
): BoundCondition | undefined {
  const values = sourceValues(source);
  const terms = Array.from({ length: CONDITION_ROWS }, (_, i) => {
    const of = form[`${name}${String(i)}.column`];
    return of
      ? [
          sent(
            source,
            {
              of,
              is: form[`${name}${String(i)}.how`] ?? 'is',
              answers: form[`${name}${String(i)}.answers`] ?? '',
            },
            values,
          ),
        ]
      : [];
  }).flat();
  if (!terms.length) {
    const kept = form[`${name}.kept`];
    return kept === undefined
      ? undefined
      : (parseBoundCondition(JSON.parse(kept)) ?? undefined);
  }
  const where: Condition =
    terms.length === 1
      ? terms[0]!
      : {
          kind: form[`${name}.match`] === 'any' ? 'any' : 'all',
          schemaVersion,
          terms,
        };
  const problem = conditionProblem(where, values, {
    rowLabel: `“${source.label}”`,
    ofCompany: true,
  });
  if (problem) throw new Error(problem);
  return { where };
}
