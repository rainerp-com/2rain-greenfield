import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { chosenFields, fileAmounts, profileCsv, readRows, readsTwoWays, repeatedRows, } from '../../runtime/src/import-profile/plan.js';
import { spread, } from '../../runtime/src/import-profile/pasted-table.js';
import { REASON_COLUMN } from '../../runtime/src/import-profile/sheet-table.js';
import { givenBackCell } from '../../runtime/src/report-csv-cell.js';
import { readImportCsv, RecordImportInputError, } from './record-import-csv.js';
/** The rows as they were before a file of them was given back. The column that
 * says why each was not saved is never a field and never part of what makes a
 * row the same row, so rows that were corrected in that file and in the first
 * one are the same rows. Words that were quoted there against a spreadsheet
 * are as they were, also when somebody deleted that column first. */
export { REASON_COLUMN };
function asWritten(csv) {
    const at = csv.headers.length > 1 ? csv.headers.indexOf(REASON_COLUMN) : -1;
    const before = (cells) => cells.filter((_, i) => i !== at).map(givenBackCell);
    return { ...csv, headers: before(csv.headers), rows: csv.rows.map(before) };
}
/** What one read of a file may take, its worker's start included. */
export const FILE_READ_MS = 5_000;
export class FileReadExpired extends Error {
}
/** The whole read: the CSV, its profile, and the plan for the chosen fields. */
export async function readRecordFile({ bytes, limits, fields, choices, currencies: stated, across, style, filled, }) {
    try {
        const file = asWritten(await readImportCsv([bytes], limits));
        const wide = across ? spread(file.headers, file.rows, across) : null;
        const { sha256 } = file;
        const { headers, rows } = wide ?? file;
        if (limits.records && rows.length > limits.records)
            throw new RecordImportInputError('import.tooManyRecords', 'The file exceeds the data record limit.', 0, 0);
        const said = {
            notes: wide?.notes ?? [],
            ...(wide && { origins: wide.origins }),
        };
        const currencies = new Set(fields.flatMap((f) => (f.currency ? [f.currency] : [])));
        // The profile's own currency only names sums the import never uses.
        const written = profileCsv(headers, rows, currencies.size === 1 ? [...currencies][0] : 'XXX');
        // What the person said counts only where the file itself does not say it.
        const profile = style
            ? {
                ...written,
                columns: written.columns.map((column) => column.secret ||
                    (column.numberStyle && column.numberStyle !== 'ambiguous')
                    ? column
                    : { ...column, numberStyle: style }),
            }
            : written;
        const chosen = chosenFields(fields, choices, headers.length);
        if (!chosen)
            return { read: { headers, rows, sha256, profile, ...said, plan: null } };
        const read = readRows(headers, rows, profile, chosen, stated, new Set(filled));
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
                    repeated: repeatedRows(rows, [
                        ...new Set([...read.rows, ...read.refused.filter((r) => r.header)].map(({ row }) => row)),
                    ].sort((a, b) => a - b)),
                },
            },
        };
    }
    catch (error) {
        if (!(error instanceof RecordImportInputError))
            throw error;
        const { code, message, row, column } = error;
        return { refused: { code, message, row, column } };
    }
}
/** So many files are read at once by one server; one more is told to try again. */
const FILES_AT_ONCE = 4;
let reading = 0;
export class FileReadBusy extends Error {
}
/** {@link readRecordFile} in a worker that is ended when its time is up. */
export async function boundedFileRead(request, milliseconds = FILE_READ_MS) {
    if (reading >= FILES_AT_ONCE)
        throw new FileReadBusy();
    reading++;
    try {
        return await readInWorker(request, milliseconds);
    }
    finally {
        reading--;
    }
}
async function readInWorker(request, milliseconds) {
    const typescript = import.meta.url.endsWith('.ts');
    const module = new URL('./record-file-read-worker.' + (typescript ? 'ts' : 'js'), import.meta.url);
    const options = {
        env: {},
        execArgv: [],
        resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 2 },
        workerData: request,
    };
    // From source (tests, development) the worker needs the same loader the
    // process has; the built worker is plain JavaScript.
    const worker = typescript
        ? new Worker(`import(${JSON.stringify(pathToFileURL(createRequire(import.meta.url).resolve('tsx/esm/api'))
            .href)}).then(({ register }) => { register(); return import(${JSON.stringify(module.href)}); })`, { ...options, eval: true })
        : new Worker(module, options);
    let timer;
    try {
        const answer = await new Promise((resolve, reject) => {
            timer = setTimeout(() => reject(new FileReadExpired()), milliseconds);
            worker.once('message', resolve);
            worker.once('error', reject);
            worker.once('exit', () => reject(new Error('The file reader ended without an answer.')));
        });
        if ('refused' in answer) {
            const { code, message, row, column } = answer.refused;
            throw new RecordImportInputError(code, message, row, column);
        }
        return answer.read;
    }
    finally {
        clearTimeout(timer);
        await worker.terminate();
    }
}
