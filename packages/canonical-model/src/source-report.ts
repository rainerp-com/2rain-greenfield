import { z } from 'zod';

import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from './engine-sources.js';

/**
 * BOOKS-REPORT-1: a report over a source of the shared catalogue
 * (`engine-sources.ts`): what an engine lists, or the records of any list of
 * the company. The block knows no engine, no record type and no page: it reads
 * the columns a source declares, and the company says which rows count and how
 * they are sorted into lines.
 */
const canonicalId = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const columnId = canonicalId;
const lineId = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/u);
const label = z.string().trim().min(1).max(240);
const values = z
  .array(z.string().min(1).max(240))
  .min(1)
  .max(64)
  .refine((all) => new Set(all).size === all.length, 'Say each answer once.');

/**
 * Which rows are meant. NOTE for the join: BATCH-283 point 16 gives all lanes
 * one language of conditions, pushed by SMART-LIST-1. When it is there it takes
 * the place of this one; only this file, `source-condition.ts` and the inputs
 * of the form read it.
 */
export const SourceConditionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('oneOf'), columnId, values }),
  z.strictObject({ kind: z.literal('noneOf'), columnId, values }),
  z.strictObject({ kind: z.literal('empty'), columnId }),
  z.strictObject({ kind: z.literal('filled'), columnId }),
  /** A day that is over, or comes within so many days from today. */
  z.strictObject({
    kind: z.literal('withinDays'),
    columnId,
    days: z.int().min(0).max(3650),
  }),
]);
export type SourceCondition = z.infer<typeof SourceConditionSchema>;
/** Shown with the other sign, as income is in a statement; sums do not change. */
const turned = z.literal(true).optional();
export const SourceLineSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('sorted'),
    lineId,
    label,
    /** Every one of them; two lines for "one or the other". */
    when: z.array(SourceConditionSchema).min(1).max(8),
    turned,
  }),
  z.strictObject({
    kind: z.literal('sum'),
    lineId,
    label,
    of: z.array(lineId).min(1).max(40),
    turned,
  }),
]);
export type SourceLine = z.infer<typeof SourceLineSchema>;

export const SOURCE_REPORT_VERSION = 'source-report/v1';
/** What a company chooses; the assistant drafts the same. */
export const SourceReportChoicesSchema = z.strictObject({
  sourceId: canonicalId,
  keep: z.array(SourceConditionSchema).max(8),
  rows: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('by'),
      columns: z
        .array(z.strictObject({ columnId, label: label.optional() }))
        .min(1)
        .max(8),
    }),
    z.strictObject({
      kind: z.literal('lines'),
      /** Sorted by the other rows of the same bundle, not by the rows kept. */
      against: z.boolean(),
      lines: z.array(SourceLineSchema).min(1).max(40),
      /** The name of what fits no line, and of what nobody can sort. */
      rest: label,
      /** What fits no line stands under its own answer of this column. */
      restBy: columnId.optional(),
      /** A line in which nothing stands is left out of the page. */
      onlyFilled: z.boolean(),
    }),
  ]),
  /** For a source that says what is there now: the day a row counts on, which
   * gives the report a period. A source that speaks of a time has its own. */
  day: columnId.optional(),
  figures: z
    .array(
      z.strictObject({
        columnId,
        label,
        /** All of it, or only what came in, or only what went out. */
        show: z.enum(['net', 'in', 'out']),
      }),
    )
    .min(1)
    .max(6),
  /** The name of the row that adds up all the others. */
  total: label,
  balance: z
    .strictObject({
      opening: label,
      movement: label,
      closing: label,
      /** Said apart for each: the account, the place. */
      by: z.array(columnId).max(3),
    })
    .optional(),
  compare: z.enum(['before', 'yearBefore']).optional(),
  csv: z.boolean(),
});
export type SourceReportChoices = z.infer<typeof SourceReportChoicesSchema>;

export const isFigureColumn = ({ value }: EngineColumnDeclaration): boolean =>
  value.kind === 'money' || value.kind === 'quantity' || value.kind === 'count';
/** The currency or unit of a figure: one word, or the column that says it. */
export const perOf = ({
  value,
}: EngineColumnDeclaration): string | { readonly columnId: string } | null =>
  value.kind === 'money'
    ? value.currency
    : value.kind === 'quantity' || value.kind === 'count'
      ? value.unit
      : null;
/** Every source can be counted: one for each of its rows. */
export const ROWS_COLUMN = 'northstar.report:column.rows';
const ROWS: EngineColumnDeclaration = {
  columnId: ROWS_COLUMN,
  label: 'How many',
  value: { kind: 'count', unit: '' },
  adds: true,
};
/** The columns a report can use: the source's own, and how many rows. */
export const reportColumns = (
  source: EngineSourceDeclaration,
): readonly EngineColumnDeclaration[] => [...source.columns, ROWS];
/** Whether a report of these choices is asked for a time. */
export const hasPeriod = (
  source: EngineSourceDeclaration,
  choices: Pick<SourceReportChoices, 'day'>,
): boolean => source.speaksOf !== 'now' || choices.day !== undefined;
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

/** What does not hold together, in words a person can act on, or null. */
export function sourceReportProblem(
  choices: SourceReportChoices,
  sourceOf: (sourceId: string) => EngineSourceDeclaration | undefined,
): string | null {
  const source = sourceOf(choices.sourceId);
  if (!source) return 'What this report reads is not offered here.';
  const columns = new Map(reportColumns(source).map((c) => [c.columnId, c]));
  const condition = (one: SourceCondition): string | null => {
    const column = columns.get(one.columnId);
    if (!column)
      return `“${source.label}” no longer has a column this report asks about.`;
    if (isFigureColumn(column))
      return `“${column.label}” is a figure. A condition asks about words or days.`;
    if (one.kind === 'withinDays' && column.value.kind !== 'date')
      return `“${column.label}” is no day, so it cannot come within days.`;
    const answers = answersThereAre(column);
    if ((one.kind === 'oneOf' || one.kind === 'noneOf') && answers) {
      const unknown = one.values.find(
        (value) => !answers.some((option) => option.optionId === value),
      );
      if (unknown !== undefined)
        return `“${column.label}” has no answer “${unknown}”.`;
    }
    return null;
  };
  const once = (ids: readonly string[]) => new Set(ids).size === ids.length;
  for (const one of choices.keep) {
    const problem = condition(one);
    if (problem) return problem;
  }
  for (const figure of choices.figures) {
    const column = columns.get(figure.columnId);
    if (!column || !isFigureColumn(column))
      return `“${figure.label}” needs an amount or a quantity of “${source.label}”.`;
    if (!column.adds)
      return `“${column.label}” cannot be added up, so it is no figure of a report.`;
  }
  if (!once(choices.figures.map((f) => `${f.columnId} ${f.show}`)))
    return 'Each figure stands in the report once.';
  const { rows } = choices;
  if (rows.kind === 'by') {
    for (const { columnId: id } of rows.columns) {
      const column = columns.get(id);
      if (!column || isFigureColumn(column))
        return 'Rows are made of words and days, not of figures.';
    }
    if (!once(rows.columns.map((c) => c.columnId)))
      return 'Each column stands in the report once.';
  } else {
    if (!once(rows.lines.map((line) => line.lineId)))
      return 'Each line needs its own ID.';
    const pers = choices.figures.map((f) =>
      JSON.stringify(perOf(columns.get(f.columnId)!)),
    );
    if (new Set(pers).size > 1)
      return 'The figures of one statement share one currency or one unit. Make two reports.';
    const sorted = new Set(
      rows.lines.flatMap((l) => (l.kind === 'sorted' ? [l.lineId] : [])),
    );
    if (!sorted.size) return 'Say for at least one line what stands in it.';
    for (const line of rows.lines) {
      if (line.kind === 'sum') {
        if (!once(line.of) || line.of.some((id) => !sorted.has(id)))
          return `“${line.label}” adds up lines that say what stands in them, each once.`;
        continue;
      }
      for (const one of line.when) {
        const problem = condition(one);
        if (problem) return `“${line.label}”: ${problem}`;
      }
    }
    if (rows.restBy) {
      const column = columns.get(rows.restBy);
      if (!column || isFigureColumn(column))
        return 'What fits no line can stand under words, not under a figure.';
    }
    if (rows.against && (!source.bundle || !choices.keep.length))
      return source.bundle
        ? 'Say first which rows count: the others say what they were for.'
        : `Nothing stands against a row of “${source.label}”.`;
  }
  if (choices.day !== undefined) {
    if (source.speaksOf !== 'now')
      return `“${source.label}” has days of its own; no other day can be chosen for it.`;
    if (columns.get(choices.day)?.value.kind !== 'date')
      return 'A row counts in a period by one of its days.';
  }
  if (choices.compare && !hasPeriod(source, choices))
    return `“${source.label}” says what is there now: there is no other time to set beside it.`;
  if (choices.balance) {
    const stood =
      source.speaksOf === 'period' && source.stoodAt !== undefined
        ? sourceOf(source.stoodAt)
        : undefined;
    // Only a source that speaks of a day can say where a past month ended.
    if (stood?.speaksOf !== 'day')
      return `“${source.label}” cannot say where it stood at the start and at the end.`;
    const there = new Set(stood.columns.map((c) => c.columnId));
    const asked = [
      ...choices.keep.map((one) => one.columnId),
      ...choices.balance.by,
      ...choices.figures.map((f) => f.columnId),
    ];
    const missing = asked.find((id) => !there.has(id));
    if (missing !== undefined)
      return `“${columns.get(missing)?.label ?? 'A chosen column'}” is not known of where it stood, so the start and the end cannot be shown with it.`;
    if (new Set(choices.figures.map((f) => f.columnId)).size !== 1)
      return 'A start and an end are shown of one amount or one quantity.';
    if (
      choices.balance.by.some((id) => {
        const column = columns.get(id);
        return !column || isFigureColumn(column);
      })
    )
      return 'The start and the end stand under words, not under a figure.';
  }
  return null;
}
