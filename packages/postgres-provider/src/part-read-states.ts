/**
 * PARTS-2, reads: what the database says of the parts that are not of every
 * company. What each consists of is read with the release, for only a go-live
 * writes it; how each stands is one statement when a request is let in, whatever
 * the number of rows, parts and companies. A release without such a part makes no
 * request ask anything.
 */
import type { Pool, PoolClient } from 'pg';

import type {
  PartsOfRequest,
  PartThings,
} from '../../runtime/src/part-reads.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import type { LoadedRequestRuntimeDefinition } from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestRead } from './request-context.js';

/** Both halves, so that a test can stand in for the rows. */
export interface PartRowsRead {
  things(client: PoolClient): Promise<readonly PartThings[]>;
  states(
    client: PoolClient,
    parts: readonly string[],
  ): Promise<Omit<PartsOfRequest, 'things'>>;
}

/** The release with what its parts consist of. Until the states are read each of
 * them is away in every company. */
export async function withPartThings(
  rows: PartRowsRead,
  client: PoolClient,
  definition: LoadedRequestRuntimeDefinition,
): Promise<LoadedRequestRuntimeDefinition> {
  const things = await rows.things(client);
  return things.length
    ? Object.freeze({
        ...definition,
        parts: { things, seen: '', rows: [], mine: [] },
      })
    : definition;
}

/** The release as this request sees it. A read that fails lets nobody in. */
export async function withPartStates(
  rows: PartRowsRead,
  pool: Pool,
  context: TrustedRequestContext,
  definition: LoadedRequestRuntimeDefinition,
): Promise<LoadedRequestRuntimeDefinition> {
  const { parts } = definition;
  if (!parts) return definition;
  const { things } = parts;
  const states = await withTrustedRequestRead(pool, context, (client) =>
    rows.states(
      client,
      things.map(({ partId }) => partId),
    ),
  );
  return Object.freeze({ ...definition, parts: { things, ...states } });
}

/** Nothing until the rows are there (slice 1). */
export const PART_ROWS: PartRowsRead = {
  things: () => Promise.resolve([]),
  states: () => Promise.reject(new Error('The parts could not be read.')),
};
