/**
 * NUMBER-OWN-1: a type its owner calls by its number has the number as its
 * first name key and the name it had as its second. A record without a number
 * goes by that second one. Read from a design or from the query catalog of a
 * release; a type nobody asked this for answers nothing.
 */
type Row = Record<string, unknown>;

/**
 * The end of the name key a number got (`resolve-key.<type>_called_by_number`;
 * a second field that is numbered later gets `_2` behind it, and so on). No key of the application itself may end so: a built-in type that is found
 * by a number of its own (a customer) goes on being called by its name.
 */
export const NUMBER_NAME_KEY = 'called_by_number';

export interface CalledByNumber {
  readonly numberFieldId: string;
  /** What a record without a number is called by. */
  readonly nameFieldId: string | undefined;
}

export function calledByNumber(
  source: unknown,
  entityId: string,
): CalledByNumber | undefined {
  const queries = (source as { queries?: unknown } | null | undefined)?.queries;
  if (!Array.isArray(queries) || !/:entity\.custom_/u.test(entityId))
    return undefined;
  const start = `:resolve-key.${entityId.split(':entity.').at(-1)!}_${NUMBER_NAME_KEY}`;
  const target = (value: unknown) =>
    String((value as { targetId?: unknown } | undefined)?.targetId);
  const resolve = (queries as readonly Row[]).find(
    (q) =>
      q.lifecycle !== 'retired' &&
      q.queryType === 'resolve' &&
      (q.sourceEntityId ?? target(q.sourceEntity)) === entityId,
  );
  const keys = [...((resolve?.resolveMatchKeys ?? []) as readonly Row[])].sort(
    (a, b) => Number(a.orderKey) - Number(b.orderKey),
  );
  const first = keys[0];
  const number = (key: Row) => {
    const [, end] = String(key.matchKeyId).split(start);
    return end !== undefined && /^(?:_\d+)?$/u.test(end);
  };
  if (!first || !number(first)) return undefined;
  // Not a number the type was called by before this one.
  const name = keys.find((key) => !number(key));
  const fieldOf = (key: Row) => String(key.fieldId ?? target(key.field));
  return {
    numberFieldId: fieldOf(first),
    nameFieldId: name && fieldOf(name),
  };
}

const said = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

/**
 * What a label field of a record says. Only where that field is the number its
 * type is called by, and the record has none, the name it had says it instead.
 */
export function labelOrName<T>(
  source: unknown,
  record: {
    readonly entityId: string;
    readonly values: Readonly<Record<string, T>>;
  },
  fieldId: string,
  value: T,
): T {
  if (said(value)) return value;
  const called = calledByNumber(source, record.entityId);
  const name =
    called?.numberFieldId === fieldId && called.nameFieldId
      ? record.values[called.nameFieldId]
      : undefined;
  return said(name) ? name : value;
}
