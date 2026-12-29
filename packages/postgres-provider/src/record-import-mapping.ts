import { createHash } from 'node:crypto';
import {
  canonicalize,
  DATE_TIME_VALUE_VERSION,
  DateTimeWriteSchema,
  type DateTimeFieldDeclaration,
  type FieldType,
} from '@north-star/canonical-model';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryResultEnvelope } from '../../runtime/src/semantic-query-gateway.js';
import type { SemanticOperationResultEnvelope } from '../../runtime/src/semantic-operation-gateway.js';
import {
  RECORD_IMPORT_PARSER,
  RecordImportInputError,
} from './record-import-csv.js';

/** The host resolves these fields from the released declaration and the target
 * operation's writable scalar inputs. A CSV column can only select from them. */
export interface ScalarImportField {
  readonly fieldId: string;
  readonly label: string;
  readonly type: Exclude<FieldType, { kind: 'addressFieldType' }>;
  readonly signed?: boolean | undefined;
  readonly dateTime?:
    DateTimeFieldDeclaration['zoneSource']['kind'] | undefined;
}

export function suggestImportMapping(
  headers: readonly string[],
  fields: readonly ScalarImportField[],
) {
  return headers.map((header) => {
    if (fields.some((field) => field.fieldId === header)) return header;
    const matches = fields.filter((field) => field.label === header);
    return matches.length === 1 ? matches[0]!.fieldId : undefined;
  });
}

export function bindImportColumns(
  headers: readonly string[],
  fields: readonly ScalarImportField[],
  choices: readonly (string | null)[],
) {
  if (choices.length !== headers.length)
    throw new RecordImportInputError(
      'import.invalidMapping',
      'Map or ignore every column.',
      0,
      1,
    );
  const byId = new Map(fields.map((field) => [field.fieldId, field]));
  const used = new Set<string>();
  const columns = headers.map((_, index) => {
    const id = choices[index];
    if (id === null) return null;
    const field = id && byId.get(id);
    if (!field || used.has(field.fieldId))
      throw new RecordImportInputError(
        'import.invalidMapping',
        'Choose a distinct writable scalar field or ignore this column.',
        0,
        index + 1,
      );
    used.add(field.fieldId);
    return field;
  });
  if (!used.size)
    throw new RecordImportInputError(
      'import.invalidMapping',
      'Map at least one writable field.',
      0,
      1,
    );
  const digest = createHash('sha256')
    .update(canonicalize([RECORD_IMPORT_PARSER, choices]))
    .digest('hex');
  return { columns, digest };
}

/** Linear in the run of zeros: /0+$/ restarts at each one of them. */
function withoutTrailingZeros(digits: string) {
  let end = digits.length;
  while (end && digits.charCodeAt(end - 1) === 48) end--;
  return digits.slice(0, end);
}

function numericCell(field: ScalarImportField, cell: string) {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(cell);
  if (!match || (match[1] && !field.signed)) return;
  const integer = match[2]!.replace(/^0+(?=\d)/u, '');
  const fraction = withoutTrailingZeros(match[3] ?? '');
  const type = field.type;
  if (type.kind === 'integerFieldType') {
    if (match[3] !== undefined) return;
  } else if (
    type.kind === 'moneyFieldType' ||
    type.kind === 'exactDecimalFieldType' ||
    type.kind === 'quantityFieldType'
  ) {
    const scale = type.kind === 'moneyFieldType' ? type.minorUnit : type.scale;
    if (
      fraction.length > scale ||
      (integer !== '0' && integer.length > type.precision - type.scale)
    )
      return;
    if (type.kind === 'moneyFieldType') {
      // The press stores a canonical major-unit decimal. Resolve the exact
      // coefficient at the currency exponent, then encode that same amount.
      const minor = BigInt(integer + fraction.padEnd(scale, '0'));
      const divisor = 10n ** BigInt(scale);
      const remainder = withoutTrailingZeros(
        (minor % divisor).toString().padStart(scale, '0'),
      );
      return (
        (match[1] && minor !== 0n ? '-' : '') +
        (minor / divisor).toString() +
        (remainder ? '.' + remainder : '')
      );
    }
  } else return;
  return (
    (match[1] && (integer !== '0' || fraction) ? '-' : '') +
    integer +
    (fraction ? '.' + fraction : '')
  );
}

/**
 * A date with a time that is kept as a place's own clock shows it, from the text
 * somebody gave: whole, or not at all. Civil text uses the working calendar. A
 * whole typed entry can supply a zone and disambiguating offset. The company
 * always comes from the caller. (LINES-AT-ONCE-1 takes such a text here too.)
 */
export function dateTimeCell(
  zoneSource: NonNullable<ScalarImportField['dateTime']>,
  cell: string,
  workingCompany: string,
): Readonly<Record<string, ImmutableJsonValue>> | undefined {
  let value: unknown = {
    schemaVersion: DATE_TIME_VALUE_VERSION,
    civil: cell,
  };
  if (cell.startsWith('{')) {
    try {
      value = JSON.parse(cell);
    } catch {
      return;
    }
  }
  const entry = DateTimeWriteSchema.safeParse(value);
  if (!entry.success || entry.data.companyId !== undefined) return;
  const typed: Record<string, ImmutableJsonValue> = {
    schemaVersion: DATE_TIME_VALUE_VERSION,
    civil: entry.data.civil,
  };
  if (entry.data.zone !== undefined) typed.zone = entry.data.zone;
  if (entry.data.offsetSeconds !== undefined)
    typed.offsetSeconds = entry.data.offsetSeconds;
  if (zoneSource === 'companyBusinessCalendar')
    typed.companyId = workingCompany;
  return typed;
}

function scalarCell(
  field: ScalarImportField,
  cell: string,
  workingCompany: string,
) {
  switch (field.type.kind) {
    case 'integerFieldType':
    case 'moneyFieldType':
    case 'quantityFieldType':
    case 'exactDecimalFieldType':
      return numericCell(field, cell);
    case 'booleanFieldType':
      return cell === 'true' ? true : cell === 'false' ? false : undefined;
    case 'dateTimeFieldType':
      return field.dateTime
        ? dateTimeCell(field.dateTime, cell, workingCompany)
        : cell;
    default:
      // The ordinary writer owns text/enum rules, civil-date validity, time
      // precision, required inputs, and all cross-field validations.
      return cell;
  }
}

export function importRecordValues(
  columns: readonly (ScalarImportField | null)[],
  cells: readonly string[],
  row: number,
  workingCompany: string,
): Readonly<Record<string, ImmutableJsonValue>> {
  if (cells.length !== columns.length)
    throw new RecordImportInputError(
      'import.columnCount',
      'The row width differs from the mapping.',
      row,
      Math.min(cells.length, columns.length) + 1,
    );
  const values: Record<string, ImmutableJsonValue> = Object.create(null);
  for (const [index, field] of columns.entries()) {
    if (!field || cells[index] === '') continue;
    const value = scalarCell(field, cells[index]!, workingCompany);
    if (value === undefined)
      throw new RecordImportInputError(
        'import.invalidScalar',
        'The cell cannot be represented by this field.',
        row,
        index + 1,
        field.fieldId,
      );
    values[field.fieldId] = value;
  }
  return values;
}

/** Paths come from the operation, never from the submitted mapping. Only
 * scalar leaves may be provisional. Missing, null and withheld stay distinct. */
export function importResultDigest(
  result: SemanticOperationResultEnvelope | SemanticQueryResultEnvelope,
  provisional: readonly (readonly string[])[],
): string {
  const copy = structuredClone(result);
  for (const path of provisional) {
    if (!path.length)
      throw new Error('A provisional result path must name a scalar.');
    let node: unknown = copy;
    for (const key of path.slice(0, -1)) {
      node =
        typeof node === 'object' && node !== null && Object.hasOwn(node, key)
          ? (node as Record<string, unknown>)[key]
          : undefined;
    }
    const key = path[path.length - 1]!;
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, key))
      continue;
    const container = node as Record<string, unknown>;
    const value = container[key];
    if (value === null) continue;
    if (typeof value === 'object')
      throw new Error('A provisional result path cannot omit a structure.');
    container[key] = { provisional: typeof value };
  }
  return createHash('sha256').update(canonicalize(copy)).digest('hex');
}
