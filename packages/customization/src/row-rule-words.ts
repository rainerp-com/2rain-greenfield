/**
 * BANK-RULES-1: a rule in words, for the approver, the list in Customize and the
 * assistant; and the condition its short form stands for.
 */
import {
  conditionWords,
  type Condition,
} from '../../canonical-model/src/condition.js';
import {
  engineCatalogue,
  engineSourceIndex,
  type EngineSourceDeclaration,
} from '../../canonical-model/src/engine-sources.js';
import { rows } from '../../canonical-model/src/record-fact.js';
import {
  fitsRows,
  rowActsIn,
  rowRulesIn,
  type RowField,
  type RowRule,
} from '../../canonical-model/src/row-rule.js';
import { rowMakesListed } from '../../canonical-model/src/row-make-ids.js';
import { rowRuleUndoProblem } from '../../canonical-model/src/row-rule-problem.js';
import { sourceValues } from '../../canonical-model/src/source-condition.js';
import { takeWritten } from './row-rule-parts.js';

const schemaVersion = 'v6' as const;
const column = (valueId: string) =>
  ({ kind: 'engine', schemaVersion, valueId }) as const;

/** Words of the row, days of its month and whatever else was said, as one. */
export function hasWordsAnd(
  said: {
    readonly words?: string | undefined;
    readonly fromDay?: string | undefined;
    readonly toDay?: string | undefined;
    readonly when?: Condition | undefined;
  },
  carries: NonNullable<EngineSourceDeclaration['carries']>,
  refuse: (sentence: string) => never,
): Condition | undefined {
  const terms: Condition[] = [];
  if (said.words !== undefined) {
    if (!carries.words) refuse('These rows have no words to look for.');
    terms.push({
      kind: 'hasWords',
      schemaVersion,
      operand: column(carries.words!.columnId),
      words: said.words,
    });
  }
  if (said.fromDay !== undefined && said.toDay !== undefined) {
    if (!carries.day) refuse('These rows have no day.');
    terms.push({
      kind: 'dayOfMonth',
      schemaVersion,
      operand: column(carries.day!.columnId),
      first: Number(said.fromDay),
      last: Number(said.toDay),
    });
  }
  if (said.when) terms.push(said.when);
  return terms.length > 1 ? { kind: 'all', schemaVersion, terms } : terms[0];
}
/** The short form of a stored condition, where it has one. */
export function shortOf(
  when: Condition | undefined,
  carries: EngineSourceDeclaration['carries'],
): {
  readonly words?: string;
  readonly fromDay?: string;
  readonly toDay?: string;
  readonly when?: Condition;
} {
  const terms = when?.kind === 'all' ? [...when.terms] : when ? [when] : [];
  const take = (test: (one: Condition) => boolean) => {
    const at = terms.findIndex(test);
    return at < 0 ? undefined : terms.splice(at, 1)[0];
  };
  const words = take(
    (one) =>
      one.kind === 'hasWords' &&
      one.operand.kind === 'engine' &&
      one.operand.valueId === carries?.words?.columnId,
  ) as Extract<Condition, { kind: 'hasWords' }> | undefined;
  const days = take(
    (one) =>
      one.kind === 'dayOfMonth' &&
      one.operand.kind === 'engine' &&
      one.operand.valueId === carries?.day?.columnId,
  ) as Extract<Condition, { kind: 'dayOfMonth' }> | undefined;
  return {
    ...(words && { words: words.words }),
    ...(days && { fromDay: String(days.first), toDay: String(days.last) }),
    ...(terms.length && {
      when:
        terms.length === 1
          ? terms[0]!
          : { kind: 'all' as const, schemaVersion, terms },
    }),
  };
}

const labelIn = (def: unknown, id: string): string =>
  String(
    [
      ...rows(def, 'fields').map((one) => [one.fieldId, one.label]),
      ...rows(def, 'relations').map((one) => [one.relationId, one.label]),
      ...rows(def, 'entities').map((one) => [one.entityId, one.label]),
    ].find(([one]) => one === id)?.[1] ?? id,
  );
const optionIn = (def: unknown, value: string): string => {
  for (const { fieldType } of rows(def, 'fields'))
    for (const one of (
      fieldType as { options?: readonly Record<string, unknown>[] }
    ).options ?? [])
      if (one.optionId === value) return String(one.label);
  return value;
};

/** What the fields, links and choices that these rules fill in are called. */
export const rowRuleLabels = (
  def: unknown,
  rules: readonly RowRule[],
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    rules.flatMap(({ make }) =>
      make.fields.flatMap(({ fieldId, value }) => [
        [fieldId, labelIn(def, fieldId)],
        ...(value.from === 'fixed' && /:option\./u.test(value.value)
          ? [[value.value, optionIn(def, value.value)]]
          : []),
      ]),
    ),
  ) as Record<string, string>;

/** One rule as a person reads it, whole. */
export function rowRuleWords(def: unknown, rule: RowRule): string {
  const source = engineSourceIndex(def, () => engineCatalogue(def)).of(
    rule.sourceId,
  );
  const called = source?.carries?.called ?? 'row';
  const from = ({ value }: RowField): string => {
    switch (value.from) {
      case 'column':
        return `its ${source?.columns.find((one) => one.columnId === value.columnId)?.label ?? 'value'}`;
      case 'fixed':
        return `“${optionIn(def, value.value)}”`;
      case 'direction':
        return `${optionIn(def, value.out)} for money out, ${optionIn(def, value.in)} for money in`;
      case 'day':
        return `its day`;
      case 'size':
        return 'its amount';
    }
  };
  const { make } = rule;
  const { lines } = make;
  const conditions = [
    ...(rule.direction
      ? [`the money goes ${rule.direction === 'out' ? 'out' : 'in'}`]
      : []),
    ...(rule.amount
      ? [
          `the amount is ${rule.amount.is === 'equal' ? '' : 'at most '}${rule.amount.value} ${rule.amount.currency}`,
        ]
      : []),
    ...(rule.when && source
      ? [conditionWords(rule.when, sourceValues(source))]
      : []),
  ];
  const acts = rowActsIn(def, make.entityId);
  const parts = lines?.parts.map(
    ({ take, fields }) =>
      `${fields.flatMap(({ value }) => (value.from === 'fixed' ? [optionIn(def, value.value)] : [])).join(' ')}${take.kind === 'rest' ? (lines.parts.length > 1 ? ' what is left' : '') : `${takeWritten(take)}${take.kind === 'amount' ? ` ${take.currency}` : ''}`}`,
  );
  return [
    fitsRows(rule)
      ? `“${rule.label}”: when a ${called} of “${source?.label ?? rule.sourceId}” is such that ${conditions.join(' and ')}, it makes one ${labelIn(def, make.entityId)}.`
      : `“${rule.label}”: a person at a ${called} of “${source?.label ?? rule.sourceId}” can make one ${labelIn(def, make.entityId)} of it. It fits no ${called} by itself.`,
    `In it: ${make.fields.map((one) => `${labelIn(def, one.fieldId)} is ${from(one)}`).join('; ')}.`,
    ...(lines
      ? [
          lines.asks
            ? 'The person says what it goes to.'
            : `It goes to: ${parts!.join('; ')}.`,
        ]
      : []),
    ...(make.then.length
      ? [
          `Then: ${make.then.map((id) => acts.find((one) => one.operationId === id)?.label ?? id).join(', ')}.`,
        ]
      : []),
    ...(rule.once
      ? [
          `It is for one ${called} in a ${rule.once}: when another one fits, a person is asked.`,
        ]
      : []),
    rule.alone
      ? 'It may do so without a person, when nothing else is possible, within the limits your company set, and only in a company for which somebody looked at what this very rule would have done with the last 31 days.'
      : 'A person is always asked.',
    ...(lines
      ? ['It knows no tax: tax in the amount is booked as a cost with it.']
      : []),
  ].join(' ');
}

/** The rules what they make could not be taken back of, each with why. */
export const rulesWithoutUndo = (
  def: unknown,
): readonly { readonly ruleId: string; readonly says: string }[] =>
  rowRulesIn(def).flatMap((rule) => {
    const why = rowRuleUndoProblem(def, rule);
    return why
      ? [
          {
            ruleId: rule.ruleId,
            says: `Your rule “${rule.label}” for rows would lose its undo by this. ${why} Or change the rule first. If you take it off instead, what it made before cannot be undone in one press any more.`,
          },
        ]
      : [];
  });

/** A rule that nobody agreed to yet does not go by itself: a person adds that word in
 * a second change, whoever proposed the rule. In one set with it is no second one. */
export const rulesNotSeenBefore = (
  alone: readonly RowRule[],
  before: ReadonlySet<string> | undefined,
): { readonly says: string } | undefined => {
  const fresh = alone.find(({ ruleId }) => !before?.has(ruleId));
  return (
    fresh && {
      says: `“${fresh.label}” is a new rule, so a person is asked first. Agree to the rule, look at what it does, and then say in a second change that it goes by itself.`,
    }
  );
};

/** What the approver reads for every rule that is new, changed or gone. */
export function rowRuleSentences(from: unknown, to: unknown): string[] {
  const [was, now] = [rowRulesIn(from), rowRulesIn(to)];
  const of = (all: readonly RowRule[], id: string) =>
    all.find(({ ruleId }) => ruleId === id);
  return [
    ...now.flatMap((rule) => {
      const before = of(was, rule.ruleId);
      return JSON.stringify(before) === JSON.stringify(rule)
        ? []
        : [
            `${before ? 'A rule changes' : 'A new rule'} for rows. ${rowRuleWords(to, rule)}${before ? ` Before: ${rowRuleWords(from, before)}` : ''} Whoever takes it needs the right to each step. What was made before stays as it is.`,
          ];
    }),
    ...was
      .filter((rule) => !of(now, rule.ruleId))
      .map(
        (rule) =>
          `The rule “${rule.label}” is taken off. What it made stays, and can still be undone in one press, until a later change takes away the step that takes it back, such as Remove.`,
      ),
    // The list is offered while there is a rule; a list that stands, for good.
    ...(was.length && !now.length && !rowMakesListed(rows(to, 'surfaces'))
      ? [
          'It was the last rule. Put the list “What was made from rows” on a page first, or its undo is out of reach until there is a rule again.',
        ]
      : []),
  ];
}
