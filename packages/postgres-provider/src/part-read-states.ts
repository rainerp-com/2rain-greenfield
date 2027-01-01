/**
 * PARTS-2, reads: what the database says of the parts that are not of every
 * company (0512, 0513). What each consists of is read with the release,
 * for only a go-live writes it; how each stands is one statement when a request is
 * let in, whatever the number of rows, parts and companies. A release without such
 * a part makes no request ask anything.
 */
import type { Pool, PoolClient } from 'pg';
import { engineParts } from '../../canonical-model/src/engine-parts.js';
import type { BoxAway } from '../../canonical-model/src/parts-away.js';
import { keepPartBoxes } from './part-write-boxes.js';

import type {
  PartsOfRequest,
  PartThings,
} from '../../runtime/src/part-reads.js';
import {
  ruleByActor,
  type TrustedRequestContext,
} from '../../runtime/src/request-context.js';
import type { LoadedRequestRuntimeDefinition } from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestRead } from './request-context.js';

/** The release with what its parts consist of. Until the states are read each of
 * them is away in every company. */
export async function withPartThings(
  client: PoolClient,
  definition: LoadedRequestRuntimeDefinition,
): Promise<LoadedRequestRuntimeDefinition> {
  const { rows } = await client.query<
    PartThings & {
      stored: readonly BoxAway[];
      finishes: readonly string[];
    }
  >(
    // One statement. Only the writer keeps the fillers and the finishing
    // acts, in a private map, even on a release older than the part.
    `WITH things AS MATERIALIZED (SELECT * FROM platform.part_things_read()),
          sharing AS (
            SELECT p.part, jsonb_object_agg(p.thing, jsonb_strip_nulls(
              jsonb_build_object('and',p.box->>'and','or',p.box->>'or')))
                FILTER (WHERE p.sort='box' AND (p.box ? 'and' OR p.box ? 'or')) AS rules,
              jsonb_agg(p.box ORDER BY p.thing) FILTER (WHERE p.sort='box') AS stored,
              array_agg(p.thing) FILTER (WHERE p.sort='act' AND p.finishes) AS finishes
              FROM platform.parts_of(ARRAY(SELECT DISTINCT unnest(boxes) FROM things) || $1::text[]) p
             GROUP BY p.part
          )
     SELECT part AS "partId",label,reads,pages,boxes,coalesce(rules,'{}'::jsonb) AS "sharedBoxes",
            coalesce(stored,'[]'::jsonb) AS stored,coalesce(finishes,'{}'::text[]) AS finishes
       FROM things LEFT JOIN sharing USING(part) ORDER BY part`,
    [engineParts().flatMap((part) => part.finishes ?? [])],
  );
  const things = rows.map(({ stored, finishes, ...part }) => {
    keepPartBoxes(part, stored, finishes);
    return part;
  });
  return things.length
    ? Object.freeze({
        ...definition,
        parts: { things, seen: '', rows: [], mine: [] },
      })
    : definition;
}

/** The release as this request sees it. A read that fails lets nobody in. */
export async function withPartStates(
  pool: Pool,
  context: TrustedRequestContext,
  definition: LoadedRequestRuntimeDefinition,
): Promise<LoadedRequestRuntimeDefinition> {
  const { parts } = definition;
  if (!parts) return definition;
  const { things } = parts;
  const { rows } = await withTrustedRequestRead(pool, context, (client) =>
    client.query<{
      stands: PartsOfRequest['rows'];
      theirs: readonly string[] | null;
      seen: string;
    }>(
      'SELECT stands,theirs::text[] AS theirs,seen::text AS seen FROM platform.part_reads($1::text[])',
      [things.map(({ partId }) => partId)],
    ),
  );
  const [told] = rows;
  if (rows.length !== 1 || !told || !Array.isArray(told.stands))
    throw new Error('How the parts of this release stand was not answered');
  // Whoever acts for somebody works in the one company of their order.
  const mine = ruleByActor<readonly string[] | null>(context, {
    person: () => told.theirs,
    aiEmployee: ({ companyId }) => [companyId],
    scheduledRun: ({ companyId }) => [companyId],
    program: ({ companyId }) => [companyId],
  });
  return Object.freeze({
    ...definition,
    parts: {
      things,
      seen: told.seen,
      rows: told.stands,
      mine,
    },
  });
}
