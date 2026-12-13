// AIM-1b: the ONE place the import profiler names the parsed-table shape.
//
// FILL-FROM-FILE note section 4 (origin/packet/FILL-FROM-FILE-1-DESIGN,
// docs/design-notes/FILL-FROM-FILE.md:137-149) defines a `FileTable` as
// (sheet, header row, typed cells), produced by code in FILL s2a's parser
// worker: a numeric cell is the stored value in shortest round-trip text,
// a date cell an ISO date, a formula its cached value, hidden rows skipped.
// FILL s2a is not built on any branch yet, so this file states that shape
// and nothing else. When s2a lands, this file becomes a re-export of s2a's
// type (plus, only if the shapes differ, one adapter here); no other file in
// import-profile/ may name a cell kind or a row layout of its own.

export type FileTableCell =
  | { readonly kind: 'empty' }
  | { readonly kind: 'text'; readonly text: string }
  /** The stored value in shortest round-trip form (XLSX) or the cell text (CSV). */
  | { readonly kind: 'number'; readonly text: string }
  /** A workbook date serial already converted to an ISO date (yyyy-mm-dd). */
  | { readonly kind: 'date'; readonly iso: string }
  | { readonly kind: 'boolean'; readonly value: boolean };

export interface FileTableRow {
  /** The source row number (1-based); hidden rows are absent, so gaps occur. */
  readonly row: number;
  readonly cells: readonly FileTableCell[];
}

export interface FileTable {
  readonly sheet: string;
  /** The header row's `row` number when the parser knows it; null = detect. */
  readonly headerRow: number | null;
  readonly rows: readonly FileTableRow[];
}

/** FILL note section 4 limits per sheet; the profiler stays inside them (AI-IMPORT amendment 6). */
export const FILE_TABLE_LIMITS = Object.freeze({ rows: 500, columns: 64 });

/** The cell as the profiler reads it: one text form per kind. */
export function cellText(cell: FileTableCell | undefined): string {
  if (cell === undefined) return '';
  switch (cell.kind) {
    case 'empty':
      return '';
    case 'text':
      return cell.text.trim();
    case 'number':
      return cell.text.trim();
    case 'date':
      return cell.iso;
    case 'boolean':
      return cell.value ? 'true' : 'false';
  }
}
