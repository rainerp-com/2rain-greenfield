/**
 * EXCEL-IN-1: the steps of a file that is a job of many rows, on the page of
 * "Records from a file": which sheet and row of names, what a column that reads
 * two ways means, how far the check is, all that the one yes is given to, how
 * far it is, and taking it back. It draws what the job says; nothing here knows
 * a record type.
 */
import { randomUUID } from 'node:crypto';

import type { ColumnAsk } from '../../../packages/runtime/src/import-profile/sheet-table.js';
import type {
  FileImportGivenBack,
  FileImportRefusedRow,
  FileImportState,
  FileJobPress,
  FileJobReview,
  FileJobState,
  FileJobSummary,
  FileRowsApart,
  FileSheetsChosen,
  FileWordAsk,
  FileWordsMean,
} from '../../../packages/runtime/src/record-file-import.js';
import { repeatDayWords } from '../../../packages/canonical-model/src/monthly-books.js';
import { escapeHtml as h } from './html.js';

export const FILE_JOB_PRESSES = [
  'begin',
  'pause',
  'goOn',
  'stop',
  'rest',
  'undo',
  'undoOn',
] as const satisfies readonly FileJobPress[];
/** So long a page does the job itself, so that a small one is over with it. */
export const FILE_JOB_MILLISECONDS = 2_000;

const n = (count: number) => count.toLocaleString('en-US');
const counted = (count: number, one: string, many: string) =>
  `${n(count)} ${count === 1 ? one : many}`;
const records = (count: number) => counted(count, 'record', 'records');
const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${h(name)}" value="${h(value)}">`;

/** Which sheet, and which row of it names the columns. */
export const sheetChoice = (chosen: FileSheetsChosen): string =>
  `${hidden('sheetBefore', String(chosen.sheet))}${
    chosen.sheets.length > 1
      ? `<label class="field">Sheet <select name="sheet" data-import-sheet>${chosen.sheets.map(({ sheet, name }) => `<option value="${String(sheet)}"${sheet === chosen.sheet ? ' selected' : ''}>${h(name)}</option>`).join('')}</select></label>`
      : hidden('sheet', String(chosen.sheet))
  }<label class="field">Row that names the columns <input name="headerRow" type="number" min="1" step="1" value="${String(chosen.headerRow)}" data-import-header-row></label>`;
export const sheetCarried = (chosen: FileSheetsChosen): string =>
  hidden('sheet', String(chosen.sheet)) +
  hidden('sheetBefore', String(chosen.sheet)) +
  hidden('headerRow', String(chosen.headerRow));

const QUESTION: Readonly<
  Record<ColumnAsk['about'], (example: string) => string>
> = {
  percent: (example) => `“${example}” is a percentage. It goes in as`,
  numbers: (example) =>
    `“${example}” stands there as text and can be read two ways. It is`,
  dates: (example) =>
    `“${example}” stands there as text and can be read two ways. It is`,
};
/** One question for each column that is open; the answer is for all its rows. */
export const columnAsks = (
  asks: readonly ColumnAsk[],
  headers: readonly string[],
): string =>
  asks
    .map(
      ({ column, about, example, row, answers }) =>
        `<fieldset data-import-ask="${about}"><legend>${h(headers[column] ?? '')}</legend><p>${h(QUESTION[about](example))} (row ${n(row)}, and the same for the whole column):</p>${answers.map(({ value, becomes }) => `<label><input type="radio" name="${about}-${String(column + 1)}" value="${h(value)}" required> ${h(becomes)}</label>`).join('')}</fieldset>`,
    )
    .join('');

const some = (rows: readonly number[]) =>
  rows.length > 12
    ? `${rows.slice(0, 12).map(n).join(', ')} and ${n(rows.length - 12)} more`
    : rows.map(n).join(', ');
/** Records whose rows may be there twice. One answer for all of them, and one of
 * its own for each where that is not right; without any, they stay out. */
export const rowsApart = (apart: FileRowsApart): string => {
  const { count, of, within, some: named } = apart;
  // One value on several rows of one record, or records whose rows stand apart.
  const words =
    within === undefined
      ? {
          one: 'One record with all these rows',
          legend: `${records(count)} may be there twice`,
          says: 'Their rows do not stand together, or some of the rows are the same. That can be right, or two lists were put under each other. What nobody answers stays out, and is named.',
          all: 'All of them',
          leave: 'Leave them out',
          head: 'Record',
          same: 'Some rows are the same',
          apart: 'The rows stand apart',
        }
      : {
          one: 'Each row is a line of its own',
          legend: `${within}: ${n(count)} ${count === 1 ? 'stands' : 'stand'} on several rows`,
          says: 'That can be right, for example one row for each machine, or a row was written twice. They are never added up without your word: without an answer the whole list stays out.',
          all: 'All of them',
          leave: 'Not said',
          head: within,
          same: 'The rows are the same',
          apart: 'The rows are different',
        };
  const answers = (name: string, label: string, open: string, out: boolean) =>
    `<select name="${h(name)}" aria-label="${h(label)}"><option value="">${h(open)}</option><option value="one">${h(words.one)}</option><option value="twice">Written twice: take it once</option>${out ? '<option value="out">Leave it out</option>' : ''}</select>`;
  return `<fieldset data-import-apart>${hidden('joinedAsked', 'yes')}${of ? hidden('joinedOf', of) : ''}<legend>${h(words.legend)}</legend><p>${h(words.says)}</p><label class="field">${h(words.all)} ${answers('joined', words.all, words.leave, false)}</label><table><caption>${h(count > named.length ? `The first ${n(named.length)} of ${n(count)}` : 'Each of them')}</caption><thead><tr><th scope="col">${h(words.head)}</th><th scope="col">Rows</th><th scope="col">What was found</th><th scope="col">This one</th></tr></thead><tbody>${named
    .map(
      ({ row, rows, name, same }) =>
        `<tr data-import-apart-row="${String(row)}"><th scope="row">${h(name)}</th><td>${h(some(rows))}</td><td>${h(same ? words.same : words.apart)}</td><td>${answers(`joined-${String(row)}`, `${name}, rows ${some(rows)}`, 'As all of them', true)}</td></tr>`,
    )
    .join('')}</tbody></table></fieldset>`;
};

/** What words of the file stand for here: each asked once, whatever the number of
 * its rows. The answers go by field and word, so other columns keep them. */
export const wordAsks = (
  asks: readonly FileWordAsk[],
  means: FileWordsMean | undefined,
): string => {
  const said = Object.entries(means ?? {}).flatMap(([fieldId, own]) =>
    Object.entries(own).map(([word, is]) => ({ fieldId, word, is })),
  );
  const at = (index: number, fieldId: string, word: string) =>
    hidden(`meanField-${String(index)}`, fieldId) +
    hidden(`meanWord-${String(index)}`, word);
  const kept = said
    .map(
      ({ fieldId, word, is }, index) =>
        at(index, fieldId, word) + hidden(`means-${String(index)}`, is),
    )
    .join('');
  if (!asks.length) return kept;
  const labels = [...new Set(asks.map(({ label }) => label))];
  return (
    kept +
    labels
      .map((label) => {
        const own = asks.flatMap((ask, index) =>
          ask.label === label ? [{ ask, index: said.length + index }] : [],
        );
        return `<fieldset data-import-words><legend>${h(`${label}: ${counted(own.length, 'word of your list', 'words of your list')} to choose for`)}</legend><p>Each is asked once, for all its rows. What you leave open is refused by its row.</p><table><thead><tr><th scope="col">In your list</th><th scope="col">Here it is</th></tr></thead><tbody>${own
          .map(
            ({ ask, index }) =>
              `<tr data-import-word><th scope="row">${h(ask.word)}<small> row ${n(ask.row)}</small></th><td>${at(index, ask.fieldId, ask.word)}<select name="means-${String(index)}" aria-label="${h(`${label}: ${ask.word}`)}"><option value="">Choose</option>${ask.choices.map(({ id, label: words }) => `<option value="${h(id)}">${h(words)}</option>`).join('')}</select>${ask.says ? `<p>${h(ask.says)}</p>` : ''}</td></tr>`,
          )
          .join('')}</tbody></table></fieldset>`;
      })
      .join('')
  );
};
/** The same answers as a form sent them back. */
export function meansOf(
  form: Readonly<Record<string, string>>,
): FileWordsMean | undefined {
  const means: Record<string, Record<string, string>> = {};
  for (const [key, fieldId] of Object.entries(form)) {
    const at = /^meanField-(\d{1,5})$/u.exec(key)?.[1];
    const word = at && form[`meanWord-${at}`];
    if (word) (means[fieldId] ??= {})[word] = form[`means-${at}`] ?? '';
  }
  return Object.keys(means).length ? means : undefined;
}

const STATE: Readonly<Record<FileJobSummary['state'], string>> = {
  gathering: 'is being checked',
  shown: 'waits for your yes',
  running: 'running',
  paused: 'paused',
  stopped: 'stopped',
  done: 'finished',
};
const over = ({ done, skipped, failed }: FileJobSummary) =>
  done + skipped + failed;
const far = (job: FileJobSummary) =>
  job.state === 'gathering'
    ? `${n(job.checked ?? 0)} of ${n(job.of ?? 0)} checked`
    : job.state === 'shown'
      ? STATE.shown
      : `${n(over(job))} of ${n(job.total)}, ${STATE[job.state]}`;

/** This person's files of this page that are not over, or were over today. */
export const filesUnderWay = (
  files: readonly FileJobSummary[],
  hrefOf: (jobId: string) => string,
): string =>
  files.length
    ? `<section class="panel" data-import-files><h2>Files under way</h2><ul>${files.map((job) => `<li><a href="${h(hrefOf(job.jobId))}">${h(job.undo ? `Taking back “${job.name}”` : job.name)}</a>: ${h(far(job))}</li>`).join('')}</ul></section>`
    : '';

const WAITS: Readonly<Record<string, string>> = {
  noRight:
    'It waits: you no longer have the right to do this. What was done stays done.',
  changed:
    'It cannot go on as it is: the application was changed since you read it. Go on with the rest, which is checked anew; or take back what was done.',
  limit:
    'It waits: your company has since limited what the AI may do. An owner can lift that.',
};
const button = (press: FileJobPress, words: string, first = false) =>
  `<button class="${first ? 'primary' : 'secondary'}-action" type="submit" name="press" value="${press}">${h(words)}</button>`;
const form = (jobId: string, buttons: readonly string[]) =>
  buttons.length
    ? `<form method="post">${hidden('importAction', 'job')}${hidden('jobId', jobId)}${hidden('key', randomUUID())}<p>${buttons.join(' ')}</p></form>`
    : '';

export interface FileJobParts {
  readonly heading: string;
  readonly listHref: string;
  readonly startHref: string;
  readonly hrefOf: (jobId: string) => string;
  readonly refusedTable: (refused: readonly FileImportRefusedRow[]) => string;
  readonly givenBackLink: (file: FileImportGivenBack | undefined) => string;
  /** The company's own word for the button. */
  readonly own?: string | undefined;
  readonly into: string;
}

export function fileJobStep(
  state: Extract<FileImportState, { stage: 'job' }>,
  parts: FileJobParts,
): string {
  const { job } = state;
  const again = `<a class="secondary-action" href="${h(parts.hrefOf(job.jobId))}">Look again</a>`;
  const ends = `<p><a href="${h(parts.listHref)}">Open the list</a> · <a href="${h(parts.startHref)}">Bring in another file</a></p>`;
  if (job.state === 'gathering')
    return `${parts.heading}<section class="panel" role="status" data-import-checking><h2>${h(`Checking “${job.name}”: ${far(job)}`)}</h2><p>Every row is tried as if you added it by hand, and undone again. Nothing is saved. It goes on when you leave this page; you find it again under “Files under way”.</p><p>${again}</p></section>${ends}`;
  if (job.state === 'shown')
    return state.review
      ? parts.heading + reviewStep(state, state.review, parts)
      : parts.heading + undoStep(state, parts);
  return parts.heading + standing(state, parts, again) + ends;
}

/** The rows that are not in, every one of them in the file. */
const notSaved = (state: FileJobState, parts: FileJobParts): string => {
  const { refused = [], givenBack } = state;
  if (!refused.length) return '';
  const more = (givenBack?.rows ?? refused.length) - refused.length;
  return `${parts.refusedTable(refused)}${more > 0 ? `<p>And ${counted(more, 'more row', 'more rows')}: all of them are in the file.</p>` : ''}${parts.givenBackLink(givenBack)}`;
};

function reviewStep(
  state: FileJobState,
  review: FileJobReview,
  parts: FileJobParts,
): string {
  const { job } = state;
  const { new: fresh, change, again, same, wrong } = review;
  const all = fresh + change;
  const line = (term: string, value: string) =>
    `<dt>${h(term)}</dt><dd>${h(value)}</dd>`;
  const facts = [
    line(
      'New',
      `${records(fresh)}${review.lines ? ` with ${counted(review.lines, 'line', 'lines')}` : ''}`,
    ),
    ...(change ? [line('Change', records(change))] : []),
    line('In already, not added again', records(same)),
    line('Wrong, not saved', records(wrong)),
    ...review.makes.map(({ label, count }) =>
      line(`New because a row names it: ${label}`, records(count)),
    ),
    ...(review.leftOutCount
      ? [
          line(
            'Rows left out',
            `${review.leftOut
              .slice(0, 12)
              .map(({ row, kind }) => `row ${String(row)}, ${kind}`)
              .join(
                '; ',
              )}${review.leftOutCount > 12 ? `; and ${n(review.leftOutCount - 12)} more` : ''}`,
          ),
        ]
      : []),
    ...(review.ignored.length
      ? [line('Columns left out', review.ignored.join(', '))]
      : []),
  ];
  const table = (
    mark: string,
    caption: string,
    heads: readonly string[],
    rows: readonly (readonly string[])[],
  ) =>
    rows.length
      ? `<div class="data-table-wrap"><table class="review-pairs" role="table" ${mark}><caption>${h(caption)}</caption><thead role="rowgroup"><tr role="row">${heads.map((head) => `<th scope="col" role="columnheader">${h(head)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows.map((cells) => `<tr role="row">${cells.map((cell, at) => `<td role="cell" data-column-label="${h(heads[at]!)}">${h(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : '';
  const money = (value: string, currency: string | null) =>
    `${value}${currency ? ` ${currency}` : ''}`;
  const words = (what: string) =>
    parts.own
      ? `${parts.own}: ${what}`
      : what.charAt(0).toUpperCase() + what.slice(1);
  const does = [
    ...(fresh ? [`add ${records(fresh)}`] : []),
    ...(change ? [`change ${n(change)}`] : []),
  ];
  const yes = words(does.join(', '));
  return `<section class="panel" data-import-review><h2>${
    all
      ? h(`${n(all)} of ${n(all + wrong + same)} can be saved${parts.into}`)
      : same && !wrong
        ? 'This file was read before: every row of it is in already'
        : 'Nothing to save'
  }</h2><p>Nothing has been saved. Read this first.</p>${review.notes.map((note) => `<p data-import-note>${h(note)}</p>`).join('')}<dl>${facts.join('')}</dl>${
    again
      ? `<p data-import-again>${h(`${records(again)} of this file came in before and went when that import was taken back. ${again === 1 ? 'It is made anew, as a new record,' : 'They are made anew, as new records,'} with exactly what the file says now. ${review.does ? `What was undone ${again === 1 ? 'stays' : 'stay'} as ${again === 1 ? 'it is' : 'they are'}.` : `The archived ${again === 1 ? 'one stays' : 'ones stay'} archived.`}`)}</p>`
      : ''
  }${table(
    'data-import-examples',
    'New, for example',
    ['Row', ...review.columns],
    review.examples.map(({ row, cells, more }) => [
      `${String(row)}${more ? ` and ${counted(more, 'more row', 'more rows')}` : ''}`,
      ...cells,
    ]),
  )}${table(
    'data-import-changes',
    'Records that are there and change, for example',
    ['Row', 'Record', 'Now', 'Becomes'],
    review.changes.map(({ row, name, changes }) => [
      String(row),
      name,
      changes
        .map(({ label, from }) => `${label} ${from || 'empty'}`)
        .join('; '),
      changes.map(({ label, to }) => `${label} ${to}`).join('; '),
    ]),
  )}${table(
    'data-import-totals',
    'Together, in the file and in the records',
    ['Amount', 'Sum'],
    review.totals.map(({ label, currency, sum }) => [
      label,
      money(sum, currency),
    ]),
  )}${table(
    'data-import-comes',
    'What they come to',
    ['', 'Sum'],
    (review.follows ?? []).map(({ label, currency, sum }) => [
      label,
      money(sum, currency),
    ]),
  )}${(review.tells ?? [])
    .map(
      ({ sentences, tables }) =>
        sentences.map((one) => `<p data-import-tells>${h(one)}</p>`).join('') +
        tables
          .map(({ title, columns, rows }) =>
            table('data-import-tells', title, columns, rows),
          )
          .join(''),
    )
    .join(
      '',
    )}${all && review.does ? `<p data-import-does>${h(review.does)}</p>` : ''}${
    review.missing?.length
      ? `<p data-import-missing>${h(`Rows name these, and nobody has them here: ${review.missing.join(', ')}.`)}</p>`
      : ''
  }${review.totals
    .flatMap(({ label, currency, filled }) =>
      filled
        ? [
            `<p data-import-filled>${h(`${records(filled.records)} ${filled.records === 1 ? 'has' : 'have'} no ${label} in the file; your own setup gives ${filled.records === 1 ? 'it' : 'them'} ${money(filled.sum, currency)} together.`)}</p>`,
          ]
        : [],
    )
    .join(
      '',
    )}${review.typed.map(({ label, total, currency }) => `<p data-import-typed-total>${h(`All rows add up to ${money(total, currency)}, the total of ${label} you typed.`)}</p>`).join('')}${
    review.differs.records
      ? `<div data-import-differs><p>${h(`In ${records(review.differs.records)} your own setup says something else than the file, for example:`)}</p><ul>${review.differs.some.map((one) => `<li>${h(one)}</li>`).join('')}</ul></div>`
      : ''
  }${notSaved(state, parts)}${
    all ? form(job.jobId, [button('begin', yes, true)]) : ''
  }<p><a href="${h(parts.startHref)}">Choose another file</a></p></section>`;
}

function undoStep(state: FileJobState, parts: FileJobParts): string {
  const { job, undo, stay = [] } = state;
  const count = undo?.records ?? 0;
  const later = undo?.later;
  const own = count - (later?.records ?? 0);
  return `<section class="panel" data-import-undo><h2>${h(`Take “${job.name}” back: ${records(count)}`)}</h2>${
    count
      ? `${later ? `<p data-import-undo-later>${h(`${own ? `${records(later.records)} of them` : later.records === 1 ? 'It' : 'They'} stayed because the month was closed: ${later.how}`)}</p>` : ''}${own ? `<p data-import-undo-how>${later ? h(`The other ${records(own)}: `) : ''}${h(undo?.how ?? 'What this file made is archived: it no longer shows in lists, is kept, and can be brought back. What it changed gets its old values again. A record that something uses, or that somebody changed or worked on since, stays and is named.')}</p>` : ''}${form(job.jobId, [button('begin', `Take back ${records(count)}`, true)])}`
      : '<p>Nothing is left to take back.</p>'
  }${stays(stay, job)}<p><a href="${h(parts.startHref)}">Back</a></p></section>`;
}
const stays = (stay: NonNullable<FileJobState['stay']>, job: FileJobSummary) =>
  stay.length
    ? `<table data-import-stay><caption>${h(`${records(job.skipped + job.failed)} ${job.skipped + job.failed === 1 ? 'stays' : 'stay'}`)}</caption><thead><tr><th scope="col">Row</th><th scope="col">Record</th><th scope="col">Why</th></tr></thead><tbody>${stay.map((one) => `<tr data-import-stays><th scope="row">${String(one.row)}</th><td>${h(one.name)}</td><td>${h(one.why)}</td></tr>`).join('')}</tbody></table>${job.skipped + job.failed > stay.length ? `<p>And ${n(job.skipped + job.failed - stay.length)} more.</p>` : ''}`
    : '';

function standing(
  state: FileJobState,
  parts: FileJobParts,
  again: string,
): string {
  const { job, stay = [] } = state;
  const ended = job.state === 'done' || job.state === 'stopped';
  const stuck = job.state === 'paused' && job.why === 'changed';
  const unfinished = stuck || job.rest > 0;
  const buttons =
    ended || stuck
      ? [
          ...(unfinished ? [button('rest', 'Go on with the rest', true)] : []),
          ...(job.done > 0 && !job.undo
            ? [
                button(
                  'undo',
                  unfinished
                    ? 'Take back what was done'
                    : 'Take this import back',
                ),
              ]
            : []),
          ...(stuck ? [button('stop', 'Stop')] : []),
        ]
      : [
          job.state === 'running'
            ? button('pause', 'Pause')
            : button('goOn', 'Go on', true),
          button('stop', 'Stop'),
        ];
  return `<section class="panel" role="status" data-import-standing="${job.state}"><h2>${h(`${job.undo ? 'Taking back ' : ''}“${job.name}”: ${far(job)}`)}</h2><p data-import-progress>${h(
    job.undo
      ? `Taken back: ${n(job.done)}. Stay: ${n(job.skipped + job.failed)}.`
      : `Saved: ${n(job.done)}. Not saved: ${n(job.skipped + job.failed)}.`,
  )}</p>${job.laterDay ? `<p data-import-undo-day>${h(`What stayed before because its month was closed goes back on ${repeatDayWords(job.laterDay)}; that month stays as it is. All else goes back on its own day.`)}</p>` : ''}${job.why && !ended ? `<p role="alert">${h(WAITS[job.why] ?? 'It waits.')}</p>` : ''}${ended && job.why === 'owner' ? '<p role="alert">An owner of the business stopped it. What was done stays done.</p>' : ''}${job.state === 'running' ? `<p>It goes on when you leave this page. ${again}</p>` : ''}${form(job.jobId, buttons)}</section>${stays(stay, job)}${
    state.anotherDay
      ? `<form class="panel" method="post" data-import-another-day>${hidden('importAction', 'job')}${hidden('jobId', job.jobId)}${hidden('key', randomUUID())}<p>What stayed because its month was closed since can go back on a later day; that month then stays as it is. Only this goes on that day: anything else that is left is tried on its own day. If that month is open again by now, take the import back from its own page instead: then each goes on its own day. You read it once more before anything is done.</p><label class="field">On which day <input type="date" name="day" required></label><p>${button('undoOn', 'Turn these back on this day')}</p></form>`
      : ''
  }${notSaved(state, parts)}`;
}
