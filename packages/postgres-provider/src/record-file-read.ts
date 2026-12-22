import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import {
  chosenFields,
  fileAmounts,
  profileCsv,
  readRows,
  repeatedRows,
  type FileAmounts,
  type ImportField,
  type ReadRows,
} from '../../runtime/src/import-profile/plan.js';
import type { TableProfile } from '../../runtime/src/import-profile/profile.js';
import {
  readImportCsv,
  RecordImportInputError,
  type CsvLimits,
} from './record-import-csv.js';

/** What one read of a file may take, its worker's start included. */
export const FILE_READ_MS = 5_000;

export interface FileReadRequest {
  readonly bytes: Uint8Array;
  readonly limits: Partial<CsvLimits>;
  readonly fields: readonly ImportField[];
  readonly choices?: readonly (string | null)[];
}
export interface FileRead {
  readonly headers: string[];
  readonly rows: string[][];
  readonly profile: TableProfile;
  /** Null until every column has a usable choice. */
  readonly plan: {
    readonly read: ReadRows;
    readonly amounts: readonly FileAmounts[];
    readonly repeated: readonly (readonly number[])[];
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
      };
    };

export class FileReadExpired extends Error {}

/** The whole read: the CSV, its profile, and the plan for the chosen fields. */
export async function readRecordFile({
  bytes,
  limits,
  fields,
  choices,
}: FileReadRequest): Promise<Answer> {
  try {
    const { headers, rows } = await readImportCsv([bytes], limits);
    const currencies = new Set(
      fields.flatMap((f) => (f.currency ? [f.currency] : [])),
    );
    // The profile's own currency only names sums the import never uses.
    const profile = profileCsv(
      headers,
      rows,
      currencies.size === 1 ? [...currencies][0]! : 'XXX',
    );
    const chosen = chosenFields(fields, choices, headers.length);
    if (!chosen) return { read: { headers, rows, profile, plan: null } };
    const read = readRows(headers, rows, profile, chosen);
    return {
      read: {
        headers,
        rows,
        profile,
        plan: {
          read,
          amounts: fileAmounts(headers, rows, profile, chosen),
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
    if (!(error instanceof RecordImportInputError)) throw error;
    const { code, message, row, column } = error;
    return { refused: { code, message, row, column } };
  }
}

/** {@link readRecordFile} in a worker that is ended when its time is up. */
export async function boundedFileRead(
  request: FileReadRequest,
  milliseconds = FILE_READ_MS,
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
      const { code, message, row, column } = answer.refused;
      throw new RecordImportInputError(code, message, row, column);
    }
    return answer.read;
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}
