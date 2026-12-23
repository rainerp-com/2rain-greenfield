/**
 * READ-RIGHT-1: which query reads a record of one type, and so which right
 * "may this person read this record" asks for. It is the single-record query
 * the type's own create reads back. A type may have other single-record
 * queries with rights of their own (its bookings, its clocked time, a
 * report), so the place in the catalog or the spelling of an ID says nothing.
 *
 * Records nobody creates by hand (a stock movement, a balance) have no
 * create to say it: there the type's plain single-record query is the one,
 * and only when it is the only one. Otherwise there is no answer, and the
 * caller refuses in words. It is never guessed.
 *
 * One function for the authored design and for the compiled catalogs of a
 * pinned release, which spell the same facts differently.
 */
export interface RecordReadDesign {
  readonly operations?: readonly object[] | undefined;
  readonly queries?: readonly object[] | undefined;
}

interface OperationRow {
  readonly lifecycle?: unknown;
  readonly effect?: { readonly kind?: unknown; readonly entity?: unknown };
  /** Authored design. */
  readonly readBack?: unknown;
  /** Compiled catalog. */
  readonly readBackQueryId?: unknown;
}
interface QueryRow {
  readonly queryId?: unknown;
  readonly queryType?: unknown;
  readonly lifecycle?: unknown;
  readonly readModel?: unknown;
  /** Authored design. */
  readonly sourceEntity?: unknown;
  /** Compiled catalog. */
  readonly sourceEntityId?: unknown;
}

const targetOf = (reference: unknown) =>
  (reference as { readonly targetId?: unknown } | null | undefined)?.targetId;

/** The query that reads one record of the type, or undefined: none does. */
export function recordReadQuery<D extends RecordReadDesign>(
  design: D,
  entityId: string,
): NonNullable<D['queries']>[number] | undefined {
  const named = new Set<unknown>();
  for (const operation of (design.operations ?? []) as readonly OperationRow[])
    if (
      operation.lifecycle !== 'retired' &&
      operation.effect?.kind === 'createRecordEffect' &&
      targetOf(operation.effect.entity) === entityId
    )
      named.add(operation.readBackQueryId ?? targetOf(operation.readBack));
  const plain = (design.queries ?? []).filter((candidate) => {
    const query = candidate as QueryRow;
    return (
      query.queryType === 'get' &&
      query.lifecycle !== 'retired' &&
      !query.readModel &&
      (query.sourceEntityId ?? targetOf(query.sourceEntity)) === entityId &&
      (named.size === 0 || named.has(query.queryId))
    );
  });
  return named.size <= 1 && plain.length === 1 ? plain[0] : undefined;
}

/**
 * The same question asked of queries a caller has already narrowed to those it
 * can use (one company, no condition): the type's own read when it is among
 * them, never another one in its place. Undefined: none of them reads it.
 */
export function recordReadAmong<Q extends object>(
  design: RecordReadDesign,
  entityId: string,
  usable: readonly Q[],
): Q | undefined {
  const own = recordReadQuery(design, entityId);
  return usable.find((query) => query === own);
}
