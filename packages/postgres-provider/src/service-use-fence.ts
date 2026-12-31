import type { PoolClient } from 'pg';
import type { ServiceUseOwnerCursor } from '../../canonical-model/src/service-evidence.js';

/** The PostgreSQL half of the service-use protocol: a provider compares every
 * owner's cursor with the one a consumer read, on the consumer's transaction
 * and in the provider's own lock order, so the comparison holds until commit.
 * It throws when any cursor moved. */
export type ServiceUseFence = (
  client: PoolClient,
  releaseId: string,
  fence: number,
  owners: readonly ServiceUseOwnerCursor[],
) => Promise<void>;

/** Whose use is another one now; a fence that cannot tell throws any error. */
export class StaleUseError extends Error {
  constructor(
    message: string,
    readonly recordIds: readonly string[],
  ) {
    super(message);
  }
}

const fences = new Map<string, ServiceUseFence>();
/** TWO-PRICED-RULES-1: of which part of a record a cursor tells, where one
 * record has several that each move by themselves. */
const parts = new Map<string, (cursor: string) => string>();

export function registerServiceUseFence(
  binding: string,
  fence: ServiceUseFence,
  /** Absent: a record has one cursor, and two that differ mean that it moved. */
  partOf?: (cursor: string) => string,
) {
  const prior = fences.get(binding);
  if (prior && prior !== fence)
    throw new Error(`Service-use binding ${binding} has two fences`);
  fences.set(binding, fence);
  if (partOf) parts.set(binding, partOf);
}

/** The fence for a read-model binding, or undefined when no provider
 * registered one (the consumer refuses). */
export function serviceUseFence(binding: string): ServiceUseFence | undefined {
  return fences.get(binding);
}

/**
 * INVOICE-WORDS-1: whether the owner still uses the same things as at an
 * earlier cursor (`since`): the same machine out, whatever its times are now.
 * Only the provider knows what was used, and it answers yes or no, never which.
 */
export type ServiceUseSameThings = (
  client: PoolClient,
  releaseId: string,
  fence: number,
  owner: { readonly queryId: string; readonly recordId: string },
  since: string,
) => Promise<boolean>;

const sameThings = new Map<string, ServiceUseSameThings>();

export function registerServiceUseSameThings(
  binding: string,
  same: ServiceUseSameThings,
) {
  const prior = sameThings.get(binding);
  if (prior && prior !== same)
    throw new Error(`Service-use binding ${binding} has two answers`);
  sameThings.set(binding, same);
}

/** The provider's answer, or undefined when none registered one: then a
 * consumer cannot tell, and says so by taking it for another thing. */
export const serviceUseSameThings = (
  binding: string,
): ServiceUseSameThings | undefined => sameThings.get(binding);

/**
 * SEVERAL-UNITS-1: the fences of several lines as each provider wants them: all
 * its owners in ONE call, because it locks them in an order of its own. Taken
 * line by line, two writers that share two of them could each hold one and wait
 * for the other. Providers in the order of their names, but for the last ones,
 * whose lock is always the last one taken; `null` when one owner, or one part
 * of it, was read at two cursors: then one of them has moved.
 */
export function useFencesTogether<
  Use extends ServiceUseOwnerCursor & { readonly binding: string },
>(
  uses: readonly Use[],
  last: readonly string[] = [],
): readonly (readonly [string, readonly ServiceUseOwnerCursor[]])[] | null {
  const byBinding = new Map<string, Map<string, ServiceUseOwnerCursor>>();
  for (const { binding, queryId, entityId, recordId, cursor } of uses) {
    const owners = byBinding.get(binding) ?? new Map();
    byBinding.set(binding, owners);
    const part = parts.get(binding)?.(cursor);
    const key = JSON.stringify([entityId, recordId, ...(part ? [part] : [])]);
    const known = owners.get(key) as ServiceUseOwnerCursor | undefined;
    if (known && known.cursor !== cursor) return null;
    owners.set(key, { queryId, entityId, recordId, cursor });
  }
  const place = (binding: string) => (last.includes(binding) ? 1 : 0);
  return [...byBinding]
    .sort(([a], [b]) => place(a) - place(b) || (a < b ? -1 : 1))
    .map(
      ([binding, owners]) =>
        [
          binding,
          [...owners.values()].sort((a, b) =>
            a.recordId === b.recordId
              ? a.cursor < b.cursor
                ? -1
                : 1
              : a.recordId < b.recordId
                ? -1
                : 1,
          ),
        ] as const,
    );
}
