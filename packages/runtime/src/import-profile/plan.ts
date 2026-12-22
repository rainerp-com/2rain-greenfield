// AI-IMPORT-S1: from one profiled table and one record type's writable fields
// to (1) a proposed column matching with ordinary added fields for the columns
// that have no place, and (2) each cell in the one spelling the ordinary create
// reads. Pure: no database, no model, no write. A person changes or accepts
// every proposal; nothing here applies one.
import type { CUSTOM_FIELD_TYPES } from '../../../canonical-model/src/record-members.js';
import {
  add,
  equal,
  ISO_4217_CODES,
  parseAmount,
  SYMBOLS,
  toDecimalString,
  ZERO,
  type ExactDecimal,
  type NumberStyle,
} from './exact-decimal.js';
import type { FileTable } from './file-table.js';
import {
  fold,
  isoDateOf,
  isTotalLabel,
  profileTables,
  type ColumnProfile,
  type TableProfile,
} from './profile.js';

/** A field of the record type the person may fill on its ordinary create. */
export interface ImportField {
  readonly fieldId: string;
  readonly label: string;
  /** The words its ordinary form shows for it, where they differ. */
  readonly formLabel?: string;
  readonly kind: string;
  readonly required: boolean;
  readonly options?: readonly {
    readonly optionId: string;
    readonly label: string;
  }[];
  /** The one currency of a money field; `null` when each record names its own. */
  readonly currency?: string | null;
  /** The field that names each record's own currency. */
  readonly currencyFieldId?: string;
}

/** The field types an ordinary signed-in Builder adds from a name and a type. */
export const IMPORT_NEW_FIELD_TYPES = [
  'text',
  'number',
  'date',
  'yesNo',
] as const satisfies readonly (typeof CUSTOM_FIELD_TYPES)[number][];
export type ImportNewFieldType = (typeof IMPORT_NEW_FIELD_TYPES)[number];

export type ColumnProposal =
  | {
      readonly kind: 'field';
      readonly fieldId: string;
      /** Who matched it: the field's name, its form's words, or an assistant. */
      readonly by: 'name' | 'formName' | 'assistant';
    }
  | {
      readonly kind: 'newField';
      readonly label: string;
      readonly type: ImportNewFieldType;
    }
  | {
      readonly kind: 'none';
      readonly reason: 'secret' | 'empty' | 'amount' | 'noName';
    };

export const IMPORT_FIELD_KINDS: ReadonlySet<string> = new Set([
  'textFieldType',
  'enumFieldType',
  'booleanFieldType',
  'dateFieldType',
  'integerFieldType',
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
export const NUMERIC_KINDS: ReadonlySet<string> = new Set([
  'integerFieldType',
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);

/** A CSV's header and rows as the profiler's table: the header is row 1. */
export function csvTable(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): FileTable {
  const line = (cells: readonly string[], row: number) => ({
    row,
    cells: cells.map((text) =>
      text.trim() === ''
        ? ({ kind: 'empty' } as const)
        : ({ kind: 'text', text } as const),
    ),
  });
  return {
    sheet: 'csv',
    headerRow: 1,
    rows: [line(headers, 1), ...rows.map((r, index) => line(r, index + 2))],
  };
}

export function profileCsv(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  currency: string,
): TableProfile {
  return profileTables([{ id: 'file', table: csvTable(headers, rows) }], {
    companyCurrency: currency,
  }).tables[0]!;
}

const key = (value: string) =>
  fold(value)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The field type a column's own values fit, or why none is proposed. */
function newField(column: ColumnProfile): ColumnProposal {
  if (column.secret) return { kind: 'none', reason: 'secret' };
  const label = column.name.replace(/\s+/gu, ' ').trim();
  if (label.length > 80 || !/[\p{L}\p{N}]/u.test(label))
    return { kind: 'none', reason: 'noName' };
  const type = ((): ImportNewFieldType | null => {
    switch (column.type) {
      case 'empty':
        return null;
      case 'integer':
        // A long run of digits is a code, not a count.
        return column.maxLength > 12 ? 'text' : 'number';
      case 'date':
        return column.dateOrder === 'ambiguous' ? 'text' : 'date';
      case 'boolean':
        return 'yesNo';
      case 'decimal':
      case 'money':
        return null;
      default:
        return 'text';
    }
  })();
  if (type === null)
    return {
      kind: 'none',
      reason: column.type === 'empty' ? 'empty' : 'amount',
    };
  return { kind: 'newField', label, type };
}

/**
 * The proposal for every column: the one field of the same name (case, spaces
 * and punctuation aside), else an ordinary added field. A secret-shaped column
 * is never matched or proposed; two fields or two columns of one name match
 * nothing, for the person to choose.
 */
export function proposeColumns(
  columns: readonly ColumnProfile[],
  fields: readonly ImportField[],
): ColumnProposal[] {
  return columns.map((column) => {
    if (column.secret) return { kind: 'none', reason: 'secret' };
    const name = key(column.name);
    const labelled = fields.filter((field) => key(field.label) === name);
    const named = labelled.length
      ? labelled
      : fields.filter((field) => key(field.formLabel ?? '') === name);
    const alike = columns.filter((other) => key(other.name) === name);
    if (named.length === 1 && alike.length === 1)
      return {
        kind: 'field',
        fieldId: named[0]!.fieldId,
        by: labelled.length ? 'name' : 'formName',
      };
    const proposed = newField(column);
    // A field of this name exists: adding a second would be refused.
    return named.length && proposed.kind === 'newField'
      ? { kind: 'none', reason: 'noName' }
      : proposed;
  });
}

/** What an assistant is shown: names and types, never a cell. */
export interface ImportAssistantRequest {
  readonly recordType: string;
  readonly columns: readonly {
    readonly column: number;
    readonly name: string;
    readonly type: string;
  }[];
  readonly fields: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly kind: string;
  }[];
}
/** The recorded or fake entry point; no composition wires a real provider. */
export type ImportAssistant = (
  request: ImportAssistantRequest,
) => Promise<unknown>;

export function assistantRequest(
  recordType: string,
  columns: readonly ColumnProfile[],
  fields: readonly ImportField[],
): ImportAssistantRequest {
  return {
    recordType,
    columns: columns.flatMap((column) =>
      column.secret
        ? []
        : [{ column: column.index + 1, name: column.name, type: column.type }],
    ),
    fields: fields.map(({ fieldId, label, kind }) => ({
      fieldId,
      label,
      kind,
    })),
  };
}

/**
 * An assistant's answer is a selection, checked against the lists it was
 * given: `[{column, field}]` or `[{column, newField: {label, type}}]`. It may
 * only fill a column the names alone did not settle. An unknown field, a
 * second use of one field, a secret column, or a new field of a type the
 * values do not fit is dropped and the plain proposal stands.
 */
export function withAssistant(
  answer: unknown,
  columns: readonly ColumnProfile[],
  fields: readonly ImportField[],
  proposals: readonly ColumnProposal[],
): ColumnProposal[] {
  const result = [...proposals];
  if (!Array.isArray(answer)) return result;
  const used = new Set(
    proposals.flatMap((p) => (p.kind === 'field' ? [p.fieldId] : [])),
  );
  const seen = new Set<number>();
  for (const entry of answer as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { column, field, newField: added } = entry as Record<string, unknown>;
    if (typeof column !== 'number' || seen.has(column)) continue;
    const profile = columns[column - 1];
    const current = result[column - 1];
    if (!profile || profile.secret || !current || current.kind === 'field')
      continue;
    if (typeof field === 'string') {
      if (used.has(field) || !fields.some((f) => f.fieldId === field)) continue;
      used.add(field);
      seen.add(column);
      result[column - 1] = { kind: 'field', fieldId: field, by: 'assistant' };
    } else if (typeof added === 'object' && added !== null) {
      const { label, type } = added as Record<string, unknown>;
      const plain = newField(profile);
      if (
        plain.kind !== 'newField' ||
        typeof label !== 'string' ||
        !label.trim() ||
        label.trim().length > 80 ||
        !/[\p{L}\p{N}]/u.test(label) ||
        fields.some((f) =>
          [f.label, f.formLabel ?? ''].some((l) => key(l) === key(label)),
        ) ||
        (type !== plain.type && type !== 'text')
      )
        continue;
      seen.add(column);
      result[column - 1] = {
        kind: 'newField',
        label: label.trim(),
        type: type === 'text' ? 'text' : plain.type,
      };
    }
  }
  return result;
}

export interface CellRefusal {
  /** The file's own row; the header is row 1. */
  readonly row: number;
  readonly header: string | null;
  readonly reason: string;
}
export interface FileTotal {
  readonly fieldId: string;
  readonly header: string;
  /** Sums are per currency: the field's own, or the one each row names. */
  readonly currency: string | null;
  /** The exact sum of the file's cells over the rows to add. */
  readonly sum: ExactDecimal;
}
export interface ReadRows {
  /** The rows to add, each cell as the ordinary create reads it. */
  readonly rows: readonly {
    readonly row: number;
    readonly cells: readonly string[];
    /** The columns whose amount says only "$" in this row: no currency. */
    readonly dollars: readonly number[];
  }[];
  readonly refused: readonly CellRefusal[];
  /** Blank, total and heading rows, left out and named. */
  readonly leftOut: readonly { readonly row: number; readonly kind: string }[];
}

const LEFT_OUT: Readonly<Record<string, string>> = {
  blank: 'blank row',
  title: 'title row',
  groupHeader: 'heading of a group',
  subtotal: 'subtotal row',
  grandTotal: 'total row',
};

type NamedCurrency = { code: string } | 'dollar' | 'blank' | 'unreadable';

function namedCurrency(cell: string): NamedCurrency {
  const text = cell.trim();
  if (!text) return 'blank';
  if (ISO_4217_CODES.has(text.toUpperCase()))
    return { code: text.toUpperCase() };
  if (!Object.hasOwn(SYMBOLS, text)) return 'unreadable';
  const code = SYMBOLS[text];
  return code ? { code } : 'dollar';
}

/**
 * The columns that say which currency each row is in, whether or not the
 * person matched them to a field: by their heading, or by their values. One
 * unreadable cell never makes such a column an ordinary one; its row is
 * refused instead.
 */
function currencyColumnsOf(
  headers: readonly string[],
  source: readonly (readonly string[])[],
  choices: readonly (ImportField | null)[],
): number[] {
  return headers.flatMap((header, column) => {
    const values = source.map((r) => r[column]!.trim()).filter(Boolean);
    if (!values.length) return [];
    const name = key(header);
    if (/^(?:currency(?: code)?|ccy|curr?)$/u.test(name)) return [column];
    const read = values.filter((v) => typeof namedCurrency(v) === 'object');
    if (/currency|\b(?:ccy|curr?)\b/u.test(name)) {
      // "Currency rate" holds numbers, not currencies.
      const numbers = values.filter((v) => parseAmount(v, 'dot')).length;
      return read.length || numbers * 2 < values.length ? [column] : [];
    }
    // Without that heading, codes as they are written: "Top" is a name.
    const codes = values.filter((v) => ISO_4217_CODES.has(v)).length;
    return codes * 2 > values.length ||
      (!choices[column] && read.length === values.length)
      ? [column]
      : [];
  });
}

/**
 * The currency an amount's own heading names: "Fee (USD)", "USD fee", "Fee $".
 * In a heading all in capitals only its last word can: "ALL FEES" names none.
 */
function headingCurrency(header: string): NamedCurrency {
  const words = header.match(/[\p{L}\p{N}]+|[$€£]/gu) ?? [];
  const word = (/\p{Ll}/u.test(header) ? words : words.slice(-1)).findLast(
    (w) => ISO_4217_CODES.has(w) || Object.hasOwn(SYMBOLS, w),
  );
  return namedCurrency(word ?? '');
}

/** Compares everything the file says about one amount's currency. */
function currencyOfAmount(
  field: ImportField,
  headers: readonly string[],
  cells: readonly string[],
  column: number,
  currencyColumns: readonly number[],
  choices: readonly (ImportField | null)[],
): { readonly reasons: string[]; readonly dollar: boolean } {
  const reasons: string[] = [];
  const own = currencyColumns.find(
    (other) =>
      field.currencyFieldId !== undefined &&
      choices[other]?.fieldId === field.currencyFieldId,
  );
  const recorded = own === undefined ? null : namedCurrency(cells[own]!);
  const target =
    field.currency ??
    (recorded !== null && typeof recorded === 'object' ? recorded.code : null);
  let said = false;
  const differs = (code: string) =>
    reasons.push(
      target
        ? `The file says ${code}; ${field.label} is in ${target}. Amounts are never converted.`
        : `The file says ${code}. Match the column that names the currency to the record's currency field.`,
    );
  for (const other of currencyColumns) {
    if (other === column) continue;
    const named = namedCurrency(cells[other]!);
    if (named === 'dollar' && other !== own) continue;
    if (typeof named === 'string')
      reasons.push(
        named === 'blank'
          ? `The "${headers[other]!}" column is empty in this row, so the currency of this amount is not known. Write its currency code.`
          : `"${shown(cells[other]!.trim())}" in the "${headers[other]!}" column is not a currency code, so the currency of this amount is not known. Write a code, for example CAD.`,
      );
    else if (named.code === target) said = true;
    else differs(named.code);
  }
  const heading = headingCurrency(headers[column]!);
  if (typeof heading === 'object') {
    if (heading.code === target) said = true;
    else differs(heading.code);
  }
  const amount =
    parseAmount(cells[column]!, 'dot') ?? parseAmount(cells[column]!, 'comma');
  return {
    reasons,
    dollar:
      !said &&
      amount?.currency == null &&
      (amount?.marked === true ||
        heading === 'dollar' ||
        currencyColumns.some(
          (other) => namedCurrency(cells[other]!) === 'dollar',
        )),
  };
}

/** The data rows numbered 1, 2, 3: a row that carries the count on is a line. */
function numberedRows(
  source: readonly (readonly string[])[],
  excluded: ReadonlyMap<number, string>,
): Set<number> {
  const numbered = new Set<number>();
  for (const column of source[0]?.keys() ?? []) {
    let next = 1;
    for (const [index, cells] of source.entries()) {
      if (excluded.has(index + 2)) continue;
      if (cells[column]!.trim() !== String(next)) break;
      numbered.add(index + 2);
      next++;
    }
  }
  return numbered;
}

/**
 * Read every data row for the chosen fields (`choices[i]`: a field, or null to
 * leave the column out). A cell that does not read exactly refuses its row
 * with a reason; nothing is rounded, converted or guessed.
 */
export function readRows(
  headers: readonly string[],
  source: readonly (readonly string[])[],
  profile: TableProfile,
  choices: readonly (ImportField | null)[],
): ReadRows {
  const refused: CellRefusal[] = [];
  const leftOut: { row: number; kind: string }[] = [];
  const excluded = new Map(profile.excludedRows.map((e) => [e.row, e.kind]));
  const disagrees = new Set(
    profile.columns.flatMap((c) =>
      !c.secret && c.money?.ownTotal && c.money.ownTotal.agrees !== true
        ? [c.money.ownTotal.row]
        : [],
    ),
  );
  if (profile.flags.includes('ownTotalDisagrees'))
    for (const [row, kind] of excluded)
      if (kind === 'grandTotal') disagrees.add(row);
  const totalLike = new Set(
    profile.badRows.flatMap((b) =>
      b.reason === 'possibleTotalRow' ? [b.row] : [],
    ),
  );
  const currencyColumns = currencyColumnsOf(headers, source, choices);
  const numbered = numberedRows(source, excluded);
  const rows: { row: number; cells: string[]; dollars: number[] }[] = [];
  for (const [index, cells] of source.entries()) {
    const row = index + 2;
    const kind = excluded.get(row);
    if (kind === 'totalMismatch' || disagrees.has(row)) {
      refused.push({
        row,
        header: null,
        reason:
          'This total row does not equal the rows above it. Correct the file, or take the row out.',
      });
      continue;
    }
    if (kind) {
      leftOut.push({ row, kind: LEFT_OUT[kind] ?? kind });
      continue;
    }
    const labelled = isTotalLabel(cells.find((c) => c.trim()) ?? '');
    if (totalLike.has(row) && (labelled || !numbered.has(row))) {
      refused.push({
        row,
        header: null,
        reason:
          'This row looks like a total of the rows above it. Take it out if it is one, or ' +
          (labelled
            ? 'change its label if it is a record.'
            : 'move it up to be the first row under the headings if it is a record.'),
      });
      continue;
    }
    let ok = true;
    const refuse = (column: number, reason: string) => {
      ok = false;
      refused.push({ row, header: headers[column]!, reason });
    };
    const read = choices.map((field, column) => {
      const text = cells[column]!;
      if (!field || text.trim() === '') return '';
      const answer = readCell(field, text, profile.columns[column]);
      if (typeof answer === 'string') return answer;
      refuse(column, answer.reason);
      return '';
    });
    const dollars: number[] = [];
    for (const [column, field] of choices.entries()) {
      if (!field || !NUMERIC_KINDS.has(field.kind) || !cells[column]!.trim())
        continue;
      const { reasons, dollar } = currencyOfAmount(
        field,
        headers,
        cells,
        column,
        // A plain number has no currency to compare with.
        field.currency === undefined ? [] : currencyColumns,
        choices,
      );
      if (field.currency !== undefined)
        for (const reason of new Set(reasons)) refuse(column, reason);
      if (dollar) dollars.push(column);
    }
    if (ok) rows.push({ row, cells: read, dollars });
  }
  return { rows, refused, leftOut };
}

function readCell(
  field: ImportField,
  text: string,
  column: ColumnProfile | undefined,
): string | { readonly reason: string } {
  const value = text.trim();
  const data = column && !column.secret ? column : null;
  if (NUMERIC_KINDS.has(field.kind)) {
    const amount = amountOf(value, data?.numberStyle ?? null);
    if (amount === 'ambiguous')
      return {
        reason:
          'It is not clear whether the comma or the point marks the decimals in this column. Write the numbers without separators, for example 1250.00.',
      };
    if (!amount) return { reason: `"${shown(value)}" is not a number.` };
    if (amount.currency) {
      if (field.currency === undefined)
        return {
          reason: `"${shown(value)}" is money; ${field.label} is a number.`,
        };
      if (amount.currency !== field.currency)
        return {
          reason: field.currency
            ? `The amount is in ${amount.currency}; ${field.label} is in ${field.currency}. Amounts are never converted.`
            : `The amount names ${amount.currency}. Put the currency in its own column.`,
        };
    }
    return toDecimalString(amount.value);
  }
  switch (field.kind) {
    case 'booleanFieldType':
      return /^(?:true|yes)$/iu.test(value)
        ? 'true'
        : /^(?:false|no)$/iu.test(value)
          ? 'false'
          : { reason: `"${shown(value)}" is not Yes or No.` };
    case 'dateFieldType':
      return (
        isoDateOf(value, data?.dateOrder ?? null) ?? {
          reason:
            data?.dateOrder === 'ambiguous'
              ? 'It is not clear whether the day or the month comes first in this column. Write the dates as YYYY-MM-DD.'
              : `"${shown(value)}" is not a date. Write it as YYYY-MM-DD.`,
        }
      );
    case 'enumFieldType': {
      const named = (field.options ?? []).filter(
        (option) =>
          option.optionId === value || key(option.label) === key(value),
      );
      return named.length === 1
        ? named[0]!.optionId
        : {
            reason: `"${shown(value)}" is not one of the choices of ${field.label}.`,
          };
    }
    default:
      return text;
  }
}

/**
 * One number in its column's proved style. Without one (a column of mixed
 * values) a cell the two styles read differently is never guessed.
 */
function amountOf(text: string, style: NumberStyle | 'ambiguous' | null) {
  if (style === 'ambiguous') return 'ambiguous' as const;
  if (style) return parseAmount(text, style);
  const [dot, comma] = [parseAmount(text, 'dot'), parseAmount(text, 'comma')];
  return dot && comma && !equal(dot.value, comma.value)
    ? ('ambiguous' as const)
    : (dot ?? comma);
}

const shown = (value: string) =>
  value.length > 40 ? value.slice(0, 40) + '…' : value;

/** One number column's cells, exactly, by the file's own row. */
export interface FileAmounts {
  readonly fieldId: string;
  readonly header: string;
  readonly rows: ReadonlyMap<
    number,
    { readonly value: ExactDecimal; readonly currency: string | null }
  >;
}

/** Each number column straight from the file's own cells, with its currency. */
export function fileAmounts(
  headers: readonly string[],
  source: readonly (readonly string[])[],
  profile: TableProfile,
  choices: readonly (ImportField | null)[],
): FileAmounts[] {
  return choices.flatMap((field, column) => {
    if (!field || !NUMERIC_KINDS.has(field.kind)) return [];
    const data = profile.columns[column];
    const style = data && !data.secret ? data.numberStyle : null;
    const naming = choices.findIndex(
      (choice) =>
        field.currencyFieldId !== undefined &&
        choice?.fieldId === field.currencyFieldId,
    );
    const rows = new Map(
      source.flatMap((cells, index) => {
        const amount = amountOf(cells[column]!, style);
        if (!amount || amount === 'ambiguous') return [];
        const named = naming < 0 ? null : namedCurrency(cells[naming]!);
        const currency =
          field.currency ??
          (named !== null && typeof named === 'object' ? named.code : null);
        return [[index + 2, { value: amount.value, currency }] as const];
      }),
    );
    return [{ fieldId: field.fieldId, header: headers[column]!, rows }];
  });
}

/**
 * The exact sum of each number column over the rows to add, per currency: the
 * figures the stored records must reproduce.
 */
export function sumAmounts(
  amounts: readonly FileAmounts[],
  rows: ReadonlySet<number>,
): FileTotal[] {
  return amounts.flatMap(({ fieldId, header, rows: cells }) => {
    const sums = new Map<string | null, ExactDecimal>();
    for (const [row, { value, currency }] of cells)
      if (rows.has(row))
        sums.set(currency, add(sums.get(currency) ?? ZERO, value));
    return [...sums].map(([currency, sum]) => ({
      fieldId,
      header,
      currency,
      sum,
    }));
  });
}

/** Rows whose every cell is the same, in groups; the person says what they are. */
export function repeatedRows(
  source: readonly (readonly string[])[],
  rows: readonly number[],
): number[][] {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const content = JSON.stringify(source[row - 2]);
    groups.set(content, [...(groups.get(content) ?? []), row]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

/** The fields a person chose, or null when a choice is unknown or used twice. */
export function chosenFields<F extends ImportField>(
  fields: readonly F[],
  choices: readonly (string | null)[] | undefined,
  columns: number,
): (F | null)[] | null {
  if (!choices || choices.length !== columns) return null;
  const used = choices.filter((id) => id !== null);
  const chosen = choices.map((id) =>
    id === null ? null : fields.find((f) => f.fieldId === id),
  );
  return used.length &&
    new Set(used).size === used.length &&
    chosen.every((f) => f !== undefined)
    ? (chosen as (F | null)[])
    : null;
}

export { add, equal, toDecimalString, ZERO, type ExactDecimal };
