import { ISO_4217_CODES } from '../../../packages/runtime/src/import-profile/exact-decimal.js';
import type {
  FileImportGivenBack,
  FileImportRefusedRow,
  FileImportReturn,
  FileImportStart,
  FileImportState,
  FileImportSummary,
  FileImportTarget,
  FileJoined,
  FileJobSummary,
  FileWordsMean,
} from '../../../packages/runtime/src/record-file-import.js';
import { displayInstant } from './date-time-field.js';
import { escapeHtml as h } from './html.js';
import {
  columnAsks,
  fileJobStep,
  filesUnderWay,
  rowsApart,
  sheetCarried,
  sheetChoice,
  wordAsks,
} from './file-job-page.js';
import { messageAttributes, messageBody } from './message-render.js';

/** So many rows can be typed on the page itself; more are pasted. */
export const TYPED_ROWS = 5;

/** What a file import page shows beside its state. */
export interface FileImportPage {
  /** What the company says of its rows, and what the page asks for that. */
  readonly start?: FileImportStart;
  /** What was typed and not taken yet. */
  readonly pasted?: string;
  readonly typed?: Readonly<Record<string, string>>;
  readonly saidCurrency?: Readonly<Record<string, string>>;
  readonly style?: 'dot' | 'comma';
  readonly target: FileImportTarget;
  readonly backHref: string;
  /** The page's own address with no step: Start again. */
  readonly startHref: string;
  /** BOOKS-START-1: the list is for a step of a ready-made set, whose one yes
   * covers it: nothing is brought in from here. */
  readonly forSet?: string;
  readonly state?: FileImportState;
  /** The company's name before there is a state that says it. */
  readonly company?: string;
  readonly shared?: true;
  /** The file, carried from step to step; it is stored nowhere. */
  readonly artifact?: string;
  readonly name?: string;
  readonly choices?: readonly (string | null)[];
  readonly currencies?: readonly (string | null)[];
  readonly whose?: readonly (string | null)[];
  readonly kinds?: readonly string[];
  /** What the person said of rows that are the same. */
  readonly repeats?: 'each' | 'one';
  readonly joined?: FileJoined;
  /** Which of the ways its step names the whole list is. */
  readonly way?: string;
  /** What they said that words of the file stand for. */
  readonly means?: FileWordsMean;
  /** The files brought in before, and whether this person may take one back. */
  readonly earlier?: {
    readonly imports: readonly FileImportSummary[];
    readonly mayReturn: boolean;
    readonly zone: string;
  };
  /** This person's files that are jobs and not over. */
  readonly files?: readonly FileJobSummary[];
  /** What "Take this import back" just did. */
  readonly taken?: FileImportReturn;
  readonly mayPropose?: boolean;
  readonly field?: {
    readonly label: string;
    readonly type: string;
    readonly step:
      | { readonly at: 'invalid' }
      | { readonly at: 'preview'; readonly token: string }
      | {
          readonly at: 'saved';
          readonly reused?: boolean;
          readonly reviewToken?: string;
          readonly withheld?: string;
        }
      | { readonly at: 'sent' }
      | { readonly at: 'notSent'; readonly message: string };
  };
}

const NEW_FIELD_WORDS: Readonly<Record<string, string>> = {
  text: 'text',
  number: 'whole number',
  date: 'date',
  yesNo: 'yes or no',
};
const WHOSE = [
  ['theirs', 'Their numbers'],
  ['ours', 'Our names and codes'],
] as const;
const CURRENCIES = [...ISO_4217_CODES].sort();
const count = (n: number) => `${String(n)} ${n === 1 ? 'record' : 'records'}`;
const nobody = 'somebody whose name you may not see';

const refusedTable = (refused: readonly FileImportRefusedRow[]) =>
  `<table data-import-refused><caption>Rows that are not saved</caption><thead><tr><th scope="col">Row</th><th scope="col">Column</th><th scope="col">Reason</th></tr></thead><tbody>${refused.map((r) => `<tr><th scope="row">${String(r.row)}</th><td>${h(r.header ?? '')}</td><td>${h(r.reason)}</td></tr>`).join('')}</tbody></table><p>Rows are counted as a spreadsheet counts them: the headings are row 1.</p>`;

/** The wrong rows as a file: made in the page, stored nowhere. */
const givenBackLink = (file: FileImportGivenBack | undefined) =>
  file
    ? `<p><a class="secondary-action" data-import-given-back download="${h(file.name)}" href="data:text/csv;charset=utf-8;base64,${Buffer.from(file.csv).toString('base64')}">Get the ${file.rows === 1 ? 'row that is' : `${String(file.rows)} rows that are`} not saved</a> It has one column more, with the reason. Correct the rows there and bring that file here again.</p>`
    : '';

/** AI-IMPORT-S1, IMPORT-FILE-1: the steps of one file into one record type. */
export function renderFileImportPage(page: FileImportPage): string {
  const { target, state, artifact = '' } = page;
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${h(name)}" value="${h(value)}">`;
  // EXCEL-IN-1: a file that is kept is named by its job, and not sent again.
  const kept =
    state?.stage === 'match' || state?.stage === 'file' ? state : undefined;
  const carried = (action: string, choosing = false) =>
    hidden('importAction', action) +
    (kept?.job === undefined
      ? hidden('artifact', artifact)
      : hidden('importJob', kept.job) +
        (kept.chosen && !choosing ? sheetCarried(kept.chosen) : '')) +
    hidden('fileName', page.name ?? '');
  const sheets =
    kept?.job !== undefined && kept.chosen
      ? `<form class="panel" method="post" data-import-sheets>${carried('match', true)}<div class="composition-inputs">${sheetChoice(kept.chosen)}</div><button class="secondary-action" type="submit">Read this sheet</button></form>`
      : '';
  /** What the person said beside the rows goes along from step to step. */
  const said =
    Object.entries(page.typed ?? {})
      .map(([column, text]) => hidden('total:' + column, text))
      .join('') + (page.style ? hidden('style', page.style) : '');
  const matched =
    said +
    (page.choices ?? [])
      .map((id, i) => hidden('column-' + String(i + 1), id ?? 'ignore'))
      .join('') +
    (page.currencies ?? [])
      .map((code, i) => (code ? hidden('currency-' + String(i + 1), code) : ''))
      .join('') +
    (page.whose ?? [])
      .map((one, i) => (one ? hidden('whose-' + String(i + 1), one) : ''))
      .join('') +
    (page.kinds ?? []).map((kind) => hidden('kind:' + kind, 'yes')).join('');
  // Two companies in two tabs look alike: every step names its own.
  const company = state?.company ?? page.company;
  const shared = state?.shared ?? page.shared;
  const whose = shared
    ? '<p data-import-company>For all companies: they share these records.</p>'
    : company
      ? `<p data-import-company>Into <strong>${h(company)}</strong></p>`
      : '<p data-import-company>The name of the company could not be read.</p>';
  const heading = `<header class="surface-heading surface-heading--slot"><div><h1>${h(page.start?.title ?? `Import ${target.entityLabel} from a file`)}</h1>${page.start?.title ? `<p>${h(target.entityLabel)}</p>` : ''}${whose}</div><div class="surface-heading__actions"><a class="secondary-action" href="${h(page.backHref)}">${page.forSet === undefined ? 'Back to the list' : `Back to “${h(page.forSet)}”`}</a></div></header>`;
  const again = `<p><a href="${h(page.startHref)}">Choose another file</a></p>`;
  const problem = (text: string | undefined) =>
    text ? `<p class="panel" role="alert">${h(text)}</p>` : '';
  if (page.field)
    return heading + fieldStep(page.field, carried, hidden, target);
  const back = (importId: string, words = 'Take this import back') =>
    `<form method="post">${hidden('importAction', 'takeBack')}${hidden('importId', importId)}<button class="secondary-action" type="submit">${words}</button></form>`;
  const { earlier, taken } = page;
  const mayAny = earlier?.imports.some((one) => one.mayReturn || one.stays);
  const mine = (importId: string) =>
    earlier?.imports.find((one) => one.importId === importId)?.mayReturn;
  const takenBack = taken
    ? `<section class="panel" role="status" data-import-taken-back><h2>Taken back: ${count(taken.archived)} ${taken.undone ? 'undone' : 'archived'}</h2><p>From “${h(taken.fileName)}”. ${taken.before ? `${count(taken.before)} had been ${taken.undone ? 'undone' : 'archived'} before. ` : ''}${taken.undone ? 'Each keeps its number and its entries, the one that undoes it too; the same rows can be brought in again.' : 'Archived records are kept and can be restored; the same rows can be brought in again.'}</p>${
        taken.unfinished
          ? '<p role="alert">It was stopped before the end. What is listed as archived is archived. Press again for the rest.</p>'
          : ''
      }${
        taken.stay.length
          ? `<table><caption>${count(taken.stay.length)} ${taken.stay.length === 1 ? 'stays' : 'stay'}</caption><thead><tr><th scope="col">Row</th><th scope="col">Record</th><th scope="col">Why</th></tr></thead><tbody>${taken.stay.map((one) => `<tr data-import-stays><th scope="row">${String(one.row)}</th><td>${h(one.name)}</td><td>${h(one.why)}</td></tr>`).join('')}</tbody></table>`
          : ''
      }</section>`
    : '';
  if (state?.stage === 'job')
    return fileJobStep(state, {
      heading,
      listHref: page.backHref,
      startHref: page.startHref,
      hrefOf: (jobId) => jobHref(page.startHref, jobId),
      refusedTable,
      givenBackLink,
      own: page.start?.button,
      into: !shared && company ? ` to ${company}` : '',
    });
  if (state?.stage === 'file' && state.job !== undefined)
    return `${heading}${problem(state.problem)}${sheets}${again}`;
  const many = page.start?.many;
  if (!state || state.stage === 'file')
    return page.start?.closed
      ? `${heading}<p class="panel" role="status" data-import-closed>${h(page.start.closed)}</p>${takenBack}${says(page.start.says)}`
      : `${heading}${problem(state?.problem)}${takenBack}${sentences(page.start?.follows, 'data-import-follows')}${says(page.start?.says)}<form class="panel" method="post" enctype="multipart/form-data">${hidden('importAction', 'upload')}${asked(page)}<div class="composition-inputs">${many ? '<label>Excel or CSV file <input type="file" name="artifact" required accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label></div><p>An Excel workbook (.xlsx) as it is, or a CSV file. One row names the columns. Any number of rows, up to 16 MB. Nothing is saved until you say so.</p>' : `<label>CSV file <input type="file" name="artifact" required accept=".csv,text/csv"></label></div><p>From a spreadsheet, choose Save as, CSV UTF-8. The first row names the columns. Up to ${String(page.start?.most ?? 100)} rows, 64 columns and 256 KB. Nothing is saved until you say so.</p>`}<button class="primary-action" type="submit">Read the file</button></form>${pasteForm(page, hidden)}${filesUnderWay(page.files ?? [], (jobId) => jobHref(page.startHref, jobId))}${
          earlier?.imports.length
            ? `<section class="panel" data-imports><h2>Brought in before</h2><table><thead><tr><th scope="col">File</th><th scope="col">When</th><th scope="col">Who</th><th scope="col">Records</th>${earlier.imports.some((one) => one.changed) ? '<th scope="col">Changed</th>' : ''}<th scope="col">Taken back</th>${mayAny ? '<th scope="col"></th>' : ''}</tr></thead><tbody>${earlier.imports
                .map(
                  (one) =>
                    `<tr data-import-id="${h(one.importId)}"><th scope="row">${h(one.fileName)}</th><td>${h(displayInstant(one.at, earlier.zone))}</td><td>${h(one.by ?? nobody)}</td><td class="cell-numeric">${String(one.records)}</td>${earlier.imports.some((other) => other.changed) ? `<td class="cell-numeric">${String(one.changed)}</td>` : ''}<td class="cell-numeric">${String(one.returned)}</td>${mayAny ? `<td>${one.mayReturn && one.returned < one.records ? back(one.importId) : one.stays ? 'Its step has no undo of its own.' : ''}</td>` : ''}</tr>`,
                )
                .join(
                  '',
                )}</tbody></table>${mayAny ? '<p>Taking an import back archives, in one press, the records of that file that nothing uses and nobody changed since, and names the ones that stay.</p>' : ''}</section>`
            : ''
        }`;
  if (state.stage === 'match') return heading + matchStep(state);
  const totals = state.totals.length
    ? `<table><caption>Totals</caption><thead><tr><th scope="col">Column</th><th scope="col">Field</th><th scope="col">In the file, rows to save</th><th scope="col">In the records</th></tr></thead><tbody>${state.totals.map((t) => `<tr data-import-total="${t.agrees ? 'agrees' : 'differs'}"><th scope="row">${h(t.header)}</th><td>${h(t.label)}</td><td class="cell-numeric">${h(t.file)}${t.currency ? ' ' + h(t.currency) : ''}</td><td class="cell-numeric">${h(t.records)}${t.currency ? ' ' + h(t.currency) : ''}${t.agrees ? '' : ' · differs'}</td></tr>`).join('')}</tbody></table>${state.totals.some((t) => !t.agrees) ? '<p role="alert" data-import-differs>Nothing can be saved: these records would hold another amount than the file says. Correct the file, or leave that column out.</p>' : ''}`
    : '';
  const filled = (state.filled ?? [])
    .map(
      (one) =>
        `<p data-import-filled>${h(count(one.records))} ${one.records === 1 ? 'has' : 'have'} no ${h(one.label)} in the file and ${one.each ? `${one.records === 1 ? 'starts' : 'start'} at ${h(one.each)}` : `${one.records === 1 ? 'starts' : 'start'} at an amount of the design, together ${h(one.sum)}`}${one.currency ? ' ' + h(one.currency) : ''}.</p>`,
    )
    .join('');
  const typedTotals = (state.typed ?? [])
    .map(
      (one) =>
        `<p data-import-typed-total>The rows add up to ${h(one.typed)}${one.currency ? ' ' + h(one.currency) : ''}, the total of ${h(one.label)} you typed.${one.notSaved ? ` <strong>${h(one.notSaved)}${one.currency ? ' ' + h(one.currency) : ''} of it is in rows that are not saved.</strong>` : ''}</p>`,
    )
    .join('');
  const into = !shared && company ? ` to ${h(company)}` : '';
  const leftOut = h(
    state.leftOut.map((r) => `row ${String(r.row)}, ${r.kind}`).join('; '),
  );
  const list = `<p><a href="${h(page.backHref)}">Open the list</a></p>`;
  if (state.stage === 'done') {
    const refused = state.refused?.length
      ? refusedTable(state.refused) + givenBackLink(state.givenBack)
      : '';
    return state.before
      ? `${heading}${says(state.says)}<section class="panel" role="status" data-import-done><h2>Already added${into}: ${count(state.already)}</h2><p>Every good row of this file has its record. This press added nothing more.</p>${refused}${list}</section>${again}`
      : `${heading}<section class="panel" role="status" data-import-done>${state.stopped ? stoppedWords(state.stopped, state.added) : ''}<h2>${state.added || !state.replaced ? `Added ${count(state.added)}${into}` : `Changed ${count(state.replaced)}${into}`}</h2>${state.added && state.replaced ? `<p data-import-replaced>${count(state.replaced)} that ${state.replaced === 1 ? 'was' : 'were'} there took what the rows say.</p>` : ''}${state.uncounted ? '<p>They are saved, but could not be read back to be counted just now. Open the list to see them.</p>' : ''}${leftOut ? `<p>Left out: ${leftOut}.</p>` : ''}${state.already ? `<p>${count(state.already)} from this file had been added before and were not added again.</p>` : ''}${says(state.says)}${typedTotals}${totals}${filled}${refused}${list}${state.importId && mine(state.importId) ? back(state.importId) + (page.start?.step ? '<p>This undoes the step on each record of this list by its own button, and names the ones that stay.</p>' : '<p>This archives the records of this file that nothing uses and nobody changed since, and names the ones that stay.</p>') : ''}</section>${again}`;
  }
  return heading + checkStep(state);

  function matchStep(
    match: Extract<FileImportState, { stage: 'match' }>,
  ): string {
    const choice = (i: number) => {
      const { proposal } = match.columns[i]!;
      return match.choices
        ? (match.choices[i] ?? null)
        : proposal.kind === 'field'
          ? proposal.fieldId
          : null;
    };
    const money = new Set(match.money);
    const coded = new Set(match.coded);
    const rows = match.columns
      .map((column, i) => {
        const { proposal } = column;
        const at = String(i + 1);
        const note =
          match.choices &&
          choice(i) !== (proposal.kind === 'field' ? proposal.fieldId : null)
            ? 'Chosen by you'
            : proposal.kind === 'field'
              ? {
                  name: 'Same name',
                  formName: 'Same words as on its form',
                  place: 'By its place among your columns. Read it.',
                }[proposal.by]
              : proposal.kind === 'newField'
                ? `No field yet. Proposed: ${h(proposal.label)}, ${h(NEW_FIELD_WORDS[proposal.type] ?? proposal.type)}` +
                  (page.mayPropose
                    ? ` <button class="secondary-action" type="submit" form="field-${at}">Preview new field ${h(proposal.label)}</button>`
                    : '. Ask someone who can use Customize to add it.')
                : proposal.reason === 'secret'
                  ? 'Looks like a password or card number: left out unless you choose a field.'
                  : proposal.reason === 'amount'
                    ? 'No field yet. An amount needs its decimals or currency chosen: add the field in Customize first.'
                    : proposal.reason === 'empty'
                      ? 'Empty column'
                      : 'Choose a field, or leave it out.';
        // Any column may be sent to a money field, so each has the question.
        const said =
          match.currencies?.[i] ?? page.saidCurrency?.[choice(i) ?? ''] ?? '';
        const currency = money.size
          ? `<td><select name="currency-${at}" aria-label="Currency of ${h(column.header)}"><option value="">${money.has(choice(i) ?? '') ? 'Say the currency' : 'No amounts'}</option>${CURRENCIES.map((code) => `<option${code === said ? ' selected' : ''}>${code}</option>`).join('')}</select></td>`
          : '';
        // PARTNER-CODES-1: which column goes to such a link is chosen here too.
        const whose = coded.size
          ? `<td><select name="whose-${at}" aria-label="Whose numbers ${h(column.header)} holds"><option value="">${coded.has(choice(i) ?? '') ? 'Look for both' : 'No link'}</option>${WHOSE.map(([value, label]) => `<option value="${value}"${match.whose?.[i] === value ? ' selected' : ''}>${label}</option>`).join('')}</select></td>`
          : '';
        return `<tr data-import-column="${h(proposal.kind)}"><th scope="row"><label for="column-${at}">${h(column.header)}</label></th><td>${h(column.sample)}</td><td><select id="column-${at}" name="column-${at}"><option value="ignore">Leave out</option>${match.fields.map((field) => `<option value="${h(field.fieldId)}"${field.fieldId === choice(i) ? ' selected' : ''}>${h(field.label)}</option>`).join('')}</select></td>${currency}${whose}<td>${note}</td></tr>`;
      })
      .join('');
    const fieldForms = page.mayPropose
      ? match.columns
          .map(({ proposal }, i) =>
            proposal.kind === 'newField'
              ? `<form id="field-${String(i + 1)}" method="post">${carried('fieldPreview')}${hidden('fieldLabel', proposal.label)}${hidden('fieldType', proposal.type)}</form>`
              : '',
          )
          .join('')
      : '';
    // What the list as a whole is: nothing in it says so.
    const ways = match.ways
      ? `<fieldset data-import-ways><legend>${h(match.ways.label)}</legend>${match.ways.choices.map(({ id, label }) => `<p><label><input type="radio" name="way" value="${h(id)}" required${(match.ways!.said ?? page.way) === id ? ' checked' : ''}> ${h(label)}</label></p>`).join('')}</fieldset>`
      : '';
    const kinds = match.kinds
      ? `<fieldset data-import-kinds><legend>What are the records of this file?</legend>${match.kinds.map((kind) => `<label><input type="checkbox" name="kind:${h(kind.optionId)}" value="yes"${page.kinds?.includes(kind.optionId) ? ' checked' : ''}> ${h(kind.label)}</label>`).join('')}</fieldset>`
      : '';
    const headers = match.columns.map(({ header }) => header);
    const answered = (match.reads ?? [])
      .flatMap((own, at) =>
        Object.entries(own ?? {}).flatMap(([about, value]) =>
          match.asks?.some((ask) => ask.column === at && ask.about === about)
            ? []
            : [hidden(`${about}-${String(at + 1)}`, String(value))],
        ),
      )
      .join('');
    const asks =
      answered +
      columnAsks(match.asks ?? [], headers) +
      (match.job === undefined ? '' : wordAsks(match.words ?? [], page.means)) +
      (match.repeated
        ? `<fieldset data-import-repeats><legend>Some rows are the same</legend><p>${h(`The same in every cell: ${match.repeated.some.map((rows) => `rows ${rows.join(', ')}`).join('; ')}${match.repeated.groups > match.repeated.some.length ? `; and ${String(match.repeated.groups - match.repeated.some.length)} more` : ''}. Are they separate records, or was a row written twice?`)}</p><label><input type="radio" name="repeats" value="each" required> Separate records: add each</label><label><input type="radio" name="repeats" value="one" required> Written twice: add one of each</label></fieldset>`
        : page.repeats && match.job !== undefined
          ? hidden('repeats', page.repeats)
          : '') +
      (match.apart
        ? rowsApart(match.apart)
        : page.joined && match.job !== undefined
          ? hidden('joinedAsked', 'yes') +
            (page.joined.of ? hidden('joinedOf', page.joined.of) : '') +
            (page.joined.all ? hidden('joined', page.joined.all) : '') +
            Object.entries(page.joined.rows ?? {})
              .map(([row, answer]) => hidden(`joined-${row}`, answer))
              .join('')
          : '');
    return `${problem(match.problem)}${sheets}${
      match.missing.length
        ? `<p class="panel" role="status">Every record needs ${h(match.missing.join(', '))}, and no column has ${match.missing.length === 1 ? 'that name' : 'those names'}.</p>`
        : ''
    }<form class="panel" method="post">${carried('check')}${kinds}${ways}${asks}${match.asksStyle ? styleChoice(page.style) : ''}${totalsAsked(page)}<table><caption>Columns of the file · ${String(match.rows)} rows</caption><thead><tr><th scope="col">Column</th><th scope="col">Example</th><th scope="col">Goes to</th>${money.size ? '<th scope="col">Currency</th>' : ''}<th scope="col">Proposal</th></tr></thead><tbody>${rows}</tbody></table>${money.size ? `<p>For each column that goes to ${h(match.fields.flatMap((field) => (money.has(field.fieldId) ? [field.label] : [])).join(', '))}, say in which currency its amounts are. Nothing is guessed and nothing is converted.</p>` : ''}<button class="primary-action" type="submit">${page.forSet === undefined ? 'Check the file' : `Take this list to “${h(page.forSet)}”`}</button></form>${fieldForms}${again}`;
  }

  function checkStep(
    check: Extract<FileImportState, { stage: 'check' }>,
  ): string {
    const some = (numbers: readonly number[]) =>
      numbers.length > 12
        ? numbers.slice(0, 12).join(', ') +
          ` and ${String(numbers.length - 12)} more`
        : numbers.join(', ');
    const refusedRows = new Set(check.refused.map((r) => r.row)).size;
    const { repeated, stops } = check;
    const groups = repeated.map((rows) => `rows ${rows.join(', ')}`).join('; ');
    // Never merged and never doubled by the page alone: the person says which.
    const repeats = !repeated.length
      ? ''
      : check.repeats
        ? `<p>The same in every cell: ${h(groups)}. ${check.repeats === 'each' ? 'You chose to add each of them as its own record.' : 'You chose to add one of each.'}</p>`
        : `<div role="status" data-import-repeats><h3>Some rows are the same</h3><p>The same in every cell: ${h(groups)}. Are they separate records, or was a row written twice?</p>${(
            [
              ['each', 'Separate records: add each'],
              ['one', 'Written twice: add one of each'],
            ] as const
          )
            .map(
              ([answer, words]) =>
                `<form method="post">${carried('check')}${matched}${hidden('repeats', answer)}<button class="secondary-action" type="submit">${words}</button></form>`,
            )
            .join('')}</div>`;
    const { replaces = [], notes = [], read } = check;
    const rows = check.toAdd + replaces.length;
    const own = page.start?.button;
    const good = own
      ? `${own}: ${String(rows)} ${rows === 1 ? 'row' : 'rows'}`
      : refusedRows
        ? `Save the ${rows === 1 ? '1 good row' : `${String(rows)} good rows`}`
        : replaces.length
          ? `Save ${String(rows)} ${rows === 1 ? 'row' : 'rows'}`
          : `Add ${count(check.toAdd)}`;
    const everyRow = read?.rows.length
      ? `<div class="data-table-wrap"><table class="review-pairs" role="table" data-import-read><caption>What was read</caption><thead role="rowgroup"><tr role="row">${['Row', ...read.columns].map((name) => `<th scope="col" role="columnheader">${h(name)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${read.rows
          .map(
            (one) =>
              `<tr role="row"${one.replaces ? ' data-import-replaces' : ''}><td role="cell" data-column-label="Row">${String(one.row)}</td>${one.cells.map((cell, at) => `<td role="cell" data-column-label="${h(read.columns[at]!)}">${h(cell)}</td>`).join('')}</tr>`,
          )
          .join('')}</tbody></table></div>`
      : '';
    const changes = replaces.length
      ? `<table data-import-changes><caption>Records that are there and take what a row says</caption><thead><tr><th scope="col">Row</th><th scope="col">Record</th><th scope="col">Now</th><th scope="col">Becomes</th></tr></thead><tbody>${replaces
          .map(
            (one) =>
              `<tr><th scope="row">${String(one.row)}</th><td>${h(one.name)}</td><td>${h(one.changes.map((c) => `${c.label} ${c.from || 'empty'}`).join('; '))}</td><td>${h(one.changes.map((c) => `${c.label} ${c.to}`).join('; '))}</td></tr>`,
          )
          .join('')}</tbody></table>`
      : '';
    const title =
      stops.length || (repeated.length && !check.repeats)
        ? 'Nothing can be added yet'
        : rows
          ? refusedRows
            ? `${String(rows)} of ${String(rows + refusedRows)} rows are good`
            : replaces.length
              ? `Ready to save ${String(rows)} ${rows === 1 ? 'row' : 'rows'}${into}`
              : `Ready to add ${count(check.toAdd)}${into}`
          : 'Nothing to add';
    return `${check.changed ? problem(changedSince(check.already.length)) : ''}<section class="panel" data-import-check><h2>${title}</h2><p>${check.changed && check.already.length ? 'The rest has not been saved.' : 'Nothing has been saved.'}</p>${stops.map((stop) => `<p role="alert" data-import-stop>${h(stop)}</p>`).join('')}${notes.map((note) => `<p data-import-note>${h(note)}</p>`).join('')}<dl><dt>Rows ready to add</dt><dd>${String(check.toAdd)}</dd>${replaces.length ? `<dt>Records that change</dt><dd>${String(replaces.length)}</dd>` : ''}<dt>Rows that are wrong</dt><dd>${String(refusedRows)}</dd><dt>Added before, not added again</dt><dd>${String(check.already.length)}${check.already.length ? ` (rows ${h(some(check.already))})` : ''}</dd><dt>Left out</dt><dd>${leftOut || 'none'}</dd><dt>Columns left out</dt><dd>${h(check.ignored.join(', ') || 'none')}</dd></dl>${check.refused.length ? refusedTable(check.refused) + givenBackLink(check.givenBack) : ''}${repeats}${everyRow}${changes}${entriesTable(check.entries)}${sentences(check.follows, 'data-import-follows')}${typedTotals}${totals}${filled}${check.token ? `<form method="post">${carried('confirm')}${matched}${check.repeats ? hidden('repeats', check.repeats) : ''}${hidden('confirmToken', check.token)}<button class="primary-action" type="submit">${good}${into}</button></form>` : ''}<form method="post">${carried('match')}${matched}<button class="secondary-action" type="submit">Change the columns</button></form></section>${again}`;
  }
}

const jobHref = (startHref: string, jobId: string) =>
  `${startHref}&importJob=${jobId}`;
/** One form pressed twice, or another person's: what is in is never denied. */
const changedSince = (already: number) =>
  already
    ? `Something changed since you checked the file, so this press added nothing more. ${already === 1 ? '1 of its rows is' : `${String(already)} of its rows are`} in already. This is the check as it stands now.`
    : 'Something changed since you checked the file, so nothing was added. This is the check as it stands now.';
const sentences = (all: readonly string[] | undefined, mark: string) =>
  all?.length
    ? `<div ${mark}>${all.map((one) => `<p>${h(one)}</p>`).join('')}</div>`
    : '';
const says = (all: readonly string[] | undefined) =>
  sentences(all, 'data-import-says');
const entriesTable = (
  entries: Extract<FileImportState, { stage: 'check' }>['entries'],
) =>
  (entries ?? [])
    .map(
      (one) =>
        `<table data-import-entry><caption>Row ${String(one.row)}: ${h(one.title)}</caption><thead><tr>${one.columns.map((label) => `<th scope="col">${h(label)}</th>`).join('')}</tr></thead><tbody>${one.rows.map((cells) => `<tr>${cells.map((cell) => `<td>${h(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
    )
    .join('');
/** It never reads as done: what is in, what is not, and both sums. */
const stoppedWords = (
  stopped: NonNullable<Extract<FileImportState, { stage: 'done' }>['stopped']>,
  added: number,
) =>
  `<div role="alert" data-import-stopped><p>It stopped at row ${String(stopped.row)}: ${h(stopped.reason)}</p><p>${count(added)} ${added === 1 ? 'is' : 'are'} in. Not in: row ${h(stopped.notIn.join(', ') || 'none')}.</p>${stopped.sums.map((sum) => `<p>${h(sum.label)}: ${h(sum.in)}${sum.currency ? ' ' + h(sum.currency) : ''} is in, ${h(sum.out)}${sum.currency ? ' ' + h(sum.currency) : ''} is not.</p>`).join('')}<p>Bring the same list again once it is put right: what is in is known and does not come a second time.</p></div>`;

/** How the numbers are written, asked only where the file does not say it. */
const styleChoice = (style: FileImportPage['style']) =>
  `<label class="field" data-import-style>How the numbers are written <select name="style"><option value="">Say how</option>${(
    [
      ['dot', '1,234.50 (a point before the cents)'],
      ['comma', '1.234,50 (a comma before the cents)'],
    ] as const
  )
    .map(
      ([value, label]) =>
        `<option value="${value}"${value === style ? ' selected' : ''}>${label}</option>`,
    )
    .join('')}</select></label>`;
const totalsAsked = ({ start, typed }: FileImportPage) =>
  (start?.totals ?? [])
    .map(
      ({ column, label, must }) =>
        `<label class="field">Total of ${h(label)} in your list <input name="total:${h(column)}" inputmode="decimal" autocomplete="off" value="${h(typed?.[column] ?? '')}"${must ? ' required' : ''}></label>`,
    )
    .join('');
/** What the page asks beside the rows, on every way in. */
function asked(page: FileImportPage): string {
  const { start, saidCurrency } = page;
  if (!start?.columns && !start?.totals.length) return '';
  const money = start.money
    .map(
      ({ column, label }) =>
        `<label class="field">Currency of ${h(label)} <select name="currency:${h(column)}" required><option value="">Say the currency</option>${CURRENCIES.map((code) => `<option${code === saidCurrency?.[column] ? ' selected' : ''}>${code}</option>`).join('')}</select></label>`,
    )
    .join('');
  return `<div class="composition-inputs">${start.columns ? money : ''}${totalsAsked(page)}</div>${start.totals.length ? '<p class="hint">Nothing is saved unless the rows add up to the total. Rows that are there already count too.</p>' : ''}`;
}
/** Rows from the clipboard, or typed, for the same reading and the same yes. */
function pasteForm(
  page: FileImportPage,
  hidden: (name: string, value: string) => string,
): string {
  const { start } = page;
  if (!start) return '';
  const { columns } = start;
  const ways = start.across
    ? ` Or one column for each ${h(start.across)}, named by its heading.`
    : '';
  const typed = columns
    ? `<details><summary>Or type a few rows</summary><div class="data-table-wrap"><table class="review-pairs" role="table"><thead role="rowgroup"><tr role="row">${columns.map((label) => `<th scope="col" role="columnheader">${h(label)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${Array.from({ length: TYPED_ROWS }, (_, row) => `<tr role="row">${columns.map((label, at) => `<td role="cell" data-column-label="${h(label)}"><input name="cell:${String(row)}:${String(at)}" aria-label="${h(label)}, row ${String(row + 1)}" autocomplete="off"></td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`
    : '';
  return `<form class="panel" method="post" data-import-paste>${hidden('importAction', 'paste')}${asked(page)}<div class="composition-inputs"><label>Rows copied from a spreadsheet <textarea name="pasted" rows="8">${h(page.pasted ?? '')}</textarea></label></div><p>${columns ? `These columns, in this order: ${h(columns.join(', '))}; or any order with their headings.${ways}` : 'Copy the headings too: the first line names the columns.'}${start.same ? ` A row with the same ${h(start.same.columns.join(' and '))} as a record that is there ${start.same.then === 'replace' ? 'replaces what stands on it, after you have read both' : 'is not brought in a second time'}.` : ''} Nothing is saved until you say so.</p>${typed}<button class="primary-action" type="submit">Check the rows</button></form>`;
}

/** A missing column as an ordinary new field: preview, draft, review. */
function fieldStep(
  { label, type, step }: NonNullable<FileImportPage['field']>,
  carried: (action: string) => string,
  hidden: (name: string, value: string) => string,
  target: FileImportTarget,
): string {
  const draftMessage = (
    code: 'FIELD_DRAFT_SAVED' | 'FIELD_DRAFT_REUSED' | 'FIELD_DRAFT_SUBMITTED',
  ) =>
    `<div role="status" ${messageAttributes({ code })}>${messageBody({ code }, '', 'h2')}</div>`;
  const words = `Add <strong>${h(label)}</strong> as optional ${h(NEW_FIELD_WORDS[type] ?? type)} on ${h(target.entityLabel)}.`;
  const same = hidden('fieldLabel', label) + hidden('fieldType', type);
  const body =
    step.at === 'invalid'
      ? `<p role="alert">This field cannot be added: ${h(target.entityLabel)} may already have one of this name. Choose a different name.</p>`
      : step.at === 'preview'
        ? `<p>${words}</p><p>Preview only. Nothing is saved or published. Records you have stay as they are; the new field is empty on them.</p><form method="post">${carried('fieldSave')}${same}${hidden('fieldToken', step.token)}<button class="primary-action" type="submit">Save draft</button></form>`
        : step.at === 'saved'
          ? `${draftMessage(step.reused ? 'FIELD_DRAFT_REUSED' : 'FIELD_DRAFT_SAVED')}<p>${words}</p>` +
            (step.reviewToken
              ? `<form method="post">${carried('fieldSubmit')}${same}${hidden('fieldToken', step.reviewToken)}<button class="primary-action" type="submit">Send for review</button></form>`
              : `<p>${h(step.withheld ?? '')}</p>`)
          : step.at === 'sent'
            ? `${draftMessage('FIELD_DRAFT_SUBMITTED')}<p>${words}</p><p>It is added once it is approved on <span data-staff-decisions>Decisions</span> and live. Then import the same file here again: the column finds its field.</p>`
            : `<p role="alert">${h(step.message)}</p>`;
  return `<section class="panel" data-import-field="${h(step.at)}">${body}<form method="post">${carried('match')}<button class="secondary-action" type="submit">Back to the columns</button></form></section>`;
}
