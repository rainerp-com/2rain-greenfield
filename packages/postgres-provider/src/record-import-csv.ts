import { createHash } from 'node:crypto';

export const RECORD_IMPORT_PARSER = 'northstar.record-import.csv/v1';

export interface CsvLimits {
  readonly bytes: number;
  readonly records: number;
  readonly columns: number;
  readonly cellBytes: number;
}

export const CSV_LIMITS: CsvLimits = Object.freeze({
  bytes: 1024 * 1024,
  records: 200,
  columns: 64,
  cellBytes: 16 * 1024,
});

/** EXCEL-IN-1: what a job of many rows may ask for; its rows have no limit but
 * the bytes of the file. */
const MOST: Partial<CsvLimits> = {
  records: Number.MAX_SAFE_INTEGER,
  bytes: 16 * 1024 * 1024,
};

/** Record zero is the header. Both data record numbers and columns begin at one. */
export class RecordImportInputError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly row: number,
    readonly column: number,
    readonly fieldId?: string,
  ) {
    super(message);
    this.name = 'RecordImportInputError';
  }
}

/** Keep the original bytes for the scanner and the artifact. Bound the input as
 * it arrives, including an unterminated quoted field and a stream with no LF. */
export async function readImportCsv(
  source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
  smallerLimits: Partial<CsvLimits> = {},
): Promise<{
  bytes: Buffer;
  sha256: string;
  headers: string[];
  rows: string[][];
}> {
  const limits = { ...CSV_LIMITS };
  for (const key of Object.keys(limits) as (keyof CsvLimits)[]) {
    const value = smallerLimits[key] ?? limits[key];
    const most = MOST[key] ?? limits[key];
    if (!Number.isSafeInteger(value) || value < 1 || value > most)
      throw new RangeError('Invalid import limit for ' + key);
    limits[key] = value;
  }
  const original = Buffer.alloc(limits.bytes);
  const hash = createHash('sha256');
  const cell = Buffer.alloc(limits.cellBytes);
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const rows: string[][] = [];
  let headers: string[] | undefined;
  let fields: string[] = [];
  let size = 0;
  let count = 0;
  let state: 'plain' | 'quoted' | 'afterQuote' = 'plain';
  let afterCR = false;
  let recordStarted = false;

  const refuse = (code: string, message: string): never => {
    throw new RecordImportInputError(
      code,
      message,
      headers ? rows.length + 1 : 0,
      fields.length + 1,
    );
  };
  function append(byte: number) {
    if (count === cell.length)
      refuse('import.cellTooLarge', 'The cell exceeds the byte limit.');
    cell[count++] = byte;
  }
  function finishCell() {
    let value: string;
    try {
      value = decoder.decode(cell.subarray(0, count));
    } catch {
      return refuse('import.invalidUtf8', 'The cell contains invalid UTF-8.');
    }
    if (!headers && (!value.trim() || fields.includes(value)))
      refuse(
        'import.invalidHeader',
        'Each column needs a distinct nonblank header.',
      );
    fields.push(value);
    count = 0;
    state = 'plain';
  }
  function finishRecord() {
    finishCell();
    if (headers) {
      if (fields.length !== headers.length)
        refuse('import.columnCount', 'The record is missing a column.');
      rows.push(fields);
    } else {
      headers = fields;
    }
    fields = [];
    recordStarted = false;
  }
  function consume(byte: number) {
    if (afterCR) {
      if (byte !== 10) refuse('import.invalidNewline', 'Expected LF after CR.');
      afterCR = false;
      finishRecord();
      return;
    }
    if (headers && rows.length >= limits.records)
      refuse(
        'import.tooManyRecords',
        'The file exceeds the data record limit.',
      );
    recordStarted = true;
    if (state === 'quoted') {
      if (byte === 34) state = 'afterQuote';
      else append(byte);
    } else if (byte === 34) {
      if (state === 'afterQuote') append(34);
      else if (count)
        refuse(
          'import.invalidQuote',
          'A quoted field must start with a quote.',
        );
      state = 'quoted';
    } else if (byte === 44) {
      finishCell();
      if (fields.length >= limits.columns)
        refuse('import.tooManyColumns', 'The file exceeds the column limit.');
      if (headers && fields.length >= headers.length)
        refuse('import.columnCount', 'The record has an extra column.');
    } else if (byte === 13) {
      afterCR = true;
    } else if (byte === 10) {
      finishRecord();
    } else if (state === 'afterQuote') {
      refuse(
        'import.invalidQuote',
        'Expected a delimiter after the closing quote.',
      );
    } else {
      append(byte);
    }
  }

  function inQuotedField() {
    return state === 'quoted';
  }
  const bom = [0xef, 0xbb, 0xbf];
  let prefix = 0;
  for await (const chunk of source) {
    if (chunk.length > limits.bytes - size)
      refuse('import.fileTooLarge', 'The file exceeds the byte limit.');
    if (!chunk.length) continue;
    original.set(chunk, size);
    const copy = original.subarray(size, size + chunk.length);
    size += chunk.length;
    hash.update(copy);
    for (const byte of copy) {
      if (prefix < bom.length) {
        if (byte === bom[prefix]) {
          prefix++;
          continue;
        }
        for (let i = 0; i < prefix; i++) consume(bom[i]!);
        prefix = bom.length;
      }
      consume(byte);
    }
  }
  if (prefix < bom.length) for (let i = 0; i < prefix; i++) consume(bom[i]!);
  if (afterCR) refuse('import.invalidNewline', 'Expected LF after CR.');
  if (inQuotedField())
    refuse('import.invalidQuote', 'The quoted field is unfinished.');
  if (recordStarted) finishRecord();
  if (!headers || !rows.length)
    return refuse(
      'import.emptyFile',
      'Supply a header and at least one data record.',
    );
  return {
    bytes: original.subarray(0, size),
    sha256: hash.digest('hex'),
    headers,
    rows,
  };
}
