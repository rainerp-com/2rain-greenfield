/**
 * BOOKS-REPORT-1: what a company chose for a report over an engine's source, in
 * words: for the approver, for the form and beside the figures.
 */
import type { EngineSourceDeclaration as EngineSource } from './engine-sources.js';
import {
  asksOf,
  reportColumns,
  type SourceReportChoices,
} from './source-report.js';
import { causeColumns } from './source-explain-schema.js';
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
  /** What the second side reads, where there is one. */
  theirs?: EngineSource,
): string[] {
  if (!source || (choices.beside && !theirs))
    return ['What it reads is not offered here any more.'];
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
                `Each movement is sorted by the other rows of its ${source.together?.named ?? sourceColumnLabel(source, source.together?.columnId ?? '')}.`,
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
  const apart =
    rows.kind === 'lines'
      ? rows.lines
          .filter((line) => line.kind === 'sorted' && line.apart)
          .map((l) => quoted(l.label))
      : [];
  const turned =
    rows.kind === 'lines'
      ? rows.lines.filter((line) => line.turned).map((l) => quoted(l.label))
      : [];
  return [
    `${choices.beside ? `${quoted(choices.beside.ours)} reads` : 'Reads'} ${quoted(source.label)} ${source.companies === 'several' ? 'of the companies you may read, as one' : 'of one company at a time'}: one row is ${source.row}. Who may not read that there sees no figure of it.`,
    ...asksOf(source, theirs).flatMap(({ choiceId, label: what, options }) => {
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
    ...(apart.length
      ? [
          `${listed(apart, 'and')} ${apart.length === 1 ? 'counts' : 'count'} in the sum, but neither came in nor went out.`,
        ]
      : []),
    ...(turned.length
      ? [
          `${listed(turned, 'and')} ${turned.length === 1 ? 'is' : 'are'} shown with the other sign; the sums do not change.`,
        ]
      : []),
    `Shows ${listed(
      figures.map(
        (f) =>
          `${quoted(f.label)} (${sourceColumnLabel(source, f.columnId)}, ${SHOWS[f.show]}${f.turned ? ', with the other sign' : ''})`,
      ),
      'and',
    )}.`,
    ...(theirs ? besideWords(source, theirs, choices) : []),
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
    ...(choices.explain ? explainWords(source, theirs, choices) : []),
    choices.csv
      ? 'Can be downloaded by who may download reports.'
      : 'Cannot be downloaded.',
  ];
}

/** From which change on a line is taken apart, and by what. */
function explainWords(
  source: EngineSource,
  theirs: EngineSource | undefined,
  { explain, figures }: SourceReportChoices,
): string[] {
  if (!explain) return [];
  const { limits, most, on } = explain;
  const causes = causeColumns(explain).map(
    (id, i) =>
      `${sourceColumnLabel(source, id)}${theirs && on?.[i] ? ` (${sourceColumnLabel(theirs, on[i].columnId)} beside it)` : ''}`,
  );
  return [
    ...limits.map(({ columnId, show, more, percent, over }) => {
      const label =
        figures.find((f) => f.columnId === columnId && f.show === show)
          ?.label ?? sourceColumnLabel(source, columnId);
      const parts = [
        ...(more
          ? [
              listed(
                more.map(
                  ({ per, amount }) => `${amount}${per ? ` ${per}` : ''}`,
                ),
                'or',
              ),
            ]
          : []),
        ...(percent === undefined ? [] : [`${percent} percent`]),
      ];
      return `Says what changed where ${quoted(label)} changed by more than ${parts.join(over === 'both' ? ' and more than ' : ', or by more than ')}.`;
    }),
    explain.by
      ? `Such a line is taken apart by ${listed(causes, 'and')} together.`
      : `Such a line is taken apart by the first of these that explains at least half of what moved: ${causes.join(', ')}.`,
    `The ${most === 1 ? 'largest cause stands' : `${String(most)} largest causes stand`} by name, all others are “the rest”; together they make the whole change.`,
  ];
}

/** The second side, how the two meet, and what is worked out between them. */
function besideWords(
  source: EngineSource,
  theirs: EngineSource,
  { rows, figures, beside }: SourceReportChoices,
): string[] {
  if (!beside || rows.kind !== 'by') return [];
  const other = (id: string) => sourceColumnLabel(theirs, id);
  const nothing = [
    ...(beside.missingIsNothing?.ours ? [beside.ours] : []),
    ...(beside.missingIsNothing?.theirs ? [beside.theirs] : []),
  ];
  const percent = beside.differs && beside.differs.by !== 'amount';
  return [
    `Beside it stands ${quoted(beside.theirs)}: ${quoted(theirs.label)}, one row is ${theirs.row}. ${beside.keep ? `It counts rows where ${sourceConditionWords(theirs, beside.keep)}` : 'It counts every row'}${beside.day === undefined ? '' : `, in the period of its ${other(beside.day)}`}. It is asked by itself: who may read only one of the two has no such report.`,
    `A row of the two is the same where ${listed(
      rows.columns.map(
        ({ columnId }, i) =>
          `${sourceColumnLabel(source, columnId)} is ${other(beside.on[i]!.columnId)}${
            {
              month: ' by month',
              name: ', by the name',
              code: ', by the code',
            }[beside.on[i]!.by as string] ?? ''
          }${beside.on[i]!.loose ? ', whatever its capitals' : ''}${
            beside.on[i]!.emptyMeets ? ', or both have none' : ''
          }`,
      ),
      'and',
    )}.`,
    ...figures.map(({ label }, i) => {
      const pair = beside.pairs[i]!;
      const worked = [
        ...(pair.difference === undefined
          ? []
          : [
              `${quoted(pair.difference)} is ${quoted(label)} less ${quoted(pair.label)}`,
            ]),
        ...(pair.ofOurs === undefined
          ? []
          : [
              `${quoted(pair.ofOurs)} is that difference as a percent of ${quoted(label)}`,
            ]),
        ...(pair.ofTheirs === undefined
          ? []
          : [
              `${quoted(pair.ofTheirs)} is it as a percent of ${quoted(pair.label)}`,
            ]),
      ];
      return `Against ${quoted(label)} stands ${quoted(pair.label)} (${other(pair.columnId)}, ${SHOWS[pair.show]}${pair.turned ? ', with the other sign' : ''}).${worked.length ? ` ${worked.join('; ')}.` : ''}`;
    }),
    'Two records of one name are never set against the other side: each says so.',
    ...(beside.pairs.some((one) => one.ofOurs ?? one.ofTheirs)
      ? [
          'A percent is of the size of an amount, so its sign is the sign of the difference; of nothing there is no percent.',
        ]
      : []),
    'Totals are worked out from the totals, never from the rows.',
    nothing.length
      ? `What is missing in ${listed(nothing.map(quoted), 'and')} counts as nothing: 0.`
      : 'What is only on one side is shown as not there on the other, and has no difference.',
    ...(beside.turns?.map(
      ({ from, is, to }) => `1 ${from} counts as ${is} ${to}.`,
    ) ?? []),
    ...(beside.differs
      ? [
          `Opens with what differs by more than ${beside.differs.more}${percent ? ' percent' : ''}; the reader may ask for more, less or all of it.`,
        ]
      : []),
    ...(beside.chart
      ? [
          `Draws ${beside.chart === 'difference' ? 'the difference' : quoted(beside[beside.chart])} as bars.`,
        ]
      : []),
  ];
}
