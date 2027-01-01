/**
 * START-UNDO-1: what one press made, what stands on each of those records, and
 * the receipt of taking them back. It reads the ties a press stores already
 * (`platform.press_made`, 0340) and decides; it calls nothing off itself: the
 * gateway does, through the ordinary door of each record's own action, in the
 * one transaction in which this plan was read again under the locks.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  PRESS_UNDONE,
  TAKE_BACK_READ,
  TAKE_BACK_REASON,
  TAKE_BACK_REASON_LENGTH,
  type TakeBackDeclaration,
} from '../../canonical-model/src/press-undo.js';
import { clocksRead } from '../../canonical-model/src/record-fact.js';
import { WORK_LOG_READ_CAPABILITY } from '../../canonical-model/src/work-log.js';
import { withoutLastWord } from '../../canonical-model/src/words-at-end.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import { readableRecordTypes } from '../../runtime/src/press-notes.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationExecutionRequest,
  type SemanticOperationResultEnvelope,
  type PressUndoPlan,
  type TaskStepPreview,
} from '../../runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import { sourceStateFieldId } from './docgen-bill.js';
import { invoiceTypesOf } from './docgen-open-drafts.js';
import { overStates } from './docgen-per-linked.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { factCatalogs } from './record-facts.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { namingColumns, parentOf } from './record-merge-references.js';
import { withRecordWrite } from './record-writer-transaction.js';
import { generationsOf } from './step-locks.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';

type Entity = StorageTargetPayloadV1['entities'][number];
/** More than one press makes at most (50 records, their lines, followers). */
const RECORDS_CAP = 10_000;
/** How many records a refusal names one by one. */
const NAMED = 25;

const TAKE_BACK_STALE =
  'Something changed since you read this. Look at it again; nothing was undone.';
/** The same whether what they may not see is untouched, touched or over. */
const UNSEEN =
  'This press made something you may not see, so you cannot undo it. Nothing was undone. Ask somebody who may see all of it.';
/** Everything a person may not read, and what no read of its own decides: one
 * sentence, the same whatever it is, without a record or a number. */
const HELD_UNSEEN =
  'Something stands on these records that this page may not tell you. Open them, or ask somebody who may see all of it.';

function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

const HERE = (alias: string) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
     AND ${alias}.environment_id = north_star_internal.trusted_environment_id()`;

interface Row {
  readonly entityId: string;
  readonly recordId: string;
  /** The record this is a line of. */
  readonly lineOf: string | null;
}
interface MadeRecord extends Row {
  readonly revision: number;
  readonly state: string | null;
  readonly over: boolean;
}
/** What stands on a made record: a record that names it, or what an engine
 * keeps, on the record itself or on a line (`of`, that type). */
type Holding =
  | {
      readonly kind: 'record' | 'went';
      readonly entityId: string;
      readonly recordId: string;
    }
  | { readonly kind: string; readonly of: string };
interface Found {
  readonly company: string;
  readonly revision: number;
  readonly state: string | null;
  /** Null: nothing it made still stands. */
  readonly press: string | null;
  readonly headers: readonly MadeRecord[];
  /** What later presses made that is all called off already. */
  readonly gone: readonly MadeRecord[];
  /** The press did more than make records and move the pressed one. */
  readonly more: boolean;
  /** The button ran as a step of an action, or followed another change. */
  readonly partOfAnother: boolean;
  /** The stages the press moved the pressed record between, as it stored them. */
  readonly move: { readonly from: string; readonly to: string } | null;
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
  return withoutLastWord(page?.label ?? 'record', /(?:detail|form|list)$/iu);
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
 * the button makes one for each linked record, those. Null for an action. */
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

/** The stages the type's own call-offs lead to. The Discard of a slip is not
 * marked as cancelling; nothing else leads to its stage (`lineStock.handMove`). */
function calledOffBy(
  view: RequestRuntimeView,
  { target }: TakeBackDeclaration,
  entityId: string,
): readonly string[] {
  const own = target.made?.find((type) => type.entityId === entityId);
  return parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap(({ operationId, effect }) =>
    effect.kind === 'transitionStateEffect' &&
    own?.callOffOperationIds.includes(operationId)
      ? [effect.toStateId]
      : [],
  );
}

async function readMade(
  client: PoolClient,
  { storage, generation }: Asked,
  view: RequestRuntimeView,
  made: ReadonlyMap<string, readonly string[]>,
): Promise<readonly MadeRecord[]> {
  const out: MadeRecord[] = [];
  for (const [entityId, ids] of made) {
    const entity = entityOf(storage, entityId);
    const stage = stageOf(view, entity);
    const up = parentOf(storage, entity);
    const over = new Set([
      ...overStates(view, entity).stateIds,
      ...calledOffBy(view, generation, entityId),
    ]);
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
        ORDER BY m.record_id`,
      [ids],
    );
    for (const row of rows)
      out.push({
        entityId,
        recordId: row.id,
        revision: Number(row.revision),
        state: row.state,
        lineOf: row.line_of,
        over: row.archived || over.has(row.state ?? ''),
      });
  }
  return out;
}

/** Every line of these records, at any depth, archived ones too. */
async function linesOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  headers: readonly Row[],
): Promise<readonly Row[]> {
  const out: Row[] = [];
  let parents = headers;
  while (parents.length) {
    const next: Row[] = [];
    for (const link of storage.relations) {
      if (link.ownership !== 'parentScopedChild') continue;
      const ids = parents.flatMap((one) =>
        link.targetEntityId === one.entityId ? [one.recordId] : [],
      );
      if (!ids.length) continue;
      const lines = entityOf(storage, link.sourceEntityId);
      const column = identifier(link.relationColumn.physicalName);
      const { rows } = await client.query<{ id: string; line_of: string }>(
        `SELECT l.record_id::text AS id, l.${column}::text AS line_of
           FROM ${fulfillmentTable(lines)} l
          WHERE ${HERE('l')} AND l.${column} = ANY($1::uuid[])
          ORDER BY l.record_id`,
        [ids],
      );
      for (const row of rows)
        next.push({
          entityId: lines.entityId,
          recordId: row.id,
          lineOf: row.line_of,
        });
    }
    out.push(...next);
    if (out.length > RECORDS_CAP)
      throw new Error('take back: more lines than one undo reads');
    parents = next;
  }
  return out;
}

/** Live records outside the press that name one of its records: by a link, or,
 * for the program's own documents, by the stored id. `made`: all that the press
 * made, with its lines, called off since or not. */
export async function namedBy(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  pressed: string,
  own: readonly Row[],
  made: readonly string[],
): Promise<readonly { readonly at: string; readonly holding: Holding }[]> {
  const out: { at: string; holding: Holding }[] = [];
  const types = new Set(own.map(({ entityId }) => entityId));
  const ids = own.map(({ recordId }) => recordId);
  for (const entity of storage.entities) {
    if (entity.lifecycle !== 'active') continue;
    const links = storage.relations
      .filter(
        (r) =>
          r.sourceEntityId === entity.entityId && types.has(r.targetEntityId),
      )
      .map(({ relationColumn }) => ({
        name: relationColumn.physicalName,
        uuid: relationColumn.postgresqlType === 'uuid',
      }));
    const texts = /:entity\.custom_/u.test(entity.entityId)
      ? []
      : namingColumns(storage, entity, new Set());
    const up = parentOf(storage, entity);
    for (const { name, uuid } of [
      ...links,
      ...texts.filter((one) => !links.some((link) => link.name === one.name)),
    ]) {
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
        [ids, [...ids, ...made, pressed]],
      );
      for (const { at, id, holder } of rows)
        // The pressed record names what it made by its own design. A line is
        // named by the document a person opens.
        if (holder !== pressed)
          out.push({
            at,
            holding: {
              kind: 'record',
              entityId: up && holder ? up.parent.entityId : entity.entityId,
              recordId: (up && holder) || id,
            },
          });
    }
  }
  return out;
}

/** Clocked time as this person may read it (0285 and 0312 decide that). */
async function clockedSeconds(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  records: readonly Row[],
): Promise<ReadonlyMap<string, number | null>> {
  const out = new Map<string, number | null>(
    records.map(({ recordId }) => [recordId, null]),
  );
  const { queries } = view.projections.query.payload as unknown as {
    readonly queries: readonly {
      readonly queryId: string;
      readonly permissionId: string;
    }[];
  };
  for (const entityId of new Set(records.map((one) => one.entityId))) {
    const ids = records.flatMap((one) =>
      one.entityId === entityId ? [one.recordId] : [],
    );
    const [read] = clocksRead(entityId, factCatalogs(view));
    const permission = queries.find(
      (one) => one.queryId === read?.queryId,
    )?.permissionId;
    if (!permission) continue;
    for (const reader of [
      'time_seconds_for_records',
      'time_running_for_records',
    ])
      for (const row of (
        await client.query<{ record: string; seconds: string }>(
          `SELECT record::text AS record, seconds::text AS seconds
             FROM platform.${reader}($1::uuid,$2::text,$3::text,$4::uuid[],$5::uuid[],$6::boolean[])`,
          [
            view.release.releaseId,
            permission,
            entityId,
            ids,
            ids.map(() => company),
            ids.map(() => true),
          ],
        )
      ).rows)
        out.set(row.record, (out.get(row.record) ?? 0) + Number(row.seconds));
  }
  return out;
}

/** All that stands on these records and their lines, by record. */
async function holdingsOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  at: At & { readonly company: string; readonly press: string },
  headers: readonly MadeRecord[],
  /** What the press itself made. */
  ids: ReadonlySet<string>,
): Promise<Pick<Found, 'holdings' | 'seconds'>> {
  const { view, company, press, recordId } = at;
  const standing = headers.filter(({ over }) => !over);
  const [lines, linesOver] = await withModuleRuntimeRole(client, async () => [
    await linesOf(client, storage, standing),
    await linesOf(
      client,
      storage,
      headers.filter(({ over }) => over),
    ),
  ]);
  const all: readonly Row[] = [...standing, ...lines];
  const row = new Map(all.map((one) => [one.recordId, one]));
  const heads = new Set(standing.map((one) => one.recordId));
  const headOf = (id: string): string =>
    heads.has(id) ? id : headOf(row.get(id)!.lineOf!);
  const holdings = new Map<string, Holding[]>();
  const hold = (id: string, holding: Holding) => {
    const head = headOf(id);
    const known = holdings.get(head) ?? [];
    const text = JSON.stringify(holding);
    if (!known.some((one) => JSON.stringify(one) === text))
      holdings.set(head, [...known, holding]);
  };
  const touched = (
    await client.query<{ record: string; what: string }>(
      'SELECT record::text AS record, what FROM platform.press_touched($1,$2,$3::text[],$4::uuid[])',
      [
        company,
        press,
        all.map((one) => one.entityId),
        all.map((one) => one.recordId),
      ],
    )
  ).rows;
  for (const { record, what } of touched)
    hold(record, { kind: what, of: row.get(record)!.entityId });
  // LINES-MOVE-1: lines of it that are on another record now.
  for (const entityId of new Set(standing.map((one) => one.entityId)))
    for (const { record, other } of (
      await client.query<{ record: string; other: string }>(
        'SELECT record::text AS record, other::text AS other FROM north_star_internal.lines_stand_elsewhere($1,$2::uuid[])',
        [
          entityId,
          standing.flatMap((one) =>
            one.entityId === entityId ? [one.recordId] : [],
          ),
        ],
      )
    ).rows)
      hold(record, { kind: 'went', entityId, recordId: other });
  for (const one of lines)
    if (!ids.has(one.recordId))
      hold(one.recordId, { kind: 'line', of: one.entityId });
  for (const { at: id, holding } of await withModuleRuntimeRole(client, () =>
    namedBy(client, storage, recordId, all, [
      ...ids,
      ...linesOver.map((one) => one.recordId),
    ]),
  ))
    hold(id, holding);
  const clocked = touched.flatMap(({ record, what }) =>
    what === 'clock' ? [row.get(record)!] : [],
  );
  const seconds = new Map<string, number | null>();
  for (const [id, each] of await clockedSeconds(
    client,
    view,
    company,
    clocked,
  )) {
    const known = seconds.get(headOf(id));
    seconds.set(
      headOf(id),
      each === null || known === null ? null : (known ?? 0) + each,
    );
  }
  return { holdings, seconds };
}

async function find(
  client: PoolClient,
  asked: Asked,
  { view, recordId }: At,
): Promise<Found | null> {
  const { storage, generation } = asked;
  const under = <T>(run: () => Promise<T>) =>
    withModuleRuntimeRole(client, run);
  const { pressOperationId } = generation.target;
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
                s.revision::text AS revision,
                ${stage ? `s.${stage}::text` : 'NULL::text'} AS state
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
    act: 'made' | 'pressed' | 'also';
    entity: string;
    record: string;
    from_stage: string | null;
    to_stage: string | null;
  }>(
    'SELECT press, act, entity, record, from_stage, to_stage FROM platform.press_made($1,$2,$3,$4::uuid[])',
    [company, recordId, pressOperationId, sources ?? []],
  );
  const gone: MadeRecord[] = [];
  const base = {
    company,
    revision: Number(head.revision),
    state: head.state,
    gone,
  };
  for (const press of new Set(rows.map((row) => row.press))) {
    const its = rows.filter((row) => row.press === press);
    const made = new Map<string, string[]>();
    for (const { act, entity, record } of its)
      if (act === 'made')
        made.set(entity, [...(made.get(entity) ?? []), record]);
    const own = await under(() => readMade(client, asked, view, made));
    const ids = new Set(own.map((one) => one.recordId));
    const headers = own.filter(
      ({ lineOf }) =>
        lineOf === null || !(ids.has(lineOf) || lineOf === recordId),
    );
    // All of it is called off already: the press before it, if any.
    if (headers.every(({ over }) => over)) {
      gone.push(...headers);
      continue;
    }
    const [pressed] = its.filter(({ act }) => act === 'pressed');
    return {
      ...base,
      press,
      headers,
      more: its.some(({ act }) => act === 'also'),
      partOfAnother:
        sources !== null &&
        // It moved or changed the pressed record, or made it.
        (its.some(({ act, record }) => act === 'also' && record === recordId) ||
          sources.some((id) => ids.has(id))),
      move:
        (pressed && {
          from: pressed.from_stage!,
          to: pressed.to_stage!,
        }) ||
        null,
      ...(await holdingsOf(
        client,
        storage,
        { view, company, press, recordId },
        headers,
        ids,
      )),
    };
  }
  return {
    ...base,
    press: null,
    headers: [],
    more: false,
    partOfAnother: false,
    move: null,
    holdings: new Map(),
    seconds: new Map(),
  };
}

/** What a person who may read the record itself reads of it. */
const TOLD: Readonly<Record<string, string>> = {
  changed: 'was changed since',
  moved: 'was moved on since',
  made: 'had a record made from it',
  line: 'was given more lines',
};
/** Named only to a person who may read that kind of thing there. */
const BEHIND: Readonly<Record<string, string>> = {
  worked: 'has work noted on it',
  booking: 'has a booking',
  billed: 'is on a bill or a draft of one',
};

/** The reads that say whether this person may read a kind of thing there. */
export function readsOf(
  view: RequestRuntimeView,
  kind: string,
  entityId: string,
): readonly string[] {
  if (kind === 'billed')
    return invoiceTypesOf(view.projections.operation.payload, '').map(
      ({ item }) => item.entityId,
    );
  const capability =
    kind === 'worked'
      ? WORK_LOG_READ_CAPABILITY
      : 'northstar.booking:capability.owner_usage';
  const { queries } = view.projections.query.payload as unknown as {
    readonly queries: readonly {
      readonly queryId: string;
      readonly sourceEntityId: string;
      readonly lifecycle: string;
      readonly readModel?: {
        readonly capability: { readonly targetId: string };
      };
    }[];
  };
  return queries.flatMap((one) =>
    one.lifecycle === 'active' &&
    one.sourceEntityId === entityId &&
    one.readModel?.capability.targetId === capability
      ? [one.queryId]
      : [],
  );
}

/** 1800 as a person reads clocked time: 0.50 h. */
const hours = (seconds: number) => `${(seconds / 3600).toFixed(2)} h`;

/** The names this person may read of these records; none for another one. */
async function namesOf(
  { ctx }: Asked,
  view: RequestRuntimeView,
  company: string,
  records: readonly Pick<Row, 'entityId' | 'recordId'>[],
): Promise<(recordId: string) => string | null> {
  const names = new Map<string, string>();
  for (const entityId of new Set(records.map((one) => one.entityId))) {
    const ids = records.flatMap((one) =>
      one.entityId === entityId ? [one.recordId] : [],
    );
    const labels = await readRecordLabels(
      ctx.queryGateway,
      view,
      entityId,
      [...new Set(ids)],
      company,
    );
    for (const [id, name] of labels)
      if (name !== UNOPENABLE_RECORD) names.set(id, name);
  }
  return (recordId) => names.get(recordId) ?? null;
}

type Told = PressUndoPlan & { readonly rows: readonly string[][] };

/**
 * What the person may read of it and whether it can be done: the words, and
 * for the gateway the actions to press.
 */
async function told(asked: Asked, { view }: At, found: Found): Promise<Told> {
  const { ctx, storage, generation } = asked;
  const { target, label } = generation;
  const { company, headers: all } = found;
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const press = `“${catalog.find((op) => op.operationId === target.pressOperationId)?.label ?? 'this action'}”`;
  const none = (refusal: string): Told => ({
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
  const holding = [...found.holdings.values()].flat();
  const seen = await namesOf(asked, view, company, [
    ...all,
    ...found.gone,
    ...holding.flatMap((one) => ('recordId' in one ? [one] : [])),
  ]);
  if ([...all, ...found.gone].some(({ recordId }) => seen(recordId) === null))
    return none(UNSEEN);
  if (!found.press)
    return none(
      `${label}: nothing that ${press} made for this record still stands.`,
    );
  if (found.partOfAnother)
    return none(
      `${label}: these records were made by another action, which pressed ${press} with it. Undo that action, or call them off on their own pages. Nothing was undone.`,
    );
  if (found.more)
    return none(
      `${label}: this press did more than make records, and that cannot be taken back with them. Call the records off on their own pages. Nothing was undone.`,
    );
  const moves = catalog.flatMap(({ operationId, lifecycle, effect }) =>
    lifecycle === 'active' && effect.kind === 'transitionStateEffect'
      ? [{ operationId, from: effect.fromStateId, to: effect.toStateId }]
      : [],
  );
  const back = target.backOperationId ?? null;
  // By the stages the press stored: the record still stands where it led to,
  // and the way back leads to where it came from.
  if (
    back &&
    !moves.some(
      (one) =>
        one.operationId === back &&
        one.from === found.state &&
        one.from === found.move?.to &&
        one.to === found.move.from,
    )
  )
    return none(
      `${label}: this record is no longer in the stage ${press} led to. Bring it back there first; nothing was undone.`,
    );
  const reads = new Map(
    holding.flatMap((one) =>
      'of' in one && one.kind in BEHIND
        ? [[`${one.kind} ${one.of}`, readsOf(view, one.kind, one.of)]]
        : [],
    ),
  );
  const readable = await readableRecordTypes(
    view,
    ctx.queryGateway,
    company,
    [...reads.values()].flat(),
  );
  /** Null: something stands there, and this person is not told what. */
  const words = (at: string, one: Holding): string | null => {
    if ('recordId' in one) {
      const name = seen(one.recordId);
      return (
        name &&
        (one.kind === 'went'
          ? `has lines that are on ${labelOf(view, one.entityId)} “${name}” now`
          : `is named by ${labelOf(view, one.entityId)} “${name}”`)
      );
    }
    if (one.kind === 'clock') {
      const seconds = found.seconds.get(at);
      return typeof seconds === 'number'
        ? `has ${hours(seconds)} clocked`
        : null;
    }
    const asks = reads.get(`${one.kind} ${one.of}`);
    return (
      TOLD[one.kind] ??
      (asks?.length && asks.every((id) => readable.has(id))
        ? BEHIND[one.kind]!
        : null)
    );
  };
  const holds = ({ recordId }: MadeRecord) => {
    const its = found.holdings.get(recordId) ?? [];
    // "Was changed" says nothing beside what the change was.
    const exact = its.filter(({ kind }) => kind !== 'changed');
    return (exact.length ? exact : its).map((one) => words(recordId, one));
  };
  const nameOf = (one: MadeRecord) =>
    `${labelOf(view, one.entityId)} “${seen(one.recordId)!}”`;
  const headers = [...all].sort(
    (a, b) =>
      nameOf(a).localeCompare(nameOf(b)) || (a.recordId < b.recordId ? -1 : 1),
  );
  const standing = headers.filter(({ over }) => !over);
  const held = standing.flatMap((one) => {
    const its = holds(one);
    return its.length ? [{ one, its }] : [];
  });
  if (held.length) {
    const named = held.flatMap(({ one, its }) => {
      const said = its.filter((word) => word !== null);
      return said.length ? [`${nameOf(one)} ${said.join(', ')}.`] : [];
    });
    return none(
      [
        `${label}: something has happened with what this press made, so none of it is taken back.`,
        ...named.slice(0, NAMED),
        ...(named.length > NAMED
          ? [`And ${String(named.length - NAMED)} more.`]
          : []),
        ...(held.some(({ its }) => its.includes(null)) ? [HELD_UNSEEN] : []),
      ].join(' '),
    );
  }
  const records: PressUndoPlan['records'][number][] = [];
  for (const one of standing) {
    const own = target.made?.find((type) => type.entityId === one.entityId);
    const off = moves.find(
      (move) =>
        move.from === one.state &&
        own?.callOffOperationIds.includes(move.operationId),
    );
    if (!off)
      return none(
        `${label}: no action calls ${nameOf(one)} off from the stage it is in, so nothing was undone.`,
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
    rows: headers.map((one) => [
      labelOf(view, one.entityId),
      seen(one.recordId)!,
      one.over ? 'is called off already' : 'nothing',
    ]),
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
): Promise<(PressUndoPlan & { readonly rows: readonly string[][] }) | null> {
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
    readonly company: string;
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
  // The right was asked in the company that was named: the record's own.
  if (
    !plan ||
    plan.company !== request.company ||
    plan.revision !== request.expectedRevision
  )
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
function reasonOf(input: unknown): string {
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
  taken: PressUndoPlan | undefined,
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
              {
                classification: 'INTERNAL' as const,
                fieldId: PRESS_UNDONE,
                oldState: { state: 'ABSENT' as const },
                newState: {
                  state: 'VALUE' as const,
                  value: JSON.stringify({
                    reason,
                    records: taken.records.map((one) => one.recordId),
                  }),
                },
              },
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
