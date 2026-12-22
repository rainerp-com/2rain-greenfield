/**
 * GREEN-TAG-1: what a step that opens a record writes, read in the step's own
 * transaction after the step was made: the record of the step, what a Return
 * brought back, and the lines to copy. It writes nothing; the gateway makes
 * the record through its ordinary create, as the person who confirmed.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import { docgenLineNumberFieldId } from '../../canonical-model/src/document-generation.js';
import {
  OPENED_RECORD_LINE_CAP,
  type OpenedRecordDefinition,
} from '../../canonical-model/src/opened-record-schema.js';
import {
  openedRecordRefusal,
  type OpenedRecordHost,
  type OpenedRecordPlan,
} from '../../runtime/src/opened-record-run.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { inputValue } from './docgen-capability-executor.js';
import type { LinkedStepState } from './linked-step-runner.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

type Entity = StorageTargetPayloadV1['entities'][number];
/** The labels the interpreter pins beside a storage target. */
type Labelled = StorageTargetPayloadV1 & {
  readonly guardLabels?: {
    readonly entities: readonly Readonly<Record<string, unknown>>[];
  };
};
type PlanRequest = Parameters<OpenedRecordHost['plan']>[0];

const q = (name: string) => {
  if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('opened record storage name is not an identifier');
  return `"${name}"`;
};
const SCOPE = `tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()`;

class Tables {
  constructor(private readonly storage: StorageTargetPayloadV1) {}
  entity(entityId: string): Entity {
    const found = this.storage.entities.find((e) => e.entityId === entityId);
    if (!found?.legalEntity)
      throw new Error(`opened record storage is missing ${entityId}`);
    return found;
  }
  relation(relationId: string) {
    const found = this.storage.relations.find(
      (r) => r.relationId === relationId,
    );
    if (!found)
      throw new Error(`opened record storage is missing ${relationId}`);
    return found;
  }
  isRelation(id: string): boolean {
    return this.storage.relations.some((r) => r.relationId === id);
  }
  /** The column a field or a link of `entity` is stored in. */
  column(entity: Entity, id: string): string {
    if (this.isRelation(id))
      return q(this.relation(id).relationColumn.physicalName);
    const found = entity.columns.find((c) => c.canonicalFieldId === id);
    if (!found) throw new Error(`opened record storage is missing ${id}`);
    return q(found.physicalName);
  }
  /** One live record's cells as text, and its company. */
  async row(
    client: PoolClient,
    entity: Entity,
    recordId: string,
    ids: readonly string[],
  ): Promise<{ company: string; cells: (string | null)[] } | undefined> {
    const { rows } = await client.query<{
      company: string;
      cells: (string | null)[];
    }>(
      `SELECT ${q(entity.legalEntity!.column)}::text AS company,
              ARRAY[${ids.map((id) => `${this.column(entity, id)}::text`).join(',') || 'NULL'}]::text[] AS cells
         FROM north_star_module.${q(entity.physicalTableName)}
        WHERE ${SCOPE} AND ${q(entity.recordIdentity.column)} = $1
          AND ${q(entity.archive.archivedAtColumn)} IS NULL`,
      [recordId],
    );
    return rows[0];
  }
}

const gone = () =>
  openedRecordRefusal(
    'The record changed while this was being confirmed. Nothing was changed; open it again.',
  );

/** What the returned booking held, from the booking engine's own state read. */
async function bookedRecord(
  client: PoolClient,
  request: PlanRequest,
): Promise<string> {
  const { rows } = await client.query<{ state: LinkedStepState }>(
    'SELECT north_star_internal.booking_linked_state($1,$2,$3) AS state',
    [
      request.view.release.releaseId,
      request.definition.operationId,
      request.recordId,
    ],
  );
  const { live, latest } = rows[0]!.state;
  const found = [live, latest].find((b) => b?.bookingId === request.bookingId);
  if (!found?.resourceId) throw gone();
  return found.resourceId;
}

/** The lines to copy, in their own order. */
async function sourceLines(
  client: PoolClient,
  tables: Tables,
  lines: NonNullable<OpenedRecordDefinition['lines']>,
  from: { readonly record: string; readonly booked: string | null },
  entities: { readonly record: string; readonly booked: string | null },
  company: string,
): Promise<{ readonly entity: Entity; readonly rows: (string | null)[][] }> {
  const relation = tables.relation(lines.fromRelationId);
  const entity = tables.entity(relation.sourceEntityId);
  let parent: string | null = from[lines.of];
  if (lines.through && parent !== null)
    parent =
      (
        await tables.row(client, tables.entity(entities[lines.of]!), parent, [
          lines.through,
        ])
      )?.cells[0] ?? null;
  // A unit of no kind has no checklist: the record is opened without lines,
  // and what may be done with it is the owner's rule on its moves.
  if (parent === null) return { entity, rows: [] };
  const number = entity.columns.find(
    (c) => c.canonicalFieldId === docgenLineNumberFieldId(entity.entityId),
  );
  const order = [
    ...(number ? [q(number.physicalName)] : []),
    q(entity.recordIdentity.column),
  ].join(', ');
  const { rows } = await client.query<{ cells: (string | null)[] }>(
    `SELECT ARRAY[${lines.map.map(({ from: id }) => `${tables.column(entity, id)}::text`).join(',')}]::text[] AS cells
       FROM north_star_module.${q(entity.physicalTableName)}
      WHERE ${SCOPE} AND ${q(relation.relationColumn.physicalName)} = $1
        AND ${q(entity.legalEntity!.column)} = $2::uuid
        AND ${q(entity.archive.archivedAtColumn)} IS NULL
        ${lines.where ? `AND ${tables.column(entity, lines.where.fieldId)}::text = ANY($3::text[])` : ''}
      ORDER BY ${order} LIMIT ${String(OPENED_RECORD_LINE_CAP + 1)}`,
    [parent, company, ...(lines.where ? [lines.where.values] : [])],
  );
  if (rows.length > OPENED_RECORD_LINE_CAP)
    throw openedRecordRefusal(
      `There are more than ${String(OPENED_RECORD_LINE_CAP)} lines to copy. Nothing was changed.`,
    );
  return { entity, rows: rows.map((row) => row.cells) };
}

/** A person's create of one type, by its effect. */
function createOf(
  catalog: readonly RegisteredOperationDefinition[],
  entityId: string,
): string {
  const found = catalog.find(
    (op) =>
      op.lifecycle === 'active' &&
      op.effect.kind === 'createRecordEffect' &&
      op.effect.entity.targetId === entityId,
  );
  if (!found) throw new Error(`no create of ${entityId}`);
  return found.operationId;
}

export async function planOpenedRecord(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: PlanRequest,
): Promise<OpenedRecordPlan> {
  const { opens, openedId } = request;
  const tables = new Tables(storage);
  const catalog = parsePinnedOperationCatalog(
    request.view.projections.operation.payload,
  );
  const createId = createOf(catalog, opens.entityId);
  // The same request again: its record stands, so nothing is read or made.
  const done =
    (
      await client.query(
        `SELECT 1 FROM platform.semantic_operation_receipts
          WHERE (tenant_id, environment_id, action_id, idempotency_key) = ($1, $2, $3, $4)`,
        [
          request.context.tenantId,
          request.context.environmentId,
          createId,
          request.createKey,
        ],
      )
    ).rowCount === 1;
  const effect = request.definition.effect;
  const { booking } = request.definition as {
    readonly booking?: {
      readonly ownerEntity: string;
      readonly resourceEntity: string;
    };
  };
  const entities =
    effect.kind === 'transitionStateEffect'
      ? { record: effect.entity.targetId, booked: null }
      : {
          record: booking!.ownerEntity,
          booked: booking!.resourceEntity,
        };
  const from = {
    record: request.recordId,
    booked:
      entities.booked && !done ? await bookedRecord(client, request) : null,
  };
  return withModuleRuntimeRole(client, async () => {
    const header = opens.header ?? [];
    const source = tables.entity(entities.record);
    const created = tables.entity(opens.entityId);
    // Each value is read from the record it belongs to: the record of the
    // step, or what the Return brought back.
    const returned = entities.booked ? tables.entity(entities.booked) : null;
    const ofReturned = (id: string) =>
      returned !== null &&
      (tables.isRelation(id)
        ? tables.relation(id).sourceEntityId === returned.entityId
        : returned.columns.some((c) => c.canonicalFieldId === id));
    const row = await tables.row(
      client,
      source,
      request.recordId,
      header.filter((pair) => !ofReturned(pair.from)).map((pair) => pair.from),
    );
    const back = header.filter((pair) => ofReturned(pair.from));
    const second =
      back.length && returned && from.booked
        ? await tables.row(
            client,
            returned,
            from.booked,
            back.map((pair) => pair.from),
          )
        : undefined;
    const base = {
      done,
      label: String(
        (storage as Labelled).guardLabels?.entities.find(
          (e) => e.entityId === opens.entityId,
        )?.label ?? 'linked',
      ),
      company: row?.company ?? '',
      create: { operationId: createId, input: {} },
      lines: null,
    };
    if (done) return base;
    if (!row || (back.length && !second)) throw gone();
    const own = [...row.cells];
    const theirs = [...(second?.cells ?? [])];
    const cells = header.map(
      (pair) => (ofReturned(pair.from) ? theirs : own).shift() ?? null,
    );
    const filled = (
      entity: Entity,
      map: readonly { readonly to: string }[],
      cells: readonly (string | null)[],
      links: Readonly<Record<string, string>>,
    ) => {
      const values: Record<string, ImmutableJsonValue> = {};
      const relations: Record<string, string> = { ...links };
      map.forEach(({ to }, index) => {
        const raw = cells[index] ?? null;
        if (raw === null) return;
        if (tables.isRelation(to)) relations[to] = raw;
        else {
          const value = inputValue(entity, to, raw);
          if (value !== undefined) values[to] = value;
        }
      });
      return { values, relations };
    };
    const links = Object.fromEntries(
      opens.links.map((link) => {
        const to = from[link.to];
        if (to === null) throw gone();
        return [link.relationId, to];
      }),
    );
    const copied =
      opens.lines &&
      (await sourceLines(
        client,
        tables,
        opens.lines,
        from,
        entities,
        row.company,
      ));
    const lineEntity =
      opens.lines &&
      tables.entity(tables.relation(opens.lines.toRelationId).sourceEntityId);
    const lineNumber = lineEntity?.columns.find(
      (c) =>
        c.canonicalFieldId === docgenLineNumberFieldId(lineEntity.entityId),
    )?.canonicalFieldId;
    return {
      ...base,
      create: {
        operationId: createId,
        input: {
          recordId: openedId,
          legalEntityId: row.company,
          ...filled(created, header, cells, links),
        },
      },
      lines:
        opens.lines && lineEntity && copied
          ? {
              operationId: createOf(catalog, lineEntity.entityId),
              inputs: copied.rows.map((cells, index) => {
                const line = filled(lineEntity, opens.lines!.map, cells, {
                  [opens.lines!.toRelationId]: openedId,
                });
                return {
                  recordId: lineId(openedId, index),
                  legalEntityId: row.company,
                  relations: line.relations,
                  values: {
                    ...line.values,
                    ...(lineNumber ? { [lineNumber]: String(index + 1) } : {}),
                  },
                };
              }),
            }
          : null,
    };
  });
}

/** The line IDs of one opened record follow from its own, so a retry agrees. */
const lineId = (openedId: string, index: number) =>
  `${openedId.slice(0, 24)}${(BigInt(`0x${openedId.slice(24)}`) ^ BigInt(index + 1)).toString(16).padStart(12, '0')}`;

export async function openedRecordRevision(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: Parameters<OpenedRecordHost['revision']>[0],
): Promise<number> {
  const entity = new Tables(storage).entity(request.entityId);
  return withModuleRuntimeRole(client, async () => {
    const { rows } = await client.query<{ revision: string }>(
      `SELECT ${q(entity.optimisticRevision.column)}::text AS revision
         FROM north_star_module.${q(entity.physicalTableName)}
        WHERE ${SCOPE} AND ${q(entity.recordIdentity.column)} = $1`,
      [request.recordId],
    );
    if (!rows[0]) throw gone();
    return Number(rows[0].revision);
  });
}
