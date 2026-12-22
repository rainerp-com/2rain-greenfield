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
  toDecimalString,
  ZERO,
  type ExactDecimal,
  type NumberStyle,
} from './exact-decimal.js';
import type { FileTable } from './file-table.js';
import {
  fold,
  isoDateOf,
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
  | { readonly kind: 'field'; readonly fieldId: string }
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
      return { kind: 'field', fieldId: named[0]!.fieldId };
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
      result[column - 1] = { kind: 'field', fieldId: field };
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
  /** The exact sum of the file's cells over the rows to add. */
  readonly sum: ExactDecimal;
}
export interface ReadRows {
  /** The rows to add, each cell as the ordinary create reads it. */
  readonly rows: readonly {
    readonly row: number;
    readonly cells: readonly string[];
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
  // A column that only says which currency each row is in.
  const currencyColumns = headers.flatMap((_, column) => {
    const values = source.map((r) => r[column]!.trim()).filter(Boolean);
    return values.length &&
      values.every((v) => ISO_4217_CODES.has(v.toUpperCase()))
      ? [column]
      : [];
  });
  const rows: { row: number; cells: string[] }[] = [];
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
    if (totalLike.has(row)) {
      refused.push({
        row,
        header: null,
        reason:
          'This row looks like a total of the rows above it. Take it out if it is one, or change its label if it is a record.',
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
    for (const [column, field] of choices.entries()) {
      if (field?.currency === undefined || !cells[column]!.trim()) continue;
      for (const other of currencyColumns) {
        const code = cells[other]!.trim().toUpperCase();
        if (choices[other] || !code || code === field.currency) continue;
        refuse(
          column,
          field.currency
            ? `The file says ${code}; ${field.label} is in ${field.currency}. Amounts are never converted.`
            : `The file says ${code}. Match the "${headers[other]!}" column to the record's currency field.`,
        );
      }
    }
    if (ok) rows.push({ row, cells: read });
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

/**
 * The exact sum of each number column straight from the file's own cells, for
 * the rows to add: the figure the stored records must reproduce.
 */
export function fileTotals(
  headers: readonly string[],
  source: readonly (readonly string[])[],
  profile: TableProfile,
  choices: readonly (ImportField | null)[],
  rows: ReadonlySet<number>,
): FileTotal[] {
  return choices.flatMap((field, column) => {
    if (!field || !NUMERIC_KINDS.has(field.kind)) return [];
    const data = profile.columns[column];
    const style = data && !data.secret ? data.numberStyle : null;
    const sum = source.reduce((total, cells, index) => {
      if (!rows.has(index + 2)) return total;
      const amount = amountOf(cells[column]!, style);
      return amount && amount !== 'ambiguous'
        ? add(total, amount.value)
        : total;
    }, ZERO);
    return [{ fieldId: field.fieldId, header: headers[column]!, sum }];
  });
}

export { add, equal, toDecimalString, ZERO, type ExactDecimal };
