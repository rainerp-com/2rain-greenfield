import { z } from 'zod';

/**
 * BOOKS-REPORT-1: a report over what an engine lists. The block knows no
 * engine, no page and no trade: it reads the columns a source declares, and
 * the company says which rows count and how they are sorted into lines.
 *
 * PROVISIONAL NAMES: `EngineSource` is what this block needs of the shared
 * catalogue of sources (SMART-LIST-1). When that contract is merged, its own
 * type takes the place of this one.
 */

export type SourceColumnKind =
  'text' | 'choice' | 'day' | 'amount' | 'quantity';
export interface SourceColumn {
  readonly columnId: string;
  readonly label: string;
  readonly kind: SourceColumnKind;
  /** The closed answers of a choice. */
  readonly options?: readonly { readonly id: string; readonly label: string }[];
  /** The column that says the currency of an amount, or the unit of a quantity. */
  readonly per?: string;
}
export interface EngineSource {
  readonly sourceId: string;
  readonly label: string;
  /** What one row is, in words: "one line of a posted entry". */
  readonly row: string;
  readonly columns: readonly SourceColumn[];
  /** The day a movement counts on. Without one, the source says what is now. */
  readonly dayColumnId?: string;
  /** Rows that belong together: the entry, the document. Its number is shown. */
  readonly bundleColumnId?: string;
  /** Says "yes" on a row that takes an earlier one back. */
  readonly takenBackColumnId?: string;
  /** The source that says where these movements stood at the end of a day. */
  readonly stoodAt?: string;
}

const columnId = z.string().regex(/^[a-z][A-Za-z0-9]{0,63}$/u);
const sourceId = z
  .string()
  .regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:source\.[a-z][a-z0-9_]*$/u);
const lineId = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/u);
const label = z.string().trim().min(1).max(240);
const values = z
  .array(z.string().min(1).max(240))
  .min(1)
  .max(64)
  .refine((all) => new Set(all).size === all.length, 'Say each answer once.');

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
export const SourceLineSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('sorted'),
    lineId,
    label,
    /** Every one of them; two lines for "one or the other". */
    when: z.array(SourceConditionSchema).min(1).max(8),
  }),
  z.strictObject({
    kind: z.literal('sum'),
    lineId,
    label,
    of: z.array(lineId).min(1).max(40),
  }),
]);
export type SourceLine = z.infer<typeof SourceLineSchema>;

export const SOURCE_REPORT_VERSION = 'source-report/v1';
/** What a company chooses; the assistant drafts the same. */
export const SourceReportChoicesSchema = z.strictObject({
  sourceId,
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

const FIGURE = new Set<SourceColumnKind>(['amount', 'quantity']);

/** What does not hold together, in words a person can act on, or null. */
export function sourceReportProblem(
  choices: SourceReportChoices,
  sources: readonly EngineSource[],
): string | null {
  const source = sources.find((one) => one.sourceId === choices.sourceId);
  if (!source) return 'What this report reads is not offered here.';
  const columns = new Map(source.columns.map((c) => [c.columnId, c]));
  const condition = (one: SourceCondition): string | null => {
    const column = columns.get(one.columnId);
    if (!column) return `“${source.label}” has no column “${one.columnId}”.`;
    if (FIGURE.has(column.kind))
      return `“${column.label}” is a figure. A condition asks about words or days.`;
    if (one.kind === 'withinDays' && column.kind !== 'day')
      return `“${column.label}” is no day, so it cannot come within days.`;
    if ((one.kind === 'oneOf' || one.kind === 'noneOf') && column.options) {
      const unknown = one.values.find(
        (value) => !column.options!.some((option) => option.id === value),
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
    if (!column || !FIGURE.has(column.kind))
      return `“${figure.label}” needs an amount or a quantity of “${source.label}”.`;
  }
  if (!once(choices.figures.map((f) => `${f.columnId} ${f.show}`)))
    return 'Each figure stands in the report once.';
  const { rows } = choices;
  if (rows.kind === 'by') {
    for (const { columnId: id } of rows.columns) {
      const column = columns.get(id);
      if (!column || FIGURE.has(column.kind))
        return 'Rows are made of words and days, not of figures.';
    }
    if (!once(rows.columns.map((c) => c.columnId)))
      return 'Each column stands in the report once.';
  } else {
    if (!once(rows.lines.map((line) => line.lineId)))
      return 'Each line needs its own ID.';
    if (
      new Set(choices.figures.map((f) => columns.get(f.columnId)!.per)).size > 1
    )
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
        if (one.kind === 'withinDays')
          return 'Lines are sorted by what a row says, not by days from today.';
        const problem = condition(one);
        if (problem) return `“${line.label}”: ${problem}`;
      }
    }
    if (rows.restBy) {
      const column = columns.get(rows.restBy);
      if (!column || FIGURE.has(column.kind))
        return 'What fits no line can stand under words, not under a figure.';
    }
    if (rows.against && (!source.bundleColumnId || !choices.keep.length))
      return source.bundleColumnId
        ? 'Say first which rows count: the others say what they were for.'
        : `Nothing stands against a row of “${source.label}”.`;
  }
  if (choices.compare && !source.dayColumnId)
    return `“${source.label}” says what is there now: there is no other period to set beside it.`;
  if (choices.balance) {
    const stood = sources.find((one) => one.sourceId === source.stoodAt);
    if (!stood || !source.dayColumnId)
      return `“${source.label}” cannot say where it stood at the start and at the end.`;
    const there = new Set(stood.columns.map((c) => c.columnId));
    const asked = [
      ...choices.keep.map((one) => one.columnId),
      ...choices.balance.by,
      ...choices.figures.map((f) => f.columnId),
    ];
    const missing = asked.find((id) => !there.has(id));
    if (missing !== undefined)
      return `“${columns.get(missing)?.label ?? missing}” is not known of where it stood, so the start and the end cannot be shown with it.`;
    if (new Set(choices.figures.map((f) => f.columnId)).size !== 1)
      return 'A start and an end are shown of one amount or one quantity.';
    if (
      choices.balance.by.some((id) =>
        FIGURE.has(columns.get(id)?.kind ?? 'text'),
      )
    )
      return 'The start and the end stand under words, not under a figure.';
  }
  return null;
}
