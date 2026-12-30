/**
 * BOOKS-REPORT-1: what a company chose for a report over an engine's source, in
 * words: for the approver, for the form and beside the figures.
 */
import type { EngineSourceDeclaration as EngineSource } from './engine-sources.js';
import { reportColumns, type SourceReportChoices } from './source-report.js';
import type { BoundCondition } from './condition.js';
import {
  answersThereAre,
  daysOf,
  sourceConditionWords,
} from './source-condition.js';

const quoted = (text: string) => `“${text}”`;
const listed = (parts: readonly string[], last: string) =>
  parts.length < 2
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} ${last} ${parts.at(-1)!}`;

export function sourceColumnLabel(source: EngineSource, id: string): string {
  return reportColumns(source).find((c) => c.columnId === id)?.label ?? id;
}
export function sourceAnswerLabel(
  source: EngineSource,
  id: string,
  value: string,
): string {
  const column = source.columns.find((c) => c.columnId === id);
  return (
    (column &&
      answersThereAre(column)?.find((o) => o.optionId === value)?.label) ??
    value
  );
}
const SHOWS = {
  net: 'all of it',
  in: 'what came in',
  out: 'what went out',
} as const;

/** Everything that was chosen, one sentence for each part. */
export function sourceReportWords(
  source: EngineSource | undefined,
  choices: SourceReportChoices,
): string[] {
  if (!source) return ['What it reads is not offered here any more.'];
  const conditions = (one: BoundCondition) => sourceConditionWords(source, one);
  const { rows, figures, balance, compare } = choices;
  const label = (id: string) =>
    (rows.kind === 'by' &&
      rows.columns.find((c) => c.columnId === id)?.label) ||
    sourceColumnLabel(source, id);
  const lines =
    rows.kind === 'by'
      ? [
          `One row for each ${listed(
            rows.columns.map(
              (c) => c.label ?? sourceColumnLabel(source, c.columnId),
            ),
            'and',
          )}.`,
          ...(rows.sums?.length
            ? [
                `Adds up the rows that are alike up to ${listed(rows.sums.map(label), 'and')}.`,
              ]
            : []),
          ...(rows.ask?.length
            ? [
                `The reader may choose which ${listed(rows.ask.map(label), 'and')} to see.`,
              ]
            : []),
        ]
      : [
          ...(rows.against
            ? [
                `Each movement is sorted by the other rows of its ${sourceColumnLabel(source, source.together?.columnId ?? '')}.`,
              ]
            : []),
          ...rows.lines.map((line) =>
            line.kind === 'sum'
              ? `Line ${quoted(line.label)} adds up ${listed(
                  line.of.map((id) =>
                    quoted(
                      rows.lines.find((l) => l.lineId === id)?.label ?? id,
                    ),
                  ),
                  'and',
                )}.`
              : `Line ${quoted(line.label)}: ${conditions(line.when)}.`,
          ),
          `A row stands in the first line it fits. What fits none stands under ${rows.restBy ? `its own ${sourceColumnLabel(source, rows.restBy)}, and what nobody can sort under ` : ''}${quoted(rows.rest)}. Nothing is left out.${rows.onlyFilled ? ' A line in which nothing stands is not shown.' : ''}`,
        ];
  const turned =
    rows.kind === 'lines'
      ? rows.lines.filter((line) => line.turned).map((l) => quoted(l.label))
      : [];
  return [
    `Reads ${quoted(source.label)} of one company at a time: one row is ${source.row}. Who may not read that there sees no figure of it.`,
    ...(source.chooses ?? []).flatMap(({ choiceId, label: what, options }) => {
      const said = choices.chosen?.find((one) => one.choiceId === choiceId);
      const option = options.find((o) => o.optionId === said?.optionId);
      return option ? [`${what} ${option.label}.`] : [];
    }),
    choices.keep
      ? `Counts rows where ${conditions(choices.keep)}.`
      : 'Counts every row.',
    ...(daysOf(choices.keep) === null
      ? []
      : ['The reader may look within other days than these.']),
    ...lines,
    ...(choices.day === undefined
      ? []
      : [
          `A row counts in the period of its ${sourceColumnLabel(source, choices.day)}.`,
        ]),
    ...(turned.length
      ? [
          `${listed(turned, 'and')} ${turned.length === 1 ? 'is' : 'are'} shown with the other sign; the sums do not change.`,
        ]
      : []),
    `Shows ${listed(
      figures.map(
        (f) =>
          `${quoted(f.label)} (${sourceColumnLabel(source, f.columnId)}, ${SHOWS[f.show]})`,
      ),
      'and',
    )}.`,
    ...(balance
      ? [
          `Shows ${quoted(balance.opening)}, ${quoted(balance.movement)} and ${quoted(balance.closing)}${
            balance.by.length
              ? ` for each ${listed(
                  balance.by.map((id) => sourceColumnLabel(source, id)),
                  'and',
                )}`
              : ''
          }. The end is read apart from the movement, and the report says whether the two agree.`,
        ]
      : []),
    ...(choices.opens
      ? [
          choices.opens === 'today'
            ? 'Opens with today.'
            : 'Opens with this year up to today.',
        ]
      : []),
    ...(compare
      ? [
          compare === 'before'
            ? 'Sets the period before beside it.'
            : 'Sets the same period of the year before beside it.',
        ]
      : []),
    ...(choices.papers
      ? [
          `Makes a paper for each ${sourceColumnLabel(source, rows.kind === 'by' ? rows.columns[0]!.columnId : '')} when somebody who may add files presses for it and says yes. A paper keeps the figures it was made with; made again after a change it is a second version that says so.${
            choices.papers.least
              ? ` No paper is made where ${quoted(figures[choices.papers.least.figure]?.label ?? '')} over the whole time is smaller than ${choices.papers.least.amount}${choices.papers.least.currency ? ` ${choices.papers.least.currency}` : ''}, money paid back counted by its size; how many, and their sums, is said each time.`
              : ''
          }`,
        ]
      : []),
    choices.csv
      ? 'Can be downloaded by who may download reports.'
      : 'Cannot be downloaded.',
  ];
}
