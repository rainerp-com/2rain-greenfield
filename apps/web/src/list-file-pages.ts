/**
 * PAY-FILE-1: a saved view of any list as a file for another program, beyond the
 * CSV: its rows in a layout of the company (`file-layout.ts`), and the files
 * that are kept, so that no record stands in two (`list-files.ts`). It is drawn
 * by what the view's design says; no record type, program or bank is named.
 */
import { randomUUID } from 'node:crypto';

import type { EngineColumnDeclaration } from '../../../packages/canonical-model/src/engine-sources.js';
import {
  writeFileLayout,
  type FileLayout,
  type LayoutRecord,
  type LayoutValue,
  type WrittenFile,
} from '../../../packages/canonical-model/src/file-layout.js';
import type { ListFileDates } from '../../../packages/canonical-model/src/list-file.js';
import type { SurfaceList } from '../../../packages/canonical-model/src/schemas.js';
import type {
  FileMade,
  MadeFile,
} from '../../../packages/postgres-provider/src/list-files.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { logicalSuffix, presentedField } from './field-value-format.js';
import { escapeHtml as h } from './html.js';
import {
  columnNameWithheld,
  declaredCellText,
  exportFileName,
  moneyText,
  orderedColumns,
} from './list-declaration.js';

export const FILE_STEP = 'fileStep';
export const FILE_KEY = 'fileKey';
export const FILE_ID = 'fileId';
export const FILE_REASON = 'fileReason';
/** The address of one file that was made. */
export const MADE_FILE = 'madeFile';

const NUMBERS = new Set([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
const CODE = /^[A-Z]{3}$/u;
/** The digits a currency has after its point. */
const decimalsOf = (unit: string | null): number =>
  unit !== null && CODE.test(unit)
    ? (new Intl.NumberFormat('en', {
        style: 'currency',
        currency: unit,
      }).resolvedOptions().maximumFractionDigits ?? 2)
    : 2;

/** One cell as the file needs it: exact, with the currency it stands in. */
function valueOf(
  view: RequestRuntimeView,
  column: SurfaceList['columns'][number],
  record: SemanticRecordDto,
  engine: ReadonlyMap<string, EngineColumnDeclaration>,
  text: string | null,
): LayoutValue {
  const raw = record.values[column.field];
  const exact = (more: Partial<LayoutValue>): LayoutValue => ({
    value: raw === null || raw === undefined ? null : String(raw),
    number: true,
    ...more,
  });
  const declared = engine.get(column.field)?.value;
  if (declared) {
    if (declared.kind === 'count') return exact({ decimals: 0 });
    if (declared.kind !== 'money' && declared.kind !== 'quantity')
      return { value: text };
    const of = declared.kind === 'money' ? declared.currency : declared.unit;
    const unit =
      typeof of === 'string' ? of : (record.values[of.columnId] ?? null);
    return typeof unit === 'string'
      ? exact({ unit, decimals: decimalsOf(unit) })
      : exact({ unknownUnit: true });
  }
  const field = presentedField(view, column.field);
  if (!field || !NUMBERS.has(field.kind)) return { value: text };
  if (field.kind === 'integerFieldType') return exact({ decimals: 0 });
  const { logical } = field;
  if (!logical) return exact({});
  const unit = logicalSuffix(logical, record);
  return logical.logicalType === 'money' && (unit === null || !CODE.test(unit))
    ? exact({ unknownUnit: true })
    : exact({ unit, decimals: decimalsOf(unit) });
}

export interface FileRows {
  readonly view: RequestRuntimeView;
  readonly list: SurfaceList;
  readonly viewId: string;
  readonly records: readonly SemanticRecordDto[];
  readonly engine: readonly EngineColumnDeclaration[];
  readonly withoutLabels: ReadonlySet<string>;
  /** Whether a part of what the view lists is kept from this person. */
  readonly partly: boolean;
  readonly present: Parameters<typeof declaredCellText>[2];
  readonly titleOf: (record: SemanticRecordDto) => string;
}
export const columnLabel =
  ({ list, viewId }: Pick<FileRows, 'list' | 'viewId'>) =>
  (columnId: string): string =>
    orderedColumns(list, viewId).find((one) => one.columnId === columnId)
      ?.label ?? 'a column';

/** The rows in the view's layout; throws a `FileLayoutRefusal`. */
export function writtenFile(
  rows: FileRows,
  {
    dates,
    layout,
  }: { readonly dates: ListFileDates; readonly layout: FileLayout },
  number: string | null,
  day: string,
): WrittenFile {
  const columns = orderedColumns(rows.list, rows.viewId);
  const engine = new Map(rows.engine.map((one) => [one.columnId, one]));
  return writeFileLayout(
    layout,
    dates,
    rows.records.map((record): LayoutRecord => ({
      name: rows.titleOf(record),
      values: new Map(
        columns.flatMap((column) =>
          columnNameWithheld(column, rows.withoutLabels) ||
          record.withheldFieldIds?.includes(column.field)
            ? []
            : [
                [
                  column.columnId,
                  valueOf(
                    rows.view,
                    column,
                    record,
                    engine,
                    declaredCellText(
                      { ...column, format: undefined },
                      record,
                      rows.present,
                    ),
                  ),
                ] as const,
              ],
        ),
      ),
    })),
    {
      day,
      number,
      partly: rows.partly,
      labels: new Map(columns.map(({ columnId, label }) => [columnId, label])),
    },
  );
}

export const layoutDownload = (text: string, label: string, now: Date) => ({
  body: text,
  contentType: 'text/plain; charset=utf-8' as const,
  fileName: exportFileName(label, now).replace(/\.csv$/u, '.txt'),
});

// ---- What a person reads -----------------------------------------------------

const recordsWord = (n: number) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? 'record' : 'records'}`;
const sumWords = ({ sums }: MadeFile) =>
  sums.map(
    ({ label, value, unit }) =>
      `${label} ${unit ? `${unit} ` : ''}${unit && CODE.test(unit) ? moneyText(value) : value}`,
  );
const by = (name: string | null) => (name ? ` by ${name}` : '');
/** "File 7 of “For the bank”, made by Ann Example on 2026-03-03 10:15". */
export const fileWords = (file: MadeFile): string =>
  `File ${file.number} of “${file.viewLabel}”, made${by(file.by)} on ${file.at}`;
const inFile = (file: MadeFile) =>
  [recordsWord(file.records), ...sumWords(file)].join(', ');

const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${h(name)}" value="${h(value)}">`;
export interface FilePlace {
  /** The address of the list with its view, without what a file adds. */
  readonly here: string;
  readonly may: boolean;
}
const downloadHref = ({ here }: FilePlace, file: MadeFile) =>
  `${here}&${new URLSearchParams({ [MADE_FILE]: file.fileId, export: 'csv' }).toString()}`;

/** The press that makes a file of what the view lists now. */
export const makeButton = ({ here }: FilePlace, count: number): string =>
  `<form method="post" action="${h(here)}" class="list-export" data-make-file>${hidden(FILE_STEP, 'make')}${hidden(FILE_KEY, randomUUID())}<button class="secondary-action" type="submit">Make the file (${h(String(count))})</button></form>`;

function takeBackForm(place: FilePlace, file: MadeFile): string {
  return `<details data-take-file-back><summary>Take it back</summary><p>This does not stop the other program. Take it back only if the file was not handed over, or was refused there: its records may then stand in another file.</p><form method="post" action="${h(place.here)}">${hidden(FILE_STEP, 'takeBack')}${hidden(FILE_ID, file.fileId)}<label>Why <input name="${FILE_REASON}" required maxlength="500"></label> <button class="secondary-action" type="submit">Take file ${h(file.number)} back</button></form></details>`;
}
const fileItem = (place: FilePlace, file: MadeFile): string =>
  `<li data-made-file-number="${h(file.number)}"><strong>File ${h(file.number)}</strong>, ${h(`${inFile(file)}, made${by(file.by)} on ${file.at}.`)} ${
    file.takenBack
      ? h(
          `Taken back${by(file.takenBack.by)} on ${file.takenBack.at}: ${file.takenBack.reason}`,
        )
      : `${place.may ? `<a href="${h(downloadHref(place, file))}" download data-made-file-download>Download it</a> ${takeBackForm(place, file)}` : ''}`
  }</li>`;

/** The files that were made of a view, the newest first; nothing before one. */
export const filesMade = (
  place: FilePlace,
  files: readonly MadeFile[],
): string =>
  files.length
    ? `<details class="panel" data-files-made><summary>Files made (${String(files.length)}${files.length >= 10 ? ' newest' : ''})</summary><ul>${files.map((file) => fileItem(place, file)).join('')}</ul></details>`
    : '';

const panel = (title: string, body: string, role: 'alert' | 'status') =>
  `<section class="panel" aria-label="${h(title)}" role="${role}"><h1>${h(title)}</h1>${body}</section>`;
const backTo = ({ here }: FilePlace, label: string) =>
  `<p><a href="${h(here)}">Back to ${h(label)}</a></p>`;

export const refusedPage = (
  place: FilePlace,
  label: string,
  sentence: string,
): string =>
  `${panel('No file was made', `<p data-file-refused>${h(sentence)}</p>`, 'alert')}${backTo(place, label)}`;

export function madePage(
  place: FilePlace,
  label: string,
  made: FileMade,
  /** A record of this very press, by its name where this person may read it. */
  nameOf: (recordId: string) => string,
): string {
  if (made.outcome === 'made') {
    const { file } = made;
    return `${panel(`File ${file.number} is made`, `<p data-file-made>${h(`${inFile(file)}.`)} None of them can stand in another file while this one counts.</p><p><a class="primary-action" href="${h(downloadHref(place, file))}" download data-made-file-download>Download the file</a></p>`, 'status')}${backTo(place, label)}`;
  }
  const MOST_NAMED = 5;
  const lines = made.files.map((file) => {
    const names = file.held
      .slice(0, MOST_NAMED)
      .map((one) => nameOf(one.recordId));
    const more = file.held.length - names.length;
    return `<li>${h(`${names.join(', ')}${more > 0 ? ` and ${String(more)} more` : ''} ${file.held.length === 1 ? 'stands' : 'stand'} in ${fileWords(file).replace(/^File/u, 'file')}.`)} ${place.may ? `<a href="${h(downloadHref(place, file))}" download>Download that one again</a> ${takeBackForm(place, file)}` : ''}</li>`;
  });
  return `${panel('No file was made', `<p data-file-refused>A record stands in one file at a time.</p><ul>${lines.join('')}</ul>`, 'alert')}${backTo(place, label)}`;
}

export const takenBackPage = (
  place: FilePlace,
  label: string,
  file: MadeFile | undefined,
  now: boolean,
): string =>
  `${panel(
    now ? 'Taken back' : 'Nothing was changed',
    `<p data-file-taken-back>${h(
      !file
        ? 'There is no such file.'
        : now
          ? `File ${file.number} no longer counts. Its ${recordsWord(file.records)} may stand in another file. It stays on the list, with your reason.`
          : `File ${file.number} was taken back before${by(file.takenBack?.by ?? null)}${file.takenBack ? ` on ${file.takenBack.at}` : ''}.`,
    )}</p>`,
    now ? 'status' : 'alert',
  )}${backTo(place, label)}`;

export const CHANGED_SINCE =
  'This file cannot be written again as it was: a record in it, or the layout, has changed since. Use the copy that was downloaded. If the other program never got it, take the file back and make a new one.';
