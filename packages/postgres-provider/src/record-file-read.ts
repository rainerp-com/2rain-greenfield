import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import {
  chosenFields,
  fileAmounts,
  profileCsv,
  readRows,
  readsTwoWays,
  repeatedRows,
  type FileAmounts,
  type ImportField,
  type ReadRows,
} from '../../runtime/src/import-profile/plan.js';
import type { NumberStyle } from '../../runtime/src/import-profile/exact-decimal.js';
import {
  spread,
  type Across,
} from '../../runtime/src/import-profile/pasted-table.js';
import type { TableProfile } from '../../runtime/src/import-profile/profile.js';
import {
  SheetRefusal,
  sheetRows,
  type CellProblem,
  type SheetChoice,
  type SheetsRead,
} from '../../runtime/src/import-profile/sheet-table.js';
import type { FileTables } from '../../runtime/src/file-table.mjs';
import {
  readImportCsv,
  RecordImportInputError,
  type CsvLimits,
} from './record-import-csv.js';

/** The column this page writes beside the rows it gave back. It is never a
 * field and never part of what makes a row the same row, so rows that were
 * corrected in that file and in the first one are the same rows. */
export const REASON_COLUMN = 'Why it was not saved';
function withoutReasons<
  T extends { readonly headers: string[]; readonly rows: string[][] },
>(csv: T): T {
  const at = csv.headers.indexOf(REASON_COLUMN);
  if (at < 0 || csv.headers.length === 1) return csv;
  const without = (cells: string[]) => cells.filter((_, i) => i !== at);
  return {
    ...csv,
    headers: without(csv.headers),
    rows: csv.rows.map(without),
  };
}

/** What one read of a file may take, its worker's start included. */
export const FILE_READ_MS = 5_000;

export interface FileReadRequest {
  readonly bytes: Uint8Array;
  /** EXCEL-IN-1: the same file as the spreadsheet reader found it, and which
   * sheet and row of names the person chose. */
  readonly workbook?: { readonly tables: FileTables } & SheetChoice;
  readonly limits: Partial<CsvLimits>;
  readonly fields: readonly ImportField[];
  readonly choices?: readonly (string | null)[];
  /** Per column: the currency the person said its amounts are in. */
  readonly currencies?: readonly (string | null)[];
  /** IMPORT-BOOKS-1: the headings are values of one column. */
  readonly across?: Across;
  /** How the numbers are written, as the person said where it was unclear. */
  readonly style?: NumberStyle;
  /** The currency fields that take what the person said for all rows. */
  readonly filled?: readonly string[];
}
export interface FileRead {
  readonly headers: string[];
  readonly rows: string[][];
  readonly sha256: string;
  readonly profile: TableProfile;
  /** Where each row stood, when one line of the file is several rows. */
  readonly origins?: readonly {
    readonly row: number;
    readonly heading: string;
  }[];
  readonly notes: readonly string[];
  /** The sheets of a workbook, and which of them this is. */
  readonly chosen?: SheetsRead;
  /** Null until every column has a usable choice. */
  readonly plan: {
    readonly read: ReadRows;
    readonly amounts: readonly FileAmounts[];
    readonly repeated: readonly (readonly number[])[];
    /** The person has to say how the numbers are written. */
    readonly asksStyle: boolean;
  } | null;
}
type Answer =
  | { readonly read: FileRead }
  | {
      readonly refused: {
        readonly code: string;
        readonly message: string;
        readonly row: number;
        readonly column: number;
        readonly chosen?: SheetsRead;
      };
    };

/** The sheet or its row of names cannot be read; the person chooses again. */
export class SheetInputError extends RecordImportInputError {
  constructor(
    message: string,
    readonly chosen: SheetsRead | undefined,
  ) {
    super('import.sheet', message, 0, 0);
  }
}
export class FileReadExpired extends Error {}

/** The whole read: the CSV, its profile, and the plan for the chosen fields. */
export async function readRecordFile({
  bytes,
  workbook,
  limits,
  fields,
  choices,
  currencies: stated,
  across,
  style,
  filled,
}: FileReadRequest): Promise<Answer> {
  try {
    const sheet = workbook
      ? sheetRows(
          workbook.tables,
          workbook,
          across
            ? undefined
            : choices?.map(
                (id) => fields.find(({ fieldId }) => fieldId === id) ?? null,
              ),
        )
      : null;
    const file = sheet
      ? {
          headers: sheet.headers,
          rows: sheet.rows,
          sha256: createHash('sha256').update(bytes).digest('hex'),
        }
      : withoutReasons(await readImportCsv([bytes], limits));
    const wide = across ? spread(file.headers, file.rows, across) : null;
    const { sha256 } = file;
    const { headers, rows } = wide ?? file;
    if (limits.records && rows.length > limits.records)
      throw new RecordImportInputError(
        'import.tooManyRecords',
        'The file exceeds the data record limit.',
        0,
        0,
      );
    const said = {
      notes: [...(sheet?.notes ?? []), ...(wide?.notes ?? [])],
      ...(sheet && { origins: sheet.origins, chosen: sheet.chosen }),
      ...(wide && {
        origins: wide.origins.map((one) => ({
          ...one,
          row: sheet?.origins[one.row - 2]?.row ?? one.row,
        })),
      }),
    };
    const currencies = new Set(
      fields.flatMap((f) => (f.currency ? [f.currency] : [])),
    );
    // The profile's own currency only names sums the import never uses.
    const found = profileCsv(
      headers,
      rows,
      currencies.size === 1 ? [...currencies][0]! : 'XXX',
    );
    // A number of a workbook is a number: nobody has to say how it is written.
    const written: TableProfile =
      sheet && !wide
        ? {
            ...found,
            columns: found.columns.map((column, at) =>
              column.secret || !sheet.pointColumns.has(at)
                ? column
                : { ...column, numberStyle: 'dot' },
            ),
          }
        : found;
    // What the person said counts only where the file itself does not say it.
    const profile: TableProfile = style
      ? {
          ...written,
          columns: written.columns.map((column) =>
            column.secret ||
            (column.numberStyle && column.numberStyle !== 'ambiguous')
              ? column
              : { ...column, numberStyle: style },
          ),
        }
      : written;
    const chosen = chosenFields(fields, choices, headers.length);
    if (!chosen)
      return { read: { headers, rows, sha256, profile, ...said, plan: null } };
    const read = withProblems(
      readRows(headers, rows, profile, chosen, stated, new Set(filled)),
      wide ? [] : (sheet?.problems ?? []),
      headers,
    );
    return {
      read: {
        headers,
        rows,
        sha256,
        profile,
        ...said,
        plan: {
          read: wide?.stops.length
            ? { ...read, stops: [...wide.stops, ...read.stops] }
            : read,
          asksStyle: readsTwoWays(rows, profile, chosen),
          amounts: fileAmounts(headers, rows, profile, chosen, stated),
          repeated: repeatedRows(
            rows,
            [
              ...new Set(
                [...read.rows, ...read.refused.filter((r) => r.header)].map(
                  ({ row }) => row,
                ),
              ),
            ].sort((a, b) => a - b),
          ),
        },
      },
    };
  } catch (error) {
    if (error instanceof SheetRefusal)
      return {
        refused: {
          code: 'import.sheet',
          message: error.message,
          row: 0,
          column: 0,
          ...(error.chosen && { chosen: error.chosen }),
        },
      };
    if (!(error instanceof RecordImportInputError)) throw error;
    const { code, message, row, column } = error;
    return { refused: { code, message, row, column } };
  }
}

/** A cell that a workbook could not give as what its field is refuses its row,
 * whatever its words would have read as. */
function withProblems(
  read: ReadRows,
  problems: readonly CellProblem[],
  headers: readonly string[],
): ReadRows {
  if (!problems.length) return read;
  const out = new Set(read.leftOut.map(({ row }) => row));
  const own = problems.flatMap(({ at, column, reason }) =>
    out.has(at + 2) ? [] : [{ row: at + 2, header: headers[column]!, reason }],
  );
  const rows = new Set(own.map(({ row }) => row));
  const said = new Set(own.map(({ row, header }) => `${String(row)}:${header}`));
  return {
    ...read,
    rows: read.rows.filter(({ row }) => !rows.has(row)),
    refused: [
      ...read.refused.filter(
        ({ row, header }) => !said.has(`${String(row)}:${header ?? ''}`),
      ),
      ...own,
    ].sort((a, b) => a.row - b.row),
  };
}

/** So many files are read at once by one server; one more is told to try again. */
const FILES_AT_ONCE = 4;
let reading = 0;
export class FileReadBusy extends Error {}

/** {@link readRecordFile} in a worker that is ended when its time is up. */
export async function boundedFileRead(
  request: FileReadRequest,
  milliseconds = FILE_READ_MS,
): Promise<FileRead> {
  if (reading >= FILES_AT_ONCE) throw new FileReadBusy();
  reading++;
  try {
    return await readInWorker(request, milliseconds);
  } finally {
    reading--;
  }
}

async function readInWorker(
  request: FileReadRequest,
  milliseconds: number,
): Promise<FileRead> {
  const typescript = import.meta.url.endsWith('.ts');
  const module = new URL(
    './record-file-read-worker.' + (typescript ? 'ts' : 'js'),
    import.meta.url,
  );
  const options = {
    env: {},
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 2 },
    workerData: request,
  };
  // From source (tests, development) the worker needs the same loader the
  // process has; the built worker is plain JavaScript.
  const worker = typescript
    ? new Worker(
        `import(${JSON.stringify(
          pathToFileURL(createRequire(import.meta.url).resolve('tsx/esm/api'))
            .href,
        )}).then(({ register }) => { register(); return import(${JSON.stringify(module.href)}); })`,
        { ...options, eval: true },
      )
    : new Worker(module, options);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await new Promise<Answer>((resolve, reject) => {
      timer = setTimeout(() => reject(new FileReadExpired()), milliseconds);
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', () =>
        reject(new Error('The file reader ended without an answer.')),
      );
    });
    if ('refused' in answer) {
      const { code, message, row, column, chosen } = answer.refused;
      if (code === 'import.sheet') throw new SheetInputError(message, chosen);
      throw new RecordImportInputError(code, message, row, column);
    }
    return answer.read;
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}
