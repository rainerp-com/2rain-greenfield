/**
 * EXPLAIN-1: "what changed", and a report of two lists, told to whoever reads a
 * report without its page: the assistant today. Every figure was worked out by
 * the report; here it only gets its words. Nothing is added up or left out
 * without a word.
 */
import {
  besideColumns,
  type BesidePair,
} from '../../canonical-model/src/source-beside-read.js';
import {
  CHANGE_WORDS,
  type ExplainedLine,
  type SourceExplained,
} from '../../canonical-model/src/source-explain.js';
import type { SourceReport } from '../../canonical-model/src/source-report-body.js';
import { sourceColumn } from '../../canonical-model/src/source-report-read.js';
import type { ImmutableJsonValue } from './request-runtime-view.js';
import {
  besideCountWords,
  noFigureWords,
  type SourceReportPage,
} from './source-report.js';

type Bag = Readonly<Record<string, ImmutableJsonValue>>;
type Page = Omit<SourceReportPage, 'resultDigest'>;
const amount = (value: string, per: string | null) =>
  `${value}${per ? ` ${per}` : ''}`;

/** The lines over their limit, `most` of them; empty where a report says
 * nothing of what changed. */
export function whatChanged(
  { source, choices }: Pick<SourceReport, 'source' | 'choices'>,
  explained: SourceExplained | undefined,
  lineName: (part: number, row: number) => string,
  most: number,
): Bag {
  if (!explained) return {};
  const { lines, passedOver, said } = explained;
  const told = (line: ExplainedLine): Bag => {
    const { part, row, figure, per, change, percent, unknown, why } = line;
    return {
      row: lineName(part, row),
      figure: choices.figures[figure]!.label,
      change: amount(change, per),
      ...(percent === null
        ? { noPercent: 'The other column comes to 0.' }
        : { percent: `${percent} %` }),
      ...(unknown && { rowsWithoutFigure: unknown }),
      ...(why.kind === 'causes'
        ? {
            by: why.by.map((id) => sourceColumn(source, id).label),
            causes: why.parts.map((one) => ({
              cause: one.names.map((name) => name ?? 'Not given').join(', '),
              change: amount(one.change, per),
              before: amount(one.before, per),
              now: amount(one.now, per),
            })),
            ...(why.rest.causes && {
              theRest: {
                causes: why.rest.causes,
                change: amount(why.rest.change, per),
              },
            }),
          }
        : { why: CHANGE_WORDS[why.kind] }),
    };
  };
  const more = lines.length - most;
  return {
    whatChanged: {
      note: 'Lines over the limit of the company, each with its largest causes: together they make the change. Quote them; work out nothing yourself.',
      lines: lines.slice(0, most).map(told),
      ...(more > 0 && {
        others: `${String(more)} more lines are over the limit; the page of the report has them all.`,
      }),
      ...((passedOver || said.length > 0) && {
        say: [...(passedOver ? [CHANGE_WORDS.passedOver] : []), ...said],
      }),
    },
  };
}

/** The rows of a report with two lists: both figures, and what is worked out
 * between them or why it is not. */
export function besideRows(
  { choices }: Pick<SourceReport, 'choices'>,
  { beside: part }: Page,
  offset: number,
  most: number,
): Bag {
  const { beside, rows } = choices;
  if (!part || !beside || rows.kind !== 'by') return {};
  const columns = besideColumns(choices);
  const figures = (pairs: readonly BesidePair[]): Bag =>
    Object.fromEntries(
      columns.map(({ label, of, pair }) => {
        const cell = pairs[pair]![of];
        const percent = of === 'ofOurs' || of === 'ofTheirs';
        const said = cell.amounts.map(({ value, per }) =>
          percent ? `${value} %` : amount(value, per),
        );
        return [
          label,
          [
            ...said,
            ...(cell.unknown ? [`${String(cell.unknown)} not known`] : []),
            ...(said.length ? [] : [noFigureWords(cell, beside)]),
          ]
            .filter(Boolean)
            .join('; '),
        ];
      }),
    );
  const shown = part.rows.slice(offset, offset + most);
  const next = offset + shown.length;
  return {
    beside: `“${beside.ours}” beside “${beside.theirs}”`,
    rows: shown.map((row) => ({
      row: row.keys.map((key) => key ?? 'Not given').join(', '),
      figures: figures(row.pairs),
    })),
    ...(part.total && { whole: { figures: figures(part.total) } }),
    say: [...besideCountWords(choices, part)],
    ...(next < part.rows.length && {
      others: `${String(part.rows.length - next)} more rows follow; "whole" counts them.`,
      nextCursor: String(next),
    }),
  };
}
