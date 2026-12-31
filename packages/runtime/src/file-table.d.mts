// Types of file-table.mjs, the one spreadsheet parser of the file-reading core.

export interface FileTableLimits {
  /** Bytes of the file itself (2 MiB). */
  readonly fileBytes: number;
  /** Sheets in a workbook, hidden ones included (5). */
  readonly sheets: number;
  /** The highest row number that holds a value (500). */
  readonly rows: number;
  /** The highest column number that holds a value (64). */
  readonly columns: number;
  /** Sum of the declared unpacked sizes of every ZIP part (50 MiB). */
  readonly unpackedBytes: number;
  /** ZIP parts (1000). */
  readonly zipEntries: number;
  /** Characters of one cell (32,767, Excel's own limit). */
  readonly cellCharacters: number;
}

export declare const FILE_TABLE_LIMITS: FileTableLimits;
export declare const CSV_CONTENT_TYPE: 'text/csv';
export declare const XLSX_CONTENT_TYPE: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type FileTableCell =
  | {
      readonly kind: 'empty';
      /**
       * Why a cell that is present in the file holds no value: a formula
       * whose file carries no cached result (it is never computed), a merged
       * cell other than the top-left one, or a spreadsheet error (`text`).
       */
      readonly note?: 'formulaWithoutValue' | 'merged' | 'error';
      readonly text?: string;
    }
  | { readonly kind: 'text'; readonly text: string }
  /**
   * XLSX: the stored IEEE double in shortest round-trip decimal form, never
   * the display text and never in exponent form. CSV: the cell exactly as
   * written ("12.50" stays "12.50"). `percent`: the cell is formatted as a
   * percentage and `text` is the stored fraction (15 % is "0.15"). `format`:
   * what the XLSX number format writes beside the digits ("USD", "kg", "in
   * thousands"). `written`: the CSV cell before its decimal comma was read.
   */
  | {
      readonly kind: 'number';
      readonly text: string;
      readonly percent?: true;
      readonly format?: string;
      readonly written?: string;
      /** XLSX: a format of zeros draws at least so many digits ("00123"). */
      readonly digits?: number;
    }
  /** yyyy-mm-dd, or yyyy-mm-ddThh:mm:ss when the cell holds a time of day. */
  | { readonly kind: 'date'; readonly iso: string }
  | { readonly kind: 'boolean'; readonly value: boolean };

export interface FileTableRow {
  /** The source row number (1-based); hidden and empty rows are absent. */
  readonly row: number;
  /** Index 0 is column A. A hidden column's cell is always `empty`. */
  readonly cells: readonly FileTableCell[];
}

/** One visible sheet (a CSV is one table named "Sheet1"). */
export interface FileTable {
  readonly sheet: string;
  /** 1-based position of the sheet in the workbook. */
  readonly sheetIndex: number;
  /** The header row's `row` number, or null when there is none to see. */
  readonly headerRow: number | null;
  readonly columnCount: number;
  readonly rows: readonly FileTableRow[];
  /** Hidden rows that hold cells, skipped. */
  readonly skippedRows: readonly number[];
  /** Hidden columns that hold cells (letters), skipped. */
  readonly skippedColumns: readonly string[];
  /** Row and column (from 1) of each value that a formula worked out. */
  readonly formulas?: readonly (readonly [number, number])[];
}

export interface FileTables {
  readonly format: 'csv' | 'xlsx';
  readonly contentType:
    | 'text/csv'
    | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  readonly tables: readonly FileTable[];
  /** Sheets not read: hidden, or not a sheet of cells (a chart sheet). */
  readonly skippedSheets: readonly {
    readonly sheet: string;
    readonly sheetIndex: number;
    readonly reason: 'hidden' | 'notCells';
  }[];
}

export type FileTableRefusalCode =
  | 'empty'
  | 'fileTooLarge'
  | 'tooManySheets'
  | 'tooManyRows'
  | 'tooManyColumns'
  | 'cellTooLong'
  | 'unpackedTooLarge'
  | 'tooManyParts'
  | 'macros'
  | 'encrypted'
  | 'legacyExcel'
  | 'encoding'
  | 'unsafeXml'
  | 'damaged';

export declare class FileTableRefusal extends Error {
  constructor(code: FileTableRefusalCode, message: string);
  readonly code: FileTableRefusalCode;
}

export declare function detectSpreadsheet(
  bytes: Uint8Array,
  declaredType: string | null | undefined,
  fileName: string | null | undefined,
): 'csv' | 'xlsx' | 'ole' | null;

export declare function readFileTables(
  bytes: Uint8Array,
  format: 'csv' | 'xlsx' | 'ole',
  limits?: FileTableLimits,
): FileTables;

export declare function checkFileSize(
  length: number,
  limits?: FileTableLimits,
): void;

export declare function columnName(index: number): string;
export declare function plainDecimal(value: number): string | null;
export declare function serialToIso(
  serial: number,
  date1904: boolean,
): string | null;

/** An opened ZIP package whose directory was checked; file-text.mjs reads Word by it. */
export interface ZipPackage {
  readonly entries: ReadonlyMap<
    string,
    {
      readonly name: string;
      readonly method: number;
      readonly compressed: number;
      readonly uncompressed: number;
      /** Where the part's own header stands in the file. */
      readonly local: number;
    }
  >;
}
export declare function zipDirectory(
  buffer: Uint8Array,
  limits: Pick<FileTableLimits, 'unpackedBytes' | 'zipEntries'> & {
    /** How many times larger a part over 1 MiB may unpack. No limit unless said. */
    readonly ratio?: number;
  },
): ZipPackage;
export declare function zipBytes(zip: ZipPackage, name: string): Buffer | null;
export declare function zipText(zip: ZipPackage, name: string): string | null;
export declare function relationships(
  zip: ZipPackage,
  part: string,
): Map<string, { readonly type: string; readonly target: string }>;
export declare function walkXml(
  xml: string,
  onOpen: (
    name: string,
    attrs: Readonly<Record<string, string>>,
    selfClosing: boolean,
    /** As written, with prefixes and with the names of namespaces. */
    raw: {
      readonly tag: string;
      readonly attributes: readonly (readonly [string, string])[];
    },
  ) => void,
  onClose: (name: string) => void,
  onText?: (text: string) => void,
): void;
export declare function packageKind(bytes: Uint8Array): 'word' | 'excel' | null;
