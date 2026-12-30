import type { PoolClient } from 'pg';

import {
  startingValueCopies,
  startingValueReads,
  startingValues,
  startsByPlaces,
  type CompiledStartingValue,
  type StartingValueDeclaration,
} from '../../canonical-model/src/starting-value-schema.js';
import {
  costPartsOf,
  costsAfter,
  NO_FORMER_COSTS,
  type FormerCosts,
} from '../../canonical-model/src/outside-costs.js';
import { markUpFields } from '../../canonical-model/src/role-reads.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import type {
  FormerStart,
  LoadedRequestRuntimeDefinition,
} from '../../runtime/src/request-runtime-view.js';
import { verifiedGenerationsSql } from './verified-release-generation.js';

/**
 * LOOKUP-KEEP-1 (review B2): the starting values of releases that were live
 * before. A company may take a rule off, change it or go back to an older
 * release; the amounts the rule wrote are still stored then, and are guarded
 * by what they were made of.
 *
 * Only a release whose activation was verified counts: a draft wrote nothing.
 * The releases themselves are read, never the saved change, which only says
 * which of them set a rule: the first one live with that change. A release
 * that no change made (an installed or upgraded application) is asked itself.
 */
const WAS_LIVE_SQL = `
    SELECT release.app_package_revision_id AS revision_id, swap.fence
      FROM ${verifiedGenerationsSql} AS swap
      JOIN platform.tenant_releases AS release
        ON release.tenant_id = swap.tenant_id
       AND release.environment_id = swap.environment_id
       AND release.release_id = swap.activated_release_id
     WHERE swap.tenant_id = $1 AND swap.environment_id = $2`;

const CHANGED_SQL = `
  WITH RECURSIVE live AS (
    SELECT DISTINCT revision_id FROM (${WAS_LIVE_SQL}) AS was
  ), made AS (
    SELECT resulting_revision_id, parent_revision_id,
           position(convert_to('"declareStartingValue"', 'UTF8') IN payload) > 0
             AS starts
      FROM platform.customization_patches
     WHERE tenant_id = $1 AND environment_id = $2
  ), back AS (
    SELECT live.revision_id, made.parent_revision_id AS at_id, made.starts
      FROM live
      JOIN made ON made.resulting_revision_id = live.revision_id
    UNION
    SELECT back.revision_id, made.parent_revision_id, made.starts
      FROM back
      JOIN made ON made.resulting_revision_id = back.at_id
     WHERE NOT back.starts
       AND NOT EXISTS (SELECT 1 FROM live WHERE live.revision_id = back.at_id)
  )
  SELECT revision_id::text AS id FROM back WHERE starts
  UNION
  SELECT revision_id::text FROM live
   WHERE NOT EXISTS (
     SELECT 1 FROM made WHERE made.resulting_revision_id = live.revision_id)`;

/** What these releases say; null for one without the words asked for. */
async function statesOf(
  client: Pick<PoolClient, 'query'>,
  { tenantId }: Pick<TrustedRequestContext, 'tenantId'>,
  ids: readonly string[],
  words = '',
) {
  const { rows } = await client.query<{
    id: string;
    desired_state: Uint8Array | null;
  }>(
    `SELECT revision_id::text AS id,
            CASE WHEN $3 = '' OR position(convert_to($3, 'UTF8')
                                          IN desired_state) > 0
                 THEN desired_state END AS desired_state
       FROM platform.app_package_revisions
      WHERE tenant_id = $1 AND revision_id = ANY($2::uuid[])`,
    [tenantId, ids, words],
  );
  return rows;
}

/** A revision never changes, so what it says is read once per process. */
const read = new Map<string, readonly FormerStart[]>();
const MAXIMUM_KNOWN = 2_000;

export async function formerStartsOf(
  client: Pick<PoolClient, 'query'>,
  context: Pick<TrustedRequestContext, 'tenantId' | 'environmentId'>,
  live: LoadedRequestRuntimeDefinition,
): Promise<readonly FormerStart[]> {
  const { rows } = await client.query<{ id: string }>(CHANGED_SQL, [
    context.tenantId,
    context.environmentId,
  ]);
  const ids = rows.map(({ id }) => id);
  if (read.size + ids.length > MAXIMUM_KNOWN) read.clear();
  const wanted = ids.filter((id) => !read.has(id));
  if (wanted.length)
    for (const { id, desired_state: state } of await statesOf(
      client,
      context,
      wanted,
      '"kind":"start"',
    ))
      read.set(id, state ? startsIn(state) : []);
  const today = new Set(
    operationsOf(live).flatMap((operation) =>
      startingValues(operation.inputContract?.resolvedValues).map((rule) =>
        keyOf(
          rule.fieldId,
          startingValueReads(rule),
          startingValueCopies(rule),
        ),
      ),
    ),
  );
  const found = new Map<string, FormerStart>();
  for (const id of ids)
    for (const { key, start } of keyed(read.get(id) ?? []))
      if (!today.has(key)) found.set(JSON.stringify(start), start);
  return Object.freeze([...found.values()]);
}

/** How far the releases of an environment were walked, and what held a cost by
 * then. What was live stays so, hence only newer ones are read again. */
interface Walked {
  readonly ids: readonly string[];
  readonly held: FormerCosts;
  readonly parts: string;
}
const walked = new Map<string, Walked>();
const MAXIMUM_WALKED = 200;
/** Whole releases, held at the same time. */
const READ_AT_ONCE = 8;

/**
 * OUTSIDE-1: every field that held what an item costs, or a value made of it,
 * while some release was live, the live one included. They are walked in the
 * order in which they went live: a rule may pass on what an earlier one left.
 * Asked by "Show outside" and its preview alone, never by an ordinary page.
 */
export async function formerCostsOf(
  client: Pick<PoolClient, 'query'>,
  context: Pick<TrustedRequestContext, 'tenantId' | 'environmentId'>,
): Promise<FormerCosts> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT revision_id::text AS id FROM (${WAS_LIVE_SQL}) AS was
      ORDER BY fence`,
    [context.tenantId, context.environmentId],
  );
  const ids = rows.map(({ id }) => id);
  const key = `${context.tenantId}/${context.environmentId}`;
  const known = walked.get(key);
  let now: Walked = known?.ids.every((id, at) => ids[at] === id)
    ? known
    : { ids: [], held: NO_FORMER_COSTS, parts: '' };
  while (now.ids.length < ids.length) {
    const next = ids.slice(now.ids.length, now.ids.length + READ_AT_ONCE);
    const states = new Map(
      (await statesOf(client, context, [...new Set(next)])).map(
        ({ id, desired_state: state }) => [id, state] as const,
      ),
    );
    let { held, parts } = now;
    for (const id of next) {
      const state = states.get(id);
      // One that cannot be read must not pass for one without a cost.
      if (!state) throw new Error(`release revision ${id} cannot be read`);
      const own = costPartsOf(JSON.parse(Buffer.from(state).toString('utf8')));
      const text = JSON.stringify(own);
      if (text !== parts) held = costsAfter(own, held);
      parts = text;
    }
    now = { ids: [...now.ids, ...next], held, parts };
  }
  if (now !== known) {
    if (walked.size >= MAXIMUM_WALKED) walked.clear();
    walked.set(key, now);
  }
  return now.held;
}

/** OUTSIDE-1, E: the designs that were live, in the order in which they last went
 * live, up to and with this generation. */
export async function liveDesignIdsOf(
  client: Pick<PoolClient, 'query'>,
  context: Pick<TrustedRequestContext, 'tenantId' | 'environmentId'>,
  upTo: string,
): Promise<readonly string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT revision_id::text AS id FROM (${WAS_LIVE_SQL}) AS was
      WHERE fence <= $3 GROUP BY revision_id ORDER BY max(fence)`,
    [context.tenantId, context.environmentId, upTo],
  );
  return rows.map(({ id }) => id);
}
/** Those designs, a few held at a time. */
export async function* designsOf(
  client: Pick<PoolClient, 'query'>,
  context: Pick<TrustedRequestContext, 'tenantId'>,
  ids: readonly string[],
): AsyncGenerator<{ readonly id: string; readonly design: unknown }> {
  for (let at = 0; at < ids.length; at += READ_AT_ONCE) {
    const some = ids.slice(at, at + READ_AT_ONCE);
    const states = new Map(
      (await statesOf(client, context, some)).map(
        ({ id, desired_state: state }) => [id, state] as const,
      ),
    );
    for (const id of some) {
      const state = states.get(id);
      // One that cannot be read must not pass for one that left nothing.
      if (!state) throw new Error(`release revision ${id} cannot be read`);
      yield { id, design: JSON.parse(Buffer.from(state).toString('utf8')) };
    }
  }
}

const keyOf = (
  fieldId: string,
  reads: readonly string[],
  copies: readonly string[],
) => JSON.stringify([fieldId, [...reads].sort(), [...copies].sort()]);
const keys = new WeakMap<FormerStart, string>();
const keyed = (starts: readonly FormerStart[]) =>
  starts.map((start) => ({
    start,
    key: keys.get(start) ?? keyOf(start.fieldId, start.from, start.copies),
  }));

function operationsOf({ projections }: LoadedRequestRuntimeDefinition) {
  const { operations } = projections.operation.payload as unknown as {
    readonly operations?: readonly {
      readonly inputContract?: {
        readonly resolvedValues?: readonly CompiledStartingValue[];
      };
    }[];
  };
  return operations ?? [];
}

interface StoredDefinition {
  readonly resolvedValues?: readonly StartingValueDeclaration[];
  readonly derivedDecimals?: readonly { readonly fieldId: string }[];
  readonly rollups?: readonly { readonly fieldId: string }[];
  readonly logicalFields?: readonly {
    readonly fieldId: string;
    readonly logicalType?: string;
  }[];
  readonly relations?: readonly {
    readonly relationId: string;
    readonly sourceEntity: { readonly targetId: string };
  }[];
  readonly fields: readonly {
    readonly fieldId: string;
    readonly entity: { readonly targetId: string };
  }[];
}

/** The links of linked records a rule goes through. */
const linksFollowed = (rule: StartingValueDeclaration): readonly string[] =>
  [
    rule.through,
    ...(rule.next ?? []).map(({ through }) => through),
    rule.otherwise?.kind === 'linked' ? rule.otherwise.through : undefined,
  ].filter((id) => id !== undefined);

/** The starting values of one release, each with all it was made of. */
export function startsIn(state: Uint8Array): readonly FormerStart[] {
  const definition = JSON.parse(
    Buffer.from(state).toString('utf8'),
  ) as StoredDefinition;
  const rules = startingValues(definition.resolvedValues);
  const madeOf = new Map<string, string[]>();
  const add = (fieldId: string, from: unknown) =>
    madeOf.set(fieldId, [...(madeOf.get(fieldId) ?? []), JSON.stringify(from)]);
  for (const one of [
    ...(definition.derivedDecimals ?? []),
    ...(definition.rollups ?? []),
  ]) {
    const { fieldId, ...rest } = one;
    add(fieldId, rest);
  }
  for (const rule of rules) add(rule.fieldId, startingValueReads(rule));
  const owner = new Map([
    ...definition.fields.map(
      (field) => [field.fieldId, field.entity.targetId] as const,
    ),
    // LINK-START-1: a link that a link starts from, or that is followed.
    ...(definition.relations ?? []).map(
      (link) => [link.relationId, link.sourceEntity.targetId] as const,
    ),
  ]);
  const money = new Set(
    (definition.logicalFields ?? [])
      .filter(({ logicalType }) => logicalType === 'money')
      .map(({ fieldId }) => fieldId),
  );
  const all = (ids: readonly string[]) => {
    const from = new Set(ids);
    for (let size = -1; size !== from.size;) {
      size = from.size;
      for (const id of [...from])
        for (const text of madeOf.get(id) ?? [])
          for (const candidate of owner.keys())
            if (text.includes(`"${candidate}"`)) from.add(candidate);
    }
    return from;
  };
  return rules.map((rule) => {
    const from = all(startingValueReads(rule));
    const start: FormerStart = Object.freeze({
      entityId: rule.entityId,
      fieldId: rule.fieldId,
      basisFieldId: rule.basisFieldId,
      ...(rule.referenceValueFieldId !== undefined && {
        referenceValueFieldId: rule.referenceValueFieldId,
      }),
      ...(startsByPlaces(rule) && { places: true as const }),
      sources: Object.freeze([
        ...new Set(
          [...startingValueReads(rule), ...linksFollowed(rule)].flatMap(
            (id) => owner.get(id) ?? [],
          ),
        ),
      ]),
      from: Object.freeze([...from]),
      copies: Object.freeze([...all(startingValueCopies(rule))]),
      markUp: Object.freeze(markUpFields(rule)),
      ...(rule.bands && { markUpEntityId: rule.bands.entityId }),
      prices: Object.freeze(
        [...from]
          .filter((id) => money.has(id) && owner.has(id))
          .map((id) => ({ entityId: owner.get(id)!, fieldId: id })),
      ),
    });
    keys.set(
      start,
      keyOf(rule.fieldId, startingValueReads(rule), startingValueCopies(rule)),
    );
    return start;
  });
}
