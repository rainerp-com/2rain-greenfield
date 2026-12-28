/**
 * CANCELLED-CHARGES-1: when a billed record was cancelled, and when it was
 * opened again. Which stages are cancelled is the owner's own mark, asked by
 * the one rule there is (`cancelledStagesIn`), never a name. When it moved is
 * what every accepted change stored of its stage; nothing new is kept. A line
 * is cancelled with the record it stands on.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { Pool, PoolClient } from 'pg';

import { staysCalledOff } from '../../canonical-model/src/billed-moves.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { stageBook } from './billed-stands.js';
import { pageBatchedRead, rowRead } from './charge-page.js';
import { cancelledStagesIn } from './first-stage.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { storageOf } from './release-payload.js';
import { withTrustedRequestRead } from './request-context.js';

export interface CalledOffTime {
  readonly start: string;
  /** Null: it is cancelled now. */
  readonly end: string | null;
}
/** One change of a record's stage, in the order they were made. */
export interface StageChange {
  readonly at: string;
  /** Where it led: to a cancelled stage, or to one that only closes the record
   * (`staysCalledOff`) and so takes up nothing that was cancelled. */
  readonly to: 'off' | 'closed' | 'on';
}

/** The time in which a record was cancelled. `now` is where it stands at the
 * moment of the review: for the bill that a cancelling prepares itself, that
 * change is stored only with the rest of the press. */
export function calledOffTimes(
  changes: readonly StageChange[],
  now: StageChange,
): readonly CalledOffTime[] {
  const times: { start: string; end: string | null }[] = [];
  for (const { at, to } of [...changes, now]) {
    const last = times.at(-1);
    const open = last?.end === null ? last : undefined;
    if (to === 'off' && !open) times.push({ start: at, end: null });
    else if (to === 'on' && open) open.end = at;
  }
  return together(times);
}

/** Several such times as one list, in order and apart; empty ones are gone. */
export function together(
  times: readonly CalledOffTime[],
): readonly CalledOffTime[] {
  const result: { start: string; end: string | null }[] = [];
  const at = Date.parse;
  for (const one of [...times].sort((a, b) => at(a.start) - at(b.start))) {
    if (one.end !== null && at(one.end) <= at(one.start)) continue;
    const last = result.at(-1);
    if (last && (last.end === null || at(last.end) >= at(one.start))) {
      if (last.end !== null && (one.end === null || at(one.end) > at(last.end)))
        last.end = one.end;
    } else result.push({ ...one });
  }
  return result;
}

/** On which record a line stood, and when; without a bound, always. */
interface Stood {
  readonly from?: string | undefined;
  readonly until?: string | undefined;
}
/** Of these times what lies while a line stood there. */
export function within(
  times: readonly CalledOffTime[],
  { from, until }: Stood,
): readonly CalledOffTime[] {
  const at = Date.parse;
  return times.flatMap(({ start, end }) => {
    const since = from !== undefined && at(from) > at(start) ? from : start;
    const to =
      until !== undefined && (end === null || at(until) < at(end))
        ? until
        : end;
    return to === null || at(since) < at(to) ? [{ start: since, end: to }] : [];
  });
}

/** The stages of a type that say something here, and the field they are in. */
interface Stages {
  readonly fieldId: string;
  readonly off: readonly string[];
  readonly closed: readonly string[];
}
/** What of a type can be cancelled: its own stages, and the records it is a
 * line of. Null where neither can: then nothing is ever asked. */
interface Watched {
  readonly own: Stages;
  readonly parents: readonly (Stages & {
    readonly entityId: string;
    readonly relationId: string;
    readonly column: string;
  })[];
}
const watched = new WeakMap<
  StorageTargetPayloadV1,
  Map<string, Watched | null>
>();
function watchedOf(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  entityId: string,
): Watched | null {
  const known = watched.get(storage) ?? new Map<string, Watched | null>();
  watched.set(storage, known);
  const found = known.get(entityId);
  if (found !== undefined) return found;
  const of = (id: string): Stages => {
    const book = stageBook(view, storage, id);
    return {
      fieldId: book?.stateFieldId ?? '',
      off: cancelledStagesIn(view, storage, id),
      closed: book
        ? [...new Set(book.moves.map(({ to }) => to))].filter((state) =>
            staysCalledOff(book, state),
          )
        : [],
    };
  };
  const own = of(entityId);
  const parents = storage.relations.flatMap((relation) => {
    if (
      relation.sourceEntityId !== entityId ||
      relation.ownership !== 'parentScopedChild'
    )
      return [];
    const parent = of(relation.targetEntityId);
    return parent.off.length
      ? [
          {
            ...parent,
            entityId: relation.targetEntityId,
            relationId: relation.relationId,
            column: relation.relationColumn.physicalName,
          },
        ]
      : [];
  });
  const answer = own.off.length || parents.length ? { own, parents } : null;
  known.set(entityId, answer);
  return answer;
}

const UTC = `to_char(d.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

async function changesOf(
  client: PoolClient,
  view: RequestRuntimeView,
  entityId: string,
  { fieldId, off, closed }: Stages,
  records: readonly string[],
): Promise<ReadonlyMap<string, readonly StageChange[]>> {
  const { rows } = await client.query<{ id: string } & StageChange>(
    `SELECT d.record_id AS id, ${UTC} AS at,
            CASE WHEN c#>>'{newState,value}'=ANY($6::text[]) THEN 'off'
                 WHEN c#>>'{newState,value}'=ANY($7::text[]) THEN 'closed' ELSE 'on' END AS "to"
       FROM platform.trust_business_change_documents d
      CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
      WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=ANY($4::text[])
        AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=$5
      ORDER BY d.record_id, d.revision, d.recorded_at`,
    [
      view.tenantId,
      view.environmentId,
      entityId,
      [...records],
      auditFieldId(fieldId),
      [...off],
      [...closed],
    ],
  );
  const found = new Map<string, StageChange[]>();
  for (const { id, at, to } of rows)
    found.set(id, [...(found.get(id) ?? []), { at, to }]);
  return found;
}

/** One record as its table has it, with the changes of its stage. */
interface Moves {
  readonly changes: readonly StageChange[];
  /** The stage it stands in now. */
  readonly now: StageChange['to'];
}
type Entity = StorageTargetPayloadV1['entities'][number];
const entityOf = (
  storage: StorageTargetPayloadV1,
  entityId: string,
): Entity => {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  if (!entity) throw new Error(`The storage misses ${entityId}`);
  return entity;
};

/** The stages of some records of one type, and what each is a line of. */
async function stagesOf(
  client: PoolClient,
  view: RequestRuntimeView,
  entity: Entity,
  own: Stages,
  records: readonly string[],
  links: readonly string[] = [],
): Promise<
  ReadonlyMap<string, Moves & { readonly links: readonly (string | null)[] }>
> {
  const column = entity.columns.find((c) => c.canonicalFieldId === own.fieldId);
  const stage = own.off.length && column && identifier(column.physicalName);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{
      id: string;
      stage: string | null;
      links: (string | null)[];
    }>(
      `SELECT record_id::text AS id, ${stage ? `${stage}::text` : 'NULL'} AS stage,
              ARRAY[${links.map((link) => `${identifier(link)}::text`).join(',')}]::text[] AS links
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=ANY($3::uuid[])`,
      [view.tenantId, view.environmentId, [...records]],
    ),
  );
  const changes = stage
    ? await changesOf(client, view, entity.entityId, own, records)
    : new Map<string, readonly StageChange[]>();
  const at = (state: string | null): StageChange['to'] =>
    state !== null && own.off.includes(state)
      ? 'off'
      : state !== null && own.closed.includes(state)
        ? 'closed'
        : 'on';
  return new Map(
    rows.map((row) => [
      row.id,
      {
        changes: changes.get(row.id) ?? [],
        now: at(row.stage),
        links: row.links,
      },
    ]),
  );
}

/** Which records each line stood on: one that was moved brings its own days
 * along, and never takes those of the record it came to. */
async function stoodOn(
  client: PoolClient,
  view: RequestRuntimeView,
  entityId: string,
  relationId: string,
  now: ReadonlyMap<string, string | null>,
): Promise<
  ReadonlyMap<string, readonly (Stood & { readonly parent: string })[]>
> {
  const { rows } = await client.query<{
    id: string;
    at: string;
    was: string;
  }>(
    `SELECT d.record_id AS id, ${UTC} AS at, c#>>'{oldState,value}' AS was
       FROM platform.trust_business_change_documents d
      CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
      WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=ANY($4::text[])
        AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=$5
        AND c#>>'{oldState,value}' IS NOT NULL
      ORDER BY d.record_id, d.revision, d.recorded_at`,
    [
      view.tenantId,
      view.environmentId,
      entityId,
      [...now.keys()],
      auditFieldId(relationId),
    ],
  );
  return new Map(
    [...now].map(([id, parent]) => {
      const left = rows.filter((row) => row.id === id);
      return [
        id,
        [
          ...left.map((row, k) => ({
            parent: row.was,
            from: left[k - 1]?.at,
            until: row.at,
          })),
          ...(parent ? [{ parent, from: left.at(-1)?.at }] : []),
        ],
      ];
    }),
  );
}

/** Of each record its own stages first, then those of what it is a line of. */
async function movesOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  entityId: string,
  { own, parents }: Watched,
  records: readonly string[],
): Promise<ReadonlyMap<string, readonly (Moves & Stood)[]>> {
  const mine = await stagesOf(
    client,
    view,
    entityOf(storage, entityId),
    own,
    records,
    parents.map(({ column }) => column),
  );
  const found = new Map<string, (Moves & Stood)[]>(
    records.map((id) => {
      const one = mine.get(id);
      return [id, one ? [one] : []];
    }),
  );
  for (const [k, parent] of parents.entries()) {
    const stood = await stoodOn(
      client,
      view,
      entityId,
      parent.relationId,
      new Map([...mine].map(([id, one]) => [id, one.links[k] ?? null])),
    );
    const above = await stagesOf(
      client,
      view,
      entityOf(storage, parent.entityId),
      parent,
      [
        ...new Set(
          [...stood.values()].flatMap((all) => all.map((one) => one.parent)),
        ),
      ],
    );
    for (const [id, all] of stood)
      for (const { parent: on, from, until } of all) {
        const of = above.get(on);
        if (of) found.get(id)!.push({ ...of, from, until });
      }
  }
  return found;
}

/** Since when a record is cancelled that an action into this stage takes up
 * again; null where it takes up nothing, also while the record it is a line of
 * is cancelled itself. */
export async function takenUpSince(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  {
    entityId,
    recordId,
  }: { readonly entityId: string; readonly recordId: string },
  stage: string,
): Promise<string | null> {
  const watch = watchedOf(view, storage, entityId);
  if (!watch || [...watch.own.off, ...watch.own.closed].includes(stage))
    return null;
  const [own, ...above] = (
    await movesOf(client, view, storage, entityId, watch, [recordId])
  ).get(recordId)!;
  const at = new Date().toISOString();
  const since = (one: Moves & Stood) =>
    within(calledOffTimes(one.changes, { at, to: one.now }), one).find(
      ({ end }) => end === null,
    )?.start ?? null;
  return own && !above.some((one) => since(one) !== null) ? since(own) : null;
}

/**
 * When this record, or one it is a line of, was cancelled, as a review at the
 * moment `asOf` finds it. What the review reads of the record is of one
 * revision, and the write that follows refuses a record that moved meanwhile.
 * A page asks for all its records in one read.
 */
export async function calledOffOf(
  pool: Pool,
  view: RequestRuntimeView,
  {
    entityId,
    recordId,
  }: { readonly entityId: string; readonly recordId: string },
  asOf: string,
): Promise<readonly CalledOffTime[]> {
  const storage = await storageOf(pool, view);
  const watch = watchedOf(view, storage, entityId);
  if (!watch) return [];
  const scope = `called-off:${view.requestId}:${view.release.releaseId}:${entityId}`;
  const read = (records: readonly string[]) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) => movesOf(client, view, storage, entityId, watch, records),
    );
  const moves = await rowRead(`${scope}:${recordId}`, () =>
    pageBatchedRead<readonly (Moves & Stood)[]>(
      scope,
      recordId,
      read,
      async () => (await read([recordId])).get(recordId)!,
    ),
  );
  return together(
    moves.flatMap(({ changes, now, from, until }) =>
      within(calledOffTimes(changes, { at: asOf, to: now }), { from, until }),
    ),
  );
}
