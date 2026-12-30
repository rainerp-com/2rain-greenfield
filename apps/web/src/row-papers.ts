/**
 * YEAR-SLIPS-1: the one step a report has of its own when it makes papers: the
 * look between "Make papers" and the yes, and the files to print. The papers
 * themselves are rows of a source, shown by the ordinary list. The names here
 * are the company's; no report and no paper is known by name.
 */
import type {
  RowPapersKey,
  RowPapersLook,
  RowPapersStanding,
  RowPaperSum,
} from '../../../packages/runtime/src/row-papers.js';
import { escapeHtml as h } from './html.js';
import { figureText } from './source-report.js';

/** What the address asks of the papers of a report. */
export const PAPERS_PARAMETER = 'papers';
const SAID = 'papersSaid';
export type PapersStep = 'look' | 'print';
export const papersStep = (url: URL): PapersStep | null => {
  const asked = url.searchParams.get(PAPERS_PARAMETER);
  return asked === 'look' || asked === 'print' ? asked : null;
};
const OUTCOMES: Readonly<Record<string, string>> = {
  made: 'The papers are made and kept.',
  again: 'These papers are made. They were not made twice.',
  nothing: 'Nothing changed since the last papers, so none were made.',
  changed:
    'Something changed since you looked. Nothing was made. Read it again below.',
  failed: 'Nothing was made.',
  making:
    'The papers are being made by a press before this one; this press made none. Open this page again in a moment.',
  busy: 'Papers are being looked at in this moment, so this press made none. Wait until that is through, then look again.',
};

const KEYS = ['from', 'through', 'days', 'also'];
/** The page of the report with other words behind it. */
const pageWith = (url: URL, more: Readonly<Record<string, string>>) => {
  const at = new URLSearchParams(url.search);
  for (const name of [PAPERS_PARAMETER, SAID, 'export', 'result'])
    at.delete(name);
  for (const [name, value] of Object.entries(more)) at.set(name, value);
  return `/?${at.toString()}`;
};
/** The same page for the days the papers are of, as they were worked out. */
const pageOfKey = (
  url: URL,
  key: RowPapersKey,
  more: Record<string, string>,
) => {
  const own = new URL(url);
  for (const name of KEYS) own.searchParams.delete(name);
  if (key.from !== null) own.searchParams.set('from', key.from);
  if (key.through !== null) own.searchParams.set('through', key.through);
  if (key.days !== null) own.searchParams.set('days', String(key.days));
  for (const one of key.also) own.searchParams.append('also', one);
  return pageWith(own, more);
};
/** The address a yes goes back to. */
export const papersBack = (back: string, outcome: string): string => {
  const url = new URL(back, 'http://surface.local');
  return pageWith(url, {
    [PAPERS_PARAMETER]:
      outcome === 'changed' || outcome === 'failed' ? 'look' : 'print',
    [SAID]: outcome,
  });
};

const panel = (label: string, html: string) =>
  `<section class="panel data-panel" aria-label="${h(label)}" data-row-papers><h2>${h(label)}</h2>${html}</section>`;
const said = (url: URL) => {
  const words = OUTCOMES[url.searchParams.get(SAID) ?? ''];
  return words ? `<p role="status">${h(words)}</p>` : '';
};
const count = (n: number, one: string, many: string) =>
  `${String(n)} ${n === 1 ? one : many}`;
const listed = (names: readonly string[]) =>
  `<ul>${names.map((name) => `<li>${h(name)}</li>`).join('')}</ul>`;
const fold = (words: string, names: readonly string[]) =>
  names.length
    ? `<details><summary>${h(words)}</summary>${listed(names)}</details>`
    : '';
const sums = (all: readonly RowPaperSum[]) =>
  all.length
    ? all
        .map(
          ({ label, per, value }) =>
            `${label} ${figureText(value)}${per ? ` ${per}` : ''}`,
        )
        .join('; ')
    : 'no figure';

/** Under a report that makes papers. */
export const makePapersHtml = (url: URL): string =>
  panel(
    'Papers',
    `${said(url)}<p>One paper for each row, by the layout your company chose.</p><p><a class="primary-action" href="${h(pageWith(url, { [PAPERS_PARAMETER]: 'look' }))}">Make papers</a> <a class="secondary-action" href="${h(pageWith(url, { [PAPERS_PARAMETER]: 'print' }))}">Print papers</a></p>`,
  );

export const papersRefusedHtml = (url: URL, message: string): string =>
  panel(
    'Papers',
    `<p role="alert">${h(message)}</p><p><a href="${h(pageWith(url, {}))}">Back to the report</a></p>`,
  );

const keyWords = ({ from, through, days }: RowPapersKey) =>
  [
    from && through
      ? `from ${from} through ${through}`
      : through
        ? `as at the end of ${through}`
        : 'as it is now',
    ...(days === null ? [] : [`within ${String(days)} days`]),
  ].join(', ');

const APART = {
  below: ['row below the smallest amount', 'rows below the smallest amount'],
  otherType: [
    'row of another kind of record than the layout is for',
    'rows of other kinds of record than the layout is for',
  ],
  noRecord: ['row that names no record', 'rows that name no record'],
} as const;

export function papersLookHtml(
  url: URL,
  look: RowPapersLook,
  at: { readonly queryId: string; readonly company: string },
): string {
  const { key } = look;
  const action = new URLSearchParams({
    mode: 'report-papers-make',
    report: at.queryId,
    company: at.company,
    review: look.digest,
    ...(look.last !== null && { last: look.last }),
    ...(key.from !== null && { from: key.from }),
    ...(key.through !== null && { through: key.through }),
    ...(key.days !== null && { days: String(key.days) }),
  });
  for (const one of key.also) action.append('also', one);
  action.set('back', pageOfKey(url, key, {}));
  const lines = [
    ...(look.countsChanged
      ? [
          '<strong>What this report counts is another thing than when papers were last made.</strong>',
        ]
      : []),
    `${count(look.papers, 'paper', 'papers')}: ${
      [
        [look.fresh, 'is new', 'are new'] as const,
        [look.figures, 'has other figures', 'have other figures'] as const,
        [look.words, 'has only other words', 'have only other words'] as const,
        [look.same, 'is as it was', 'are as they were'] as const,
      ]
        .flatMap(([n, one, many]) => (n ? [count(n, one, many)] : []))
        .join(', ') || 'no row gets one'
    }.`,
    ...(look.gone.length
      ? [
          `${h(count(look.gone.length, 'paper would now say that nothing is reported any more', 'papers would now say that nothing is reported any more'))}.${look.below.length ? ` ${h(`${String(look.below.length)} of them now below the smallest amount.`)}` : ''}${fold('Who', look.gone)}`,
        ]
      : []),
    ...look.apart.map(
      ({ kind, count: n, names, sums: all }) =>
        `${h(`No paper for ${count(n, APART[kind][0], APART[kind][1])}: ${sums(all)}`)}.${kind === 'noRecord' ? '' : fold('Who', names)}`,
    ),
    `${h(`Papers and what gets none, together: ${sums(look.total)}`)}.`,
    ...look.empty.map(
      ({ label, names }) =>
        `${h(`“${label}” is empty on ${count(names.length, 'paper', 'papers')}`)}.${fold('Whose', names)}`,
    ),
  ];
  return panel(
    'Make papers',
    `${said(url)}<p>${h(`The report ${keyWords(key)}. Figures read ${look.made}. ${look.said.join(' ')}`.trim())}</p><ul>${lines
      .map((one) => `<li>${one}</li>`)
      .join('')}</ul>${
      look.nothing
        ? `<p role="status">${look.count ? 'Everything is as it was: there is nothing to make.' : 'There is no row to make a paper for.'}</p>`
        : `<p>A paper that was made stays as it was. Where something changed, a next version is made that says so. This cannot be taken back.</p><form method="post" action="/documents?${h(action.toString())}"><button class="primary-action">Make these papers</button></form>`
    }<p><a href="${h(pageOfKey(url, key, {}))}">Back to the report</a></p>`,
  );
}

export function papersPrintHtml(
  url: URL,
  { key, count: n, parts }: RowPapersStanding,
  company: string,
): string {
  const href = (paperIds: readonly string[]) =>
    `/documents?${new URLSearchParams([
      ['mode', 'report-papers'],
      ['company', company],
      ...paperIds.map((id) => ['paper', id]),
    ]).toString()}`;
  return panel(
    'Print papers',
    `${said(url)}<p>${h(`The report ${keyWords(key)}: ${count(n, 'paper', 'papers')}, the newest of each.`)}</p>${
      n
        ? `<div data-print-parts>${parts.length > 1 ? `<p><button type="button" class="primary-action" data-print-all hidden>Save all, one file after the other</button> <span role="status" data-print-said></span></p>` : ''}<ol>${parts
            .map(
              ({ first, last, paperIds }) =>
                `<li><a data-print-part href="${h(href(paperIds))}" target="_blank" rel="noopener">${h(first === last ? `Paper ${String(first)}` : `Papers ${String(first)} to ${String(last)}`)}</a></li>`,
            )
            .join('')}</ol></div>`
        : '<p>No papers were made of this yet.</p>'
    }<p><a href="${h(pageOfKey(url, key, {}))}">Back to the report</a></p>`,
  );
}
