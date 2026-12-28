/**
 * CANCELLED-CHARGES-1: when a billed record was cancelled, and when it was
 * opened again. Which stages are cancelled is the owner's own mark, asked by
 * the one rule there is (`cancelledStagesIn`), never a name. When it moved is
 * what every accepted change stored of its stage; nothing new is kept. A line
 * is cancelled with the record it stands on.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { Pool, PoolClient } from 'pg';

import { stageFieldOf } from '../../runtime/src/bill-stages.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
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
  readonly stage: string | null;
}

/** The time in which a record was in one of these stages. `now`: it stands in
 * one at this moment, whether its change is stored already or, for the bill
 * that the cancelling itself prepares, only with the rest of that press. */
export function calledOffTimes(
  changes: readonly StageChange[],
  cancelled: readonly string[],
  now?: string,
): readonly CalledOffTime[] {
  const times: { start: string; end: string | null }[] = [];
  for (const { at, stage } of changes) {
    const off = stage !== null && cancelled.includes(stage);
    const last = times.at(-1);
    const open = last?.end === null ? last : undefined;
    if (off && !open) times.push({ start: at, end: null });
    else if (!off && open) open.end = at;
  }
  if (now !== undefined && times.at(-1)?.end !== null)
    times.push({ start: now, end: null });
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

/** What of a type can be cancelled: its own stages, and the records it is a
 * line of. Null where neither can: then nothing is ever asked. */
interface Watched {
  readonly own: {
    readonly fieldId: string;
    readonly stages: readonly string[];
  };
  readonly parents: readonly {
    readonly entityId: string;
    readonly column: string;
    readonly fieldId: string;
    readonly stages: readonly string[];
  }[];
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
  const of = (id: string) => ({
    fieldId: stageFieldOf(view, id) ?? '',
    stages: cancelledStagesIn(view, storage, id),
  });
  const own = of(entityId);
  const parents = storage.relations.flatMap((relation) => {
    if (
      relation.sourceEntityId !== entityId ||
      relation.ownership !== 'parentScopedChild'
    )
      return [];
    const parent = of(relation.targetEntityId);
    return parent.stages.length
      ? [
          {
            ...parent,
            entityId: relation.targetEntityId,
            column: relation.relationColumn.physicalName,
          },
        ]
      : [];
  });
  const answer = own.stages.length || parents.length ? { own, parents } : null;
  known.set(entityId, answer);
  return answer;
}

async function changesOf(
  client: PoolClient,
  view: RequestRuntimeView,
  entityId: string,
  fieldId: string,
  records: readonly string[],
): Promise<ReadonlyMap<string, readonly StageChange[]>> {
  const { rows } = await client.query<{
    id: string;
    at: string;
    stage: string | null;
  }>(
    `SELECT d.record_id AS id, c#>>'{newState,value}' AS stage,
            to_char(d.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at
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
    ],
  );
  const found = new Map<string, StageChange[]>();
  for (const { id, at, stage } of rows)
    found.set(id, [...(found.get(id) ?? []), { at, stage }]);
  return found;
}

/** One record as its table has it, with the changes of its stage. */
interface Moves {
  readonly changes: readonly StageChange[];
  /** It stands in a cancelled stage. */
  readonly off: boolean;
  readonly stages: readonly string[];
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
  { fieldId, stages }: Watched['own'],
  records: readonly string[],
  links: readonly string[] = [],
): Promise<
  ReadonlyMap<string, Moves & { readonly links: readonly (string | null)[] }>
> {
  const column = entity.columns.find((c) => c.canonicalFieldId === fieldId);
  const stage = stages.length && column && identifier(column.physicalName);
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
    ? await changesOf(client, view, entity.entityId, fieldId, records)
    : new Map<string, readonly StageChange[]>();
  return new Map(
    rows.map((row) => [
      row.id,
      {
        changes: changes.get(row.id) ?? [],
        off: row.stage !== null && stages.includes(row.stage),
        stages,
        links: row.links,
      },
    ]),
  );
}

/** Of each record its own stages first, then those of what it is a line of. */
async function movesOf(
  pool: Pool,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  entityId: string,
  { own, parents }: Watched,
  records: readonly string[],
): Promise<ReadonlyMap<string, readonly Moves[]>> {
  return withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => {
      const mine = await stagesOf(
        client,
        view,
        entityOf(storage, entityId),
        own,
        records,
        parents.map(({ column }) => column),
      );
      const above: ReadonlyMap<string, Moves>[] = [];
      for (const [k, parent] of parents.entries())
        above.push(
          await stagesOf(
            client,
            view,
            entityOf(storage, parent.entityId),
            parent,
            [...new Set([...mine.values()].flatMap((m) => m.links[k] ?? []))],
          ),
        );
      return new Map(
        records.map((id) => {
          const one = mine.get(id);
          return [
            id,
            one
              ? [
                  one,
                  ...one.links.flatMap(
                    (link, k) => (link && above[k]!.get(link)) || [],
                  ),
                ]
              : [],
          ];
        }),
      );
    },
  );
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
    movesOf(pool, view, storage, entityId, watch, records);
  const moves = await rowRead(`${scope}:${recordId}`, () =>
    pageBatchedRead<readonly Moves[]>(scope, recordId, read, async () =>
      (await read([recordId])).get(recordId)!,
    ),
  );
  return together(
    moves.flatMap(({ changes, off, stages }) =>
      calledOffTimes(changes, stages, off ? asOf : undefined),
    ),
  );
}
