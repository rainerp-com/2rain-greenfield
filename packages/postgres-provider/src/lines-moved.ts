/**
 * LINES-MOVE-1: what moving chosen lines of a record would do, read once for
 * the page and again under the locks of the yes, and the receipt of it. It
 * decides and writes nothing itself: the gateway makes a new record by its own
 * action and moves each line by the line's own edit, in the one transaction in
 * which this plan was read again.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { docgenLineNumberFieldId } from '../../canonical-model/src/document-generation.js';
import {
  LINE_MOVE_CAP,
  LINES_MOVED,
  MOVE_BACK,
  MOVED_INTO,
  MOVED_LINES,
  MOVED_NAME,
  MOVED_READ,
  NEW_RECORD,
  type LineMoveDeclaration,
  type MovedLines,
} from '../../canonical-model/src/line-move.js';
import { clocksRead } from '../../canonical-model/src/record-fact.js';
import { withoutLastWord } from '../../canonical-model/src/words-at-end.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import { readableRecordTypes } from '../../runtime/src/press-notes.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_RESULT_VERSION,
  type LineHoldsBefore,
  type LineMoveOffer,
  type LineMovePlan,
  type RegisteredCapabilityOperationExecutionRequest,
  type RegisteredRecordOperationDefinition,
  type SemanticOperationResultEnvelope,
  type TaskStepPreview,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import { agreedPriceOf } from './billed-stands.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import { sourceStateFieldId } from './docgen-bill.js';
import { inputValue } from './docgen-capability-executor.js';
import {
  fulfillmentDecimal,
  fulfillmentQuantity,
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  frozenLineStockBindings,
  lineDeliveredSql,
  lineStockMachines,
  LineStockStorage,
} from './line-stock-guard.js';
import {
  freeAt,
  heldForLines,
  holdColumns,
  holdsForLinesOf,
  holdsForSavedLines,
  slipLinesOf,
  stockOfLines,
  type HeldForLine,
} from './line-stock-hold.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { orderedForBounds } from './ordered-for-facts.js';
import { invoiceTypesOf } from './docgen-open-drafts.js';
import { namedBy, readsOf } from './press-taken-back.js';
import { factCatalogs } from './record-facts.js';
import { keepCostPlan } from './record-move-after.js';
import {
  readRecordLabels,
  recordLabelFields,
  UNOPENABLE_RECORD,
} from './record-labels.js';
import { withRecordWrite } from './record-writer-transaction.js';
import { generationsOf } from './step-locks.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import { WHOLE_ID } from '../../canonical-model/src/record-id.js';

type Entity = StorageTargetPayloadV1['entities'][number];
type Context = Parameters<typeof withRecordWrite>[1];

/** Lines of a record this page offers, and records they can go to. */
const LINES_SHOWN = 500;
const RECORDS_SHOWN = 200;
/** Lines one read of what stands on them takes (`lines_move_facts`: 2,000). */
const FACTS_READ = 1000;
const NOBODY = '00000000-0000-0000-0000-000000000000';

const STALE =
  'Something changed since you read this. Look at it again; nothing was moved.';
const UNSEEN =
  'This record has lines you may not see, so you cannot move its lines. Nothing was moved. Ask somebody who may see all of it.';

function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

const HERE = (alias: string) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
     AND ${alias}.environment_id = north_star_internal.trusted_environment_id()`;

interface Asked {
  readonly ctx: PostgresCapabilityOperationExecutorContext;
  readonly storage: StorageTargetPayloadV1;
  readonly generation: LineMoveDeclaration;
}
interface At {
  readonly view: RequestRuntimeView;
  readonly context: Context;
  readonly recordId: string;
}
/** What a person chose on the page. */
export interface LineMoveChoice {
  readonly lines: readonly string[];
  /** A record, `NEW_RECORD` or `MOVE_BACK`. */
  readonly into: string;
  readonly name?: string | undefined;
}

interface Table {
  readonly relationId: string;
  readonly entity: Entity;
  readonly parent: string;
  /** Of lines that go along: the column that names the line they belong to. */
  readonly by: string | null;
  readonly numberFieldId: string | null;
  readonly number: string | null;
  readonly label: string;
}
interface Header {
  readonly id: string;
  readonly company: string;
  readonly revision: number;
  readonly state: string | null;
  readonly values: Readonly<Record<string, string | null>>;
}
interface Line {
  readonly id: string;
  readonly table: Table;
  readonly revision: number;
  readonly number: string | null;
  readonly by: string | null;
}
type Fact =
  | 'running'
  | 'clocked'
  | 'worked'
  | 'billed'
  | 'signed'
  | 'asked'
  | 'approval'
  | 'booked'
  | 'custody'
  | 'stock'
  | 'counted'
  | 'posted'
  | 'made'
  | 'raised'
  | 'taken'
  | 'waiting'
  | 'ordered'
  | 'orderBilled'
  | 'delivered';
type Facts = ReadonlyMap<string, ReadonlyMap<Fact, number>>;

/** The history's own record of a move (`LINES_MOVED`), kept on both records. */
interface Kept extends MovedLines {
  readonly press: string;
  /** The press made the record the lines went to. */
  readonly made: boolean;
  readonly toRevision: number;
  readonly lines: readonly {
    readonly table: string;
    readonly id: string;
    readonly revision: number;
    readonly was: string | null;
    readonly facts: string;
    /** Absent: nothing was held for it, before or after. */
    readonly holds?: LineHoldsBefore | undefined;
  }[];
}

const entityOf = (storage: StorageTargetPayloadV1, id: string): Entity => {
  const entity = storage.entities.find((e) => e.entityId === id);
  if (!entity?.legalEntity) throw new Error(`line move: storage misses ${id}`);
  return entity;
};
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
const operationOf = (
  view: RequestRuntimeView,
  entityId: string,
  kind: 'createRecordEffect' | 'updateRecordEffect' | 'archiveRecordEffect',
) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).find(
    (op) =>
      op.lifecycle === 'active' &&
      op.effect.kind === kind &&
      op.effect.entity.targetId === entityId,
  ) as RegisteredRecordOperationDefinition | undefined;

/** The stage field of a type; a bill's is moved by Issue and Void alone. */
const stageFieldOf = (
  view: RequestRuntimeView,
  entityId: string,
): string | undefined => {
  const catalog = view.projections.operation.payload;
  return (
    sourceStateFieldId(catalog, entityId) ??
    invoiceTypesOf(catalog, entityId).find(
      ({ item }) => item.entityId === entityId,
    )?.item.stateFieldId
  );
};

/** The stored column of a field or a link of a type. */
function columnOf(
  storage: StorageTargetPayloadV1,
  entity: Entity,
  id: string,
): string | null {
  const name =
    storage.relations.find(
      (r) => r.relationId === id && r.sourceEntityId === entity.entityId,
    )?.relationColumn.physicalName ??
    entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName;
  return name ? identifier(name) : null;
}

function tablesOf({ storage, generation }: Asked, view: RequestRuntimeView) {
  const { target } = generation;
  const table = (relationId: string, byRelationId: string | null): Table => {
    const relation = storage.relations.find((r) => r.relationId === relationId);
    if (!relation) throw new Error('line move: storage misses a line table');
    const entity = entityOf(storage, relation.sourceEntityId);
    const numberFieldId = docgenLineNumberFieldId(entity.entityId);
    const number = columnOf(storage, entity, numberFieldId);
    return {
      relationId,
      entity,
      parent: identifier(relation.relationColumn.physicalName),
      by: byRelationId && columnOf(storage, entity, byRelationId),
      numberFieldId: number && numberFieldId,
      number,
      label: labelOf(view, entity.entityId),
    };
  };
  return [
    table(target.linesRelationId, null),
    ...(target.along ?? []).map((one) =>
      table(one.relationId, one.byRelationId),
    ),
  ] as const;
}

/**
 * What both records must have alike: what the release says, and every value of
 * the record that its lines work something out from, so a moved line says the
 * same amount on the other record.
 */
function agreeing({ generation }: Asked, view: RequestRuntimeView) {
  const update = operationOf(
    view,
    generation.sourceEntityId,
    'updateRecordEffect',
  );
  return [
    ...new Set([
      ...(generation.target.agreeIds ?? []),
      ...(update?.inputContract?.headerDependents ?? []).flatMap(
        ({ fieldIds }) => fieldIds,
      ),
    ]),
  ];
}
/** The customers among them: one that is not filled in is like no other. */
const customersOf = ({ storage, generation }: Asked): ReadonlySet<string> =>
  new Set(
    storage.relations.flatMap((r) =>
      r.sourceEntityId === generation.sourceEntityId &&
      /:entity\.party$/u.test(r.targetEntityId)
        ? [r.relationId]
        : [],
    ),
  );

async function readHeaders(
  client: PoolClient,
  asked: Asked,
  view: RequestRuntimeView,
  ids: readonly string[],
): Promise<ReadonlyMap<string, Header>> {
  const { storage, generation } = asked;
  const entity = entityOf(storage, generation.sourceEntityId);
  const stage = stageFieldOf(view, entity.entityId);
  const state =
    entity.columns.find((c) => c.canonicalFieldId === stage)?.physicalName ??
    entity.derivedStateFields.find((d) => d.fieldId === stage)?.physicalName;
  const create = operationOf(view, entity.entityId, 'createRecordEffect');
  const wanted = [
    ...new Set([
      ...agreeing(asked, view),
      ...(generation.target.copyIds ?? []),
      ...(create?.inputContract?.fields ?? []).flatMap((f) =>
        f.required ? [f.fieldId] : [],
      ),
      ...(create?.inputContract?.relationInputs ?? []).flatMap((r) =>
        r.required ? [r.relationId] : [],
      ),
    ]),
  ].flatMap((id) => {
    const column = columnOf(storage, entity, id);
    return column ? [{ id, column }] : [];
  });
  const { rows } = await client.query<{
    id: string;
    company: string;
    revision: string;
    state: string | null;
    values: (string | null)[];
  }>(
    `SELECT h.record_id::text AS id, h.${identifier(entity.legalEntity!.column)}::text AS company,
            h.revision::text AS revision,
            ${state ? `h.${identifier(state)}::text` : 'NULL::text'} AS state,
            ARRAY[${wanted.map(({ column }) => `h.${column}::text`).join(',') || 'NULL'}]::text[] AS values
       FROM ${fulfillmentTable(entity)} h
      WHERE ${HERE('h')} AND h.record_id = ANY($1::uuid[]) AND h.archived_at IS NULL`,
    [ids],
  );
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        company: row.company,
        revision: Number(row.revision),
        state: row.state,
        values: Object.fromEntries(
          wanted.map(({ id }, at) => [id, row.values[at] ?? null]),
        ),
      },
    ]),
  );
}

/** Records of the same company that could take the lines, by ID. */
async function openRecords(
  client: PoolClient,
  asked: Asked,
  view: RequestRuntimeView,
  source: Header,
): Promise<readonly string[]> {
  const { storage, generation } = asked;
  const entity = entityOf(storage, generation.sourceEntityId);
  const values: unknown[] = [source.id, source.company];
  const customers = customersOf(asked);
  const same = agreeing(asked, view).flatMap((id) => {
    const column = columnOf(storage, entity, id);
    if (!column) return [];
    values.push(source.values[id] ?? null);
    return [
      `AND h.${column}::text ${customers.has(id) ? '=' : 'IS NOT DISTINCT FROM'} $${String(values.length)}::text`,
    ];
  });
  const stage = stageFieldOf(view, entity.entityId);
  const state = entity.derivedStateFields.find(
    (d) => d.fieldId === stage,
  )?.physicalName;
  const own = entity.columns.find(
    (c) => c.canonicalFieldId === stage,
  )?.physicalName;
  const column = own ?? state;
  if (generation.gateStateIds && column) {
    values.push([...generation.gateStateIds]);
    same.push(
      `AND h.${identifier(column)}::text = ANY($${String(values.length)}::text[])`,
    );
  }
  const { rows } = await client.query<{ id: string }>(
    `SELECT h.record_id::text AS id FROM ${fulfillmentTable(entity)} h
      WHERE ${HERE('h')} AND h.record_id <> $1::uuid
        AND h.${identifier(entity.legalEntity!.column)} = $2::uuid
        AND h.archived_at IS NULL ${same.join(' ')}
      ORDER BY h.record_id LIMIT ${String(RECORDS_SHOWN + 1)}`,
    values,
  );
  return rows.map(({ id }) => id);
}

async function readLines(
  client: PoolClient,
  tables: readonly Table[],
  recordId: string,
): Promise<readonly Line[]> {
  const found: Line[] = [];
  for (const table of tables) {
    const { rows } = await client.query<{
      id: string;
      revision: string;
      number: string | null;
      by: string | null;
    }>(
      `SELECT l.record_id::text AS id, l.revision::text AS revision,
              ${table.number ? `l.${table.number}::text` : 'NULL::text'} AS number,
              ${table.by ? `l.${table.by}::text` : 'NULL::text'} AS by
         FROM ${fulfillmentTable(table.entity)} l
        WHERE ${HERE('l')} AND l.${table.parent} = $1::uuid AND l.archived_at IS NULL
        ORDER BY ${table.number ? `l.${table.number},` : ''} l.record_id
        LIMIT ${String(LINES_SHOWN + 1)}`,
      [recordId],
    );
    for (const row of rows)
      found.push({ ...row, table, revision: Number(row.revision) });
  }
  return found;
}

/** What stands on these lines and records, in every engine that keeps it. */
async function readFacts(
  client: PoolClient,
  { storage, generation }: Asked,
  view: RequestRuntimeView,
  source: Header,
  lines: readonly Line[],
  records: readonly string[],
): Promise<Facts> {
  const facts = new Map<string, Map<Fact, number>>();
  const add = (id: string, what: Fact, many: number) => {
    const own = facts.get(id) ?? new Map<Fact, number>();
    own.set(what, (own.get(what) ?? 0) + many);
    facts.set(id, own);
  };
  const all = [
    ...lines.map((l) => [l.table.entity.entityId, l.id] as const),
    ...records.map((id) => [generation.sourceEntityId, id] as const),
  ];
  for (let from = 0; from < all.length; from += FACTS_READ) {
    const some = all.slice(from, from + FACTS_READ);
    const { rows } = await client.query<{
      record: string;
      what: Fact;
      many: string;
    }>(
      'SELECT record::text AS record, what, many::text AS many FROM platform.lines_move_facts($1,$2::text[],$3::uuid[])',
      [source.company, some.map(([type]) => type), some.map(([, id]) => id)],
    );
    for (const row of rows) add(row.record, row.what, Number(row.many));
  }
  const catalog = view.projections.operation.payload;
  const own = new Set(lines.map((l) => l.table.entity.entityId));
  for (const { operationId, binding } of frozenLineStockBindings(catalog)) {
    if (
      binding.host.entity !== generation.sourceEntityId ||
      !own.has(binding.host.lineEntity)
    )
      continue;
    for (const slip of await withModuleRuntimeRole(client, () =>
      slipLinesOf(
        client,
        storage,
        new LineStockStorage(storage),
        catalog,
        operationId,
        binding,
        lineStockMachines(catalog, operationId, binding),
        source.id,
        source.company,
      ),
    ))
      add(slip.hostLineId, slip.slipState === 'taken' ? 'taken' : 'waiting', 1);
  }
  for (const [id, what, many] of await withModuleRuntimeRole(client, () =>
    orderedFor(client, storage, view, source, lines),
  ))
    add(id, what, many);
  return facts;
}

/**
 * What was ordered for these lines. The order's line names the line and goes
 * along; a bill for it names the record as its cost and does not. So once a
 * bill, a draft too, names both, the line stays (design read, B5). And goods
 * that a supplier brings straight to the customer are ordered for one record.
 */
async function orderedFor(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  source: Header,
  lines: readonly Line[],
): Promise<readonly (readonly [string, Fact, number])[]> {
  const found: (readonly [string, Fact, number])[] = [];
  const storage = new LineStockStorage(target);
  const documents = invoiceTypesOf(view.projections.operation.payload, '');
  for (const { binding, on, order } of orderedForBounds(view, target)) {
    const ids = lines.flatMap((l) =>
      l.table.entity.entityId === binding.host.lineEntity ? [l.id] : [],
    );
    if (!ids.length) continue;
    const ordered = storage.entity(order.lineEntityId);
    const header = storage.entity(order.entityId);
    const own = storage.entity(binding.host.lineEntity);
    const { rows } = await client.query<{
      line: string;
      id: string;
      direct: boolean;
    }>(
      `SELECT l.${storage.id(own)}::text AS line, o.${storage.id(ordered)}::text AS id,
              ${lineDeliveredSql(storage, binding, 'l')} AS direct
         FROM ${storage.table(ordered)} o
         JOIN ${storage.table(own)} l
           ON l.${storage.id(own)} = o.${storage.relation(ordered, on.relation)}
          AND l.${storage.company(own)} = o.${storage.company(ordered)}
         JOIN ${storage.table(header)} h
           ON h.${storage.id(header)} = o.${storage.relation(ordered, order.parent)}
          AND h.${storage.company(header)} = o.${storage.company(ordered)}
        WHERE l.${storage.id(own)} = ANY($1::uuid[]) AND o.${storage.company(ordered)} = $2::uuid
          AND o.${storage.archived(ordered)} IS NULL AND h.${storage.archived(header)} IS NULL`,
      [ids, source.company],
    );
    for (const row of rows)
      found.push([row.line, row.direct ? 'delivered' : 'ordered', 1]);
    if (!rows.length) continue;
    const orderIds = rows.map((row) => row.id);
    const { receipt } = order;
    const arrivals = receipt && storage.entity(receipt.lineEntityId);
    for (const { item } of documents) {
      const bill = target.entities.find(
        (e) => e.entityId === item.lines!.entityId,
      );
      const document = target.entities.find(
        (e) => e.entityId === item.entityId,
      );
      if (!bill?.legalEntity || !document?.legalEntity) continue;
      const linksTo = (entityId: string) =>
        target.relations.flatMap((r) =>
          r.sourceEntityId === bill.entityId && r.targetEntityId === entityId
            ? [storage.relation(bill, r.relationId)]
            : [],
        );
      const costs = linksTo(binding.host.entity);
      const named = [
        ...linksTo(order.lineEntityId).map((c) => `b.${c} = o.id`),
        ...(receipt && arrivals
          ? linksTo(receipt.lineEntityId).map(
              (c) =>
                `EXISTS (SELECT FROM ${storage.table(arrivals)} a WHERE a.${storage.id(arrivals)} = b.${c} AND a.${storage.company(arrivals)} = b.${storage.company(bill)} AND a.${storage.relation(arrivals, receipt.lineOriginRelationId)} = o.id)`,
            )
          : []),
      ];
      const parent = target.relations.find(
        (r) =>
          r.sourceEntityId === bill.entityId &&
          r.targetEntityId === item.entityId &&
          r.ownership === 'parentScopedChild',
      );
      const state =
        document.columns.find((c) => c.canonicalFieldId === item.stateFieldId)
          ?.physicalName ??
        document.derivedStateFields.find((d) => d.fieldId === item.stateFieldId)
          ?.physicalName;
      if (!costs.length || !named.length || !parent || !state) continue;
      const { rows: billed } = await client.query<{ id: string }>(
        `SELECT DISTINCT o.id::text AS id
           FROM unnest($1::uuid[]) o(id)
           JOIN ${storage.table(bill)} b ON (${named.join(' OR ')})
           JOIN ${storage.table(document)} d
             ON d.${storage.id(document)} = b.${storage.relation(bill, parent.relationId)}
            AND d.${storage.company(document)} = b.${storage.company(bill)}
          WHERE b.${storage.company(bill)} = $2::uuid AND b.${storage.archived(bill)} IS NULL
            AND d.${storage.archived(document)} IS NULL
            AND d.${identifier(state)}::text IS DISTINCT FROM $4
            AND (${costs.map((c) => `b.${c} = $3::uuid`).join(' OR ')})`,
        [orderIds, source.company, source.id, item.states.void],
      );
      for (const { id } of billed)
        found.push([rows.find((row) => row.id === id)!.line, 'orderBilled', 1]);
    }
  }
  return found;
}

const factsText = (facts: Facts, id: string): string =>
  [...(facts.get(id) ?? new Map<Fact, number>())]
    .map(([what, many]) => `${what}:${String(many)}`)
    .sort()
    .join(',');

/** A line that stays where it was booked. */
const STAYS: Partial<Record<Fact, string>> = {
  taken: 'something was taken from stock for it',
  stock: 'stock moved for it',
  counted: 'part of it was received or delivered already',
  posted: 'it is in the books',
  made: 'a record was made from it',
};
/** A line that is not moved at all now, nor what it belongs to. */
const STOPS: Partial<Record<Fact, string>> = {
  running: 'somebody is clocked in on it',
  waiting: 'a slip for it is waiting',
  signed: 'a customer signed for it',
  asked: 'a customer is asked to sign for it',
  approval: 'it waits for an approval',
  booked: 'it has a booking',
  custody: 'goods are out with it',
  orderBilled:
    'a bill for what was ordered for it names this record as its cost',
  delivered:
    'the supplier delivers it to the customer, on an order for this record',
};
/** What a person may not read is told as this, and the line still stays. */
const UNTOLD = 'something stands on it that this page may not tell you';
const BILLED = 'it is on a bill or a draft of one';

const first = (
  facts: Facts,
  id: string,
  words: Partial<Record<Fact, string>>,
): string | null => {
  const own = facts.get(id);
  const kind = (Object.keys(words) as Fact[]).find((k) => own?.has(k));
  return kind ? words[kind]! : null;
};

/** Why each line cannot move; and why one that goes along stays. */
function judged(
  lines: readonly Line[],
  facts: Facts,
  main: Table,
  told: (line: Line, what: Fact) => boolean,
) {
  const stops = new Map<string, string>();
  const stays = new Map<string, string>();
  const words = (line: Line, of: Partial<Record<Fact, string>>) => {
    const own = facts.get(line.id);
    const what = (Object.keys(of) as Fact[]).find((k) => own?.has(k));
    return what ? (told(line, what) ? of[what]! : UNTOLD) : null;
  };
  for (const line of lines) {
    const stop = words(line, STOPS);
    if (stop) stops.set(line.id, stop);
    const stay = words(line, { billed: BILLED, ...STAYS });
    if (stay && !stop) (line.table === main ? stops : stays).set(line.id, stay);
  }
  return { stops, stays };
}

/** Which of these a person may be told: what their own reads would show. */
async function tellable(
  { ctx, storage }: Asked,
  view: RequestRuntimeView,
  company: string,
  lines: readonly Line[],
  facts: Facts,
): Promise<(line: Line, what: Fact) => boolean> {
  const catalog = view.projections.operation.payload;
  const slips = new Map(
    frozenLineStockBindings(catalog).map(({ operationId, binding }) => [
      binding.host.lineEntity,
      lineStockMachines(catalog, operationId, binding).slip.entityId,
    ]),
  );
  const orders = new Map(
    orderedForBounds(view, storage).map(({ binding, order }) => [
      binding.host.lineEntity,
      order.entityId,
    ]),
  );
  const asks = (line: Line, what: Fact): readonly string[] | null => {
    const { entityId } = line.table.entity;
    if (what === 'billed' || what === 'orderBilled')
      return readsOf(view, 'billed', entityId);
    if (what === 'booked') return readsOf(view, 'booking', entityId);
    if (what === 'taken' || what === 'waiting' || what === 'stock')
      return [slips.get(entityId) ?? entityId];
    if (what === 'delivered') return [orders.get(entityId) ?? entityId];
    if (what === 'made')
      return generationsOf(view).flatMap(({ target }) =>
        target.kind === 'create' &&
        target.perLine?.relationId === line.table.relationId
          ? [target.entityId]
          : [],
      );
    if (what === 'running')
      return clocksRead(entityId, factCatalogs(view)).map((r) => r.queryId);
    return null;
  };
  const wanted = new Set(
    lines.flatMap((line) =>
      [...(facts.get(line.id)?.keys() ?? [])].flatMap(
        (what) => asks(line, what) ?? [],
      ),
    ),
  );
  const readable = await readableRecordTypes(
    view,
    ctx.queryGateway,
    company,
    wanted,
  );
  return (line, what) => {
    const its = asks(line, what);
    return (
      its === null || (its.length > 0 && its.every((r) => readable.has(r)))
    );
  };
}

const plain = (many: bigint): string => {
  const text = fulfillmentDecimal(many);
  return text.includes('.') ? text.replace(/\.?0+$/u, '') : text;
};
const quantity = (all: readonly { readonly quantity: string }[]): string =>
  plain(all.reduce((sum, one) => sum + fulfillmentQuantity(one.quantity), 0n));

/** Everything that the page and the plan both read. */
async function look(asked: Asked, at: At, others: readonly string[]) {
  const { ctx, storage, generation } = asked;
  const { view, context, recordId } = at;
  const tables = tablesOf(asked, view);
  return withRecordWrite(ctx.pool, context, async (client) => {
    const read = await withModuleRuntimeRole(client, async () => {
      const headers = await readHeaders(client, asked, view, [
        recordId,
        ...others,
      ]);
      const source = headers.get(recordId);
      if (!source) return null;
      const near = others.filter((id) => headers.has(id));
      return {
        headers,
        source,
        near,
        lines: await readLines(client, tables, recordId),
        open: await openRecords(client, asked, view, source),
      };
    });
    if (!read) return null;
    const { source, lines, near } = read;
    // Never another company's record, whatever was sent.
    const other = near
      .map((id) => read.headers.get(id)!)
      .find((one) => one.company === source.company);
    const facts = await readFacts(client, asked, view, source, lines, [
      source.id,
      ...(other ? [other.id] : []),
    ]);
    const { rows } = await client.query<{ kept: string | null }>(
      "SELECT kept #>> '{}' AS kept FROM platform.lines_moved_last($1,$2,$3)",
      [generation.sourceEntityId, recordId, generation.operationId],
    );
    const held = holdColumns(storage)
      ? await withModuleRuntimeRole(client, () =>
          heldForLines(
            client,
            storage,
            context,
            source.company,
            lines.map((l) => l.id),
          ),
        )
      : new Map<string, readonly HeldForLine[]>();
    const agreed = new Map<string, { entityId: string; name: string }>();
    for (const { id } of [source, ...(other ? [other] : [])]) {
      const price = await withModuleRuntimeRole(client, () =>
        agreedPriceOf(
          { client, storage, view, company: source.company },
          { entityId: generation.sourceEntityId, recordId: id },
          null,
        ),
      );
      if (price) agreed.set(id, price);
    }
    return {
      ...read,
      tables,
      agreed,
      other: other ?? null,
      facts,
      held,
      kept: rows[0]?.kept ? (JSON.parse(rows[0].kept) as Kept) : null,
    };
  });
}
type Look = NonNullable<Awaited<ReturnType<typeof look>>>;

/** The lines as this person reads them, "Tasks 4 Weld frame"; null for one
 * they may not read. Read through the line's own registered read. */
async function lineNames(
  { ctx }: Asked,
  view: RequestRuntimeView,
  company: string,
  lines: readonly Pick<Line, 'id' | 'table' | 'number'>[],
): Promise<ReadonlyMap<string, string | null>> {
  const names = new Map<string, string | null>();
  // One after the other: under the yes they share the write's connection.
  for (const { id, table, number } of lines) {
    const query = pinnedRecordReadQuery(view, table.entity.entityId);
    const row =
      query &&
      (await ctx.queryGateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId: id,
            ...(query.legalEntityScope && {
              [query.legalEntityScope.operand.parameterId]:
                query.legalEntityScope.cardinality === 'exactlyOne'
                  ? company
                  : [company],
            }),
          },
        })
        .then(
          (result) => result.records[0],
          (error: unknown) => {
            if (error instanceof SemanticQueryPolicyDeniedError)
              return undefined;
            throw error;
          },
        ));
    const text = table.entity.columns.flatMap((c) => {
      const value = row?.values[c.canonicalFieldId];
      return c.fieldContract.fieldKind === 'textFieldType' &&
        c.canonicalFieldId !== table.numberFieldId &&
        !row?.withheldFieldIds?.includes(c.canonicalFieldId) &&
        typeof value === 'string' &&
        value.trim()
        ? [value.trim()]
        : [];
    })[0];
    names.set(
      id,
      row
        ? [table.label, number ?? '', (text ?? '').slice(0, 80)]
            .filter(Boolean)
            .join(' ')
        : null,
    );
  }
  return names;
}

/** Who is clocked in on this line, by name, where this person may read it. */
async function clockedIn(
  { ctx }: Asked,
  { view, context }: At,
  company: string,
  line: Line,
): Promise<readonly string[]> {
  const { entityId } = line.table.entity;
  const [read] = clocksRead(entityId, factCatalogs(view));
  const permission = (
    view.projections.query.payload as unknown as {
      readonly queries: readonly {
        readonly queryId: string;
        readonly permissionId: string;
      }[];
    }
  ).queries.find((q) => q.queryId === read?.queryId)?.permissionId;
  if (!permission) return [];
  const entries = await withRecordWrite(
    ctx.pool,
    context,
    async (client) =>
      (
        await client.query<{ entries: unknown }>(
          'SELECT platform.time_entries_for_record($1,$2,$3,$4,$5) AS entries',
          [view.release.releaseId, permission, entityId, line.id, company],
        )
      ).rows[0]?.entries,
  );
  return Array.isArray(entries)
    ? (entries as { state?: unknown; personName?: unknown }[]).flatMap((one) =>
        one.state === 'open' && typeof one.personName === 'string'
          ? [one.personName]
          : [],
      )
    : [];
}

async function namesOf(
  { ctx, generation }: Asked,
  view: RequestRuntimeView,
  company: string,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const labels = await readRecordLabels(
    ctx.queryGateway,
    view,
    generation.sourceEntityId,
    [...new Set(ids)],
    company,
  );
  return new Map([...labels].filter(([, name]) => name !== UNOPENABLE_RECORD));
}

/** The title a new record is typed in; null when it is numbered or has none. */
function typedTitle({ generation }: Asked, view: RequestRuntimeView) {
  const { title } = recordLabelFields(view, generation.sourceEntityId);
  const contract = operationOf(
    view,
    generation.sourceEntityId,
    'createRecordEffect',
  )?.inputContract;
  return title && contract?.writableFieldIds.includes(title) ? title : null;
}

/** Why the last move cannot be taken back from this record; null: it can. */
function backProblem(
  asked: Asked,
  view: RequestRuntimeView,
  seen: Look,
  other: Look | null,
): string | null {
  const { generation } = asked;
  const { kept } = seen;
  if (!kept || kept.back)
    return 'There is no move of this record to take back.';
  const gone = 'The other record is not there any more.';
  if (!other) return gone;
  if (other.kept?.press !== kept.press || other.kept.back)
    return 'Something was moved to or from the other record since.';
  const gate = generation.gateStateIds;
  if (gate && [seen, other].some((x) => !gate.includes(x.source.state ?? '')))
    return 'One of the two records has moved on since.';
  // As when the lines went: never to another customer, currency or place. No
  // customer on both is alike only when the move made the one of the other.
  const customers = customersOf(asked);
  for (const id of agreeing(asked, view)) {
    if (!Object.hasOwn(seen.source.values, id)) continue;
    const here = seen.source.values[id] ?? null;
    if (
      here !== (other.source.values[id] ?? null) ||
      (here === null && customers.has(id) && !kept.made)
    )
      return 'One of the two records has moved on since.';
  }
  for (const one of [seen, other]) {
    const many = tooMany(one);
    if (many) return many;
  }
  const to = kept.side === 'from' ? other : seen;
  for (const line of kept.lines) {
    const now = to.lines.find((l) => l.id === line.id);
    if (
      now?.revision !== line.revision ||
      factsText(to.facts, line.id) !== line.facts
    )
      return 'Something has happened with a moved line since.';
  }
  return null;
}

/** Lines that were not all read are never moved: some would be left behind. */
const tooMany = (seen: Look): string | null => {
  const table = seen.tables.find(
    (one) => seen.lines.filter((l) => l.table === one).length > LINES_SHOWN,
  );
  return table
    ? `A record has more than ${String(LINES_SHOWN)} lines of ${table.label}, too many for this page.`
    : null;
};

/** Nothing but the moved lines came into the record that was made for them. */
const onlyForThem = (kept: Kept, to: Look): boolean =>
  to.lines.every((l) => kept.lines.some((one) => one.id === l.id)) &&
  to.source.revision === kept.toRevision;

/** Whether something stands on that record itself: time, a booking, a bill, what
 * was made from it, or a live record or line that names it, a cost too. What is
 * held for the moved lines goes back with them. */
async function standsOnIt(
  { ctx, storage, generation }: Asked,
  { context }: At,
  kept: Kept,
  to: Look,
): Promise<boolean> {
  if (to.facts.get(to.source.id)?.size) return true;
  const holds = holdColumns(storage)?.binding.reservation.entityId;
  const named = await withRecordWrite(ctx.pool, context, (client) =>
    withModuleRuntimeRole(client, () =>
      namedBy(
        client,
        storage,
        NOBODY,
        [
          {
            entityId: generation.sourceEntityId,
            recordId: to.source.id,
            lineOf: null,
          },
        ],
        kept.lines.map(({ id }) => id),
      ),
    ),
  );
  return named.some(
    ({ holding }) => !('entityId' in holding) || holding.entityId !== holds,
  );
}

const signed = (facts: Facts, id: string): string | null =>
  first(facts, id, {
    signed: 'a customer signed for it',
    asked: 'a customer is asked to sign for it',
    approval: 'it waits for an approval',
    billed: BILLED,
  });

/** Why no line of this record goes or comes now: what stands on the record, or
 * a price agreed for all of it. Its lines are covered by that price, so a line
 * that left would be billed beside it, and one that came in never. */
async function still(
  { ctx }: Asked,
  view: RequestRuntimeView,
  seen: Look,
  id: string,
): Promise<string | null> {
  const why = signed(seen.facts, id);
  const price = seen.agreed.get(id);
  if (why || !price) return why;
  const readable = await readableRecordTypes(
    view,
    ctx.queryGateway,
    seen.source.company,
    [price.entityId],
  );
  return readable.has(price.entityId)
    ? `the agreed price “${price.name}” stands for all of it`
    : UNTOLD;
}

/** What the page offers before anything is chosen. */
export async function offerLineMove(
  asked: Asked,
  at: At & { readonly company: string },
): Promise<LineMoveOffer | { readonly refusal: string } | null> {
  const { generation } = asked;
  const seen = await look(asked, at, []);
  // The right was asked in the company that was named: the record's own.
  if (seen?.source.company !== at.company) return null;
  const { source, facts, tables } = seen;
  const { view } = at;
  if (
    generation.gateStateIds &&
    !generation.gateStateIds.includes(source.state ?? '')
  )
    return {
      refusal: `${generation.label} is not available in this record's current state.`,
    };
  const own = await still(asked, view, seen, source.id);
  if (own) return { refusal: `The lines of this record stay: ${own}.` };
  const main = seen.lines.filter((l) => l.table === tables[0]);
  const many = tooMany(seen);
  if (many) return { refusal: many };
  const names = await lineNames(asked, view, source.company, main);
  if ([...names.values()].includes(null)) return { refusal: UNSEEN };
  const { stops } = judged(
    seen.lines,
    facts,
    tables[0],
    await tellable(asked, view, source.company, seen.lines, facts),
  );
  const labels = await namesOf(asked, view, source.company, [
    source.id,
    ...seen.open.slice(0, RECORDS_SHOWN),
    ...(seen.kept ? [seen.kept.other] : []),
  ]);
  const back =
    seen.kept && !seen.kept.back && labels.has(seen.kept.other)
      ? backProblem(
          asked,
          view,
          seen,
          await look(asked, { ...at, recordId: seen.kept.other }, []),
        ) === null
        ? {
            label: `Take the last move back: ${String(seen.kept.names.length)} ${seen.kept.names.length === 1 ? 'line' : 'lines'} ${seen.kept.side === 'from' ? 'from' : 'to'} ${labels.get(seen.kept.other)!}`,
          }
        : null
      : null;
  return {
    revision: source.revision,
    lines: main.map((line) => ({
      id: line.id,
      label: names.get(line.id)!,
      stop: stops.get(line.id) ?? null,
    })),
    records: seen.open
      .flatMap((id) => (labels.has(id) ? [{ id, label: labels.get(id)! }] : []))
      .sort((a, b) => a.label.localeCompare(b.label, 'en')),
    name: typedTitle(asked, view) ? (labels.get(source.id) ?? '') : null,
    back,
  };
}

type Told = LineMovePlan & {
  readonly rows: readonly string[][];
  readonly summary: string;
  readonly otherName: string;
  readonly kept: Omit<Kept, 'side' | 'other' | 'toRevision'> | null;
};

/** The choice as the confirmed input or the page carries it. */
export function lineMoveChoice(value: unknown): LineMoveChoice | null {
  const given = value as Readonly<Record<string, unknown>> | null | undefined;
  const lines = given?.[MOVED_LINES];
  const into = given?.[MOVED_INTO];
  const name = given?.[MOVED_NAME];
  const ids =
    typeof lines === 'string' ? lines.split(',').filter(Boolean) : null;
  if (
    !ids ||
    ids.some((id) => !WHOLE_ID.test(id)) ||
    typeof into !== 'string' ||
    !(into === NEW_RECORD || into === MOVE_BACK || WHOLE_ID.test(into)) ||
    (name !== undefined && typeof name !== 'string')
  )
    return null;
  return {
    lines: [...new Set(ids)].sort(),
    into,
    ...(name !== undefined && name.trim() && { name: name.trim() }),
  };
}

/** Read once for the page and again under the locks of the yes. */
export async function planLineMove(
  asked: Asked,
  at: At,
  choice: LineMoveChoice,
): Promise<Told | null> {
  return choice.into === MOVE_BACK
    ? planBack(asked, at)
    : planMove(asked, at, choice);
}

/** "Tasks 4": no words of a line, for whoever reads the history later. */
const numbered = ({ table, number }: Line): string =>
  [table.label, number].filter(Boolean).join(' ');

const nothing = (source: Header, refusal: string): Told => ({
  refusal,
  company: source.company,
  revision: source.revision,
  other: null,
  create: null,
  deeds: [],
  retire: null,
  needs: [],
  digest: '',
  rows: [],
  summary: '',
  otherName: '',
  kept: null,
});

const digestOf = (parts: unknown): string =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');

/** The next free numbers of a record's lines, table by table, removed ones
 * counted too, so no number of a record ever means two lines. */
async function nextNumbers(
  { ctx }: Asked,
  { context }: At,
  tables: readonly Table[],
  recordId: string | null,
): Promise<ReadonlyMap<Table, bigint>> {
  const next = new Map<Table, bigint>();
  if (recordId === null) return new Map(tables.map((t) => [t, 1n]));
  await withRecordWrite(ctx.pool, context, (client) =>
    withModuleRuntimeRole(client, async () => {
      for (const table of tables)
        if (table.number)
          next.set(
            table,
            BigInt(
              (
                await client.query<{ next: string }>(
                  `SELECT (floor(coalesce(max(l.${table.number}::numeric), 0)) + 1)::text AS next
                     FROM ${fulfillmentTable(table.entity)} l
                    WHERE ${HERE('l')} AND l.${table.parent} = $1::uuid`,
                  [recordId],
                )
              ).rows[0]!.next,
            ),
          );
    }),
  );
  return next;
}

async function planMove(
  asked: Asked,
  at: At,
  { lines: ticked, into, name }: LineMoveChoice,
): Promise<Told | null> {
  const { ctx, generation } = asked;
  const { view } = at;
  const fresh = into === NEW_RECORD;
  const seen = await look(asked, at, fresh ? [] : [into]);
  if (!seen) return null;
  const { source, other, facts, tables, held } = seen;
  const { label } = generation;
  const none = (reason: string) => nothing(source, `${label}: ${reason}`);
  const gate = generation.gateStateIds;
  if (gate && !gate.includes(source.state ?? ''))
    return nothing(
      source,
      `${label} is not available in this record's current state.`,
    );
  if (!ticked.length) return none('tick at least one line.');
  const many = tooMany(seen);
  if (many) return none(`${many} Nothing was moved.`);
  const main = tables[0];
  const picked = new Set(ticked);
  // In the order they stand in, so they keep it where they go.
  const chosen = seen.lines.filter((l) => l.table === main && picked.has(l.id));
  if (chosen.length !== picked.size)
    return none(
      'a ticked line is not on this record any more. Nothing was moved.',
    );
  const along = seen.lines.filter(
    (l) => l.table !== main && l.by !== null && picked.has(l.by),
  );
  const concerned = [...chosen, ...along];
  if (concerned.length > LINE_MOVE_CAP)
    return none(
      `one press moves at most ${String(LINE_MOVE_CAP)} lines, with what goes along. Tick fewer.`,
    );
  const names = await lineNames(asked, view, source.company, concerned);
  if ([...names.values()].includes(null)) return nothing(source, UNSEEN);
  const labels = await namesOf(asked, view, source.company, [
    source.id,
    ...(other ? [other.id] : []),
  ]);
  if (
    !fresh &&
    (!other || !labels.has(other.id) || !seen.open.includes(other.id))
  )
    return none(
      'that record is not open for these lines. It has to be in the same company, with the same customer and currency and whatever else both must have alike, and in a stage in which its lines can change. Nothing was moved.',
    );
  for (const one of [source, ...(other ? [other] : [])]) {
    const why = await still(asked, view, seen, one.id);
    if (why)
      return none(
        `the lines of ${labels.get(one.id) ?? 'this record'} stay as they are: ${why}. Nothing was moved.`,
      );
  }
  const told = await tellable(asked, view, source.company, concerned, facts);
  const { stops, stays } = judged(concerned, facts, main, told);
  const stopped = concerned.filter((l) => stops.has(l.id));
  if (stopped.length) {
    const said: string[] = [];
    for (const line of stopped.slice(0, 25)) {
      const who =
        facts.get(line.id)?.has('running') && told(line, 'running')
          ? await clockedIn(asked, at, source.company, line)
          : [];
      said.push(
        `${names.get(line.id)!}: ${
          who.length
            ? `${who.join(' and ')} ${who.length === 1 ? 'is' : 'are'} clocked in on it`
            : stops.get(line.id)!
        }.`,
      );
    }
    return none(`${said.join(' ')} Nothing was moved.`);
  }
  const moving = concerned.filter((l) => !stays.has(l.id));
  // The limit of lines that a total of the record counts on.
  if (other)
    for (const table of tables) {
      const maximum = operationOf(
        view,
        table.entity.entityId,
        'createRecordEffect',
      )?.inputContract?.totalledRelations?.find(
        (t) => t.relationId === table.relationId,
      )?.maximumLines;
      if (maximum === undefined) continue;
      const there = await withRecordWrite(ctx.pool, at.context, (client) =>
        withModuleRuntimeRole(client, () =>
          readLines(client, [table], other.id),
        ),
      );
      if (
        there.length + moving.filter((l) => l.table === table).length >
        maximum
      )
        return none(
          `${labels.get(other.id)!} would have more than ${String(maximum)} lines of ${table.label}. Nothing was moved.`,
        );
    }
  const create = fresh ? creation(asked, view, source, name) : null;
  if (create && 'refusal' in create) return none(create.refusal);
  const next = new Map(await nextNumbers(asked, at, tables, other?.id ?? null));
  const deeds: LineMovePlan['deeds'][number][] = [];
  for (const line of moving) {
    const update = operationOf(
      view,
      line.table.entity.entityId,
      'updateRecordEffect',
    );
    if (!update) return none('its lines cannot be edited.');
    const number = next.get(line.table);
    if (number !== undefined) next.set(line.table, number + 1n);
    deeds.push(
      deedOf(line, update, source.id, other?.id ?? null, number?.toString()),
    );
  }
  const mayReadHolds = await readsHolds(asked, view, source.company);
  const figures = await stockFigures(asked, at, seen, concerned, moving);
  const goes = (line: Line): string => {
    const own = moving.filter((l) => l.table !== main && l.by === line.id);
    const hold = (one: Line) => {
      const its = held.get(one.id);
      return its?.length
        ? mayReadHolds
          ? ` (${quantity(its)} held)`
          : ' (with what is held for it)'
        : '';
    };
    const hours = facts.get(line.id)?.has('clocked') ? ['its hours'] : [];
    const short = [line, ...own].flatMap((l) => {
      const missing = mayReadHolds ? figures.short.get(l.id) : undefined;
      return missing ? [`${names.get(l.id)!} is ${missing} short there`] : [];
    });
    const ordered = [line, ...own].some((l) => facts.get(l.id)?.has('ordered'))
      ? ['what is ordered for it']
      : [];
    return (
      [
        ...hours,
        ...(held.get(line.id)?.length ? [`its stock${hold(line)}`] : []),
        ...own.map((l) => `${names.get(l.id)!}${hold(l)}`),
        ...ordered,
        ...short,
      ].join(', ') || 'nothing more'
    );
  };
  const stay = (line: Line): string =>
    concerned
      .filter((l) => l.by === line.id && stays.has(l.id))
      .map((l) => {
        const its = held.get(l.id);
        const taken =
          told(l, 'taken') && figures.taken.get(l.id)
            ? ` (${figures.taken.get(l.id)!} taken${figures.cost.get(l.id) ?? ''}${
                its?.length && mayReadHolds
                  ? `, and ${quantity(its)} still held for it`
                  : ''
              })`
            : '';
        return `${names.get(l.id)!}: ${stays.get(l.id)!}${taken}`;
      })
      .join('; ');
  const target = fresh
    ? (name ?? `a new ${labelOf(view, generation.sourceEntityId)}`)
    : labels.get(other!.id)!;
  const press = randomUUID();
  return {
    refusal: null,
    company: source.company,
    revision: source.revision,
    other: other && { recordId: other.id, revision: other.revision },
    create: create && {
      operationId: create.operationId,
      values: create.values,
      relations: create.relations,
    },
    deeds,
    retire: null,
    needs: [
      ...new Set([
        ...deeds.map((d) => d.operationId),
        ...(create ? [create.operationId] : []),
      ]),
    ],
    digest: digestOf([
      into,
      name ?? null,
      source.revision,
      other?.revision ?? null,
      deeds.map((d) => [d.recordId, d.revision]).sort(),
      [...stays.keys()].sort(),
      concerned.map((l) => [l.id, factsText(facts, l.id)]).sort(),
      [...held].map(([id, its]) => [id, quantity(its)]).sort(),
    ]),
    rows: chosen.map((line) => [
      names.get(line.id)!,
      goes(line),
      stay(line) || 'nothing',
    ]),
    summary: `Confirm moves ${ticked.length === 1 ? 'this line' : `these ${String(ticked.length)} lines`} from ${labels.get(source.id) ?? 'this record'} to ${fresh && name ? `a new one, ${name}` : target}, with what goes along, all of it or nothing. What stays was booked where it is and keeps its cost there, so the cost of both together is the same as before.`,
    otherName: fresh ? (name ?? 'a new one') : target,
    kept: {
      press,
      made: fresh,
      names: chosen.map(numbered),
      lines: moving.map((l) => ({
        table: l.table.relationId,
        id: l.id,
        revision: l.revision + 1,
        was: l.number,
        facts: factsText(facts, l.id),
        ...(held.get(l.id)?.length && {
          holds: {
            before: held.get(l.id)!.map(({ recordId: id, reason }) => ({
              id,
              reason,
            })),
            added: [],
          },
        }),
      })),
    },
  };
}

const deedOf = (
  line: Line,
  update: RegisteredRecordOperationDefinition,
  from: string,
  to: string | null,
  number: string | undefined,
  holds?: LineHoldsBefore,
): LineMovePlan['deeds'][number] => ({
  operationId: update.operationId,
  entityId: line.table.entity.entityId,
  recordId: line.id,
  revision: line.revision,
  relationId: line.table.relationId,
  from,
  to,
  ...(holds && { holds }),
  input: {
    recordId: line.id,
    expectedRevision: line.revision,
    patch:
      number !== undefined &&
      line.table.numberFieldId !== null &&
      update.inputContract?.writableFieldIds.includes(line.table.numberFieldId)
        ? { [line.table.numberFieldId]: number }
        : {},
  },
});

async function readsHolds(
  { ctx, storage }: Asked,
  view: RequestRuntimeView,
  company: string,
): Promise<boolean> {
  const reservation = holdColumns(storage)?.binding.reservation.entityId;
  return (
    !!reservation &&
    (
      await readableRecordTypes(view, ctx.queryGateway, company, [reservation])
    ).has(reservation)
  );
}

interface StockFigures {
  /** Out of stock for a line now, what came back left out. */
  readonly taken: ReadonlyMap<string, string>;
  /** ", CAD 21.75"; nothing for whoever may not see what items cost. */
  readonly cost: ReadonlyMap<string, string>;
  /** What a line would lack where the other record holds for its lines. */
  readonly short: ReadonlyMap<string, string>;
}
async function stockFigures(
  { ctx, storage: target }: Asked,
  { view, context }: At,
  { source, other, held }: Look,
  concerned: readonly Line[],
  moving: readonly Line[],
): Promise<StockFigures> {
  const taken = new Map<string, string>();
  const cost = new Map<string, string>();
  const short = new Map<string, string>();
  const catalog = view.projections.operation.payload;
  const bindings = frozenLineStockBindings(catalog).filter(({ binding }) =>
    concerned.some((l) => l.table.entity.entityId === binding.host.lineEntity),
  );
  if (!bindings.length) return { taken, cost, short };
  const storage = new LineStockStorage(target);
  const cols = holdColumns(target);
  const free = new Map<string, bigint>();
  await withRecordWrite(ctx.pool, context, async (client) => {
    for (const { operationId, binding } of bindings) {
      const ids = concerned.flatMap((l) =>
        l.table.entity.entityId === binding.host.lineEntity ? [l.id] : [],
      );
      const out = new Map<string, bigint>();
      for (const slip of await withModuleRuntimeRole(client, () =>
        slipLinesOf(
          client,
          target,
          storage,
          catalog,
          operationId,
          binding,
          lineStockMachines(catalog, operationId, binding),
          source.id,
          source.company,
        ),
      ))
        if (slip.slipState === 'taken' && ids.includes(slip.hostLineId))
          out.set(
            slip.hostLineId,
            (out.get(slip.hostLineId) ?? 0n) +
              (slip.returned
                ? 0n
                : fulfillmentQuantity(slip.quantity) -
                  fulfillmentQuantity(slip.returnedQuantity ?? '0')),
          );
      for (const [id, many] of out) taken.set(id, plain(many));
      const slipLine = target.relations.find(
        (r) => r.relationId === binding.slip.hostLine,
      );
      const slipEntity = target.entities.find(
        (e) => e.entityId === slipLine?.sourceEntityId,
      );
      if (out.size && slipLine && slipEntity) {
        const { rows } = await client.query<{
          told:
            | readonly {
                readonly line: string;
                readonly currency: string;
                readonly amount: string;
              }[]
            | null;
        }>(
          'SELECT platform.lines_move_cost($1,$2,$3,$4,$5,$6,$7::uuid[]) AS told',
          [
            view.release.releaseId,
            source.company,
            binding.host.entity,
            slipEntity.entityId,
            slipEntity.physicalTableName,
            slipLine.relationColumn.physicalName,
            [...out.keys()],
          ],
        );
        for (const one of rows[0]?.told ?? [])
          cost.set(
            one.line,
            `${cost.get(one.line) ?? ''}, ${one.currency} ${one.amount}`,
          );
      }
      // A record that holds for its lines holds for one that comes in.
      if (!other || !cols) continue;
      const holds = await withModuleRuntimeRole(client, () =>
        holdsForSavedLines(
          client,
          target,
          catalog,
          binding,
          context,
          source.company,
          other.id,
        ),
      );
      if (!holds) continue;
      const wanted = moving.flatMap((l) => (ids.includes(l.id) ? [l.id] : []));
      for (const { lines } of (
        await withModuleRuntimeRole(client, () =>
          stockOfLines(client, target, catalog, source.company, wanted),
        )
      ).filter((one) => one.take === operationId))
        for (const line of lines) {
          if (!line.stocked || !line.item || !line.location || line.direct)
            continue;
          const place = `${line.item} ${line.location}`;
          const there =
            free.get(place) ??
            (await withModuleRuntimeRole(client, () =>
              freeAt(
                client,
                cols,
                context,
                source.company,
                line.item!,
                line.location!,
              ),
            ));
          const missing =
            fulfillmentQuantity(line.quantity ?? '0') -
            fulfillmentQuantity(quantity(held.get(line.id) ?? []));
          const gets =
            missing <= 0n || there <= 0n
              ? 0n
              : missing < there
                ? missing
                : there;
          free.set(place, there - gets);
          if (missing > gets) short.set(line.id, plain(missing - gets));
        }
    }
  });
  return { taken, cost, short };
}

/** The new record, copied from this one through its type's own create. */
function creation(
  asked: Asked,
  view: RequestRuntimeView,
  source: Header,
  name: string | undefined,
) {
  const { storage, generation } = asked;
  const entity = entityOf(storage, generation.sourceEntityId);
  const create = operationOf(view, entity.entityId, 'createRecordEffect');
  if (!create?.inputContract)
    return { refusal: 'no new record of this kind can be added here.' };
  const title = typedTitle(asked, view);
  if (title && !name) return { refusal: 'give the new one a name.' };
  const values: Record<string, ImmutableJsonValue> = {};
  const relations: Record<string, string> = {};
  const { writableFieldIds, relationInputs } = create.inputContract;
  for (const [id, raw] of Object.entries(source.values)) {
    if (raw === null || id === title) continue;
    if (relationInputs.some((r) => r.relationId === id)) relations[id] = raw;
    else if (writableFieldIds.includes(id)) {
      const value = inputValue(entity, id, raw);
      if (value !== undefined) values[id] = value;
    }
  }
  if (title) values[title] = name!;
  return { operationId: create.operationId, values, relations };
}

async function planBack(asked: Asked, at: At): Promise<Told | null> {
  const { generation } = asked;
  const { view } = at;
  const seen = await look(asked, at, []);
  if (!seen) return null;
  const { source, kept, tables } = seen;
  const none = (reason: string) =>
    nothing(
      source,
      `${generation.label}: ${reason} Nothing was moved back. Move the lines by hand if you still want to.`,
    );
  const beside =
    kept && !kept.back
      ? await look(asked, { ...at, recordId: kept.other }, [])
      : null;
  const why = backProblem(asked, view, seen, beside);
  if (why || !kept || !beside) return none(why ?? '');
  const labels = await namesOf(asked, view, source.company, [
    source.id,
    kept.other,
  ]);
  if (!labels.has(kept.other) || beside.source.company !== source.company)
    return none('the other record is not yours to see.');
  const [from, to] = kept.side === 'from' ? [seen, beside] : [beside, seen];
  const lines = kept.lines.map(({ id }) => to.lines.find((l) => l.id === id)!);
  // The page of the other record has tables of its own look; the same ones.
  const { stops } = judged(lines, to.facts, to.tables[0], () => true);
  for (const one of [from, to]) {
    const held = await still(asked, view, one, one.source.id);
    if (held) return none(`${labels.get(one.source.id)!}: ${held}.`);
  }
  if (stops.size)
    return none('Something has happened with a moved line since.');
  const names = await lineNames(asked, view, source.company, lines);
  if ([...names.values()].includes(null)) return nothing(source, UNSEEN);
  const next = new Map(await nextNumbers(asked, at, tables, from.source.id));
  const taken = new Set(
    from.lines.map((l) => `${l.table.relationId} ${l.number ?? ''}`),
  );
  const deeds: LineMovePlan['deeds'][number][] = [];
  for (const [index, line] of lines.entries()) {
    const update = operationOf(
      view,
      line.table.entity.entityId,
      'updateRecordEffect',
    )!;
    const { was, holds } = kept.lines[index]!;
    const table = tables.find((t) => t.relationId === line.table.relationId)!;
    let number: string | undefined;
    if (was !== null && !taken.has(`${line.table.relationId} ${was}`))
      number = String(inputValue(line.table.entity, table.numberFieldId!, was));
    else if (table.number) {
      number = next.get(table)!.toString();
      next.set(table, next.get(table)! + 1n);
    }
    deeds.push(
      deedOf(line, update, to.source.id, from.source.id, number, holds),
    );
  }
  const untouched = kept.made && onlyForThem(kept, to);
  const archive =
    untouched && !(await standsOnIt(asked, at, kept, to))
      ? operationOf(view, generation.sourceEntityId, 'archiveRecordEffect')
      : undefined;
  const main = lines.filter((l) => l.table === to.tables[0]);
  const letGo = await letGoWithBack(asked, at, kept, from, to, lines);
  const freed = (line: Line): string =>
    lines
      .filter((l) => (l === line || l.by === line.id) && letGo.has(l.id))
      .map(
        (l) =>
          `, and ${letGo.get(l.id)!} held for ${l === line ? 'it' : names.get(l.id)!} since the move is let go`,
      )
      .join('');
  return {
    refusal: null,
    company: source.company,
    revision: source.revision,
    other: { recordId: kept.other, revision: beside.source.revision },
    create: null,
    deeds,
    retire: archive
      ? { operationId: archive.operationId, recordId: to.source.id }
      : null,
    needs: [
      ...new Set([
        ...deeds.map((d) => d.operationId),
        ...(archive ? [archive.operationId] : []),
      ]),
    ],
    digest: digestOf([
      MOVE_BACK,
      kept.press,
      source.revision,
      beside.source.revision,
    ]),
    rows: main.map((l) => [
      names.get(l.id)!,
      `back to ${labels.get(from.source.id)!}${freed(l)}`,
      'nothing',
    ]),
    summary: `Confirm takes the last move back: ${main.length === 1 ? '1 line goes' : `${String(main.length)} lines go`} from ${labels.get(to.source.id)!} back to ${labels.get(from.source.id)!}, with what went along. Nothing has happened with them since.${
      archive
        ? ` ${labels.get(to.source.id)!}, which was made for them, is archived.`
        : kept.made
          ? ` ${labels.get(to.source.id)!}, which was made for them, ${untouched ? 'has something of its own now' : 'was changed since'} and stays.`
          : ''
    }`,
    otherName: labels.get(kept.other)!,
    kept: {
      press: randomUUID(),
      made: false,
      back: true,
      names: main.map(numbered),
      lines: [],
    },
  };
}

/** How much is let go for each line on the way back: what the move itself added
 * to its holds, where the record it goes back to does not hold for its lines
 * (`holdsFollowLine`). */
async function letGoWithBack(
  asked: Asked,
  { view, context }: At,
  kept: Kept,
  from: Look,
  to: Look,
  lines: readonly Line[],
): Promise<ReadonlyMap<string, string>> {
  const { ctx, storage } = asked;
  const added = new Set(kept.lines.flatMap((l) => l.holds?.added ?? []));
  const found = new Map<string, string>();
  if (!added.size) return found;
  const told = await readsHolds(asked, view, from.source.company);
  for (const line of lines) {
    const its = (to.held.get(line.id) ?? []).filter((one) =>
      added.has(one.recordId),
    );
    if (
      its.length &&
      !(await withRecordWrite(ctx.pool, context, (client) =>
        withModuleRuntimeRole(client, () =>
          holdsForLinesOf(
            client,
            storage,
            view.projections.operation.payload,
            line.table.entity.entityId,
            context,
            from.source.company,
            from.source.id,
          ),
        ),
      ))
    )
      found.set(line.id, told ? quantity(its) : 'what was');
  }
  return found;
}

/** The Task's review: every line, what goes with it and what stays. */
export async function previewLineMove(
  asked: Asked,
  request: At & {
    readonly company: string;
    readonly expectedRevision: number;
    readonly retryOf?: string;
    readonly answers?: Readonly<Record<string, string>>;
  },
): Promise<TaskStepPreview | null> {
  if (request.answers === undefined) {
    const offer = await offerLineMove(asked, request);
    return offer === null
      ? { kind: 'refused', message: STALE }
      : 'refusal' in offer
        ? { kind: 'refused', message: offer.refusal }
        : {
            kind: 'refused',
            message: 'Tick the lines and choose where they go.',
            lineMove: offer,
          };
  }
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
  const choice = lineMoveChoice(request.answers);
  if (!choice)
    return {
      kind: 'refused',
      message: 'Tick the lines and choose where they go.',
    };
  const plan = await planLineMove(asked, request, choice);
  // The right was asked in the company that was named: the record's own.
  if (
    !plan ||
    plan.company !== request.company ||
    plan.revision !== request.expectedRevision
  )
    return { kind: 'refused', message: STALE };
  if (plan.refusal !== null) return { kind: 'refused', message: plan.refusal };
  return {
    kind: 'preview',
    summary: plan.summary,
    columns: ['Line', 'Goes along', 'Stays'],
    rows: plan.rows,
    carries: { [MOVED_READ]: plan.digest },
    needs: plan.needs,
  };
}

const done = async (
  client: PoolClient,
  context: Context,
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

/**
 * The move's own receipts, written last in the same transaction: what went
 * where, in the history of both records. `moved` is what the gateway did under
 * this very request; without it nothing was moved and it refuses.
 */
export async function recordLineMove(
  asked: Asked,
  r: RegisteredCapabilityOperationExecutionRequest,
  at: At & { readonly company: string },
  moved: { readonly plan: LineMovePlan; readonly to: string } | undefined,
): Promise<SemanticOperationResultEnvelope> {
  const { ctx, storage, generation } = asked;
  const { view, company, recordId } = at;
  const source = entityOf(storage, generation.sourceEntityId);
  const text = (value: string) => ({
    classification: 'INTERNAL' as const,
    value,
  });
  const metadata = { companyId: text(company) };
  const plan = moved?.plan as Told | undefined;
  const names = moved
    ? await namesOf(asked, view, company, [recordId, moved.to])
    : new Map<string, string>();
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
      if (!moved || !plan?.kept) refused(STALE);
      const { to } = moved;
      const { rows } = await withModuleRuntimeRole(client, () =>
        client.query<{ id: string; revision: string }>(
          `SELECT s.record_id::text AS id, s.revision::text AS revision FROM ${fulfillmentTable(source)} s
            WHERE ${HERE('s')} AND s.record_id = ANY($1::uuid[])`,
          [[recordId, to]],
        ),
      );
      // What each still plans is kept anew, beside its first plan, where the
      // stage it stands in keeps one.
      for (const id of [recordId, to])
        if (id !== plan.retire?.recordId)
          await keepCostPlan(client, {
            view,
            entityId: source.entityId,
            recordId: id,
          });
      const revision = (id: string) =>
        Number(rows.find((row) => row.id === id)?.revision ?? 1);
      // A move back leaves this record where it stands: the lines came to it,
      // or went from it, as the plan's deeds say.
      const left = plan.deeds[0]!.from === recordId;
      const now =
        !plan.kept.back && holdColumns(storage)
          ? await withModuleRuntimeRole(client, () =>
              heldForLines(
                client,
                storage,
                r.context,
                company,
                plan.kept!.lines.map((l) => l.id),
              ),
            )
          : new Map<string, readonly HeldForLine[]>();
      // What the move itself added: held now, and not before.
      const kept = {
        ...plan.kept,
        lines: plan.kept.lines.map((line) => {
          const before = line.holds?.before ?? [];
          const added = (now.get(line.id) ?? []).flatMap((one) =>
            before.some((had) => had.id === one.recordId) ? [] : [one.recordId],
          );
          return before.length || added.length
            ? { ...line, holds: { before, added } }
            : line;
        }),
      };
      const change = (id: string, side: 'from' | 'to', other: string) => ({
        changeDocumentId: randomUUID(),
        recordId: id,
        recordType: source.entityId,
        revision: revision(id),
        changes: [
          {
            classification: 'INTERNAL' as const,
            fieldId: LINES_MOVED,
            oldState: { state: 'ABSENT' as const },
            newState: {
              state: 'VALUE' as const,
              value: JSON.stringify({
                ...kept,
                side,
                other,
                toRevision: revision(to),
              } satisfies Kept),
            },
          },
        ],
      });
      const both = [
        change(recordId, left ? 'from' : 'to', to),
        change(to, left ? 'to' : 'from', recordId),
      ] as const;
      const count = plan.rows.length;
      const command = (own: (typeof both)[number], key: string) => ({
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
        change: own,
        event: {
          eventId: randomUUID(),
          eventSchemaVersion: 'northstar.docgen-lines-moved-event/v1',
          eventType: 'northstar.docgen:event.lines_moved',
          payload: metadata,
        },
        outbox: {
          outboxId: randomUUID(),
          deduplicationKey: [
            r.definition.operationId,
            r.context.principalId,
            r.idempotencyKey,
            key,
          ].join(':'),
        },
      });
      return {
        mutationResult: {
          recordId,
          to,
          notes: [
            `Moved: ${String(count)} ${count === 1 ? 'line' : 'lines'} ${left ? 'to' : 'from'} ${names.get(to) ?? plan.otherName}.`,
          ],
        },
        command: command(both[0], 'own'),
        furtherCommands: [command(both[1], 'other')],
      };
    },
  );
  const read = await ctx.queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: r.readBackDefinition.queryId,
    arguments: r.authorization.readBackArguments,
  });
  const { notes, to } = trust.mutationResult;
  return {
    kind: 'semanticOperationResult',
    schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
    operationId: r.definition.operationId,
    outcome: 'succeeded',
    readBack: read.outcome === 'exact' ? (read.records[0] ?? null) : null,
    capabilityResult: { notes, to },
    trust: {
      changeDocumentId: trust.changeDocumentId,
      domainEventId: trust.domainEventId,
      invocationId: trust.invocationId,
      outboxId: trust.outboxId,
    },
    unsupportedReason: null,
  };
}
