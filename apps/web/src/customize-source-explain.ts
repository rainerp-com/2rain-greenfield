/**
 * EXPLAIN-1: the part of the report form for "say what changed": from which
 * change on, by what, and how many causes stand there. It starts filled in, and
 * knows the columns of the sources and nothing of any engine.
 */
import {
  causeColumns,
  columnsToTry,
  meetingCauses,
  MOST_CAUSES,
  MOST_TRIED,
} from '../../../packages/canonical-model/src/source-explain.js';
import type { EngineSourceDeclaration as EngineSource } from '../../../packages/canonical-model/src/engine-sources.js';
import {
  isFigureColumn,
  perOf,
  reportColumns,
} from '../../../packages/canonical-model/src/source-report-columns.js';
import type { SourceReportChoices } from '../../../packages/canonical-model/src/source-report.js';
import { named, select, text, tick } from './customize-source-inputs.js';
import { escapeHtml as h } from './html.js';

type Form = Readonly<Record<string, string>>;
const FIGURES = 6;
const MEET = [
  ['code', 'by the code of the record'],
  ['name', 'by the name of the record'],
  ['month', 'by month (two days)'],
] as const;
const places = (count: number) => Array.from({ length: count }, (_, i) => i);

export function explainFields(
  source: EngineSource,
  choices: SourceReportChoices | undefined,
  theirs?: EngineSource,
): string {
  const explain = choices?.explain;
  const rows =
    choices?.rows.kind === 'by'
      ? choices.rows.columns.map((c) => c.columnId)
      : [];
  const words = (of: EngineSource) =>
    named(of.columns.filter((c) => !isFigureColumn(c) && c.known !== 'shown'));
  const proposed = theirs
    ? meetingCauses(source, theirs, rows)
    : columnsToTry(source, rows).map((columnId) => ({
        columnId,
        on: undefined,
      }));
  const causes = explain
    ? causeColumns(explain).map((columnId, i) => ({
        columnId,
        on: explain.on?.[i],
      }))
    : proposed;
  const figures = choices?.figures ?? [];
  return `<details class="panel" data-explain${explain ? ' open' : ''}><summary>Say what changed</summary><p>${h(
    theirs
      ? 'Each row whose two figures differ by more than your limit is taken apart into its largest causes. They always add up to the difference.'
      : 'Each line that changed by more than your limit is taken apart into its largest causes. They always add up to the change. It needs a second time beside the first: choose one under “Beside it”.',
  )}</p>${tick('explain', 'Say what changed', explain !== undefined)}${places(
    Math.min(FIGURES, Math.max(1, figures.length)),
  )
    .map((i) => {
      const figure = figures[i];
      const limit = explain?.limits.find(
        (one) => one.columnId === figure?.columnId && one.show === figure.show,
      );
      const more = limit?.more
        ?.map(({ per, amount }) => (per ? `${amount} ${per}` : amount))
        .join(', ');
      return `<fieldset><legend>${h(figure ? `Limit for “${figure.label}”` : `Limit for figure ${String(i + 1)}`)}</legend>${text(`limit${String(i)}.more`, 'More than (empty: no amount)', more ?? '', ' placeholder="500 CAD, 400 USD"')} ${text(`limit${String(i)}.percent`, 'More than this percent (empty: no percent)', limit?.percent ?? '')} ${select(
        `limit${String(i)}.over`,
        'It is over',
        [
          ['both', 'when both are passed'],
          ['either', 'when one of them is passed'],
        ],
        limit?.over ?? 'both',
      )}</fieldset>`;
    })
    .join(
      '',
    )}<small class="form-hint">A figure without a limit is not taken apart. An amount counts for the currency or unit you write after it. Where the other column comes to 0, there is no percent. In a currency or unit without an amount the percent decides alone.</small><fieldset><legend>By what it is taken apart</legend><p>The first of these that explains at least half of what moved is used. Some stand on few rows only, such as a job on the lines that carry one; the others are then “Not given”. A column that is a row of this report is left out.</p>${select(
    'causes',
    'Use them',
    [
      ['try', 'one after another, the first that says enough'],
      ['by', 'together, as one cause (the first three)'],
    ],
    explain?.by ? 'by' : 'try',
  )}${places(MOST_TRIED)
    .map((i) => {
      const one = causes[i];
      return `<p>${select(`cause${String(i)}.column`, i ? 'then' : 'By', words(source), one?.columnId ?? '', 'None')}${
        theirs
          ? ` ${select(`cause${String(i)}.on`, 'which meets', words(theirs), one?.on?.columnId ?? '', 'None')} ${select(`cause${String(i)}.how`, 'How', MEET, one?.on?.by ?? '', 'as it stands')} ${tick(`cause${String(i)}.loose`, 'Whatever the capitals and spaces', one?.on?.loose ?? false)}`
          : ''
      }</p>`;
    })
    .join(
      '',
    )}</fieldset><label>Causes that stand by themselves; the others are “the rest” <input type="number" name="causesMost" min="1" max="${String(MOST_CAUSES)}" value="${String(explain?.most ?? 5)}"></label></details>`;
}

/** What the form says of it, as it is stored; undefined: it is not asked for. */
export function explainChoices(
  source: EngineSource,
  form: Form,
  /** The figures as the form gives them, each by its place in the form. */
  figures: readonly {
    readonly at: string;
    readonly columnId: string;
    readonly show: string;
    readonly label: string;
  }[],
  /** The columns the rows are made of: by those nothing is taken apart. */
  rows: readonly string[],
  theirs?: EngineSource,
): unknown {
  if (form.explain === undefined) return undefined;
  const said = (name: string) => form[name]?.trim() ?? '';
  const number = (value: string, what: string) => {
    if (!/^\d{1,15}(\.\d{1,6})?$/u.test(value))
      throw new Error(
        `Give ${what} as a number, such as 500 or 2.50, with its currency or unit after it.`,
      );
    return value;
  };
  const limits = figures.flatMap(({ at, columnId, show, label }) => {
    const unit = perOf(
      reportColumns(source).find((c) => c.columnId === columnId)!,
    );
    const more = said(`limit${at}.more`)
      .split(',')
      .flatMap((one) => {
        const [amount, ...rest] = one.trim().split(/\s+/u);
        if (!amount) return [];
        const per = rest.join(' ');
        // A figure in one currency needs no word; one in any needs it.
        if (!per && unit !== null && typeof unit !== 'string')
          throw new Error(
            `Say the currency or unit of the limit for “${label}”, as in 500 CAD.`,
          );
        return [
          {
            per: per || (typeof unit === 'string' ? unit : ''),
            amount: number(amount, `the limit for “${label}”`),
          },
        ];
      });
    const percent = said(`limit${at}.percent`).replace(/\s*%$/u, '');
    if (!more.length && !percent) return [];
    return [
      {
        columnId,
        show,
        ...(more.length && { more }),
        ...(percent && {
          percent: number(percent, `the percent for “${label}”`),
        }),
        over: form[`limit${at}.over`] || 'both',
      },
    ];
  });
  if (!limits.length)
    throw new Error(
      'Say for at least one figure how much it may change before it is taken apart. 0 stands for every change.',
    );
  const together = form.causes === 'by';
  const causes = places(together ? 3 : MOST_TRIED).flatMap((i) => {
    const at = `cause${String(i)}`;
    const columnId = form[`${at}.column`];
    if (!columnId || rows.includes(columnId)) return [];
    const on = form[`${at}.on`];
    const by = form[`${at}.how`];
    if (theirs && !on)
      throw new Error(
        `Say for each column a row is taken apart by what it meets in “${theirs.label}”.`,
      );
    return [
      {
        columnId,
        on: {
          columnId: on,
          ...(by && { by }),
          ...(form[`${at}.loose`] !== undefined && { loose: true }),
        },
      },
    ];
  });
  if (!causes.length)
    throw new Error(
      'Say by what a line is taken apart: at least one column that is no row of the report.',
    );
  return {
    limits,
    [together ? 'by' : 'try']: causes.map(({ columnId }) => columnId),
    ...(theirs && { on: causes.map(({ on }) => on) }),
    most: Number(said('causesMost') || '5'),
  };
}
