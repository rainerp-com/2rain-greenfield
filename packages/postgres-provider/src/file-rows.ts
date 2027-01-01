/**
 * EXCEL-IN-1: a file of any number of rows, read once and planned, off the
 * thread that answers everybody else (`file-rows-worker.ts`). No database, no
 * environment, no network; a workbook is parsed by the one reader in its own
 * bounded process (`readSpreadsheet`). What comes out is handed on a few
 * hundred rows at a time, so that nobody waits for a whole file.
 */
import type { AbsentInput } from '../../canonical-model/src/parts-away-schema.js';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

import { canonicalize } from '@north-star/canonical-model';
import { FILE_TABLE_LIMITS } from '@north-star/runtime/file-table';
import {
  add,
  type ExactDecimal,
  type ImportField,
} from '../../runtime/src/import-profile/plan.js';
import {
  fileAmounts,
  profileCsv,
  readRows,
  repeatedRows,
  toDecimalString,
  ZERO,
} from '../../runtime/src/import-profile/plan.js';
import {
  spread,
  type Across,
} from '../../runtime/src/import-profile/pasted-table.js';
import {
  isTotalLabel,
  type ColumnProfile,
} from '../../runtime/src/import-profile/profile.js';
import {
  keptCell,
  namesIn,
  sheetRows,
  type ColumnAsk,
  type ColumnReads,
  type KeptRow,
  type KeptSheet,
} from '../../runtime/src/import-profile/sheet-table.js';
import { FileReadRefusal } from '../../runtime/src/file-read.js';
import { heldText } from '../../runtime/src/statement-file/ofx.js';
import type {
  FileJoined,
  FileRowsApart,
  FileWordsMean,
} from '../../runtime/src/record-file-import.js';
import {
  negated,
  parseStoredNumber,
} from '../../runtime/src/import-profile/exact-decimal.js';
import { readSpreadsheet } from './file-intake.js';
import { readImportCsv } from './record-import-csv.js';
import { comparedAs, foldedKey, type KeyColumn } from './row-matches.js';
import { sideColumn, twoSided, type Sides } from './two-sided-amount.js';

/** What protects the server, and never how many rows: the bytes of a file and
 * what they unpack to. 50,000 rows of 20 cells are 6 MB, 44 MB unpacked. */
export const FILE_ROWS_LIMITS = Object.freeze({
  bytes: 16 * 1024 * 1024,
  unpackedBytes: 192 * 1024 * 1024,
  cellBytes: 8 * 1024,
});
const WORKBOOK = {
  ...FILE_TABLE_LIMITS,
  fileBytes: FILE_ROWS_LIMITS.bytes,
  unpackedBytes: FILE_ROWS_LIMITS.unpackedBytes,
  sheets: 50,
  // The last row a spreadsheet has.
  rows: 1_048_576,
};

export type FileFormat = 'csv' | 'xlsx' | 'ole';
export interface OpenedFile {
  readonly sha256: string;
  readonly sheets: readonly KeptSheet[];
  readonly hiddenSheets: number;
  readonly rows: readonly (KeptRow & { readonly sheet: number })[];
}
/** The file as it stands, nothing of it understood yet. */
export async function openedFile(
  bytes: Uint8Array,
  format: FileFormat,
  /** BANK-LINES-1: a CSV as a sheet of cells: rows above the heading, no heading
   * at all, or other separators, none of which an import of records takes. */
  asSheet = false,
): Promise<OpenedFile> {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (format === 'csv' && !asSheet) {
    // As it stands: `sheetRows` unquotes a file that was given back.
    const { headers, rows } = await readImportCsv([bytes], {
      bytes: FILE_ROWS_LIMITS.bytes,
      records: Number.MAX_SAFE_INTEGER,
      cellBytes: FILE_ROWS_LIMITS.cellBytes,
    });
    return {
      sha256,
      hiddenSheets: 0,
      sheets: [
        {
          sheet: 1,
          name: '',
          headerRow: 1,
          rows: rows.length,
          hiddenRows: 0,
          hiddenColumns: [],
        },
      ],
      rows: [headers, ...rows].map((cells, at) => ({
        sheet: 1,
        row: at + 1,
        cells,
      })),
    };
  }
  const marked = asSheet && format === 'csv' ? heldText(bytes) : null;
  if (marked !== null) {
    // No table: its text is held in pieces, and put together again by who
    // reads it. A piece never cuts a character in two.
    const rows = (
      marked.replaceAll('\u0000', '').match(/[\s\S]{1,2000}/gu) ?? []
    ).map((piece, at) => ({ sheet: 1, row: at + 1, cells: [piece] }));
    return {
      sha256,
      hiddenSheets: 0,
      sheets: [
        {
          sheet: 1,
          name: 'Text',
          headerRow: 1,
          rows: rows.length,
          hiddenRows: 0,
          hiddenColumns: [],
        },
      ],
      rows,
    };
  }
  const { tables, skippedSheets } = await readSpreadsheet(
    Buffer.from(bytes),
    format,
    undefined,
    WORKBOOK,
  );
  const sheets = tables.map((table) => {
    const formulas = new Map<number, number[]>();
    for (const [row, column] of table.formulas ?? [])
      formulas.set(row, [...(formulas.get(row) ?? []), column - 1]);
    const rows = table.rows.map(({ row, cells }) => ({
      sheet: table.sheetIndex,
      row,
      cells: cells.map(keptCell),
      ...(formulas.has(row) && { formulas: formulas.get(row)! }),
    }));
    return {
      rows,
      kept: {
        sheet: table.sheetIndex,
        name: table.sheet,
        headerRow: namesIn(rows),
        rows: rows.length,
        hiddenRows: table.skippedRows.length,
        hiddenColumns: table.skippedColumns,
      },
    };
  });
  const some = sheets.filter(({ rows }) => rows.length > 0);
  if (!some.length)
    throw new FileReadRefusal(
      422,
      'This workbook has no sheet with rows that can be read. A hidden sheet is not read: show it in your spreadsheet first.',
    );
  return {
    sha256,
    hiddenSheets: skippedSheets.length,
    sheets: some.map(({ kept }) => kept),
    rows: some.flatMap(({ rows }) => rows),
  };
}

export interface PlanRequest {
  readonly sheet: Pick<
    KeptSheet,
    'name' | 'headerRow' | 'hiddenRows' | 'hiddenColumns'
  > & { readonly sheets: number };
  readonly fields: readonly ImportField[];
  /** One for each column; none: the columns are only looked at. */
  readonly choices?: readonly (string | null)[];
  readonly currencies?: readonly (string | null)[];
  readonly reads?: readonly (ColumnReads | null)[];
  readonly filled?: readonly string[];
  /** PARTS-1: what is not there on these records and their lines. */
  readonly absent?: readonly AbsentInput[];
  readonly across?: Across;
  /** An amount that stands in one of two columns. */
  readonly sides?: Sides;
  /** What makes two rows the same, by field. */
  readonly keyed?: readonly (Pick<KeyColumn, 'as'> & {
    readonly column: string;
  })[];
  /** Rows of one key are one record; these fields are on its lines. */
  readonly lineFields?: readonly string[];
  /** BOOKS-IN-1: a column whose value stands on one row of a record. On more it is
   * asked about by name; that its rows stand apart says nothing then. */
  readonly once?: string;
  /** What a word of the file stands for here, by field: said once for each. An
   * empty one was asked and not answered. */
  readonly means?: FileWordsMean;
  /** The columns whose different words are wanted, as they stand. */
  readonly wordsOf?: readonly string[];
  /** Fields that are different on every record; `folded`: capitals do not count. */
  readonly unique?: readonly {
    readonly fieldId: string;
    readonly folded: boolean;
  }[];
  readonly repeats?: 'each' | 'one';
  /** What a person said of records whose rows may be there twice. */
  readonly joined?: FileJoined;
  /** The columns whose sum a person typed. */
  readonly totals?: readonly string[];
}
/** A row, or the rows of one record, as the job keeps it. */
export interface PlannedRow {
  readonly row: number;
  /** One for each column that has a field, as the create reads it. */
  readonly cells: readonly string[];
  readonly words: readonly string[];
  /** The heading it came from, where one line is several rows. */
  readonly heading?: string;
}
export interface PlannedRecord {
  readonly rows: readonly PlannedRow[];
  /** By its content, or by its key: what gives the record its ID. */
  readonly content: string;
  /** Which of the same it is, from 1. */
  readonly same: number;
  /** Why it stays out; none: it goes on to its check. */
  readonly why?: string;
  /** What its step said of it when it read the whole list. */
  readonly told?: Readonly<Record<string, string>>;
}
export interface PlanHead {
  readonly headers: readonly string[];
  /** Where each of them goes, and in which currency, if that is not as asked:
   * two columns became one. */
  readonly choices?: readonly (string | null)[];
  readonly currencies?: readonly (string | null)[];
  readonly notes: readonly string[];
  /** Questions; nothing goes on until each has its answer. */
  readonly asks: readonly ColumnAsk[];
  /** Rows that are the same in every cell: how many, and the first of them. */
  readonly repeated: {
    readonly groups: number;
    readonly some: readonly (readonly number[])[];
  };
  /** Records of several rows that stand apart, or of which some are the same. */
  readonly apart: FileRowsApart;
  /** Words of a list of choices that none of them is called; and those that were
   * wanted. Each once, with the first row that has it. */
  readonly words?: readonly FileWordsOf[];
  readonly stops: readonly string[];
  readonly leftOut: readonly { readonly row: number; readonly kind: string }[];
  readonly leftOutCount: number;
  readonly count: number;
  readonly columns: readonly (Pick<ColumnProfile, 'name'> & {
    readonly profile: ColumnProfile;
  })[];
  /** Sums of the columns that were asked for, and the first row without one. */
  readonly sums: Readonly<
    Record<string, { readonly sum: string; readonly without?: number }>
  >;
}
export interface FileWordsOf {
  readonly fieldId: string;
  readonly words: readonly { readonly word: string; readonly row: number }[];
}
export interface PlannedFile {
  readonly head: PlanHead;
  readonly records: readonly PlannedRecord[];
}
const NAMED = 50;
/** So many different words of one column are asked about. */
const WORDS = 2000;
/** So many records that somebody called one are named by their rows. */
const JOINED_NAMED = 12;
const rowsInWords = (rows: readonly number[]): string =>
  rows.length > 20
    ? `${rows.slice(0, 20).join(', ')} and ${String(rows.length - 20)} more`
    : `${rows.slice(0, -1).join(', ')} and ${String(rows.at(-1))}`;
/** Which records were asked about, and of which rows: where a column goes
 * elsewhere and they come out otherwise, the answers are for others. */
const apartMark = (found: readonly (readonly (number | boolean)[])[]) =>
  createHash('sha256').update(JSON.stringify(found)).digest('hex').slice(0, 32);

/** Which rows are left when a record was written more than once: one part of a
 * list that is the same part several times over, else one of each. Two equal
 * lines inside such a part stay two. */
export function onceOf(rows: readonly string[]): readonly number[] {
  for (let part = 1; part <= rows.length / 2; part++)
    if (
      rows.length % part === 0 &&
      rows.every((row, at) => row === rows[at % part])
    )
      return Array.from({ length: part }, (_, at) => at);
  const times = new Map<string, number>();
  for (const row of rows) times.set(row, (times.get(row) ?? 0) + 1);
  const common = (a: number, b: number): number => (b ? common(b, a % b) : a);
  const share = [...times.values()].reduce(common);
  const had = new Map<string, number>();
  return rows.flatMap((row, at) => {
    const now = (had.get(row) ?? 0) + 1;
    had.set(row, now);
    return now <= (share > 1 ? times.get(row)! / share : 1) ? [at] : [];
  });
}

/** What a row says, whatever the order of its columns: what it is known by
 * where nothing else tells two rows apart. */
export const fileRowContent = (
  headers: readonly string[],
  words: readonly string[],
): string =>
  canonicalize(
    headers
      .map((header, at) => [header, words[at]!])
      .sort(([a], [b]) => (a! < b! ? -1 : 1)),
  );

/** Everything about the rows that needs no record: what each cell is, which
 * rows are wrong by themselves or beside another one, and which belong
 * together. */
export function plannedFile(
  request: PlanRequest,
  kept: readonly KeptRow[],
): PlannedFile {
  const { fields, across } = request;
  const byId = new Map(fields.map((field) => [field.fieldId, field]));
  const read = sheetRows(
    request.sheet,
    kept,
    across
      ? undefined
      : request.choices?.map((id) =>
          id === null ? null : (byId.get(id) ?? null),
        ),
    request.reads,
  );
  const wordsFound = across ? [] : wordsIn(request, read, byId);
  const meant = across ? read : withWords(request, read);
  // The list's own totals are of the columns as they stand, before two of them
  // become one amount.
  const own =
    request.sides && request.choices && !read.asks.length
      ? ownTotals(read, meant)
      : { of: meant, at: null, leftOut: [], stops: [] };
  const sided =
    request.sides && request.choices && !read.asks.length
      ? twoSided(
          own.of,
          request.choices,
          request.currencies,
          request.sides,
          byId,
        )
      : null;
  const seat = (index: number) => own.at?.[index] ?? index;
  const choices = sided?.choices ?? request.choices;
  const currencies = sided?.currencies ?? request.currencies;
  const wide = across ? spread(read.headers, read.rows, across) : null;
  const headers = sided?.headers ?? wide?.headers ?? read.headers;
  const rows = sided?.rows ?? wide?.rows ?? meant.rows;
  const words = sided?.words ?? wide?.rows ?? read.words;
  const placeOf = (row: number) =>
    read.places[
      sided
        ? seat(sided.origins[row - 2]!.at)
        : wide
          ? wide.origins[row - 2]!.row - 2
          : row - 2
    ]!;
  const headingOf = (row: number) => (sided ?? wide)?.origins[row - 2]!.heading;
  const profile = profileCsv(headers, rows, 'XXX');
  const chosen = choices?.map((id) =>
    id === null ? null : (byId.get(id) ?? null),
  );
  const empty = {
    headers,
    ...(sided && { choices: sided.choices, currencies: sided.currencies }),
    notes: [...read.notes, ...(wide?.notes ?? []), ...(sided?.notes ?? [])],
    asks: read.asks,
    repeated: { groups: 0, some: [] },
    apart: { count: 0, some: [] },
    ...(wordsFound.length && { words: wordsFound }),
    stops: [...own.stops, ...(sided?.stops ?? wide?.stops ?? [])],
    leftOut: [],
    leftOutCount: 0,
    count: 0,
    columns: profile.columns.map((column) => ({
      name: column.name,
      profile: column,
    })),
    sums: {},
  };
  if (!chosen || chosen.length !== headers.length || read.asks.length)
    return { head: empty, records: [] };
  // Every number is written one way by now.
  const keys = (request.keyed ?? []).map(({ column }) =>
    chosen.findIndex((field) => field?.fieldId === column),
  );
  /** A row that says which record it is, and is not called a total, is none. */
  const named = (row: number) =>
    keys.length > 0 &&
    keys.every((at) => rows[row - 2]![at]?.trim()) &&
    !isTotalLabel(rows[row - 2]!.find((cell) => cell.trim()) ?? '');
  const plain = {
    ...profile,
    badRows: profile.badRows.filter(
      ({ row, reason }) => reason !== 'possibleTotalRow' || !named(row),
    ),
    columns: profile.columns.map((column, at) =>
      column.secret || !chosen[at] || wide
        ? column
        : { ...column, numberStyle: 'dot' as const },
    ),
  };
  const good = readRows(
    headers,
    rows,
    plain,
    chosen,
    currencies,
    new Set(request.filled),
    request.absent,
  );
  const out = new Set(good.leftOut.map(({ row }) => row));
  const why = new Map<number, string[]>();
  const refuse = (row: number, header: string | null, reason: string) =>
    why.set(row, [
      ...(why.get(row) ?? []),
      header ? `${header}: ${reason}` : reason,
    ]);
  const said = new Set<string>();
  if (!wide)
    for (const { at, column, reason } of (sided ?? read).problems)
      if (!out.has(at + 2)) {
        said.add(`${String(at)}:${String(column)}`);
        refuse(at + 2, headers[column]!, reason);
      }
  for (const { row, header, reason } of good.refused)
    if (
      !said.has(`${String(row - 2)}:${String(headers.indexOf(header ?? ''))}`)
    )
      refuse(row, header, reason);
  const cellsOf = new Map(good.rows.map(({ row, cells }) => [row, cells]));
  const data = rows.flatMap((_, at) => (out.has(at + 2) ? [] : [at + 2]));
  const lined = new Set(request.lineFields);
  const keyed = request.keyed?.map(({ column, as }) => ({
    at: chosen.findIndex((field) => field?.fieldId === column),
    column,
    as,
  }));

  // The same value where each record has its own: the later one is refused.
  if (!request.lineFields)
    for (const { fieldId, folded } of request.unique ?? []) {
      const at = chosen.findIndex((field) => field?.fieldId === fieldId);
      const first = new Map<string, number>();
      if (at < 0 || keyed?.some((one) => one.column === fieldId)) continue;
      for (const row of data) {
        const value = cellsOf.get(row)?.[at]?.trim();
        if (!value) continue;
        const same = folded ? foldedKey(value) : value;
        const other = first.get(same);
        if (other === undefined) first.set(same, row);
        else
          refuse(
            row,
            headers[at]!,
            `Row ${String(placeOf(other))} has “${value.slice(0, 40)}” too, and it must be different on each.`,
          );
      }
    }

  const saidOnce = currencies?.find((code) => code);
  const groups: { key: string | null; rows: number[] }[] = [];
  const firstOf = new Map<string, { key: string | null; rows: number[] }>();
  for (const row of data) {
    const cells = cellsOf.get(row) ?? rows[row - 2]!;
    const parts = keyed?.map(({ at, as }) =>
      // No column has it: the currency that was said for all of them.
      at < 0
        ? (saidOnce ?? '')
        : chosen[at]?.linkTo
          ? foldedKey(cells[at]!)
          : comparedAs(as, cells[at]!),
    );
    const gap = parts?.findIndex((part) => part === '') ?? -1;
    if (gap >= 0 && !why.has(row))
      refuse(
        row,
        headers[keyed![gap]!.at] ?? null,
        'Without it nobody can tell whether this row is there already.',
      );
    const key = parts && gap < 0 ? JSON.stringify(parts) : null;
    const before = key === null ? undefined : firstOf.get(key);
    if (before && request.lineFields) before.rows.push(row);
    else {
      const group = { key, rows: [row] };
      groups.push(group);
      if (key !== null && !before) firstOf.set(key, group);
      else if (before && !why.has(row))
        refuse(
          row,
          null,
          `The same ${keyed!.map(({ at }) => headers[at]!).join(' and ')} as row ${String(placeOf(before.rows[0]!))}. One of the two is too many.`,
        );
    }
  }
  // What the record itself says stands on each of its rows, or on the first.
  if (request.lineFields)
    for (const group of groups)
      for (const [at, field] of chosen.entries()) {
        if (!field || lined.has(field.fieldId) || group.rows.length < 2)
          continue;
        const first = cellsOf.get(group.rows[0]!)?.[at];
        if (first === undefined) continue;
        const other = group.rows.find((row) => {
          const cell = cellsOf.get(row)?.[at];
          return (
            cell !== undefined &&
            cell !== '' &&
            (field.linkTo || field.kind === 'textFieldType'
              ? foldedKey(cell) !== foldedKey(first)
              : cell !== first)
          );
        });
        if (other !== undefined)
          refuse(
            other,
            headers[at]!,
            `Rows ${String(placeOf(group.rows[0]!))} and ${String(placeOf(other))} belong to one record and say two different things.`,
          );
      }

  // One key brings rows together wherever they stand. Where they stand apart, or
  // some of them are the same, two lists may be pasted under each other: then the
  // person says whether it is one record, and without a word it stays out.
  const apart: Apart[] = [];
  const nameOf = (row: number) =>
    keyed!
      .map(({ at }) => cellsOf.get(row)?.[at] ?? '')
      .join(', ')
      .slice(0, 100);
  const joined: string[] = [];
  const twice = new Map<number, number>();
  const staysOut = new Map<number, string>();
  if (request.lineFields && request.once !== undefined)
    onceEach(
      { ...request, once: request.once },
      {
        chosen,
        headers,
        groups,
        why,
        placeOf,
        // As the file has it: two accounts of it may go to one of ours.
        wordOf: (row, column) => (words[row - 2]![column] ?? '').trim(),
        cellOf: (row, column) => cellsOf.get(row)?.[column] ?? '',
      },
      { apart, joined, twice, staysOut },
    );
  else if (request.lineFields) {
    const at = new Map(data.map((row, place) => [row, place]));
    const saysOf = (row: number) =>
      JSON.stringify(
        chosen.map((field, column) =>
          field ? (cellsOf.get(row)?.[column] ?? '').trim() : '',
        ),
      );
    const found: { group: (typeof groups)[number]; says: string[] }[] = [];
    for (const group of groups) {
      const { rows: own } = group;
      if (own.length < 2 || own.some((row) => why.has(row))) continue;
      const says = own.map(saysOf);
      const same = new Set(says).size < says.length;
      const together = own.every(
        (row, next) =>
          next === 0 || at.get(row)! === at.get(own[next - 1]!)! + 1,
      );
      if (together && !same) continue;
      apart.push({ rows: own, same, name: nameOf(own[0]!) });
      found.push({ group, says });
    }
    for (const [index, { group, says }] of found.entries()) {
      const { rows: own } = group;
      const { same } = apart[index]!;
      const answer =
        request.joined?.rows?.[String(placeOf(own[0]!))] ??
        request.joined?.all ??
        'out';
      const places = [...new Set(own.map(placeOf))].join(', ');
      if (answer === 'one') {
        joined.push(
          `Rows ${rowsInWords([...new Set(own.map(placeOf))])} count as one record.`,
        );
        continue;
      }
      if (answer === 'twice' && same) {
        const once = new Set(onceOf(says));
        const first = new Map(
          [...once].map((place) => [says[place]!, own[place]!]),
        );
        for (const [place, row] of own.entries())
          if (!once.has(place)) twice.set(row, first.get(says[place]!)!);
        group.rows = own.filter((_, place) => once.has(place));
      } else
        staysOut.set(
          own[0]!,
          answer === 'twice'
            ? `Rows ${places} have the same ${keyed!.map(({ at: column }) => headers[column]!).join(' and ')}, and none of them is there twice. So it was not written twice: say that they are one record, or tell them apart in the file.`
            : `Rows ${places} have the same ${keyed!.map(({ at: column }) => headers[column]!).join(' and ')} and ${same ? 'some of them are the same' : 'do not stand together'}. Nobody said whether they are one record or it was written twice, so it stays out.`,
        );
    }
  }

  // Rows that are the same in every cell are asked about where no key tells.
  const alike = keyed
    ? []
    : repeatedRows(
        words,
        data.filter((row) => !why.has(row)),
      );
  const copies = new Map<number, number>();
  if (request.repeats === 'one')
    for (const [first, ...more] of alike)
      for (const row of more) copies.set(row, first!);
  const seen = new Map<string, number>();
  const records = groups
    .filter(({ rows: own }) => !copies.has(own[0]!))
    .map(({ key, rows: own }): PlannedRecord => {
      const content = key ?? fileRowContent(headers, words[own[0]! - 2]!);
      const same = key === null ? (seen.get(content) ?? 0) + 1 : 1;
      if (key === null) seen.set(content, same);
      const whole = staysOut.get(own[0]!);
      const reasons = [
        ...(whole === undefined ? [] : [whole]),
        ...own.flatMap((row) =>
          (why.get(row) ?? []).map((reason) =>
            own.length > 1 ? `Row ${String(placeOf(row))}, ${reason}` : reason,
          ),
        ),
      ];
      return {
        content,
        same,
        rows: own.map((row) => ({
          row: placeOf(row),
          cells: cellsOf.get(row) ?? [],
          words: words[row - 2]!,
          ...((sided ?? wide) && { heading: headingOf(row)! }),
        })),
        ...(reasons.length && { why: reasons.join(' ').slice(0, 1900) }),
      };
    });
  const amounts = fileAmounts(headers, rows, plain, chosen, currencies);
  const sideAt = chosen.findIndex(
    (field) => field && field.fieldId === request.sides?.side,
  );
  // What was written twice counts once, as it comes in.
  const once = data.filter((row) => !twice.has(row));
  const sums = Object.fromEntries(
    (request.totals ?? []).map((column) => {
      // A side of an amount is added up by itself.
      const side = request.sides
        ? ([0, 1] as const).find(
            (which) => sideColumn(request.sides!, which) === column,
          )
        : undefined;
      const cells = amounts.find(
        ({ fieldId }) =>
          fieldId === (side === undefined ? column : request.sides!.amount),
      )?.rows;
      const option = chosen[sideAt]?.options?.[side ?? 0];
      const counted =
        side === undefined
          ? once
          : once.filter((row) =>
              [option?.label, option?.optionId].some(
                (one) =>
                  one?.toLowerCase() ===
                  (cellsOf.get(row) ?? rows[row - 2]!)[sideAt]
                    ?.trim()
                    .toLowerCase(),
              ),
            );
      const without = counted.find((row) => !cells?.get(row));
      const sum = counted.reduce<ExactDecimal>(
        (all, row) => add(all, cells?.get(row)?.value ?? ZERO),
        ZERO,
      );
      return [
        column,
        {
          sum: toDecimalString(sum),
          ...(without !== undefined && { without: placeOf(without) }),
        },
      ];
    }),
  );
  const leftOut = [
    ...good.leftOut.map(({ row, kind }) => ({ row: placeOf(row), kind })),
    ...own.leftOut,
    ...(sided?.none ?? []).map((at) => ({
      row: read.places[seat(at)]!,
      kind: 'nothing on either side',
    })),
    ...[...copies, ...twice].map(([row, first]) => ({
      row: placeOf(row),
      kind: `the same as row ${String(placeOf(first))}`,
    })),
  ].sort((a, b) => a.row - b.row);
  return {
    head: {
      ...empty,
      stops: [
        ...new Set([
          ...empty.stops,
          // As the spreadsheet counts them.
          ...good.stops.map((stop) =>
            stop.replace(
              /^Row (\d+)/u,
              (_, row: string) => `Row ${String(placeOf(Number(row)))}`,
            ),
          ),
        ]),
      ],
      repeated: {
        groups: alike.length,
        some: alike.slice(0, 20).map((group) => group.map(placeOf)),
      },
      // Whoever says yes reads which rows somebody called one record: their
      // amounts are all in it.
      ...(joined.length && {
        notes: [
          ...empty.notes,
          `${joined
            .slice(0, JOINED_NAMED)
            .join(
              ' ',
            )}${joined.length > JOINED_NAMED ? ` And ${String(joined.length - JOINED_NAMED)} more that were asked about.` : ''}`,
        ],
      }),
      apart: {
        count: apart.length,
        of: apartMark(
          apart.map(({ rows: own, same }) => [same, ...own.map(placeOf)]),
        ),
        ...(request.once !== undefined && {
          within: byId.get(request.once)?.label ?? '',
        }),
        some: apart.slice(0, NAMED).map(({ rows: own, same, name }) => ({
          row: placeOf(own[0]!),
          rows: [...new Set(own.map(placeOf))],
          name,
          same,
        })),
      },
      leftOut: leftOut.slice(0, NAMED),
      leftOutCount: leftOut.length,
      count: records.length,
      sums,
    },
    records,
  };
}

interface Apart {
  readonly rows: readonly number[];
  readonly same: boolean;
  readonly name: string;
}
type ReadSheet = ReturnType<typeof sheetRows>;

/** The rows without those that the list itself calls a total, each compared with
 * what stands above it: one that says something else stops everything. */
function ownTotals<R extends ReadSheet>(
  read: ReadSheet,
  meant: R,
): {
  readonly of: R;
  /** Where each row that is left stood; none: all are left. */
  readonly at: readonly number[] | null;
  readonly leftOut: readonly { row: number; kind: string }[];
  readonly stops: readonly string[];
} {
  const { rows, headers } = meant;
  const called = new Set(
    rows.flatMap((cells, at) =>
      isTotalLabel(cells.find((cell) => cell.trim()) ?? '') ? [at] : [],
    ),
  );
  if (!called.size) return { of: meant, at: null, leftOut: [], stops: [] };
  const found = profileCsv(headers, rows, 'XXX');
  const kinds = new Map(
    found.excludedRows.map(({ row, kind }) => [row - 2, kind]),
  );
  const wrong = new Set(
    found.columns.flatMap((one) =>
      !one.secret && one.money?.ownTotal && one.money.ownTotal.agrees !== true
        ? [one.money.ownTotal.row - 2]
        : [],
    ),
  );
  const at = rows.flatMap((_, index) => (called.has(index) ? [] : [index]));
  const place = new Map(at.map((index, now) => [index, now]));
  const leftOut: { row: number; kind: string }[] = [];
  const stops: string[] = [];
  for (const index of called) {
    const kind = kinds.get(index);
    const row = read.places[index]!;
    if ((kind === 'grandTotal' || kind === 'subtotal') && !wrong.has(index))
      leftOut.push({
        row,
        kind: `${kind === 'subtotal' ? 'subtotal' : 'total'} row, which is what the rows add up to`,
      });
    else
      stops.push(
        `Row ${String(row)} is called a total and is not what the rows above it add up to. Correct the list, or take that row out.`,
      );
  }
  return {
    at,
    leftOut,
    stops,
    of: {
      ...meant,
      rows: at.map((index) => rows[index]!),
      words: at.map((index) => meant.words[index]!),
      problems: meant.problems.flatMap((one) =>
        place.has(one.at) ? [{ ...one, at: place.get(one.at)! }] : [],
      ),
    },
  };
}

/** The words of a column of choices that no choice is called, and those of the
 * columns somebody asked about: each once, where it stands first. */
function wordsIn(
  { choices, means, wordsOf = [] }: PlanRequest,
  read: ReadSheet,
  byId: ReadonlyMap<string, ImportField>,
): readonly FileWordsOf[] {
  return (choices ?? []).flatMap((id, column) => {
    const field = id === null ? undefined : byId.get(id);
    if (!field || (!field.options && !wordsOf.includes(field.fieldId)))
      return [];
    const known = new Set(
      wordsOf.includes(field.fieldId)
        ? []
        : field.options!.flatMap(({ optionId, label }) => [
            foldedKey(optionId),
            foldedKey(label),
          ]),
    );
    const said = means?.[field.fieldId] ?? {};
    const found = new Map<string, { word: string; row: number }>();
    for (const [at, cells] of read.rows.entries()) {
      const word = cells[column]!.trim();
      const key = foldedKey(word);
      if (
        word &&
        !known.has(key) &&
        !found.has(key) &&
        !Object.hasOwn(said, word) &&
        // A row that only adds others up names nothing.
        !isTotalLabel(cells.find((cell) => cell.trim()) ?? '')
      )
        found.set(key, { word, row: read.places[at]! });
      if (found.size >= WORDS) break;
    }
    return found.size
      ? [{ fieldId: field.fieldId, words: [...found.values()] }]
      : [];
  });
}
/** The rows with what their words stand for here; `words` stays as it was. */
function withWords<R extends ReadSheet>(
  { choices, means }: PlanRequest,
  read: R,
): R {
  const by = (choices ?? []).map((id) => {
    const said = id === null ? undefined : means?.[id];
    return said
      ? new Map(
          Object.entries(said)
            .filter(([, is]) => is !== '')
            .map(([word, is]) => [foldedKey(word), is]),
        )
      : undefined;
  });
  return by.some(Boolean)
    ? {
        ...read,
        rows: read.rows.map((cells) =>
          cells.map((cell, at) => by[at]?.get(foldedKey(cell.trim())) ?? cell),
        ),
      }
    : read;
}

/** One value on several rows of one record: an account that stands twice in a
 * list of balances. The person says whether each is a line of its own or it was
 * written twice; it is never added up without a word, and without an answer the
 * record stays out. */
function onceEach(
  request: PlanRequest & { readonly once: string },
  of: {
    readonly chosen: readonly (ImportField | null)[];
    readonly headers: readonly string[];
    readonly groups: { key: string | null; rows: number[] }[];
    readonly why: ReadonlyMap<number, readonly string[]>;
    readonly placeOf: (row: number) => number;
    readonly wordOf: (row: number, column: number) => string;
    readonly cellOf: (row: number, column: number) => string;
  },
  into: {
    readonly apart: Apart[];
    readonly joined: string[];
    readonly twice: Map<number, number>;
    readonly staysOut: Map<number, string>;
  },
): void {
  const { chosen, placeOf } = of;
  const column = chosen.findIndex((one) => one?.fieldId === request.once);
  if (column < 0) return;
  const amount = chosen.findIndex((one) => one?.currency !== undefined);
  const side = chosen.findIndex(
    (one) => one && one.fieldId === request.sides?.side,
  );
  const options = chosen[side]?.options ?? [];
  const sideOf = (row: number) => {
    const cell = side < 0 ? '' : of.cellOf(row, side).trim().toLowerCase();
    const second = options[1];
    return second &&
      [second.label, second.optionId].some((one) => one.toLowerCase() === cell)
      ? 1
      : 0;
  };
  for (const group of of.groups) {
    const by = new Map<string, number[]>();
    for (const row of group.rows) {
      const key = foldedKey(of.wordOf(row, column));
      if (key) by.set(key, [...(by.get(key) ?? []), row]);
    }
    const out: string[] = [];
    for (const rows of by.values()) {
      // One row of the file with something on both sides is two lines, not two rows.
      const places = [...new Set(rows.map(placeOf))];
      if (places.length < 2) continue;
      const first = places[0]!;
      const says = (place: number) =>
        JSON.stringify(
          rows
            .filter((row) => placeOf(row) === place)
            .map((row) => chosen.map((one, at) => one && of.cellOf(row, at))),
        );
      const same = places.every((place) => says(place) === says(first));
      const name = of.wordOf(rows[0]!, column).slice(0, 100);
      into.apart.push({ rows, same, name });
      const answer =
        request.joined?.rows?.[String(first)] ?? request.joined?.all ?? 'out';
      const label = chosen[column]!.label;
      const stands = `${label} ${name} stands on rows ${rowsInWords(places)}`;
      if (answer === 'one') {
        // What stands on the two sides is no sum of both: one takes from the other.
        const net = rows.reduce<ExactDecimal>((all, row) => {
          const cell =
            amount < 0 ? null : parseStoredNumber(of.cellOf(row, amount));
          return cell ? add(all, sideOf(row) ? negated(cell) : cell) : all;
        }, ZERO);
        const on = options[net.units < 0n ? 1 : 0];
        into.joined.push(
          `${stands}: each is a line of its own${amount < 0 ? '' : `, together ${toDecimalString(net).replace('-', '')}${on && net.units !== 0n ? ` ${on.label.toLowerCase()}` : ''}`}.`,
        );
      } else if (answer === 'twice' && same) {
        for (const row of rows)
          if (placeOf(row) !== first) into.twice.set(row, rows[0]!);
        group.rows = group.rows.filter(
          (row) => !rows.includes(row) || placeOf(row) === first,
        );
        into.joined.push(`${stands} and was written twice: it counts once.`);
      } else
        out.push(
          answer === 'twice'
            ? `${stands}, and they are not the same, so it was not written twice. Say that each is a line of its own, or correct the list.`
            : `${stands}. Nobody said whether each is a line of its own or it was written twice.`,
        );
    }
    if (out.length)
      into.staysOut.set(
        group.rows[0]!,
        `${out.slice(0, 12).join(' ')}${out.length > 12 ? ` And ${String(out.length - 12)} more.` : ''} So nothing of this list comes in.`,
      );
  }
}

// ---- Off the thread that answers everybody else --------------------------------

/** So many rows are handed on at a time. */
export const ROWS_AT_ONCE = 500;
export type FileRowsAsk =
  | {
      readonly open: {
        readonly bytes: Uint8Array;
        readonly format: FileFormat;
        readonly asSheet?: boolean;
      };
    }
  | { readonly plan: PlanRequest }
  | { readonly rows: readonly KeptRow[] }
  | { readonly more: true };
export type FileRowsSaid =
  | { readonly refused: { readonly code: string; readonly message: string } }
  | { readonly opened: Omit<OpenedFile, 'rows'> }
  | { readonly planned: PlanHead }
  | { readonly rows: OpenedFile['rows'] }
  | { readonly records: readonly PlannedRecord[] }
  | { readonly next: true }
  | { readonly over: true };

export class FileRowsRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export class FileRowsBusy extends Error {}

/** Two files at once on one server; a third is told to come again. */
const AT_ONCE = 2;
const CLOCK_MS = 180_000;
let under = 0;

async function inWorker(
  first: FileRowsAsk,
  heard: (
    said: FileRowsSaid,
    say: (ask: FileRowsAsk) => void,
  ) => Promise<void> | void,
): Promise<void> {
  if (under >= AT_ONCE) throw new FileRowsBusy();
  under++;
  const typescript = import.meta.url.endsWith('.ts');
  const module = new URL(
    './file-rows-worker.' + (typescript ? 'ts' : 'js'),
    import.meta.url,
  );
  // It hands a workbook to the sheet reader, which runs in a process of its
  // own; no word of this server's environment goes along.
  const options = {
    env: { PATH: process.env.PATH ?? '' },
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 1536, stackSizeMb: 4 },
  };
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
    await new Promise<void>((resolve, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new FileRowsRefusal(
              'import.slow',
              'The file took too long to read. Split it, or look for a cell with a very long run of characters.',
            ),
          ),
        CLOCK_MS,
      );
      const say = (ask: FileRowsAsk) => {
        worker.postMessage(ask);
      };
      worker.on('message', (said: FileRowsSaid) => {
        if ('refused' in said)
          reject(new FileRowsRefusal(said.refused.code, said.refused.message));
        else if ('over' in said) resolve();
        else Promise.resolve(heard(said, say)).catch(reject);
      });
      worker.once('error', reject);
      worker.once('exit', () => {
        reject(new Error('The file reader ended without an answer.'));
      });
      say(first);
    });
  } finally {
    clearTimeout(timer);
    under--;
    await worker.terminate();
  }
}

/** Reads a file and hands its rows on; the next ones come when these are kept. */
export async function openFileRows(
  bytes: Uint8Array,
  format: FileFormat,
  begin: (opened: Omit<OpenedFile, 'rows'>) => Promise<void>,
  keep: (rows: OpenedFile['rows']) => Promise<void>,
  asSheet = false,
): Promise<void> {
  await inWorker({ open: { bytes, format, asSheet } }, async (said, say) => {
    if ('opened' in said) await begin(said.opened);
    else if ('rows' in said) await keep(said.rows);
    else return;
    say({ more: true });
  });
}

/** Plans rows that were kept. `rows`: the next ones, none at the end. */
export async function planFileRows(
  request: PlanRequest,
  rows: () => Promise<readonly KeptRow[]>,
  begin: (head: PlanHead) => Promise<void>,
  keep: (records: readonly PlannedRecord[]) => Promise<void>,
): Promise<void> {
  await inWorker({ plan: request }, async (said, say) => {
    if ('next' in said) {
      say({ rows: await rows() });
      return;
    }
    if ('planned' in said) await begin(said.planned);
    else if ('records' in said) await keep(said.records);
    else return;
    say({ more: true });
  });
}
