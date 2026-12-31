/**
 * BOOKS-REPORT-1: the page of a report over what an engine lists: its days, its
 * lines or rows, where it stood, a file and paper. One component for every
 * source; the names in it are the company's or the source's own.
 */
import type { RegisteredReport } from '../../../packages/canonical-model/src/declared-report.js';
import type {
  SourceBalance,
  SourceCell,
  SourceRecord,
  SourceReportPart,
  SourceReportRow,
} from '../../../packages/canonical-model/src/source-report-read.js';
import { asksTime } from '../../../packages/canonical-model/src/source-report.js';
import {
  sourceColumnLabel,
  sourceReportWords,
} from '../../../packages/canonical-model/src/source-report-words.js';
import type {
  ReportRequest,
  ReportResult,
} from '../../../packages/runtime/src/declared-report.js';
import {
  opensLines,
  REST_LINE,
  type SourceReport,
} from '../../../packages/canonical-model/src/source-report-body.js';
import {
  periodWords,
  changesAlone,
  daysAskedBy,
  saidWith,
  type SourceReportPage,
} from '../../../packages/runtime/src/source-report.js';
import { dayRefusal } from '../../../packages/runtime/src/report-period.js';
import {
  BESIDE_ASKS,
  BESIDE_OPENS,
  besideHtml,
  besideInputs,
  besideParameters,
  openedRowsHtml,
  type ChartHtml,
  type RecordHref,
} from './source-beside.js';
import { changedMark, explainedHtml } from './source-explain.js';
import { figureText } from './figure-text.js';
import { escapeHtml as h } from './html.js';

/** NEW-YEAR-1: a box a report asks something in, with what is wrong with it
 * beside it. One for every report. */
export function reportBox(
  name: string,
  label: string,
  type: string,
  value: string,
  refused: string | null,
  more = '',
): string {
  const id = `refused-${name}`;
  return `<label>${h(label)} <input type="${h(type)}" name="${h(name)}" value="${h(value)}"${more}${
    refused ? ` aria-invalid="true" aria-describedby="${h(id)}"` : ''
  }></label>${
    refused
      ? `<small class="field-error" id="${h(id)}" role="alert">${h(refused)}</small>`
      : ''
  }`;
}

/** What the engines of a report are asked for beside the time, each once. */
const asksAlso = ({ source, theirs }: SourceReport) => [
  ...new Map(
    [...(source.asks ?? []), ...(theirs?.asks ?? [])].map((one) => [
      one.askId,
      one,
    ]),
  ).values(),
];

/** What the address asks of a report over an engine's source. */
export function sourceReportParameters(
  engine: SourceReport | null,
  url: URL,
): ReportRequest['parameters'] {
  if (!engine) return {};
  const names = [
    ...(asksTime(engine) ? ['from', 'through'] : []),
    ...(daysAskedBy(engine.choices) === null ? [] : ['days']),
    ...besideParameters(engine),
    ...(engine.behind ? ['line'] : []),
    ...(changesAlone(engine.choices) ? ['changed'] : []),
  ];
  const { rows } = engine.choices;
  const many = [
    ...((rows.kind === 'by' && rows.ask) || []).map(
      (_, i) => `only${String(i)}`,
    ),
    ...(asksAlso(engine).length ? ['also'] : []),
  ];
  return Object.fromEntries([
    ...names.flatMap((name) => {
      const value = url.searchParams.get(name)?.trim();
      return value ? [[name, value]] : [];
    }),
    ...many.flatMap((name) => {
      const all = url.searchParams.getAll(name);
      return all.length ? [[name, all]] : [];
    }),
  ]);
}

const cell = (label: string, html: string) =>
  `<td data-label="${h(label)}">${html}</td>`;
const table = (
  caption: string,
  heads: readonly string[],
  body: readonly string[],
  foot: readonly string[],
) =>
  `<table class="grouped-report-table"><caption>${h(caption)}</caption><thead><tr>${heads
    .map((label) => `<th scope="col">${h(label)}</th>`)
    .join('')}</tr></thead><tbody>${body.join('')}</tbody>${
    foot.length ? `<tfoot>${foot.join('')}</tfoot>` : ''
  }</table>`;

function figure(one: SourceCell, withUnit: boolean): string {
  // Kept from this person: never 0.00, and in no sum.
  if (one.hidden) return 'Not shown to you';
  const said = one.amounts.map(({ per, value }) =>
    h(`${figureText(value)}${withUnit && per ? ` ${per}` : ''}`),
  );
  const unknown = one.unknown
    ? said.length
      ? ` <small>${String(one.unknown)} not known</small>`
      : 'Not known'
    : '';
  return `${said.join('<br>')}${unknown}`;
}

/** The address of the rows behind a line; null where a line opens none. */
type LineHref = (lineId: string) => string | null;

function partHtml(
  engine: SourceReport,
  page: SourceReportPage,
  part: SourceReportPart,
  name: string,
  hrefOf: RecordHref,
  lineHref: LineHref,
): string {
  const { choices, source } = engine;
  const mine = page.parts.indexOf(part);
  const nameHtml = (said: string, record: SourceRecord | null | undefined) => {
    const href = record && hrefOf(record);
    return href ? `<a href="${h(href)}">${h(said)}</a>` : h(said);
  };
  const { rows, figures, balance } = choices;
  const lines = rows.kind === 'lines';
  const columns = lines
    ? ['']
    : rows.columns.map((c) => c.label ?? sourceColumnLabel(source, c.columnId));
  const several = page.times.length > 1;
  const heads = [
    ...columns,
    ...(several ? page.times : [null]).flatMap((_, at) =>
      figures.map((f) =>
        several ? `${f.label}, ${periodWords(page, at)}` : f.label,
      ),
    ),
  ];
  const rowName = (row: SourceReportRow, said: string, i: number) => {
    const line = row.kind === 'rest' ? REST_LINE : row.lineId;
    const href = line !== undefined && lineHref(line);
    return href
      ? `<a href="${h(href)}">${h(said)}</a>`
      : nameHtml(said, row.opens?.[i]);
  };
  const strong = (row: SourceReportRow, html: string) =>
    row.kind === 'sum' || row.kind === 'total'
      ? `<strong>${html}</strong>`
      : html;
  const rowHtml = (row: SourceReportRow) =>
    `<tr data-report-line="${row.kind}">${row.keys
      .map((key, i) =>
        cell(
          columns[i] ?? '',
          strong(
            row,
            rowName(
              row,
              row.kind === 'total'
                ? i
                  ? ''
                  : (choices.total ?? '')
                : (key ?? 'Not given'),
              i,
            ),
          ) +
            (i
              ? ''
              : changedMark(page.explained, mine, part.rows.indexOf(row))),
        ),
      )
      .join('')}${row.cells
      .flatMap((all, at) =>
        all.map((one, i) =>
          cell(
            heads[columns.length + at * figures.length + i]!,
            strong(row, figure(one, !lines)),
          ),
        ),
      )
      .join('')}</tr>`;
  const title = part.per === null ? name : `${name}, ${part.per}`;
  const body = part.rows.filter((row) => row.kind !== 'total');
  const total = part.rows.filter((row) => row.kind === 'total');
  const unsorted = part.rows.flatMap((row) => row.bundles ?? []);
  const bundles = part.rows
    .find((row) => row.bundles)
    ?.bundles?.map((one, at) => {
      if (!one.all) return '';
      const label =
        source.together?.named ??
        sourceColumnLabel(source, source.together?.columnId ?? '');
      const more = one.all - one.listed.length;
      return `<h3>${h(`${rows.kind === 'lines' ? rows.rest : ''}${several ? `, ${periodWords(page, at)}` : ''}`)}</h3><p>What stands against these is more than one line of this report, so nobody can say which part was for what. They are counted under their own name.</p><ul>${one.listed
        .map(
          (b) =>
            `<li>${h(`${label} ${b.number}${b.day ? ` of ${b.day}` : ''}: ${part.per ? `${part.per} ` : ''}${figureText(b.value)}`)}</li>`,
        )
        .join('')}</ul>${
        more
          ? `<p>${h(`These are the first ${String(one.listed.length)} of ${String(one.all)}: ${String(more)} more ${more === 1 ? 'is' : 'are'} counted above and not listed. Choose a shorter period to read them.`)}</p>`
          : ''
      }`;
    })
    .join('');
  return `${table(title, heads, body.map(rowHtml), total.map(rowHtml))}${
    unsorted.length ? (bundles ?? '') : ''
  }${
    balance && part.balances
      ? part.balances
          .map((all, at) => balanceHtml(engine, page, part, all, at, title))
          .join('')
      : ''
  }`;
}

function balanceHtml(
  { choices, source }: SourceReport,
  page: SourceReportPage,
  part: SourceReportPart,
  all: readonly SourceBalance[],
  at: number,
  title: string,
): string {
  const { opening, movement, closing, by } = choices.balance!;
  const names = by.length
    ? by.map((id) => sourceColumnLabel(source, id))
    : [''];
  const row = (one: SourceBalance) =>
    `<tr>${names
      .map((name, i) =>
        cell(
          name,
          one.keys
            ? h(one.keys[i] ?? 'Not given')
            : `<strong>${i ? '' : 'Together'}</strong>`,
        ),
      )
      .join('')}${(
      [
        [opening, one.opening],
        [movement, one.movement],
        [closing, one.closing],
      ] as const
    )
      .map(([label, value]) =>
        cell(
          label,
          one.keys
            ? h(figureText(value))
            : `<strong>${h(figureText(value))}</strong>`,
        ),
      )
      .join('')}</tr>`;
  const whole = all.find((one) => one.keys === null)!;
  const less = whole.movement.startsWith('-');
  const moved = figureText(less ? whole.movement.slice(1) : whole.movement);
  const said = `${figureText(whole.opening)} at the start, ${less ? 'less' : 'plus'} ${moved} of movement. At the end there is ${figureText(whole.closing)}${
    whole.ties
      ? ', the same.'
      : ': the two do not agree. Tell whoever keeps these figures.'
  }`;
  return `${table(
    `${title}: ${opening}, ${movement}, ${closing}${page.times.length > 1 ? `, ${periodWords(page, at)}` : ''}`,
    [...names, opening, movement, closing],
    all.filter((one) => one.keys !== null).map(row),
    [row(whole)],
  )}<p data-report-ties="${whole.ties ? 'yes' : 'no'}"${whole.ties ? '' : ' role="alert"'}>${h(part.per ? `${part.per}: ${said}` : said)}</p>`;
}

const SOURCE_REPORT_GONE =
  'What this report reads is not there any more. In Customize it can be taken off, or drafted again from what there is.';
const REFUSED: Readonly<Record<string, string>> = {
  hidden:
    'There is nothing to show: nothing was kept here by that day, or you may not read it.',
  days: 'Give the first and the last day, the first one not after the last, and a number of days from 0 to 3650. An amount is a number such as 10 or 0.50.',
  narrow:
    'There is too much to show at once. Choose a shorter period. Nothing is shown rather than a part.',
  narrowBeside:
    'There is too much to show at once. Ask only for what differs, or for a shorter period. Nothing is shown rather than a part.',
  refresh: 'Results changed. Open the report again before you download it.',
};
export const sourceReportStatus = (kind: ReportResult['kind']): number =>
  kind === 'source'
    ? 200
    : kind === 'hidden'
      ? 403
      : kind === 'refresh'
        ? 409
        : 422;

export function sourceReportHtml(
  report: RegisteredReport,
  /** What it reads; null: that is not there any more. */
  engine: SourceReport | null,
  url: URL,
  /** The name of the company, for paper. */
  company: string,
  answer: Exclude<ReportResult, { kind: 'csv' | 'xlsx' }>,
  canExport: boolean,
  /** Where a record a name stands for has its page, if it has one. */
  hrefOf: RecordHref = () => null,
  /** The chart reports have, drawn by its one component. */
  chartHtml: ChartHtml = (_, table) => table,
): string {
  // One panel, as every report: the page is a grid of such.
  const panel = (html: string) =>
    `<section class="panel data-panel" aria-label="${h(report.label)}">${html}</section>`;
  if (!engine) return panel(`<p role="alert">${h(SOURCE_REPORT_GONE)}</p>`);
  const page = answer.kind === 'source' ? answer : null;
  const kept = new URLSearchParams(url.search);
  for (const name of ['export', 'result', 'after']) kept.delete(name);
  for (const name of [...BESIDE_OPENS, 'changed']) kept.delete(name);
  const { behind } = engine;
  const lineHref: LineHref = (line) => {
    if (behind || !opensLines(engine.choices)) return null;
    const to = new URLSearchParams(kept);
    // The rows of the very days that are shown.
    const time = page?.times[0];
    if (time) {
      to.set('from', time.from);
      to.set('through', time.through);
    }
    to.set('line', line);
    return `/?${to.toString()}`;
  };
  const whole = new URLSearchParams(kept);
  whole.delete('line');
  const name = behind ? `${report.label}: ${behind.label}` : report.label;
  const back = behind
    ? `<p><a href="/?${h(whole.toString())}">${h(`Back to ${report.label}`)}</a>${behind.turned ? ' On the report this line is shown with the other sign.' : ''}</p>`
    : '';
  const asks = [
    ...['from', 'through', 'days', 'also', 'only0', 'only1', 'only2'],
    ...BESIDE_ASKS,
  ];
  const hidden = [...kept]
    .filter(([name]) => !asks.includes(name))
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${h(name)}" value="${h(value)}">`,
    )
    .join('');
  // Said where it was typed; the sentence below stands for what has no box.
  let refusals = 0;
  const input = (name: string, label: string, type: string, value: string) => {
    const refused =
      answer.kind === 'days' && type === 'date' ? dayRefusal(value) : null;
    if (refused) refusals += 1;
    return reportBox(
      name,
      label,
      type,
      value,
      refused,
      type === 'number' ? ' min="0" max="3650"' : '',
    );
  };
  const first = page?.times[0];
  const own = daysAskedBy(engine.choices);
  const inputs = [
    ...(asksTime(engine)
      ? [
          input('from', 'From', 'date', first?.from ?? kept.get('from') ?? ''),
          input(
            'through',
            'Through',
            'date',
            first?.through ?? kept.get('through') ?? '',
          ),
        ]
      : []),
    ...(own === null
      ? []
      : [
          input(
            'days',
            'Within days',
            'number',
            String(page?.days ?? kept.get('days') ?? own),
          ),
        ]),
  ];
  inputs.push(...besideInputs(engine, kept));
  const { rows } = engine.choices;
  const asked = ((rows.kind === 'by' && rows.ask) || []).map((columnId, i) => {
    const name = `only${String(i)}`;
    const chosen = kept.getAll(name);
    const answers =
      [...(page?.parts ?? []), ...(page?.beside ? [page.beside] : [])]
        .flatMap((part) => part.asks ?? [])
        .find((one) => one.columnId === columnId)?.answers ?? [];
    const label =
      (rows.kind === 'by' &&
        rows.columns.find((c) => c.columnId === columnId)?.label) ||
      sourceColumnLabel(engine.source, columnId);
    return `<details${chosen.length ? ' open' : ''}><summary>${h(`Only some: ${label}`)}</summary>${answers
      .map(
        (one) =>
          `<label><input type="checkbox" name="${name}" value="${h(one.value)}"${chosen.includes(one.value) ? ' checked' : ''}> ${h(one.label)}</label>`,
      )
      .join(' ')}</details>`;
  });
  const also = asksAlso(engine).map(
    ({ askId, label }) =>
      `<label><input type="checkbox" name="also" value="${h(askId)}"${kept.getAll('also').includes(askId) ? ' checked' : ''}> ${h(label)}</label>`,
  );
  inputs.push(...also, ...asked);
  const form = inputs.length
    ? `<form method="get" action="/">${hidden}${inputs.join(' ')} <button>Show</button></form>`
    : '';
  if (!page && refusals) return panel(form);
  if (!page)
    return panel(
      `${form}<p role="${answer.kind === 'refresh' ? 'status' : 'alert'}">${h(answer.kind === 'refused' ? answer.why : (REFUSED[answer.kind === 'narrow' && engine.choices.beside ? 'narrowBeside' : answer.kind] ?? 'View not available'))}</p>`,
    );
  if (page.opened)
    return panel(openedRowsHtml(engine, page, page.opened, kept, hrefOf));
  const lineName = (part: number, row: number) => {
    const { rows: all } = page.beside ?? page.parts[part]!;
    return all[row]!.keys.map((key) => key ?? 'Not given').join(', ');
  };
  if (page.changedOnly)
    return panel(
      `${form}<p><a href="${h(`/?${kept.toString()}`)}">Back to the report</a></p><h2>${h(company ? `${report.label}, ${company}` : report.label)}</h2><p>${h(`${page.times.map((_, at) => periodWords(page, at)).join(', beside ')}. Made ${page.made}. ${saidWith(page).join(' ')}`)}</p>${explainedHtml(engine, page.explained, lineName, hrefOf)}`,
    );
  const alone = new URLSearchParams(kept);
  alone.set('changed', 'alone');
  const csv = new URLSearchParams(kept);
  csv.set('export', 'csv');
  csv.set('result', page.resultDigest);
  const excel = new URLSearchParams(csv);
  excel.set('export', 'xlsx');
  const { beside } = page;
  const empty = beside
    ? beside.count.all === 0
    : page.parts.every((part) =>
        part.rows.every((row) => row.kind === 'total'),
      );
  return panel(
    `${form}<div class="packing-document" data-source-report><h2>${h(company ? `${name}, ${company}` : name)}</h2>${back}<p>${h(
      `${page.times.length ? page.times.map((_, at) => periodWords(page, at)).join(', beside ') : `As it is on ${page.today}`}. Made ${page.made}. ${saidWith(page).join(' ')}`,
    )}</p>${
      empty
        ? '<p>There is nothing to list for this.</p>'
        : beside
          ? besideHtml(
              engine,
              beside,
              report.label,
              kept,
              hrefOf,
              chartHtml,
              page.explained,
            )
          : page.parts
              .map((part) =>
                partHtml(engine, page, part, name, hrefOf, lineHref),
              )
              .join('')
    }${empty ? '' : explainedHtml(engine, page.explained, lineName, hrefOf, changesAlone(engine.choices) ? `/?${alone.toString()}` : null)}<details><summary>How it is made</summary><ul>${sourceReportWords(
      engine.source,
      // What is kept from the reader is not even named.
      page.explained?.passedOver
        ? { ...engine.choices, explain: undefined }
        : engine.choices,
      engine.theirs,
    )
      .map((one) => `<li>${h(one)}</li>`)
      .join('')}</ul></details></div>${
      canExport
        ? `<a download href="/?${h(csv.toString())}">Export CSV</a> <a download href="/?${h(excel.toString())}">Export Excel</a>`
        : ''
    }`,
  );
}
