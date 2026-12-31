import { z } from 'zod';

import type {
  EngineSourceChoice,
  EngineSourceDeclaration,
} from './engine-sources.js';
import {
  bindCondition,
  boundConditionSchema,
  PLAIN_CONDITION_SCALARS,
  type BoundCondition,
} from './condition.js';
import {
  conditionColumns,
  sourceConditionProblem,
  sourceValues,
} from './source-condition.js';
import {
  besideProblem,
  besideSchema,
  besideSide,
  sidesProblem,
} from './source-beside.js';
import { explainedReport, explainProblem } from './source-explain.js';
import { explainSchema } from './source-explain-schema.js';
import {
  isFigureColumn,
  perOf,
  reportColumns,
} from './source-report-columns.js';

export * from './source-report-columns.js';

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
const condition = boundConditionSchema(PLAIN_CONDITION_SCALARS);
/** Shown with the other sign, as income is in a statement; sums do not change. */
const turned = z.literal(true).optional();
export const SourceLineSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('sorted'),
    lineId,
    label,
    when: condition,
    turned,
    /** It counts in the sum, and neither came in nor went out. */
    apart: z.literal(true).optional(),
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
  /** CASH-BASIS-1: the answers to what the source asks of every report. */
  chosen: z
    .array(
      z.strictObject({
        choiceId: canonicalId,
        optionId: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/u),
      }),
    )
    .min(1)
    .max(4)
    .optional(),
  /** The rows that count; absent: every row. */
  keep: condition.optional(),
  rows: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('by'),
      columns: z
        .array(
          z.strictObject({
            columnId,
            label: label.optional(),
            /** REPORT-TWO-1: what a row without an answer here is called. */
            none: label.optional(),
          }),
        )
        .min(1)
        .max(8),
      /** A sum after the rows that are alike up to this column. */
      sums: z.array(columnId).max(3).optional(),
      /** The reader may choose which of its answers are shown. */
      ask: z.array(columnId).max(3).optional(),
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
        /** REPORT-TWO-1: with the other sign, as income is in the books. */
        turned,
      }),
    )
    .min(1)
    .max(6),
  /** The name of the row that adds up all the others; absent: no such row. */
  total: label.optional(),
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
  /** YEAR-SLIPS-1: a paper for each record of the first column, by a layout of
   * the company. The further columns are a table on that record's paper. */
  papers: z
    .strictObject({
      layout: canonicalId,
      /** No paper where this figure of the record, over the whole time, is
       * smaller than the amount: by size, so money paid back counts too. For
       * money with several currencies it says which; a record that has any
       * other one is not left out. */
      least: z
        .strictObject({
          figure: z.number().int().min(0).max(5),
          amount: z.string().regex(/^\d{1,20}(?:\.\d{1,6})?$/u),
          currency: z
            .string()
            .regex(/^[A-Z]{3}$/u)
            .optional(),
        })
        .optional(),
    })
    .optional(),
  /** The time that is shown first; absent: this month up to today. */
  opens: z.enum(['today', 'thisYear']).optional(),
  csv: z.boolean(),
  /** REPORT-TWO-1: a second source set against the rows, row by row. */
  beside: besideSchema({ canonicalId, label, condition }).optional(),
  /** EXPLAIN-1: which lines changed by more than a limit, and by what. */
  explain: explainSchema(columnId).optional(),
});
export type SourceReportChoices = z.infer<typeof SourceReportChoicesSchema>;

/** The choices as they are stored: each amount that is compared stands beside
 * the column of its currency. */
export const boundSourceReport = (
  source: EngineSourceDeclaration,
  { keep, rows, beside, ...choices }: SourceReportChoices,
  /** The source of the second side, where there is one. */
  theirs?: EngineSourceDeclaration,
): SourceReportChoices => ({
  ...choices,
  ...(beside && {
    beside:
      beside.keep && theirs
        ? {
            ...beside,
            keep: bindCondition(beside.keep.where, sourceValues(theirs)),
          }
        : beside,
  }),
  ...(keep && { keep: bindCondition(keep.where, sourceValues(source)) }),
  rows:
    rows.kind === 'by'
      ? rows
      : {
          ...rows,
          lines: rows.lines.map((line) =>
            line.kind === 'sorted'
              ? {
                  ...line,
                  when: bindCondition(line.when.where, sourceValues(source)),
                }
              : line,
          ),
        },
});

/** Whether a report of these choices is asked for a time. */
export const hasPeriod = (
  source: EngineSourceDeclaration,
  choices: Pick<SourceReportChoices, 'day'>,
): boolean => source.speaksOf !== 'now' || choices.day !== undefined;
/** CASH-BASIS-1: what a report over this source has to be told. Of two sides
 * (REPORT-TWO-1) one answer counts for both: goods never count one way on the
 * left and another way on the right. */
export const asksOf = (
  source: EngineSourceDeclaration,
  theirs?: EngineSourceDeclaration,
): readonly EngineSourceChoice[] => [
  ...new Map(
    [...(source.chooses ?? []), ...(theirs?.chooses ?? [])].map((one) => [
      one.choiceId,
      one,
    ]),
  ).values(),
];
/** CASH-BASIS-1: the choice a report over this source still has to make, in
 * words, or null. It is never made for anybody. */
export function unsaidChoice(
  source: EngineSourceDeclaration,
  { chosen = [] }: Pick<SourceReportChoices, 'chosen'>,
  theirs?: EngineSourceDeclaration,
): string | null {
  const asks = asksOf(source, theirs);
  for (const { choiceId, label: what, words, options } of asks) {
    const said = chosen.filter((one) => one.choiceId === choiceId);
    if (
      said.length !== 1 ||
      !options.some(({ optionId }) => optionId === said[0]!.optionId)
    )
      return `Say first: “${what}” ${options.map((o) => o.label).join(' or ')}. ${words}`;
  }
  return chosen.some((one) =>
    asks.every(({ choiceId }) => choiceId !== one.choiceId),
  )
    ? `“${source.label}” does not ask for a choice this report makes.`
    : null;
}
/** YEAR-SLIPS-1: why no papers are made over this source, or null. One that
 * leaves rows out by who is looking gives a sum that is too small without a
 * word, and no right that is kept with a paper could say so. */
export const noPapersOver = ({
  label: name,
  judged,
  rows,
}: Pick<EngineSourceDeclaration, 'label' | 'judged' | 'rows'>):
  string | null =>
  judged || rows === 'mine'
    ? `“${name}” shows each person only what is theirs, so its sums are not the same for everybody and no papers are made from it.`
    : null;
/** The same of a report that may have two sides: one of them is enough. */
export const asksTime = ({
  source,
  choices,
  theirs,
}: {
  readonly source: EngineSourceDeclaration;
  readonly choices: SourceReportChoices;
  readonly theirs?: EngineSourceDeclaration | undefined;
}): boolean =>
  hasPeriod(source, choices) ||
  (theirs !== undefined &&
    choices.beside !== undefined &&
    hasPeriod(theirs, choices.beside));

/** The second side alone, as the choices of a report on it. */
export const theirChoices = (
  choices: SourceReportChoices,
): SourceReportChoices | undefined =>
  choices.beside && besideSide(choices.beside);

type SourceOf = (sourceId: string) => EngineSourceDeclaration | undefined;
/** What does not hold together, in words a person can act on, or null. */
export function sourceReportProblem(
  choices: SourceReportChoices,
  sourceOf: SourceOf,
): string | null {
  const source = sourceOf(choices.sourceId);
  const theirs = choices.beside && sourceOf(choices.beside.sourceId);
  return (
    (source && unsaidChoice(source, choices, theirs)) ??
    sourceReportMisfit(choices, sourceOf) ??
    // A report whose causes are not there any more still stands: it says so.
    (source && choices.explain
      ? explainProblem(
          source,
          choices.explain,
          explainedReport(choices, theirs),
        )
      : null)
  );
}
/** The same without a choice that is still to be made: such a report is there,
 * and its page says what is missing. */
export function sourceReportMisfit(
  choices: SourceReportChoices,
  sourceOf: SourceOf,
): string | null {
  const theirs = theirChoices(choices);
  if (!theirs)
    return (
      oneSideMisfit(choices, sourceOf) ??
      (choices.figures.some((one) => one.turned)
        ? 'A figure is shown with the other sign only beside another list; a named line can be turned by itself.'
        : null)
    );
  return (
    besideProblem(choices) ??
    oneSideMisfit(choices, sourceOf) ??
    oneSideMisfit(theirs, sourceOf) ??
    sidesProblem(
      choices,
      sourceOf(choices.sourceId)!,
      sourceOf(theirs.sourceId)!,
    )
  );
}
/** The same of one side, whatever stands beside it. */
export function oneSideMisfit(
  choices: SourceReportChoices,
  sourceOf: SourceOf,
): string | null {
  const source = sourceOf(choices.sourceId);
  if (!source) return 'What this report reads is not offered here.';
  const columns = new Map(reportColumns(source).map((c) => [c.columnId, c]));
  const asked = (one: BoundCondition | undefined) =>
    one ? sourceConditionProblem(source, one) : null;
  const once = (ids: readonly string[]) => new Set(ids).size === ids.length;
  const keeps = asked(choices.keep);
  if (keeps) return keeps;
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
      if (!column)
        return `“${source.label}” no longer has a column this report shows.`;
      if (isFigureColumn(column))
        return 'Rows are made of words and days, not of figures.';
    }
    if (!once(rows.columns.map((c) => c.columnId)))
      return 'Each column stands in the report once.';
    const shown = (all: readonly string[] | undefined) =>
      once(all ?? []) &&
      (all ?? []).every((id) => rows.columns.some((c) => c.columnId === id));
    if (!shown(rows.sums))
      return 'A sum stands after a column of this report, each once.';
    if (!shown(rows.ask))
      return 'The reader chooses among the answers of a column of this report, each once.';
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
      const problem = asked(line.when);
      if (problem) return `“${line.label}”: ${problem}`;
    }
    if (rows.restBy) {
      const column = columns.get(rows.restBy);
      if (!column || isFigureColumn(column))
        return 'What fits no line can stand under words, not under a figure.';
    }
    if (rows.against && (!source.together || !choices.keep))
      return source.together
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
  if (choices.opens && !hasPeriod(source, choices))
    return `“${source.label}” says what is there now: no time is chosen for it.`;
  if (choices.papers) {
    const first = rows.kind === 'by' ? rows.columns[0]!.columnId : undefined;
    if (columns.get(first ?? '')?.value.kind !== 'record')
      return 'A paper for each row needs a list whose first column is a record: a customer, an item, any record of your own.';
    const kept = noPapersOver(source);
    if (kept) return kept;
    if (choices.beside)
      return 'A paper is of one list, and this report sets two beside each other. Take the second one away from this report, or make a second report for the papers.';
    if (choices.balance)
      return 'A paper has no place for a start and an end. Take them away from this report, or make a second report for the papers.';
    if (choices.compare)
      return 'A paper is made of one period. Take the other period away from this report, or make a second report for the papers.';
    const { least } = choices.papers;
    if (least) {
      const figure = choices.figures[least.figure];
      if (!figure)
        return 'Say of which figure of this report a paper is left out when it is small.';
      const { value } = columns.get(figure.columnId)!;
      if (value.kind === 'quantity' && typeof value.unit !== 'string')
        return `“${figure.label}” can be in several units, and 5 of one is not 5 of another: no paper can be left out by it.`;
      const fixed =
        value.kind === 'money' && typeof value.currency === 'string';
      if (value.kind === 'money' && !fixed && !least.currency)
        return `“${figure.label}” can be in several currencies: say in which one the amount is, such as CAD.`;
      if (
        least.currency &&
        (value.kind !== 'money' || (fixed && value.currency !== least.currency))
      )
        return `“${figure.label}” is not in ${least.currency}, so no paper can be left out by it.`;
    }
  }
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
      ...conditionColumns(choices.keep),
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
