import { derivedOperandIds, termReadsToday } from './line-totals.js';
import type { DerivedTerm } from './line-totals-schema.js';
import { recordReadQuery } from './record-read-query.js';

/**
 * COPY-LEFT-1: what a line has may be a figure that is worked out from the
 * records that link to it ("Received so far"), so that a button that makes a
 * record copies only what is left. One rule for the form, the change and the
 * compiler, for every line type a company makes.
 *
 * Such a figure is a sum or a count of records, or is worked out from those and
 * from numbers of the line. It is never an amount of money (its currency is
 * another matter), clocked or booked time, a figure inside a window of dates or
 * one that asks TODAY. It is read where a person reads the line.
 */
interface Typed {
  readonly kind: string;
  readonly scale?: number;
  readonly baseUnit?: { readonly targetId: string };
}
interface FieldRow {
  readonly fieldId: string;
  readonly label: string;
  readonly entity: { readonly targetId: string };
  readonly lifecycle?: string;
  readonly fieldType: unknown;
}
interface Total {
  readonly fieldId: string;
  readonly entityId: string;
  readonly label: string;
  readonly operator: string;
  readonly source?: unknown;
  readonly window?: unknown;
  readonly aggregandFieldId?: string;
}
interface Derived {
  readonly fieldId: string;
  readonly entityId: string;
  readonly label: string;
  readonly scale: number;
  readonly gives?: string;
  readonly expression: DerivedTerm;
}
type Design = {
  readonly fields: readonly object[];
  readonly entities: readonly object[];
  readonly operations?: readonly object[];
  readonly queries?: readonly object[];
};
const rows = <T>(design: object, key: string): readonly T[] => {
  const value = (design as Readonly<Record<string, unknown>>)[key];
  return Array.isArray(value) ? (value as T[]) : [];
};

/** Every figure of a record type that is worked out when it is looked at. */
export const workedOutTotals = (
  design: object,
  entityId: string,
): readonly { readonly fieldId: string; readonly label: string }[] =>
  [...rows<Total>(design, 'rollups'), ...rows<Derived>(design, 'derivedTotals')]
    .filter((one) => one.entityId === entityId)
    .map(({ fieldId, label }) => ({ fieldId, label }));

/** Why this figure cannot say what a line has, for a difference that goes into
 * `into`; null when it can. */
export function shortfallTotalProblem(
  design: Design,
  lineEntityId: string,
  fieldId: string,
  into: { readonly label: string; readonly fieldType: unknown },
): string | null {
  const field = (id: string) =>
    (design.fields as readonly FieldRow[]).find(
      (one) => one.fieldId === id && one.lifecycle !== 'retired',
    );
  const money = new Set(
    rows<{
      readonly reportSource?: {
        readonly amounts?: readonly { readonly fieldId: string }[];
      };
    }>(design, 'entities').flatMap(
      (one) => one.reportSource?.amounts?.map((a) => a.fieldId) ?? [],
    ),
  );
  const totals = new Map(
    rows<Total>(design, 'rollups').map((one) => [one.fieldId, one]),
  );
  const derived = new Map(
    rows<Derived>(design, 'derivedTotals').map((one) => [one.fieldId, one]),
  );
  const label =
    totals.get(fieldId)?.label ?? derived.get(fieldId)?.label ?? fieldId;
  const target = into.fieldType as Typed;
  /** The places of a number of records or of what they add up to. */
  const counted = (id: string): { scale: number } | string => {
    const total = totals.get(id)!;
    if (total.source !== undefined || total.window !== undefined)
      return `${label} goes by time or by dates; choose a total of records.`;
    if (total.operator === 'count') return { scale: 0 };
    if (total.operator !== 'sum')
      return `${label} is the smallest or the largest of several; choose a sum or a count.`;
    const adds = total.aggregandFieldId!;
    if (totals.has(adds)) return counted(adds);
    const type = field(adds)?.fieldType as Typed | undefined;
    if (!type || money.has(adds) || !NUMBERS.has(type.kind))
      return `${label} adds up no plain quantity; choose a total that does.`;
    if (
      type.kind !== target.kind ||
      type.baseUnit?.targetId !== target.baseUnit?.targetId
    )
      return `${label} and ${into.label} are counted in different units.`;
    return { scale: type.scale ?? 0 };
  };
  const plain = (id: string, seen: ReadonlySet<string>): string | null => {
    if (seen.has(id)) return null;
    if (totals.has(id)) {
      const known = counted(id);
      return typeof known === 'string' ? known : null;
    }
    const one = derived.get(id);
    if (!one) {
      const type = field(id)?.fieldType as Typed | undefined;
      return type && !money.has(id) && NUMBERS.has(type.kind)
        ? null
        : `${label} is worked out from something that is no plain quantity.`;
    }
    if (one.gives !== undefined) return `${label} is no number.`;
    if (termReadsToday(one.expression))
      return `${label} asks what day it is; choose a figure that does not.`;
    for (const operand of derivedOperandIds(one.expression)) {
      const problem = plain(operand, new Set([...seen, id]));
      if (problem) return problem;
    }
    return null;
  };
  const figure = totals.get(fieldId) ?? derived.get(fieldId);
  if (figure?.entityId !== lineEntityId)
    return 'Choose a figure of the line itself for what it has.';
  if (!recordReadQuery(design, lineEntityId))
    return 'Nobody can open such a line by itself, so what it has cannot be read.';
  const problem = plain(fieldId, new Set());
  if (problem) return problem;
  const total = totals.get(fieldId);
  const made = total
    ? counted(fieldId)
    : { scale: derived.get(fieldId)!.scale };
  if (typeof made === 'string') return made;
  return 'scale' in target && target.scale! < made.scale
    ? `${label} has more decimals than ${into.label} keeps.`
    : null;
}
const NUMBERS = new Set(['exactDecimalFieldType', 'quantityFieldType']);
