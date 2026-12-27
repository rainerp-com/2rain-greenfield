import type { PoolClient } from 'pg';

import {
  startingValueCopies,
  startingValueReads,
  startingValues,
  startsByPlaces,
  type CompiledStartingValue,
  type StartingValueDeclaration,
} from '../../canonical-model/src/starting-value-schema.js';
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
const CHANGED_SQL = `
  WITH RECURSIVE live AS (
    SELECT DISTINCT release.app_package_revision_id AS revision_id
      FROM ${verifiedGenerationsSql} AS swap
      JOIN platform.tenant_releases AS release
        ON release.tenant_id = swap.tenant_id
       AND release.environment_id = swap.environment_id
       AND release.release_id = swap.activated_release_id
     WHERE swap.tenant_id = $1 AND swap.environment_id = $2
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

const STATES_SQL = `
  SELECT revision_id::text AS id,
         CASE WHEN position(convert_to('"kind":"start"', 'UTF8')
                            IN desired_state) > 0
              THEN desired_state END AS desired_state
    FROM platform.app_package_revisions
   WHERE tenant_id = $1 AND revision_id = ANY($2::uuid[])`;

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
  if (wanted.length) {
    const states = await client.query<{
      id: string;
      desired_state: Uint8Array | null;
    }>(STATES_SQL, [context.tenantId, wanted]);
    for (const { id, desired_state: state } of states.rows)
      read.set(id, state ? startsIn(state) : []);
  }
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
