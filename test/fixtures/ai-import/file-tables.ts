/**
 * AIM-1b: the AIM-0 corpus as `FileTable`s, for the profiler tests only.
 *
 * Reads each fixture's row data from the business module (not the bytes):
 * reading files is FILL's parser, which is not built. A CSV record becomes
 * text cells; a workbook cell becomes what FILL note section 4 says the
 * parser hands over — a number as its stored text, a date-formatted serial
 * as an ISO date, a formula as its cached value. PDF tables are AI-read
 * (AIM-2) and are not profiled here.
 */
import type {
  FileTable,
  FileTableCell,
} from '../../../packages/runtime/src/import-profile/file-table.js';
import { BUSINESSES } from './build.js';
import type { BusinessGold, TableGold } from './gold.js';
import type { XlsxCell } from './writers.js';

export interface CorpusTable {
  readonly business: string;
  readonly gold: TableGold;
  readonly table: FileTable;
}

const EPOCH_1900 = Date.UTC(1899, 11, 30);

function serialToIso(serial: string): string {
  const days = Number.parseInt(serial, 10);
  return new Date(EPOCH_1900 + days * 86_400_000).toISOString().slice(0, 10);
}

function workbookCell(cell: XlsxCell | undefined): FileTableCell {
  if (cell === null || cell === undefined || cell === '')
    return { kind: 'empty' };
  if (typeof cell === 'string') return { kind: 'text', text: cell };
  if ('f' in cell) return { kind: 'number', text: cell.v };
  if (cell.fmt === 'date') return { kind: 'date', iso: serialToIso(cell.n) };
  return { kind: 'number', text: cell.n };
}

function textCell(text: string): FileTableCell {
  return text === '' ? { kind: 'empty' } : { kind: 'text', text };
}

/** Every CSV and worksheet table of the corpus with its gold answer. */
export function corpusTables(): CorpusTable[] {
  const out: CorpusTable[] = [];
  for (const source of BUSINESSES) {
    const gold = source.gold as Omit<BusinessGold, 'schemaVersion' | 'files'>;
    for (const tableGold of gold.tables) {
      const file = source.files.find((entry) => entry.path === tableGold.file);
      if (file === undefined) continue;
      const { spec } = file;
      let table: FileTable | null = null;
      if (spec.format === 'csv') {
        table = {
          sheet: tableGold.file,
          headerRow: null,
          rows: spec.rows.map((cells, index) => ({
            row: index + 1,
            cells: cells.map(textCell),
          })),
        };
      } else if (spec.format === 'xlsx') {
        const sheet = spec.sheets.find(
          (entry) => entry.name === tableGold.sheet,
        );
        if (sheet === undefined) continue;
        table = {
          sheet: sheet.name,
          headerRow: null,
          rows: sheet.rows.map((cells, index) => ({
            row: index + 1,
            cells: cells.map(workbookCell),
          })),
        };
      }
      if (table !== null)
        out.push({ business: gold.business, gold: tableGold, table });
    }
  }
  return out;
}
