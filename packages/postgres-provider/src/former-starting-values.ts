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
import {
  copiesFromFields,
  releaseDesign,
} from '../../canonical-model/src/design-writes.js';
import { markUpFields } from '../../canonical-model/src/role-reads.js';
import {
  copiesFollowed,
  workedOutToday,
} from '../../runtime/src/agreed-prices.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import type {
  FieldOfType,
  FormerCopy,
  FormerStart,
  LoadedRequestRuntimeDefinition,
} from '../../runtime/src/request-runtime-view.js';
import { verifiedGenerationsSql } from './verified-release-generation.js';

/**
 * LOOKUP-KEEP-1 (review B2): the starting values of releases that were live
 * before. A company may take a rule off, change it or go back to an older
 * release; the amounts the rule wrote are still stored then, and are guarded
 * by what they were made of. COST-LATER-1: so is what a step, a button or a
 * fill of such a release copied (`design-writes.ts`, the one list of them).
 *
 * Only a release whose activation was verified counts: a draft wrote nothing.
 * The releases themselves are read, never the saved change, which only says
 * which of them set a rule or may write: the first one live with that change.
 * A release that no change made (an installed or upgraded application) is
 * asked itself.
 */
/** Each time a release went live, in this environment. */
const WAS_LIVE_SQL = `
    SELECT release.app_package_revision_id AS revision_id, swap.fence,
           swap.recorded_at
      FROM ${verifiedGenerationsSql} AS swap
      JOIN platform.tenant_releases AS release
        ON release.tenant_id = swap.tenant_id
       AND release.environment_id = swap.environment_id
       AND release.release_id = swap.activated_release_id
     WHERE swap.tenant_id = $1 AND swap.environment_id = $2`;

const CHANGED_SQL = `
  WITH RECURSIVE swaps AS (${WAS_LIVE_SQL}
  ), live AS (
    SELECT DISTINCT revision_id FROM swaps
  ), made AS (
    SELECT resulting_revision_id, parent_revision_id,
           position(convert_to('"declareStartingValue"', 'UTF8') IN payload) > 0
             AS starts,
           EXISTS (SELECT FROM unnest($3::text[]) AS kind
             WHERE position(convert_to('"' || kind || '"', 'UTF8') IN payload) > 0)
             AS writes
      FROM platform.customization_patches
     WHERE tenant_id = $1 AND environment_id = $2
  ), back AS (
    SELECT live.revision_id, made.parent_revision_id AS at_id, made.starts,
           made.writes
      FROM live
      JOIN made ON made.resulting_revision_id = live.revision_id
    UNION
    SELECT back.revision_id, made.parent_revision_id,
           back.starts OR made.starts, back.writes OR made.writes
      FROM back
      JOIN made ON made.resulting_revision_id = back.at_id
     WHERE NOT EXISTS (SELECT 1 FROM live WHERE live.revision_id = back.at_id)
  ), said AS (
    SELECT revision_id, bool_or(starts) AS starts, bool_or(writes) AS writes,
           (array_agg(at_id) FILTER (WHERE at_id IN (SELECT revision_id FROM live)))[1]
             AS after_id
      FROM back GROUP BY revision_id
  )
  SELECT swaps.revision_id::text AS id, swaps.recorded_at AS since,
         said.after_id::text AS after,
         coalesce(said.starts, true) AS starts,
         -- Made from one that was never live: nobody else says what it copied.
         coalesce(said.writes OR said.after_id IS NULL, true) AS writes
    FROM swaps LEFT JOIN said USING (revision_id)
   ORDER BY swaps.fence`;

/** What these releases say, whole. */
async function statesOf(
  client: Pick<PoolClient, 'query'>,
  { tenantId }: Pick<TrustedRequestContext, 'tenantId'>,
  ids: readonly string[],
) {
  const { rows } = await client.query<{
    id: string;
    desired_state: Uint8Array;
  }>(
    `SELECT revision_id::text AS id, desired_state
       FROM platform.app_package_revisions
      WHERE tenant_id = $1 AND revision_id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
  return rows;
}

/** One time a release went live. */
interface Swap {
  readonly id: string;
  readonly since: Date;
  /** The release live before it, that it was made from. */
  readonly after: string | null;
  /** Whether what it says is its own, or that of `after`. */
  readonly starts: boolean;
  readonly writes: boolean;
}

interface FormerDesign {
  readonly starts: readonly FormerStart[];
  readonly copies: readonly DesignCopy[];
  /** What it worked out itself from other fields. */
  readonly formulas: readonly DesignCopy[];
}
type DesignCopy = Omit<FormerCopy, 'until'>;

/** A revision never changes, so what it says is read once per process. Only
 * what was found is kept, never the design, and what two of them say once. */
const read = new Map<string, FormerDesign>();
const said = new Map<string, DesignCopy>();
const MAXIMUM_KNOWN = 10_000;
/** A design is about a megabyte, so few of them are held at once. */
const AT_ONCE = 5;
/** More than these are read aside: nobody's page waits for them. */
export const READ_AT_ONCE_AT_MOST = 20;

/**
 * COST-LATER-1: the kinds of change that may set what `design-writes.ts` lists;
 * its test holds the two together. A page or a list arranged anew is not one,
 * so a release that only such changes made is not read.
 */
export const WRITING_KINDS = [
  // A stored calculation may be the only change between two live designs.
  // Its inputs still protect the last answer after the calculation ends.
  'addDerivedValue',
  'addLineTable',
  'addLinkedStep',
  'addPopupActionRevision',
  'declareBookingSlot',
  'declareClockStart',
  'declareDocumentGeneration',
  'declareDueTerms',
  'declareExpectedNeed',
  'declareFollower',
  'declareLifecycle',
  'declareLineFill',
  'declareLineStock',
  // CHANGE-1: what comes back by an ending can be any of these.
  'declareLiveChange',
  'declareMadePlan',
  'declareOwnCompanyBills',
  'extendLifecycle',
  'saveLogicBlock',
] as const;

type Reader = Pick<PoolClient, 'query'>;
type Whose = Pick<TrustedRequestContext, 'tenantId' | 'environmentId'>;

export interface FormerValues {
  readonly starts: readonly FormerStart[];
  readonly copies: readonly FormerCopy[];
  /** Releases still to be read (`readDesigns`), and the fields that may hold a
   * copy one of them made: withheld until it is known. */
  readonly unread: readonly string[];
  readonly mayHold: readonly FieldOfType[];
}

export async function formerValuesOf(
  client: Reader,
  context: Whose,
  live: LoadedRequestRuntimeDefinition,
): Promise<FormerValues> {
  const { rows: swaps } = await client.query<Swap>(CHANGED_SQL, [
    context.tenantId,
    context.environmentId,
    WRITING_KINDS,
  ]);
  const asked = swaps.filter(({ starts, writes }) => starts || writes);
  const all = [...new Set(asked.map(({ id }) => id))];
  const missing = all.filter((id) => !read.has(id));
  if (read.size + missing.length > MAXIMUM_KNOWN) {
    read.clear();
    said.clear();
  }
  const wanted = all.filter((id) => !read.has(id));
  const aside = wanted.length > READ_AT_ONCE_AT_MOST;
  // Its starting values say more than what is withheld, so none is left aside.
  const started = new Set(asked.flatMap((one) => (one.starts ? [one.id] : [])));
  await readDesigns(
    client,
    context,
    aside ? wanted.filter((id) => started.has(id)) : wanted,
  );
  const unread = all.filter((id) => !read.has(id));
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
  for (const id of all)
    for (const { key, start } of keyed(read.get(id)?.starts ?? []))
      if (!today.has(key)) found.set(JSON.stringify(start), start);
  return {
    starts: Object.freeze([...found.values()]),
    copies: copiesGone(swaps, live),
    unread,
    mayHold: unread.length
      ? await possibleTargets(client, context, swaps.at(-1)!.id)
      : [],
  };
}

/** Reads what these releases wrote, a few at a time, once per process. */
export async function readDesigns(
  client: Reader,
  { tenantId }: Whose,
  ids: readonly string[],
): Promise<void> {
  for (let at = 0; at < ids.length; at += AT_ONCE)
    for (const [id, design] of await designsAt(
      client,
      tenantId,
      ids.slice(at, at + AT_ONCE),
    )) {
      read.set(id, formerDesign(design));
      // One is some 15 ms of work: others are answered in between.
      await new Promise((next) => setImmediate(next));
    }
}

async function designsAt(
  client: Reader,
  tenantId: string,
  ids: readonly string[],
): Promise<readonly (readonly [string, StoredDefinition])[]> {
  const rows = await statesOf(client, { tenantId }, ids);
  // Only deliberately deferred revisions may be absent. In particular a
  // missing live design cannot mean there are no fields left to protect.
  const returned = new Set(rows.map(({ id }) => id));
  for (const id of ids)
    if (!returned.has(id))
      throw new Error(`release revision ${id} cannot be read`);
  return rows.map(({ id, desired_state: state }) => [
    id,
    JSON.parse(Buffer.from(state).toString('utf8')) as StoredDefinition,
  ]);
}

/** Copies can also carry text and dates. Until the earlier releases are
 * read, protect every custom field that could have received one. */
async function possibleTargets(
  client: Reader,
  context: Whose,
  live: string,
): Promise<readonly FieldOfType[]> {
  const designs = await designsAt(client, context.tenantId, [live]);
  return Object.freeze(
    designs.flatMap(([, { fields }]) =>
      fields
        .filter(({ fieldId }) => fieldId.includes(':field.custom_'))
        .map(({ fieldId, entity }) => ({ entityId: entity.targetId, fieldId })),
    ),
  );
}

/** The copies today's design does not make, and the fields it works out no
 * more. One it still makes is today's to judge: on a bill it may be shown. */
function copiesGone(
  swaps: readonly Swap[],
  live: LoadedRequestRuntimeDefinition,
): readonly FormerCopy[] {
  const bySwap = new Map(swaps.map((one) => [one.id, one]));
  /** What a release copied: its own, or that of the one it was made from. */
  const designOf = (id: string | null): FormerDesign | undefined => {
    for (let at = id === null ? undefined : bySwap.get(id); at;) {
      if (at.writes || at.starts) return read.get(at.id);
      at = at.after === null ? undefined : bySwap.get(at.after);
    }
    return undefined;
  };
  const designs = swaps.map(({ id }) => designOf(id));
  if (!designs.some((one) => one?.copies.length || one?.formulas.length))
    return [];
  const made = new Set(
    copiesFromFields(releaseDesign(live.projections)).map(({ to, from }) =>
      JSON.stringify([to, from]),
    ),
  );
  const worked = workedOutToday(live);
  // The same field can have a new formula while older rows still carry
  // the original answer. Only an identical formula is covered today.
  // formerDesign interns complete descriptions, including the inputs.
  const current = new Set(designs.at(-1)?.formulas);
  const gone = new Map<DesignCopy, string | undefined>();
  // In the order they were live: the last one with it says until when.
  designs.forEach((design, at) => {
    const until = swaps[at + 1]?.since.toISOString();
    for (const one of design?.copies ?? [])
      if (!made.has(JSON.stringify([one.fieldId, one.from])))
        gone.set(one, until);
    for (const one of design?.formulas ?? [])
      if (!worked.has(one.fieldId) || !current.has(one)) gone.set(one, until);
  });
  return Object.freeze(
    [...gone].map(([one, until]) =>
      Object.freeze({ ...one, ...(until !== undefined && { until }) }),
    ),
  );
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
  readonly derivedTotals?: readonly { readonly fieldId: string }[];
  readonly rollups?: readonly { readonly fieldId: string }[];
  readonly openItems?: readonly {
    readonly entityId: string;
    readonly lines?: { readonly relationId?: string };
  }[];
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
    readonly fieldType?: { readonly kind: string };
  }[];
}

/** The links of linked records a rule goes through. */
const linksFollowed = (rule: StartingValueDeclaration): readonly string[] =>
  [
    rule.through,
    ...(rule.next ?? []).map(({ through }) => through),
    rule.otherwise?.kind === 'linked' ? rule.otherwise.through : undefined,
  ].filter((id) => id !== undefined);

/** All that one release wrote or worked out from other fields. */
function formerDesign(definition: StoredDefinition): FormerDesign {
  const owner = new Map(
    definition.fields.map((one) => [one.fieldId, one.entity.targetId]),
  );
  const money = moneyOf(definition);
  // As `copiesOf` finds the invoices of a running release, and their lines.
  const items = definition.openItems ?? [];
  const lines = new Set(items.map((item) => item.lines?.relationId));
  const invoices = new Set([
    ...items.map(({ entityId }) => entityId),
    ...(definition.relations ?? [])
      .filter(({ relationId }) => lines.has(relationId))
      .map(({ sourceEntity }) => sourceEntity.targetId),
  ]);
  const kept = (
    fieldId: string,
    from: unknown,
    by: string,
  ): readonly DesignCopy[] => {
    const entityId = owner.get(fieldId);
    if (entityId === undefined) return [];
    const named = JSON.stringify(from).match(/[^"]+/gu) ?? [];
    const prices = [...new Set(named)]
      .filter((id) => money.has(id) && owner.has(id))
      .map((id) => ({ entityId: owner.get(id)!, fieldId: id }));
    const one = Object.freeze({ entityId, fieldId, from, by, prices });
    const key = JSON.stringify(one);
    if (!said.has(key)) said.set(key, one);
    return [said.get(key)!];
  };
  return {
    starts: startsIn(definition),
    copies: copiesFollowed(definition, invoices).flatMap(({ to, from, by }) =>
      kept(to, from, by),
    ),
    formulas: [
      ...(definition.derivedDecimals ?? []),
      ...(definition.derivedTotals ?? []),
      ...(definition.rollups ?? []),
    ]
      .filter(({ fieldId }) => fieldId.includes(':field.custom_'))
      .flatMap(({ fieldId, ...from }) => kept(fieldId, from, 'a calculation')),
  };
}

const moneyOf = (definition: StoredDefinition): ReadonlySet<string> =>
  new Set(
    (definition.logicalFields ?? [])
      .filter(({ logicalType }) => logicalType === 'money')
      .map(({ fieldId }) => fieldId),
  );

/** The starting values of one release, each with all it was made of. */
export function startsIn(definition: StoredDefinition): readonly FormerStart[] {
  const rules = startingValues(definition.resolvedValues);
  if (!rules.length) return [];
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
  const money = moneyOf(definition);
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
