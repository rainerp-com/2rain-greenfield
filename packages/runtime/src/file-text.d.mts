// Types of file-text.mjs: the words of one file, with the place they stand in.

export type FileTextFormat = 'pdf' | 'word' | 'excel' | 'text' | 'picture';

/** Where a piece of text begins, as a person finds it again in the file. */
export interface FileTextPlace {
  /** PDF: the page. Word: the page as Word last laid it out, when it said. */
  readonly page: number | null;
  readonly sheet: string | null;
  /** Word: the heading the text stands under. */
  readonly heading: string | null;
  /**
   * Text and CSV: the first line. A sheet: the first row; the row of a later
   * line is this one plus the lines before it, because an empty or hidden row
   * keeps its empty line.
   */
  readonly line: number | null;
}

export interface FileTextPiece {
  readonly place: FileTextPlace;
  readonly text: string;
  /** False: read from a picture, or not every sign of it could be told. */
  readonly sure: boolean;
}

/** What of a file its text does not hold. Said to a person, never guessed. */
export interface FileTextGaps {
  /** Pages of a PDF (or 1, a photo) that show something and gave no words. */
  readonly unseenPages: readonly number[];
  /** Hidden sheets, rows, columns or words, which are left out. */
  readonly hidden: boolean;
  /** The file holds more than is kept; the end is missing. */
  readonly cut: boolean;
}

export interface FileText {
  readonly format: FileTextFormat;
  readonly pieces: readonly FileTextPiece[];
  readonly gaps: FileTextGaps;
}

export type FileTextRefusalCode =
  'unknown' | 'encrypted' | 'tooLarge' | 'damaged';

export declare class FileTextRefusal extends Error {
  constructor(code: FileTextRefusalCode, message: string);
  readonly code: FileTextRefusalCode;
}

export declare const FILE_TEXT_LIMITS: {
  readonly fileBytes: number;
  readonly characters: number;
  readonly pieceCharacters: number;
  readonly unpackedBytes: number;
};

export declare function detectFileText(
  bytes: Uint8Array,
  /** Its name or its content type; asked only where the bytes are a text. */
  kind?: string | null,
): FileTextFormat | null;

export declare function readWordText(bytes: Uint8Array): FileText;
export declare function readExcelText(bytes: Uint8Array): FileText;
export declare function readPlainText(bytes: Uint8Array): FileText;

/** Collects pieces up to the limits; every reader writes through it. */
export declare class FileTextPieces {
  readonly pieces: FileTextPiece[];
  cut: boolean;
  /** False once the file's limit is reached: the reader stops. */
  add(place: Partial<FileTextPlace>, text: string, sure?: boolean): boolean;
}
