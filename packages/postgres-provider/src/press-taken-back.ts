/**
 * START-UNDO-1: what one press made, what stands on each of those records, and
 * the receipt of taking them back. It reads the ties a press stores already
 * (`platform.press_made`, 0327) and decides; it calls nothing off itself: the
 * gateway does, through the ordinary door of each record's own action, in the
 * one transaction in which this plan was read again under the locks.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { listOr } from '../../canonical-model/src/bill-stages.js';
import {
  TAKE_BACK_READ,
  TAKE_BACK_REASON,
  TAKE_BACK_REASON_LENGTH,
  type TakeBackDeclaration,
} from '../../canonical-model/src/press-undo.js';
import { clocksRead } from '../../canonical-model/src/record-fact.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationExecutionRequest,
  type SemanticOperationResultEnvelope,
  type TakeBackPlan,
  type TaskStepPreview,
} from '../../runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import { billedLines } from './billed-stands.js';
import { sourceStateFieldId } from './docgen-bill.js';
import { overStates } from './docgen-per-linked.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { factCatalogs } from './record-facts.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { namingColumns, parentOf } from './record-merge-references.js';
import { withRecordWrite } from './record-writer-transaction.js';
import { generationsOf } from './step-locks.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';

type Entity = StorageTargetPayloadV1['entities'][number];
/** More than one press makes at most (50 records, their lines, followers). */
const RECORDS_CAP = 10_000;
/** How many records the refusal names one by one. */
const NAMED = 25;

export const TAKE_BACK_STALE =
  'Something changed since you read this. Look at it again; nothing was undone.';
const UNSEEN =
  'This press made something you may not see, so you cannot undo it. Nothing was undone. Ask somebody who may see all of it.';

export function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

const HERE = (alias: string) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
     AND ${alias}.environment_id = north_star_internal.trusted_environment_id()`;

interface MadeRecord {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: number;
  readonly state: string | null;
  /** The record this is a line of. */
  readonly lineOf: string | null;
  readonly archived: boolean;
  readonly over: boolean;
}
/** One thing that stands on a made record; a record that names it, or a count. */
type Holding =
  | {
      readonly kind: 'record';
      readonly entityId: string;
      readonly recordId: string;
    }
  | { readonly kind: string; readonly times: number };
interface Found {
  readonly company: string;
  readonly revision: number;
  readonly state: string | null;
  /** None: nothing it made still stands. */
  readonly press: string | null;
  readonly headers: readonly MadeRecord[];
  readonly lines: readonly MadeRecord[];
  /** What the press did besides making records. */
  readonly moved: readonly string[];
  readonly partOfAnother: boolean;
  readonly holdings: ReadonlyMap<string, readonly Holding[]>;
  /** Clocked seconds of a made record; null where this person may not read it. */
  readonly seconds: ReadonlyMap<string, number | null>;
}

interface Asked {
  readonly ctx: PostgresCapabilityOperationExecutorContext;
  readonly storage: StorageTargetPayloadV1;
  readonly generation: TakeBackDeclaration;
}
interface At {
  readonly view: RequestRuntimeView;
  readonly recordId: string;
}

const entityOf = (storage: StorageTargetPayloadV1, id: string): Entity => {
  const entity = storage.entities.find((e) => e.entityId === id);
  if (!entity?.legalEntity) throw new Error(`take back: storage misses ${id}`);
  return entity;
};
/** A record type's name, from its record page. */
const labelOf = (view: RequestRuntimeView, entityId: string): string => {
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: readonly {
      readonly surfaceId: string;
      readonly label?: string;
    }[];
  };
  const page = surfaces?.find(
    ({ surfaceId }) =>
      surfaceId === `${entityId.replace(':entity.', ':surface.')}_detail`,
  );
  return (page?.label ?? 'record').replace(/\s+(?:detail|form|list)$/iu, '');
};

/** The stage column of a type, whoever moves it. */
function stageOf(view: RequestRuntimeView, entity: Entity) {
  const field = sourceStateFieldId(
    view.projections.operation.payload,
    entity.entityId,
  );
  const name =
    entity.columns.find((c) => c.canonicalFieldId === field)?.physicalName ??
    entity.derivedStateFields.find((d) => d.fieldId === field)?.physicalName;
  return name && identifier(name);
}

/** The records whose once-store names this button: the pressed one, or, where
 * the button makes one for each linked record, those. */
async function sourcesOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  pressOperationId: string,
  recordId: string,
): Promise<readonly string[] | null> {
  const button = generationsOf(view).find(
    (one) => one.operationId === pressOperationId,
  );
  if (!button) return null;
  const linked =
    button.target.kind === 'create' ? button.target.perLinked : undefined;
  if (!linked) return [recordId];
  const relation = storage.relations.find(
    (r) => r.relationId === linked.relationId,
  );
  if (!relation) throw new Error('take back: storage misses a link');
  const { rows } = await client.query<{ id: string }>(
    `SELECT l.record_id::text AS id
       FROM ${fulfillmentTable(entityOf(storage, relation.sourceEntityId))} l
      WHERE ${HERE('l')} AND l.${identifier(relation.relationColumn.physicalName)} = $1`,
    [recordId],
  );
  return rows.map(({ id }) => id);
}

async function readMade(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  company: string,
  made: ReadonlyMap<string, readonly string[]>,
): Promise<readonly MadeRecord[]> {
  const out: MadeRecord[] = [];
  for (const [entityId, ids] of made) {
    const entity = entityOf(storage, entityId);
    const stage = stageOf(view, entity);
    const up = parentOf(storage, entity);
    const { stateIds } = overStates(view, entity);
    const { rows } = await client.query<{
      id: string;
      revision: string;
      state: string | null;
      line_of: string | null;
      archived: boolean;
    }>(
      `SELECT m.record_id::text AS id, m.revision::text AS revision,
              ${stage ? `m.${stage}::text` : 'NULL::text'} AS state,
              ${up ? `m.${identifier(up.link.relationColumn.physicalName)}::text` : 'NULL::text'} AS line_of,
              m.archived_at IS NOT NULL AS archived
         FROM ${fulfillmentTable(entity)} m
        WHERE ${HERE('m')} AND m.record_id = ANY($1::uuid[])
          AND m.${identifier(entity.legalEntity!.column)} = $2
        ORDER BY m.record_id`,
      [ids, company],
    );
    for (const row of rows)
      out.push({
        entityId,
        recordId: row.id,
        revision: Number(row.revision),
        state: row.state,
        lineOf: row.line_of,
        archived: row.archived,
        over: row.archived || stateIds.includes(row.state ?? ''),
      });
  }
  return out;
}

/** Live records outside the press that name one of its records: by a link, or,
 * for the program's own documents, by the stored id. Under the module role. */
async function namedBy(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  pressed: string,
  own: readonly MadeRecord[],
): Promise<readonly { readonly at: string; readonly holding: Holding }[]> {
  const out: { at: string; holding: Holding }[] = [];
  const types = new Set(own.map(({ entityId }) => entityId));
  const ids = own.map(({ recordId }) => recordId);
  for (const entity of storage.entities) {
    if (entity.lifecycle !== 'active') continue;
    const builtIn = !/:entity\.custom_/u.test(entity.entityId);
    const linkColumns = storage.relations
      .filter(
        (r) =>
          r.sourceEntityId === entity.entityId && types.has(r.targetEntityId),
      )
      .map((r) => ({
        name: r.relationColumn.physicalName,
        uuid: r.relationColumn.postgresqlType === 'uuid',
      }));
    const columns = [
      ...linkColumns,
      ...(builtIn
        ? namingColumns(storage, entity, new Set<string>())
        : []
      ).filter(({ name }) => !linkColumns.some((one) => one.name === name)),
    ];
    if (!columns.length) continue;
    const up = parentOf(storage, entity);
    for (const { name, uuid } of columns) {
      const column = identifier(name);
      const { rows } = await client.query<{
        at: string;
        id: string;
        holder: string | null;
      }>(
        `SELECT r.${column}::text AS at, r.record_id::text AS id,
                ${up ? `r.${identifier(up.link.relationColumn.physicalName)}::text` : 'NULL::text'} AS holder
           FROM ${fulfillmentTable(entity)} r
          WHERE ${HERE('r')} AND r.${column} = ANY($1::${uuid ? 'uuid' : 'text'}[])
            AND r.archived_at IS NULL AND r.record_id <> ALL($2::uuid[])
          ORDER BY r.record_id LIMIT ${String(NAMED + 1)}`,
        [ids, [...ids, pressed]],
      );
      for (const row of rows) {
        // A line is named by the document a person opens; the pressed record
        // names what it made by its own design.
        if (row.holder === pressed) continue;
        const inside = up && ids.includes(row.holder ?? '');
        out.push({
          at: row.at,
          holding: inside
            ? { kind: 'line', times: 1 }
            : up && row.holder
              ? {
                  kind: 'record',
                  entityId: up.parent.entityId,
                  recordId: row.holder,
                }
              : { kind: 'record', entityId: entity.entityId, recordId: row.id },
        });
      }
    }
  }
  return out;
}

/** Clocked time as this person may read it (0285, 0312 decide that). */
async function clockedSeconds(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  records: readonly MadeRecord[],
): Promise<ReadonlyMap<string, number | null>> {
  const out = new Map<string, number | null>(
    records.map(({ recordId }) => [recordId, null]),
  );
  for (const entityId of new Set(records.map((one) => one.entityId))) {
    const ids = records.flatMap((one) =>
      one.entityId === entityId ? [one.recordId] : [],
    );
    const [read] = clocksRead(entityId, factCatalogs(view));
    const permission = (
      view.projections.query.payload as unknown as {
        readonly queries: readonly {
          readonly queryId: string;
          readonly permissionId: string;
        }[];
      }
    ).queries.find((one) => one.queryId === read?.queryId)?.permissionId;
    if (!permission) continue;
    const given = [
      view.release.releaseId,
      permission,
      entityId,
      ids,
      ids.map(() => company),
      ids.map(() => true),
    ];
    for (const reader of [
      'time_seconds_for_records',
      'time_running_for_records',
    ])
      for (const row of (
        await client.query<{ record: string; seconds: string }>(
          `SELECT record::text AS record, seconds::text AS seconds
             FROM platform.${reader}($1::uuid,$2::text,$3::text,$4::uuid[],$5::uuid[],$6::boolean[])`,
          given,
        )
      ).rows)
        out.set(row.record, (out.get(row.record) ?? 0) + Number(row.seconds));
  }
  return out;
}

async function find(
  client: PoolClient,
  { storage, generation }: Asked,
  { view, recordId }: At,
): Promise<Found | null> {
  const under = <T>(run: () => Promise<T>) =>
    withModuleRuntimeRole(client, run);
  const { pressOperationId, made: types } = generation.target;
  const source = entityOf(storage, generation.sourceEntityId);
  const stage = stageOf(view, source);
  const { head, sources } = await under(async () => ({
    head: (
      await client.query<{
        company: string;
        revision: string;
        state: string | null;
      }>(
        `SELECT s.${identifier(source.legalEntity!.column)}::text AS company,
                s.revision::text AS revision, ${stage ? `s.${stage}::text` : 'NULL::text'} AS state
           FROM ${fulfillmentTable(source)} s
          WHERE ${HERE('s')} AND s.record_id = $1 AND s.archived_at IS NULL`,
        [recordId],
      )
    ).rows[0],
    sources: await sourcesOf(client, storage, view, pressOperationId, recordId),
  }));
  if (!head) return null;
  // The record's stored company, never one that was sent.
  const { company } = head;
  const { rows } = await client.query<{
    press: string;
    act: 'made' | 'pressed' | 'moved';
    entity: string;
    record: string;
  }>(
    'SELECT press, act, entity, record::text AS record FROM platform.press_made($1,$2,$3,$4::uuid[])',
    [company, recordId, pressOperationId, sources ?? []],
  );
  const base = {
    company,
    revision: Number(head.revision),
    state: head.state,
    holdings: new Map<string, readonly Holding[]>(),
    seconds: new Map<string, number | null>(),
  };
  for (const press of new Set(rows.map((row) => row.press))) {
    const its = rows.filter((row) => row.press === press);
    const made = new Map<string, string[]>();
    for (const { act, entity, record } of its)
      if (act === 'made')
        made.set(entity, [...(made.get(entity) ?? []), record]);
    if ([...made.values()].flat().length > RECORDS_CAP)
      throw new Error('take back: one press made more than it can');
    const own = await under(() =>
      readMade(client, storage, view, company, made),
    );
    const ids = new Set(own.map((one) => one.recordId));
    const lines = own.filter(
      ({ lineOf }) =>
        lineOf !== null && (ids.has(lineOf) || lineOf === recordId),
    );
    const headers = own.filter((one) => !lines.includes(one));
    const standing = headers.filter(({ over }) => !over);
    // All of it is called off already: the press before it, if any.
    if (!standing.length) continue;
    const kept = new Set(standing.map((one) => one.recordId));
    const theirs = lines.filter(({ lineOf }) => kept.has(lineOf ?? ''));
    const asked = [...standing, ...theirs];
    const touched = (
      await client.query<{ record: string; what: string; times: string }>(
        'SELECT record::text AS record, what, times::text AS times FROM platform.press_touched($1,$2,$3::text[],$4::uuid[])',
        [
          company,
          press,
          asked.map((one) => one.entityId),
          asked.map((one) => one.recordId),
        ],
      )
    ).rows;
    const holdings = new Map<string, Holding[]>();
    const headerOf = (id: string) =>
      theirs.find((one) => one.recordId === id)?.lineOf ?? id;
    const hold = (id: string, holding: Holding) => {
      const at = headerOf(id);
      const known = holdings.get(at) ?? [];
      if (!known.some((one) => JSON.stringify(one) === JSON.stringify(holding)))
        holdings.set(at, [...known, holding]);
    };
    for (const { record, what, times } of touched)
      hold(record, { kind: what, times: Number(times) });
    for (const { at, holding } of await under(() =>
      namedBy(client, storage, recordId, asked),
    ))
      hold(at, holding);
    for (const { entityId } of types ?? []) {
      const asks = standing.filter((one) => one.entityId === entityId);
      for (const one of asks)
        if (
          (
            await under(() =>
              billedLines({ client, storage, view, company }, [
                { entityId, ids: [one.recordId] },
              ]),
            )
          ).some(({ stands }) => stands)
        )
          hold(one.recordId, { kind: 'billed', times: 1 });
    }
    const seconds = new Map<string, number | null>();
    for (const [id, each] of await clockedSeconds(
      client,
      view,
      company,
      asked.filter((one) =>
        touched.some((t) => t.record === one.recordId && t.what === 'clock'),
      ),
    )) {
      const at = headerOf(id);
      seconds.set(
        at,
        each === null || seconds.get(at) === null
          ? null
          : (seconds.get(at) ?? 0) + each,
      );
    }
    return {
      ...base,
      press,
      headers,
      lines: theirs,
      moved: its.flatMap(({ act, entity }) =>
        act === 'moved' ? [entity] : [],
      ),
      partOfAnother: sources !== null && its.some(({ act }) => act !== 'made'),
      holdings,
      seconds,
    };
  }
  return {
    ...base,
    press: null,
    headers: [],
    lines: [],
    moved: [],
    partOfAnother: false,
  };
}

const TOLD: Readonly<Record<string, (times: number) => string>> = {
  changed: () => 'was changed since',
  moved: () => 'was moved on since',
  worked: () => 'has work noted on it',
  booking: (n) => (n === 1 ? 'has a booking' : `has ${String(n)} bookings`),
  stock: () => 'has stock that came or went',
  posted: () => 'is in the books',
  billed: () => 'is billed',
  charged: () => 'has charges drafted for it',
  signature: () => 'was sent to be signed or is signed',
  paper: () => 'has a paper or a file',
  sent: () => 'was sent to a customer',
  message: () => 'has messages',
  approval: () => 'was sent for approval',
  made: () => 'had a record made from it',
  line: () => 'was given more lines',
};

/** 1800 as a person reads clocked time: 0.50 h. */
const hours = (seconds: number) => `${(seconds / 3600).toFixed(2)} h`;

/**
 * What the person may read of it and whether it can be done: the words, and
 * for the gateway the actions to press, last made first. A record that names
 * another one of the press goes before it.
 */
async function told(
  { ctx, storage, generation }: Asked,
  { view }: At,
  found: Found,
): Promise<TakeBackPlan & { readonly rows: readonly string[][] }> {
  const { target, label } = generation;
  const { company } = found;
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const nameOf = (operationId: string | undefined) =>
    `“${catalog.find((op) => op.operationId === operationId)?.label ?? 'its action'}”`;
  const none = (refusal: string) => ({
    refusal,
    company,
    revision: found.revision,
    records: [],
    back: null,
    digest: '',
    rows: [],
  });
  if (
    generation.gateStateIds &&
    !generation.gateStateIds.includes(found.state ?? '')
  )
    return none(`${label} is not available in this record's current state.`);
  if (!found.press)
    return none(
      `${label}: nothing that ${nameOf(target.pressOperationId)} made for this record still stands.`,
    );
  if (found.partOfAnother)
    return none(
      `${label}: these records were made as a step of another action, not by pressing ${nameOf(target.pressOperationId)}. Undo that action, or call them off on their own pages.`,
    );
  if (found.moved.length)
    return none(
      `${label}: this press also moved ${listOr([...new Set(found.moved.map((id) => labelOf(view, id)))])}, which cannot be taken back with it. Nothing was undone. Call the records off on their own pages.`,
    );
  const moves = catalog.flatMap((op) =>
    op.effect.kind === 'transitionStateEffect'
      ? [
          {
            operationId: op.operationId,
            entityId: op.effect.entity.targetId,
            from: op.effect.fromStateId,
          },
        ]
      : [],
  );
  const back = target.backOperationId ?? null;
  if (
    back &&
    !moves.some((one) => one.operationId === back && one.from === found.state)
  )
    return none(
      `${label}: this record went on since ${nameOf(target.pressOperationId)}. Take it back to the stage that led to first; nothing was undone.`,
    );
  // Names, as the person may read them.
  const wanted = new Map<string, Set<string>>();
  const want = (entityId: string, recordId: string) =>
    wanted.set(entityId, (wanted.get(entityId) ?? new Set()).add(recordId));
  for (const one of found.headers) want(one.entityId, one.recordId);
  for (const all of found.holdings.values())
    for (const one of all)
      if ('recordId' in one) want(one.entityId, one.recordId);
  const names = new Map<string, string>();
  for (const [entityId, ids] of wanted)
    for (const [id, name] of await readRecordLabels(
      ctx.queryGateway,
      view,
      entityId,
      [...ids],
      company,
    ).catch(() => new Map<string, string>()))
      names.set(id, name);
  const seen = (id: string) => {
    const name = names.get(id);
    return name === undefined || name === UNOPENABLE_RECORD ? null : name;
  };
  if (found.headers.some(({ recordId }) => seen(recordId) === null))
    return none(UNSEEN);
  const holds = (one: MadeRecord): readonly string[] => {
    const all = found.holdings.get(one.recordId) ?? [];
    // "Was changed" says nothing beside what the change was.
    const exact = all.filter(({ kind }) => kind !== 'changed');
    return (exact.length ? exact : all).map((holding) => {
      if ('recordId' in holding) {
        const name = seen(holding.recordId);
        return name === null
          ? 'is named by a record you may not see'
          : `is named by ${labelOf(view, holding.entityId)} “${name}”`;
      }
      if (holding.kind === 'clock') {
        const seconds = found.seconds.get(one.recordId);
        return seconds === null || seconds === undefined
          ? 'has clocked time'
          : `has ${hours(seconds)} clocked`;
      }
      return (TOLD[holding.kind] ?? TOLD.changed!)(holding.times);
    });
  };
  const headers = [...found.headers].sort(
    (a, b) =>
      (seen(a.recordId) ?? '').localeCompare(seen(b.recordId) ?? '') ||
      (a.recordId < b.recordId ? -1 : 1),
  );
  const rows = headers.map((one) => [
    labelOf(view, one.entityId),
    seen(one.recordId)!,
    one.over ? 'is called off already' : holds(one).join(', ') || 'nothing',
  ]);
  const standing = headers.filter(({ over }) => !over);
  const held = standing.filter((one) => holds(one).length);
  if (held.length)
    return {
      ...none(
        `${label}: something has happened with ${held.length === 1 ? 'one of the records' : 'some of the records'} this press made, so none of them is taken back. ${held
          .slice(0, NAMED)
          .map(
            (one) =>
              `${labelOf(view, one.entityId)} “${seen(one.recordId)!}” ${holds(one).join(', ')}.`,
          )
          .join(
            ' ',
          )}${held.length > NAMED ? ` And ${String(held.length - NAMED)} more.` : ''}`,
      ),
      rows,
    };
  const records: {
    entityId: string;
    recordId: string;
    revision: number;
    operationId: string;
  }[] = [];
  for (const one of standing) {
    const own = target.made?.find((type) => type.entityId === one.entityId);
    const off = moves.find(
      (move) =>
        move.from === one.state &&
        own?.callOffOperationIds.includes(move.operationId),
    );
    if (!off)
      return none(
        `${label}: no action calls ${labelOf(view, one.entityId)} “${seen(one.recordId)!}” off from the stage it is in, so nothing was undone.`,
      );
    records.push({
      entityId: one.entityId,
      recordId: one.recordId,
      revision: one.revision,
      operationId: off.operationId,
    });
  }
  return {
    refusal: null,
    company,
    revision: found.revision,
    records: inOrder(storage, records),
    back: back ? { operationId: back } : null,
    digest: createHash('sha256')
      .update(
        JSON.stringify([
          found.press,
          back,
          [...records]
            .sort((a, b) => (a.recordId < b.recordId ? -1 : 1))
            .map((one) => [one.recordId, one.revision, one.operationId]),
        ]),
      )
      .digest('hex'),
    rows,
  };
}

/** A record that names another one of them is called off before it. */
function inOrder<
  R extends { readonly entityId: string; readonly recordId: string },
>(storage: StorageTargetPayloadV1, records: readonly R[]): readonly R[] {
  // By type: the type whose link leads to the other goes first. A circle of
  // types has no order, and each record then stands where it was found.
  const names = (from: string, to: string) =>
    from !== to &&
    storage.relations.some(
      (r) => r.sourceEntityId === from && r.targetEntityId === to,
    );
  const left = [...new Set(records.map(({ entityId }) => entityId))].sort();
  const order: string[] = [];
  while (left.length) {
    const next =
      left.find((type) => !left.some((other) => names(other, type))) ??
      left[0]!;
    order.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return [...records].sort(
    (a, b) => order.indexOf(a.entityId) - order.indexOf(b.entityId),
  );
}

/** Read once for the page and again under the locks of the yes. */
export async function planTakeBack(
  asked: Asked,
  at: At & {
    readonly context: Parameters<typeof withRecordWrite>[1];
  },
): Promise<(TakeBackPlan & { readonly rows: readonly string[][] }) | null> {
  const found = await withRecordWrite(asked.ctx.pool, at.context, (client) =>
    find(client, asked, at),
  );
  return found && told(asked, at, found);
}

/** The Task's review: every record of the press and what it holds. */
export async function previewTakeBack(
  asked: Asked,
  request: At & {
    readonly context: Parameters<typeof withRecordWrite>[1];
    readonly expectedRevision: number;
    readonly retryOf?: string;
  },
): Promise<TaskStepPreview | null> {
  if (
    request.retryOf !== undefined &&
    (await withRecordWrite(asked.ctx.pool, request.context, (client) =>
      done(
        client,
        request.context,
        asked.generation.operationId,
        request.retryOf!,
      ),
    ))
  )
    return null;
  const plan = await planTakeBack(asked, request);
  if (!plan || plan.revision !== request.expectedRevision)
    return { kind: 'refused', message: TAKE_BACK_STALE };
  if (plan.refusal !== null) return { kind: 'refused', message: plan.refusal };
  const count = plan.records.length;
  const catalog = parsePinnedOperationCatalog(
    request.view.projections.operation.payload,
  );
  const back = catalog.find(
    (op) => op.operationId === plan.back?.operationId,
  )?.label;
  return {
    kind: 'preview',
    summary: [
      count === 1
        ? 'Confirm calls off the record below.'
        : `Confirm calls off the ${String(count)} records below, all of them or none.`,
      'Nothing has happened with them since they were made.',
      ...(back ? [`This record then goes back by “${back}”.`] : []),
      'They stay in the history as called off, and their numbers are not given again.',
    ].join(' '),
    columns: ['Made', 'Name', 'What it holds'],
    rows: plan.rows,
    carries: { [TAKE_BACK_READ]: plan.digest },
    needs: [
      ...new Set([
        ...plan.records.map(({ operationId }) => operationId),
        ...(plan.back ? [plan.back.operationId] : []),
      ]),
    ],
  };
}

const done = async (
  client: PoolClient,
  context: Parameters<typeof withRecordWrite>[1],
  operationId: string,
  key: string,
): Promise<boolean> =>
  (
    await client.query(
      `SELECT 1 FROM platform.semantic_operation_receipts
        WHERE (tenant_id, environment_id, principal_id, action_id, idempotency_key) = ($1, $2, $3, $4, $5)`,
      [
        context.tenantId,
        context.environmentId,
        context.principalId,
        operationId,
        key,
      ],
    )
  ).rowCount === 1;

/** The reason as typed, or a sentence. */
export function reasonOf(input: unknown): string {
  const given = (
    input as { readonly arguments?: Readonly<Record<string, unknown>> } | null
  )?.arguments?.[TAKE_BACK_REASON];
  const reason = typeof given === 'string' ? given.trim() : '';
  if (!reason) refused('Say why it is undone. Nothing was undone.');
  if (reason.length > TAKE_BACK_REASON_LENGTH)
    refused(
      `The reason is longer than ${String(TAKE_BACK_REASON_LENGTH)} characters. Nothing was undone.`,
    );
  return reason;
}

/**
 * The undo's own receipt, written last in the same transaction. `taken` is what
 * the gateway did under this very request (`TakeBackHost`); without it, and
 * without a receipt of an earlier try, nothing was taken back and it refuses.
 */
export async function recordTakeBack(
  { ctx, storage, generation }: Asked,
  r: RegisteredCapabilityOperationExecutionRequest,
  at: At & { readonly company: string },
  taken: TakeBackPlan | undefined,
): Promise<SemanticOperationResultEnvelope> {
  const { view, company, recordId } = at;
  const reason = reasonOf(r.input);
  const source = entityOf(storage, generation.sourceEntityId);
  const text = (value: string) => ({
    classification: 'INTERNAL' as const,
    value,
  });
  const metadata = {
    companyId: text(company),
    pressOperationId: text(generation.target.pressOperationId),
  };
  const trust = await new PostgresTrustService(
    ctx.pool,
  ).executeIdempotentAcceptedMutation(
    r.context,
    await ctx.actorIssuer.issue(r.context),
    {
      actionId: r.definition.operationId,
      idempotencyKey: r.idempotencyKey,
      inputDigest: r.inputDigest,
      releaseContentHash: view.release.contentHash,
      releaseId: view.release.releaseId,
      pointerId: view.pointer.pointerId,
      fence: view.pointer.fence,
    },
    async (client) => {
      if (!taken) refused(TAKE_BACK_STALE);
      const { rows } = await withModuleRuntimeRole(client, () =>
        client.query<{ revision: string }>(
          `SELECT s.revision::text AS revision FROM ${fulfillmentTable(source)} s
            WHERE ${HERE('s')} AND s.record_id = $1`,
          [recordId],
        ),
      );
      const count = taken.records.length;
      return {
        mutationResult: {
          recordId,
          takenBack: taken.records.map((one) => one.recordId),
          notes: [
            `Undone: ${String(count)} ${count === 1 ? 'record is' : 'records are'} called off.`,
          ],
        },
        command: {
          actionId: r.definition.operationId,
          causationId: null,
          channel: r.channel,
          correlationId: randomUUID(),
          invocationId: randomUUID(),
          metadata,
          releaseContentHash: view.release.contentHash,
          releaseId: view.release.releaseId,
          policy: {
            decision: 'ALLOW' as const,
            evaluatorVersion: r.policyEvaluatorVersion,
            policyVersion: r.policyVersion,
            relevantInputs: metadata,
            schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
          },
          change: {
            changeDocumentId: randomUUID(),
            recordId,
            recordType: source.entityId,
            revision: Number(rows[0]!.revision),
            changes: [
              ...[
                ['press_undone_reason', reason],
                [
                  'press_undone_records',
                  taken.records.map((one) => one.recordId).join(' '),
                ],
              ].map(([field, value]) => ({
                classification: 'INTERNAL' as const,
                fieldId: auditFieldId(field!),
                oldState: { state: 'ABSENT' as const },
                newState: { state: 'VALUE' as const, value: value! },
              })),
            ],
          },
          event: {
            eventId: randomUUID(),
            eventSchemaVersion: 'northstar.docgen-undo-event/v1',
            eventType: 'northstar.docgen:event.press_undone',
            payload: metadata,
          },
          outbox: {
            outboxId: randomUUID(),
            deduplicationKey: [
              r.definition.operationId,
              r.context.principalId,
              r.idempotencyKey,
            ].join(':'),
          },
        },
      };
    },
  );
  const read = await ctx.queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: r.readBackDefinition.queryId,
    arguments: r.authorization.readBackArguments,
  });
  const { notes } = trust.mutationResult;
  return {
    kind: 'semanticOperationResult',
    schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
    operationId: r.definition.operationId,
    outcome: 'succeeded',
    readBack: read.outcome === 'exact' ? (read.records[0] ?? null) : null,
    capabilityResult: { notes },
    trust: {
      changeDocumentId: trust.changeDocumentId,
      domainEventId: trust.domainEventId,
      invocationId: trust.invocationId,
      outboxId: trust.outboxId,
    },
    unsupportedReason: null,
  };
}
