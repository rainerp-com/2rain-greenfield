import {
  bindLineTotals,
  derivedOperandIds,
  termReadsToday,
} from './line-totals.js';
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
  readonly filter?: unknown;
  readonly aggregandFieldId?: string;
  readonly relationId?: string;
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
export function shortfallTotalChecker(
  design: Parameters<typeof bindLineTotals>[0],
) {
  // The form offers several figures for each destination. Bind once per
  // design being checked, and only if a computed figure is actually used.
  let bound: ReturnType<typeof bindLineTotals> | undefined;
  return (lineEntityId: string, fieldId: string, into: Destination) =>
    check(
      design,
      lineEntityId,
      fieldId,
      into,
      () => (bound ??= bindLineTotals(design)),
    );
}

interface Destination {
  readonly label: string;
  readonly fieldType: unknown;
}
function check(
  design: Design,
  lineEntityId: string,
  fieldId: string,
  into: Destination,
  bind: () => ReturnType<typeof bindLineTotals>,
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
  const counted = (
    id: string,
    seen = new Set<string>(),
  ): { scale: number } | string => {
    if (seen.has(id)) return `${label} cannot be worked out from itself.`;
    seen.add(id);
    const total = totals.get(id)!;
    if (total.source !== undefined || total.window !== undefined)
      return `${label} goes by time or by dates; choose a total of records.`;
    if (total.operator === 'count') return { scale: 0 };
    if (total.operator !== 'sum')
      return `${label} is the smallest or the largest of several; choose a sum or a count.`;
    const adds = total.aggregandFieldId!;
    if (totals.has(adds)) return counted(adds, seen);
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
  // A count is a plain number. Dividing quantities of the same unit also
  // gives a plain number, even where every sum in the formula is in kg.
  const binding = bind();
  if (binding.status !== 'bound') return binding.message;
  const result = binding.binding.totalTypes.get(fieldId);
  const sameUnit =
    result &&
    result.currency === null &&
    (result.unit === null
      ? target.kind === 'exactDecimalFieldType'
      : target.kind === 'quantityFieldType' &&
        result.unit === target.baseUnit?.targetId);
  if (!sameUnit)
    return `${label} and ${into.label} are counted in different units.`;
  return 'scale' in target && target.scale! < made.scale
    ? `${label} has more decimals than ${into.label} keeps.`
    : null;
}

/** The figure and every one it is worked out from, totals of totals included. */
function figuresBehind(design: object, fieldId: string): ReadonlySet<string> {
  const derived = new Map(
    rows<Derived>(design, 'derivedTotals').map((one) => [one.fieldId, one]),
  );
  const totals = new Map(
    rows<Total>(design, 'rollups').map((one) => [one.fieldId, one]),
  );
  const read = new Set([fieldId]);
  for (const id of read) {
    for (const operand of derivedOperandIds(
      derived.get(id)?.expression ?? NOTHING,
    ))
      read.add(operand);
    const adds = totals.get(id)?.aggregandFieldId;
    if (adds !== undefined) read.add(adds);
  }
  return read;
}

/** Whether the figure counts only the records that meet a condition, so that
 * what a button just made may not be counted yet. */
export function shortfallHasCondition(
  design: object,
  fieldId: string,
): boolean {
  const read = figuresBehind(design, fieldId);
  return rows<Total>(design, 'rollups').some(
    (one) => read.has(one.fieldId) && one.filter !== undefined,
  );
}

/**
 * The links of the new line through which this figure counts what the button
 * makes, and whether it adds up the field the difference goes into. The new
 * line has to name its line by such a link, or the next press would find all
 * of it left once more.
 */
function countedLinks(
  design: Design,
  fieldId: string,
  toLineEntityId: string,
  intoFieldId: string,
): { readonly links: readonly string[]; readonly grows: boolean } {
  const read = figuresBehind(design, fieldId);
  const mine = new Set(
    rows<{
      readonly relationId: string;
      readonly sourceEntity: { readonly targetId: string };
    }>(design, 'relations')
      .filter((one) => one.sourceEntity.targetId === toLineEntityId)
      .map((one) => one.relationId),
  );
  const behind = rows<Total>(design, 'rollups').filter(
    (one) => read.has(one.fieldId) && mine.has(one.relationId ?? ''),
  );
  const adding = behind.filter(
    (one) => one.operator === 'sum' && one.aggregandFieldId === intoFieldId,
  );
  // The link of the total that adds up the field, before one that only counts.
  const by = adding.length ? adding : behind;
  return {
    links: [...new Set(by.map((one) => one.relationId!))],
    grows: adding.length > 0,
  };
}
const NOTHING: DerivedTerm = { kind: 'decimalLiteral', value: '0' };

/** The link the button has to write into each new line; absent where the figure
 * counts nothing of them, or through more than one link. */
export function shortfallLink(
  design: Design,
  fieldId: string,
  toLineEntityId: string,
  intoFieldId: string,
): string | undefined {
  const { links } = countedLinks(design, fieldId, toLineEntityId, intoFieldId);
  return links.length === 1 ? links[0] : undefined;
}

/** Why what such a button makes would not count, and so be made again; null
 * where it counts, or where the button is pressed once. */
export function shortfallCountsProblem(
  design: Design,
  button: {
    readonly fieldId: string;
    readonly toLineEntityId: string;
    readonly intoFieldId: string;
    readonly link: string | undefined;
    readonly again: boolean;
  },
  into: { readonly label: string },
): string | null {
  const { links, grows } = countedLinks(
    design,
    button.fieldId,
    button.toLineEntityId,
    button.intoFieldId,
  );
  const label =
    workedOutLabel(design, button.fieldId) ?? 'The figure for what it has';
  if (button.again && !grows)
    return `${label} does not add up ${into.label}, so what the button makes would not count and the next press would make it again. Choose a total of ${into.label}, or let the button be pressed once.`;
  if (button.link === undefined && links.length > 1)
    return `${label} counts the new lines by ${String(links.length)} links of theirs, so it is not clear which one the button writes. Choose a figure that goes by one link.`;
  return links.length && !links.includes(button.link ?? '')
    ? `${label} counts the new lines by their link to this one, so the button has to write that link into each of them.`
    : null;
}
const workedOutLabel = (design: object, fieldId: string): string | undefined =>
  [
    ...rows<Total>(design, 'rollups'),
    ...rows<Derived>(design, 'derivedTotals'),
  ].find((one) => one.fieldId === fieldId)?.label;
const NUMBERS = new Set(['exactDecimalFieldType', 'quantityFieldType']);
