/**
 * EXPLAIN-1: what a company calls worth a look, as rules in its design
 * (`oddRules`). A rule goes over any source of the shared catalogue with an
 * amount or a quantity and a day: what an engine lists, or the records of a type
 * a company made this morning. Fixed code judges by it
 * (`odd-source-read.ts` of the provider); nothing here names a source, a type or
 * an account, and nothing is posted, changed or refused by a rule.
 */
import { z } from 'zod';

import {
  boundConditionSchema,
  PLAIN_CONDITION_SCALARS,
  type BoundCondition,
} from './condition.js';
import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from './engine-sources.js';
import { ODD_PROVIDER } from './odd-names.js';
import { active, rows, target, type Json } from './record-fact.js';
import {
  conditionColumns,
  sourceConditionProblem,
} from './source-condition.js';

/** A runtime below it has no reader for the rows. Provisional, as the numbers of
 * migrations are. */
export const ODD_RULE_OPERATION_READER = 323;
export const MAX_ODD_RULES = 20;
export const MOST_ODD_MONTHS = 24;
/** Odd rows of one rule in one read; with more it says that it is set too wide. */
export const MOST_ODD_ROWS = 2_000;
export const ODD_KINDS = [
  'twice',
  'together',
  'side',
  'round',
  'month',
] as const;

/** `CAD 100 from 500.00`; without a unit `100 from 500`. */
export const ROUND_WORDS =
  /^(?:(\S{1,40})\s+)?(\d{1,15}(?:\.\d{1,6})?)\s+from\s+(\d{1,15}(?:\.\d{1,6})?)$/u;

/** One kind, and what the company says of it. Each column is one of the source. */
export type OddIs =
  /** The same answers and the same figure again, each so many days after the one
   * before it at most (0: on the same day). */
  | {
      readonly kind: 'twice';
      readonly same: readonly string[];
      readonly days: number;
    }
  /** Two answers that never stood together before, though the first stood with
   * others at least so often. */
  | {
      readonly kind: 'together';
      readonly first: string;
      readonly second: string;
      readonly least: number;
    }
  /** On the other side of zero than all before it with the same answers, or than
   * the side that is named. */
  | {
      readonly kind: 'side';
      readonly by: readonly string[];
      readonly least: number;
    }
  | { readonly kind: 'side'; readonly must: 'above' | 'below' }
  /** A multiple of a step and at least so large, by currency or unit. */
  | {
      readonly kind: 'round';
      readonly amounts: readonly {
        readonly per: string;
        readonly step: string;
        readonly from: string;
      }[];
    }
  /** Two of its days lie in two months. */
  | { readonly kind: 'month'; readonly other: string };

export interface OddRule {
  readonly id: string;
  readonly label: string;
  readonly sourceId: string;
  /** The rows it is about; absent: every row. */
  readonly keep?: BoundCondition;
  readonly day: string;
  readonly figure: string;
  /** How many months before a row it is compared with. */
  readonly months: number;
  readonly is: OddIs;
  /** Where "it is right" is written down: a type of the company, by its text
   * that holds the mark, and the one for the reason. */
  readonly right?: {
    readonly entityId: string;
    readonly markFieldId: string;
    readonly whyFieldId?: string;
  };
}

const least = z.int().min(1).max(100);
const above = z
  .string()
  .regex(/^(?=.*[1-9])\d{1,15}(?:\.\d{1,6})?$/u)
  .describe('A number above 0, such as 500 or 0.5');
export const oddRuleSchemas = (id: z.ZodType<string>) => {
  const is = z.union([
    z.strictObject({
      kind: z.literal('twice'),
      same: z.array(id).min(1).max(6),
      days: z.int().min(0).max(62),
    }),
    z.strictObject({
      kind: z.literal('together'),
      first: id,
      second: id,
      least,
    }),
    z.strictObject({
      kind: z.literal('side'),
      by: z.array(id).min(1).max(4),
      least,
    }),
    z.strictObject({
      kind: z.literal('side'),
      must: z.enum(['above', 'below']),
    }),
    z.strictObject({
      kind: z.literal('round'),
      amounts: z
        .array(
          z.strictObject({
            per: z.string().max(40),
            step: above,
            from: above,
          }),
        )
        .min(1)
        .max(6),
    }),
    z.strictObject({ kind: z.literal('month'), other: id }),
  ]);
  return {
    oddRules: z
      .array(
        z.strictObject({
          id,
          label: z.string().trim().min(1).max(60),
          sourceId: id,
          keep: boundConditionSchema(PLAIN_CONDITION_SCALARS).optional(),
          day: id,
          figure: id,
          months: z.int().min(1).max(MOST_ODD_MONTHS),
          is,
          right: z
            .strictObject({
              entityId: id,
              markFieldId: id,
              whyFieldId: id.optional(),
            })
            .optional(),
        }),
      )
      .min(1)
      .max(MAX_ODD_RULES)
      .refine(
        (all) =>
          new Set(all.map((one) => (one as OddRule).id)).size === all.length,
        'oddRules: one entry for each rule',
      )
      .optional(),
  };
};

export const oddRulesOf = (def: unknown): readonly OddRule[] =>
  rows(def, 'oddRules') as unknown as readonly OddRule[];
export const declaresOddRules = (def: unknown): boolean =>
  oddRulesOf(def).length > 0;

/** The columns whose answers it compares, in the order they are said. */
export function comparedColumns({ is }: Pick<OddRule, 'is'>): string[] {
  switch (is.kind) {
    case 'twice':
      return [...is.same];
    case 'together':
      return [is.first, is.second];
    case 'side':
      return 'by' in is ? [...is.by] : [];
    default:
      return [];
  }
}
/** The currency or unit of a figure: one for all, or the column that says it. */
export const perOfFigure = ({
  value,
}: EngineColumnDeclaration): string | { readonly columnId: string } | null =>
  value.kind === 'money'
    ? value.currency
    : value.kind === 'quantity'
      ? value.unit
      : value.kind === 'count'
        ? value.unit
        : null;

/** Every column a rule goes by, with what those cannot do without. Who may not
 * read one of them is told nothing of the rule. */
export function oddColumns(
  rule: OddRule,
  source: EngineSourceDeclaration,
): ReadonlySet<string> {
  const used = new Set([
    rule.day,
    rule.figure,
    ...comparedColumns(rule),
    ...(rule.is.kind === 'month' ? [rule.is.other] : []),
    ...conditionColumns(rule.keep),
    ...(source.together ? [source.together.columnId] : []),
    ...(source.takesBack
      ? [source.takesBack.columnId, ...(source.takesBack.alike ?? [])]
      : []),
  ]);
  for (const { columnId, value } of source.columns) {
    if (!used.has(columnId)) continue;
    const beside =
      value.kind === 'record'
        ? value.title
        : perOfFigure({ columnId, label: '', value });
    if (typeof beside === 'object' && beside) used.add(beside.columnId);
  }
  return used;
}

/** Why no rule can go over a source, in words; null when one can. */
export function oddSourceProblem(
  source: EngineSourceDeclaration,
): string | null {
  const why =
    source.sourceId.startsWith(ODD_NAMESPACE) ||
    source.ofOneRecord ||
    source.answersText
      ? 'it is no list of its own'
      : source.speaksOf === 'day'
        ? 'it says what stood at the end of a day, not what happened'
        : source.rows === 'mine' ||
            source.judged ||
            source.parts.some(({ toViewer }) => toViewer)
          ? 'each person is shown other rows of it'
          : source.companies === 'several'
            ? 'it is of several companies together, and a rule looks at one'
            : source.ownStep
              ? 'it is worked out in a step of its own'
              : source.chooses?.length
                ? 'it asks first how it is to be counted'
                : !source.columns.some(isOddFigure)
                  ? 'it has no amount and no quantity'
                  : !source.columns.some(({ value }) => value.kind === 'date')
                    ? 'it has no day'
                    : null;
  return why && `“${source.label}” takes no such rule: ${why}.`;
}
export const ODD_NAMESPACE = `${ODD_PROVIDER}:`;
const known = ({ known: when }: EngineColumnDeclaration) => when !== 'shown';
export const isOddFigure = (column: EngineColumnDeclaration): boolean =>
  known(column) && ['money', 'quantity', 'count'].includes(column.value.kind);
/** What two rows can be alike in. */
export const isOddAnswer = (column: EngineColumnDeclaration): boolean =>
  known(column) &&
  ['text', 'choice', 'record', 'yesNo', 'date'].includes(column.value.kind);

/** The types on which "it is right" can be written down, by the text that holds
 * the mark: one of one company, and unique within it. */
export function rightTypes(def: unknown): readonly {
  readonly entityId: string;
  readonly label: string;
  readonly markFieldId: string;
  readonly markLabel: string;
  readonly texts: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
}[] {
  const fields = rows(def, 'fields').filter(active);
  return rows(def, 'entities').flatMap((entity) => {
    const entityId = String(entity.entityId);
    if (!active(entity) || !ownedByCompany(entity)) return [];
    const texts = fields.filter(
      (field) =>
        target(field.entity) === entityId &&
        (field.fieldType as Json | undefined)?.kind === 'textFieldType',
    );
    // The button fills in the mark and the reason, and nothing else.
    const asked = [
      ...fields.filter((field) => target(field.entity) === entityId),
      ...rows(def, 'relations').filter(
        (link) => active(link) && target(link.sourceEntity) === entityId,
      ),
    ].filter(({ presence }) => presence === 'required');
    return texts.flatMap((field) =>
      (field.businessKey as Json | undefined)?.scope === 'company' &&
      holdsMark(field) &&
      asked.every((one) => one === field)
        ? [
            {
              entityId,
              label: String(entity.label),
              markFieldId: String(field.fieldId),
              markLabel: String(field.label),
              texts: texts
                .filter((one) => one !== field)
                .map((one) => ({
                  fieldId: String(one.fieldId),
                  label: String(one.label),
                })),
            },
          ]
        : [],
    );
  });
}
/** A mark is 64 letters and digits: a shorter text would refuse every press. */
const MARK_LENGTH = 64;
const holdsMark = ({ fieldType }: Json) => {
  const { maximumLength } = fieldType as Json;
  return typeof maximumLength !== 'number' || maximumLength >= MARK_LENGTH;
};
const ownedByCompany = (entity: Json) =>
  entity.companyOwnership === 'entityOwned';

/** What does not hold together in a rule, in words, or null. */
export function oddRuleProblem(
  def: unknown,
  rule: OddRule,
  source: EngineSourceDeclaration | undefined,
): string | null {
  const said = (why: string) => `“${rule.label}”: ${why}`;
  if (!source) return said('what it goes over is not offered here.');
  const not = oddSourceProblem(source);
  if (not) return said(not);
  const columns = new Map(source.columns.map((c) => [c.columnId, c]));
  const at = (id: string) => columns.get(id);
  const names = [
    rule.day,
    rule.figure,
    ...comparedColumns(rule),
    ...(rule.is.kind === 'month' ? [rule.is.other] : []),
  ];
  if (names.some((id) => !at(id)))
    return said(`“${source.label}” does not have a column it goes by.`);
  if (at(rule.day)!.value.kind !== 'date')
    return said('it goes by a day of the rows.');
  if (!isOddFigure(at(rule.figure)!))
    return said('it needs an amount or a quantity of the rows.');
  const compared = comparedColumns(rule);
  if (
    new Set(compared).size !== compared.length ||
    compared.some((id) => !isOddAnswer(at(id)!))
  )
    return said(
      'rows are compared by words, choices, records and days, each once.',
    );
  if (rule.is.kind === 'month') {
    if (rule.is.other === rule.day || at(rule.is.other)!.value.kind !== 'date')
      return said('it compares two different days of a row.');
  }
  if (rule.is.kind === 'round') {
    // A currency or unit is the same whatever its capitals.
    const pers = rule.is.amounts.map(({ per }) => per.toLowerCase());
    if (new Set(pers).size !== pers.length)
      return said('each currency or unit has one step.');
    const per = perOfFigure(at(rule.figure)!);
    if (
      typeof per === 'string' &&
      pers.some((one) => one !== per.toLowerCase())
    )
      return said(
        per
          ? `“${at(rule.figure)!.label}” is in ${per} only.`
          : `“${at(rule.figure)!.label}” has no currency and no unit; leave it empty.`,
      );
  }
  const keeps = rule.keep && sourceConditionProblem(source, rule.keep);
  if (keeps) return said(keeps);
  return oddRightProblem(def, rule);
}
/** The half of it that is the company's own whatever the source is. */
export function oddRightProblem(def: unknown, rule: OddRule): string | null {
  const { right } = rule;
  if (!right) return null;
  const type = rightTypes(def).find(
    (one) =>
      one.entityId === right.entityId && one.markFieldId === right.markFieldId,
  );
  return !type
    ? `“${rule.label}”: “It is right” is written down on a record type that belongs to one company, in a text of at least 64 letters that is unique within each company.`
    : right.whyFieldId !== undefined &&
        !type.texts.some(({ fieldId }) => fieldId === right.whyFieldId)
      ? `“${rule.label}”: the reason is another text of “${type.label}”.`
      : null;
}
