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

const fences = new Map<string, ServiceUseFence>();

export function registerServiceUseFence(
  binding: string,
  fence: ServiceUseFence,
) {
  const prior = fences.get(binding);
  if (prior && prior !== fence)
    throw new Error(`Service-use binding ${binding} has two fences`);
  fences.set(binding, fence);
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
