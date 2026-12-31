/**
 * BULK-1: one change to many records, said once.
 *
 * A job is one declared operation, which records (a list as it stands, or
 * ticked rows) and what each of them gets. The AI, a button of a list and a
 * step of a workflow describe it the same way. Nothing here names a record
 * type, a page or a trade.
 *
 * What a record gets is a fixed value, `{"set": value}`, or an expression over
 * the record's own fields, `{"work": term}`: the one expression language, that
 * of stored calculated fields (`line-totals.ts`), with its one evaluator. Five
 * percent up is the field times "1.05"; a week later is a `shift` of 7 days.
 */
import { z } from 'zod';

import { SavedDateTimeSchema } from './date-time-field.js';
import { evaluateDerivedField, parseTerm } from './line-totals.js';
import type { DerivedTerm } from './line-totals-schema.js';

const id = z.string().min(5).max(180);
const term = z.custom<DerivedTerm>(
  (value) => Boolean(parseTerm(value)),
  'this is no expression',
);
export const BulkValueSchema = z.union([
  z.strictObject({ set: z.json() }),
  z.strictObject({ work: term }),
]);
export type BulkValue =
  | { readonly set: z.infer<ReturnType<typeof z.json>> }
  | { readonly work: DerivedTerm };

const uuid = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u);

export const BulkDescriptionSchema = z.strictObject({
  operationId: id,
  /** The list that finds the records, and that reads their old values. */
  queryId: id,
  /** That list's own request, all of it but its place on a page. */
  list: z.record(z.string(), z.json()),
  /** Ticked rows: only these of the list. */
  recordIds: z.array(uuid).min(1).optional(),
  /** What each record gets, by field. An operation without fields has none. */
  change: z.record(id, BulkValueSchema),
  /** What the operation asks beside fields, the same for every record. */
  arguments: z.record(z.string(), z.json()).optional(),
  /** EXCEL-IN-1: its records come from the rows of a file, and this says which
   * file and how it is read (`file-import-job.ts`). */
  file: z.record(z.string(), z.json()).optional(),
});
export type BulkDescription = z.infer<typeof BulkDescriptionSchema>;

/** What the operation's own input says of a field it writes. */
export interface BulkField {
  readonly fieldId: string;
  readonly fieldKind: string;
  readonly required: boolean;
  readonly bounds: {
    readonly precision: number | null;
    readonly scale: number | null;
  };
}

const NUMBERS: readonly string[] = [
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
  'integerFieldType',
];
const MOMENTS: readonly string[] = ['dateFieldType', 'dateTimeFieldType'];

/** The fields a value is worked out from. */
export function bulkReads(value: BulkValue): readonly string[] {
  const found = new Set<string>();
  const look = (one: unknown): void => {
    if (Array.isArray(one)) return one.forEach(look);
    if (typeof one !== 'object' || one === null) return;
    const { kind, fieldId } = one as { kind?: unknown; fieldId?: unknown };
    if (kind === 'field' && typeof fieldId === 'string') found.add(fieldId);
    Object.values(one).forEach(look);
  };
  if ('work' in value) look(value.work);
  return [...found];
}

/** Whether it reads a record that this one is linked to: a list has only the
 * record's own values. */
const readsALink = (one: unknown): boolean =>
  typeof one === 'object' &&
  one !== null &&
  ((one as { kind?: unknown }).kind === 'path' ||
    Object.values(one).some(readsALink));

/** Why a change cannot be meant for this field; `null`: it can. */
export function bulkValueRefusal(
  target: BulkField,
  value: BulkValue,
): 'notWorkedOut' | 'readsALink' | null {
  if ('set' in value || value.work.kind === 'field') return null;
  if (readsALink(value.work)) return 'readsALink';
  return NUMBERS.includes(target.fieldKind) ||
    (MOMENTS.includes(target.fieldKind) && value.work.kind === 'shift')
    ? null
    : 'notWorkedOut';
}

export type BulkWorkedOut =
  | { readonly value: unknown }
  /** This record cannot get it: a field is empty, or the result does not fit. */
  | { readonly cannot: 'empty' | 'tooLarge' | 'notReadable' };

/** A day kept as a bare instant: its day, and what stands behind it. */
const INSTANT = /^(\d{4}-\d\d-\d\d)(T[\d:.]+Z)$/u;

/**
 * The new value of one field of one record. A number is rounded once, at the
 * end, to the places the field itself has, a half away from zero.
 */
export function bulkValueOf(
  target: BulkField,
  value: BulkValue,
  record: Readonly<Record<string, unknown>>,
): BulkWorkedOut {
  if ('set' in value) return { value: writableBulkValue(target, value.set) };
  const reads = bulkReads(value);
  if (!reads.every((fieldId) => Object.hasOwn(record, fieldId)))
    return { cannot: 'notReadable' };
  const number = NUMBERS.includes(target.fieldKind);
  // Another field as it is. A number may have more places there.
  if (value.work.kind === 'field' && !number) {
    const from = record[value.work.fieldId] ?? null;
    return from === null && target.required
      ? { cannot: 'empty' }
      : { value: writableBulkValue(target, from) };
  }
  const first = number ? null : INSTANT.exec(String(record[reads[0]!]));
  const whole = target.fieldKind === 'integerFieldType';
  try {
    const outcome = evaluateDerivedField(
      {
        expression: value.work,
        precision: whole ? 19 : (target.bounds.precision ?? 38),
        scale: whole ? 0 : (target.bounds.scale ?? 0),
        ...(number
          ? {}
          : {
              valueType:
                first || typeof record[reads[0]!] === 'string'
                  ? ('date' as const)
                  : ('dateTime' as const),
            }),
      },
      first ? { ...record, [reads[0]!]: first[1] } : record,
    );
    if (outcome.kind === 'value')
      return {
        value: first
          ? `${String(outcome.value)}${first[2]!}`
          : writableBulkValue(target, outcome.value),
      };
    if (outcome.kind !== 'absent')
      return {
        cannot: outcome.kind === 'overflow' ? 'tooLarge' : 'notReadable',
      };
    // Copied from an empty field, a field that may be empty becomes so.
    return value.work.kind === 'field' && !target.required
      ? { value: null }
      : { cannot: 'empty' };
  } catch (error) {
    // Hours on a day without a time, or text where a number is meant.
    if (error instanceof TypeError || error instanceof RangeError)
      return { cannot: 'notReadable' };
    throw error;
  }
}

/** A number as it is, however many places it was written with. */
const bare = (value: unknown): unknown => {
  const said = String(value);
  // Typed text comes here too: what is longer than any number is none, and the
  // pattern would look at it for seconds.
  const parts =
    said.length > 80 ? null : /^(-?)0*(\d+?)(?:\.(\d*?)0*)?$/u.exec(said);
  if (!parts) return value;
  const text = `${parts[2]!}${parts[3] ? `.${parts[3]}` : ''}`;
  return text === '0' ? text : `${parts[1]!}${text}`;
};

/**
 * A value as it was read, in the form in which it is written: a number without
 * the places its column adds, a moment without what the server found out about
 * it. So an old value can be put back, and a value of another field be taken.
 */
export function writableBulkValue(
  { fieldKind }: Pick<BulkField, 'fieldKind'>,
  value: unknown,
): unknown {
  if (value === null || value === undefined) return null;
  if (NUMBERS.includes(fieldKind)) return bare(value);
  const moment = SavedDateTimeSchema.safeParse(value).data;
  return moment
    ? {
        schemaVersion: moment.schemaVersion,
        civil: moment.civil,
        offsetSeconds: moment.offsetSeconds,
        ...(moment.zoneSource.kind === 'perRecordIana'
          ? { zone: moment.zone }
          : {}),
      }
    : value;
}

/** Two values of a field are the same; then the record needs no change. */
export const sameBulkValue = (
  field: Pick<BulkField, 'fieldKind'>,
  left: unknown,
  right: unknown,
): boolean => {
  const [a, b] = [left, right].map((value) =>
    JSON.stringify(writableBulkValue(field, value)),
  );
  return a === b;
};

/** Of the rest of a job: how many of it are not in it, because they were left as
 * they are. The same words on the page and from the AI; empty for none. */
export const bulkStays = (count: number): string =>
  count === 0
    ? ''
    : count === 1
      ? '1 that was left as it is stays so and is not in it.'
      : `${count.toLocaleString('en-US')} that were left as they are stay so and are not in it.`;
