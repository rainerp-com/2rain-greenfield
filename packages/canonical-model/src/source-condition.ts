/**
 * BOOKS-REPORT-1: the one language of conditions (`condition.ts`) asked of the
 * columns of a source, for the report block: which rows count, and which stand
 * in a line. Nothing of a language is here, only what a report does with one.
 */
import {
  conditionReads,
  conditionWords,
  type BoundCondition,
  type Condition,
  type ConditionOperand,
  type ConditionValue,
} from './condition.js';
import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from './engine-sources.js';
import { engineColumnValues, listConditionProblem } from './list-conditions.js';
import { knownForAll } from './source-list.js';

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

/** What a condition can be asked of. */
export const sourceValues = (
  source: EngineSourceDeclaration,
): readonly ConditionValue[] =>
  engineColumnValues(source.columns.filter(knownForAll));

/** Why it cannot be asked of this source, in words; null when it can. */
export function sourceConditionProblem(
  source: EngineSourceDeclaration,
  condition: BoundCondition,
): string | null {
  const there = new Set(source.columns.map((c) => c.columnId));
  if (conditionColumns(condition).some((id) => !there.has(id)))
    return `“${source.label}” no longer has a column this report asks about.`;
  return listConditionProblem(sourceValues(source), condition, {
    rowLabel: `“${source.label}”`,
    ofCompany: true,
  });
}
/** Every column it reads, and those its amounts are known by. */
export const conditionColumns = (
  condition: BoundCondition | undefined,
): readonly string[] =>
  condition === undefined
    ? []
    : [
        ...conditionReads(condition.where).map((operand) =>
          operand.kind === 'engine' ? operand.valueId : '',
        ),
        ...(condition.currencies ?? []).map(({ by }) => by),
      ];
export const sourceConditionWords = (
  source: EngineSourceDeclaration,
  { where }: BoundCondition,
): string => conditionWords(where, sourceValues(source));

const isDaysFromToday = (
  operand: ConditionOperand,
): operand is Extract<ConditionOperand, { kind: 'today' }> =>
  operand.kind === 'today' && operand.of === 'day' && operand.add !== 0;
/** The first number of days from today that it counts: a reader may ask for
 * others. */
export function daysOf(condition: BoundCondition | undefined): number | null {
  let found: number | null = null;
  if (condition)
    eachOperand(condition.where, (operand) => {
      if (found === null && isDaysFromToday(operand))
        found = Math.abs(operand.add);
      return operand;
    });
  return found;
}
/** The same condition with other days there. */
export function withDays(
  condition: BoundCondition,
  days: number,
): BoundCondition {
  let done = false;
  return {
    ...condition,
    where: eachOperand(condition.where, (operand) => {
      if (done || !isDaysFromToday(operand)) return operand;
      done = true;
      return { ...operand, add: Math.sign(operand.add) * days };
    }),
  };
}
function eachOperand(
  one: Condition,
  change: (operand: ConditionOperand) => ConditionOperand,
): Condition {
  switch (one.kind) {
    case 'required':
    case 'hasWords':
    case 'dayOfMonth':
      return { ...one, operand: change(one.operand) };
    case 'comparison':
      return { ...one, left: change(one.left), right: change(one.right) };
    case 'not':
    case 'someLine':
      return { ...one, term: eachOperand(one.term, change) };
    case 'linkedHas':
      return one;
    default:
      return {
        ...one,
        terms: one.terms.map((term) => eachOperand(term, change)),
      };
  }
}

const schemaVersion = 'v6' as const;
/** "Kind is this one or that one": how a person says it in one breath. */
export function isOneOf(
  columnId: string,
  answers: readonly string[],
): Condition {
  const equals = answers.map((value): Condition => ({
    kind: 'comparison',
    schemaVersion,
    operator: 'equal',
    left: { kind: 'engine', schemaVersion, valueId: columnId },
    right: {
      kind: 'literal',
      schemaVersion,
      scalar: { kind: 'text', value },
    },
  }));
  return equals.length === 1
    ? equals[0]!
    : { kind: 'any', schemaVersion, terms: equals };
}
/** A day that is over, or comes within so many days. */
export const isDueWithin = (columnId: string, days: number): Condition => ({
  kind: 'comparison',
  schemaVersion,
  operator: 'lessThanOrEqual',
  left: { kind: 'engine', schemaVersion, valueId: columnId },
  right: { kind: 'today', schemaVersion, of: 'day', add: days },
});
