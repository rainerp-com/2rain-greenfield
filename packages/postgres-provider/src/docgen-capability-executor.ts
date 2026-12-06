import { createHash } from 'node:crypto';

import type { PoolClient } from 'pg';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';

import {
  DOCGEN_CAPABILITY,
  DOCGEN_LINE_CAP,
  docgenLineNumberFieldId,
  documentGenerationSchemas,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  digestOperationInput,
  parentGuardsFromCatalog,
  parsePinnedOperationCatalog,
  type RegisteredRecordOperationDefinition,
  type RegisteredCapabilityOperationExecutor,
  type SemanticOperationExecutionRequest,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * X5-DOCGEN slice 1, Raise (docs/design-notes/X5-DOCGEN.md §3 "Record
 * target", N1). One press on a source record creates one record of the
 * declared target type through the TARGET'S OWN create operation: the header
 * values and the back link are built here from the source's STORED values
 * (never the request), and up to 100 lines read from the source's stored line
 * table go through the interpreter's one line-insert path, so every
 * calculated value, write rule, overflow refusal and header total runs as for
 * a person's create. No money moves.
 *
 * The company is the source's STORED company (D2). The gateway has already
 * checked the dedicated generation grant (a copy of the target's create
 * grant) and the source read grant (the read-back is the source's get, D3).
 * `repeat: 'once'` is serialized by a session advisory key on (tenant,
 * environment, company, generation, source), held across the target's create
 * transaction, so two presses cannot both create (D1).
 */
const UNBOUND_REASON =
  'Raise requires a declared generation and its exact record';
const unbound = () =>
  Object.assign(new Error(UNBOUND_REASON), { code: 'DOCGEN_TARGET_INVALID' });
/** A named refusal in a plain sentence (the press shows it to the person). */
function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations.unwrap();

function generationsIn(
  payload: unknown,
): readonly DocumentGenerationDeclaration[] {
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('documentGenerations' in payload)
  )
    return [];
  return GenerationsSchema.parse(payload.documentGenerations);
}

type Entity = StorageTargetPayloadV1['entities'][number];

/** A stored cell as a create input value (canonical strings, booleans). */
function inputValue(
  entity: Entity,
  fieldId: string,
  value: string | null,
): ImmutableJsonValue | undefined {
  if (value === null) return undefined;
  const kind = entity.columns.find((c) => c.canonicalFieldId === fieldId)
    ?.fieldContract.fieldKind;
  if (kind === 'booleanFieldType') return value === 'true';
  if (
    (kind === 'exactDecimalFieldType' ||
      kind === 'moneyFieldType' ||
      kind === 'quantityFieldType') &&
    value.includes('.')
  ) {
    const trimmed = value.replace(/0+$/u, '').replace(/\.$/u, '');
    return trimmed === '-0' ? '0' : trimmed;
  }
  return value;
}

/** The deterministic target ID of one press (a retry replays its receipt). */
function pressRecordId(operationId: string, idempotencyKey: string): string {
  const hex = createHash('sha256')
    .update(`${operationId}\u0000${idempotencyKey}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((Number.parseInt(hex[16]!, 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function docgenExecutor(
  ctx: PostgresCapabilityOperationExecutorContext,
): RegisteredCapabilityOperationExecutor {
  const generations = generationsIn(
    ctx.projection(PROJECTION_FAMILY_IDS.surfaceManifest).payload,
  );
  const storage = ctx.projection(PROJECTION_FAMILY_IDS.storageTarget)
    .payload as StorageTargetPayloadV1;
  const entityOf = (entityId: string) => {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity?.legalEntity) throw unbound();
    return entity;
  };
  const column = (entity: Entity, fieldId: string) => {
    const found =
      entity.columns.find((c) => c.canonicalFieldId === fieldId)
        ?.physicalName ??
      entity.derivedStateFields.find((d) => d.fieldId === fieldId)
        ?.physicalName;
    if (!found) throw unbound();
    return identifier(found);
  };
  const relationColumn = (relationId: string) => {
    const relation = storage.relations.find((r) => r.relationId === relationId);
    if (!relation) throw unbound();
    return identifier(relation.relationColumn.physicalName);
  };
  const isRelation = (id: string) =>
    storage.relations.some((r) => r.relationId === id);
  const bind = (operationId: string, sourceEntityId: string) => {
    const generation = generations.find((g) => g.operationId === operationId);
    if (!generation || generation.sourceEntityId !== sourceEntityId)
      throw unbound();
    return generation;
  };

  return {
    capabilityId: DOCGEN_CAPABILITY,
    async prepareAuthorization(r) {
      const i = r.input,
        q = r.readBackDefinition;
      if (
        !i ||
        typeof i !== 'object' ||
        !('recordId' in i) ||
        typeof i.recordId !== 'string' ||
        !('expectedRevision' in i) ||
        !Number.isSafeInteger(i.expectedRevision) ||
        Object.keys(i).length !== 2 ||
        q.queryType !== 'get' ||
        q.legalEntityScope?.cardinality !== 'exactlyOne'
      )
        throw unbound();
      const generation = bind(r.definition.operationId, q.sourceEntityId);
      const source = entityOf(generation.sourceEntityId);
      const recordId = i.recordId;
      // D2: the company is the source's STORED company, never an input.
      const company = await withTrustedRequestTransaction(
        ctx.pool,
        r.context,
        async (client) =>
          (
            await withModuleRuntimeRole(client, () =>
              client.query<{ company: string }>(
                `SELECT ${identifier(source.legalEntity!.column)}::text AS company FROM ${fulfillmentTable(source)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`,
                [r.context.tenantId, r.context.environmentId, recordId],
              ),
            )
          ).rows[0]?.company,
      );
      if (!company) throw unbound();
      return {
        decisionInput: { legalEntityId: company },
        legalEntityReadScopeIds: [company],
        readBackArguments: {
          recordId,
          [q.legalEntityScope.operand.parameterId]: company,
        },
      };
    },
    async execute(r) {
      const raisedCreate = ctx.raisedCreate;
      const company = r.authorization.legalEntityReadScopeIds[0],
        i = r.input;
      if (
        !raisedCreate ||
        !company ||
        !i ||
        typeof i !== 'object' ||
        !('recordId' in i) ||
        typeof i.recordId !== 'string' ||
        !('expectedRevision' in i) ||
        typeof i.expectedRevision !== 'number'
      )
        throw unbound();
      const sourceId = i.recordId,
        expectedRevision = i.expectedRevision;
      const generation = bind(
        r.definition.operationId,
        r.readBackDefinition.sourceEntityId,
      );
      const target = generation.target;
      const source = entityOf(generation.sourceEntityId);
      const created = entityOf(target.entityId);
      const catalog = parsePinnedOperationCatalog(
        r.view.projections.operation.payload,
      );
      const createOp = catalog.find(
        (op) =>
          op.lifecycle === 'active' &&
          op.effect.kind === 'createRecordEffect' &&
          op.effect.entity.targetId === target.entityId &&
          op.operationId ===
            target.entityId.replace(':entity.', ':operation.') + '_create',
      );
      const createRead =
        createOp &&
        registeredQueryFromPinnedView(r.view, createOp.readBackQueryId);
      if (
        !createOp ||
        createOp.effect.kind !== 'createRecordEffect' ||
        !createRead
      )
        throw unbound();
      const scope = [r.context.tenantId, r.context.environmentId] as const;
      const lineSource =
        target.lines &&
        storage.relations.find(
          (x) => x.relationId === target.lines!.fromRelationId,
        );
      const lineTarget =
        target.lines &&
        storage.relations.find(
          (x) => x.relationId === target.lines!.toRelationId,
        );
      if (target.lines && (!lineSource || !lineTarget)) throw unbound();
      const sourceLines = lineSource && entityOf(lineSource.sourceEntityId);
      const targetLines = lineTarget && entityOf(lineTarget.sourceEntityId);

      // The generation key, held on its own connection across the target's
      // create transaction (session advisory lock, released in finally).
      const key = JSON.stringify([
        ...scope,
        company,
        generation.operationId,
        sourceId,
      ]);
      const lockClient: PoolClient = await ctx.pool.connect();
      try {
        await lockClient.query(
          "SELECT pg_advisory_lock(hashtextextended('northstar.docgen:' || $1, 0))",
          [key],
        );
        const read = await withTrustedRequestTransaction(
          ctx.pool,
          r.context,
          (client) =>
            withModuleRuntimeRole(client, async () => {
              // The source at the reviewed revision, in its stored company.
              const headerColumns = target.header.map(({ from }) =>
                isRelation(from) ? relationColumn(from) : column(source, from),
              );
              const gate = generation.gateStateIds?.length
                ? source.derivedStateFields[0]
                : undefined;
              if (generation.gateStateIds?.length && !gate) throw unbound();
              const header = await client.query<{
                revision: string;
                state: string | null;
                values: (string | null)[];
              }>(
                `SELECT revision::text AS revision,
                        ${gate ? `${identifier(gate.physicalName)}::text` : 'NULL::text'} AS state,
                        ARRAY[${headerColumns.map((c) => `${c}::text`).join(',') || 'NULL'}]::text[] AS values
                   FROM ${fulfillmentTable(source)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                    AND ${identifier(source.legalEntity!.column)}=$4 AND archived_at IS NULL`,
                [...scope, sourceId, company],
              );
              const row = header.rows[0];
              if (!row || Number(row.revision) !== expectedRevision)
                refused(
                  'Something changed on this record while you were raising it; try again.',
                );
              if (
                generation.gateStateIds?.length &&
                !generation.gateStateIds.includes(row.state ?? '')
              )
                refused(
                  `${generation.label} is not available in this record's current state.`,
                );
              // Q: once means once, while a live target links back.
              let existing: string | null = null;
              if (target.repeat === 'once') {
                const found = await client.query<{ record_id: string }>(
                  `SELECT record_id::text FROM ${fulfillmentTable(created)}
                    WHERE tenant_id=$1 AND environment_id=$2
                      AND ${relationColumn(target.backLinkRelationId)}=$3 AND archived_at IS NULL
                    ORDER BY record_id LIMIT 1`,
                  [...scope, sourceId],
                );
                existing = found.rows[0]?.record_id ?? null;
              }
              let lines: (string | null)[][] = [];
              if (target.lines && sourceLines && lineSource) {
                const lineColumns = target.lines.map.map(({ from }) =>
                  isRelation(from)
                    ? relationColumn(from)
                    : column(sourceLines, from),
                );
                const numberField = docgenLineNumberFieldId(
                  sourceLines.entityId,
                );
                const order = sourceLines.columns.some(
                  (c) => c.canonicalFieldId === numberField,
                )
                  ? `${column(sourceLines, numberField)}, record_id`
                  : 'record_id';
                // A cap plus one, so a source over the cap is named, not cut.
                lines = (
                  await client.query<{ values: (string | null)[] }>(
                    `SELECT ARRAY[${lineColumns.map((c) => `${c}::text`).join(',')}]::text[] AS values
                       FROM ${fulfillmentTable(sourceLines)}
                      WHERE tenant_id=$1 AND environment_id=$2
                        AND ${identifier(lineSource.relationColumn.physicalName)}=$3
                        AND archived_at IS NULL
                      ORDER BY ${order} LIMIT ${String(DOCGEN_LINE_CAP + 1)}`,
                    [...scope, sourceId],
                  )
                ).rows.map((x) => x.values);
              }
              return { values: row.values, existing, lines };
            }),
        );
        if (read.existing)
          refused(
            `${generation.label}: this record already raised one; open it from the link on that record.`,
          );
        if (read.lines.length > DOCGEN_LINE_CAP)
          refused(
            `This record has more than ${String(DOCGEN_LINE_CAP)} lines; ${generation.label} copies up to ${String(DOCGEN_LINE_CAP)}.`,
          );
        const values: Record<string, ImmutableJsonValue> = {};
        const relations: Record<string, string> = {
          [target.backLinkRelationId]: sourceId,
        };
        target.header.forEach(({ to }, k) => {
          const raw = read.values[k] ?? null;
          if (raw === null) return;
          if (isRelation(to)) relations[to] = raw;
          else {
            const value = inputValue(created, to, raw);
            if (value !== undefined) values[to] = value;
          }
        });
        const input = {
          recordId: pressRecordId(r.definition.operationId, r.idempotencyKey),
          legalEntityId: company,
          values,
          relations,
        };
        const rows =
          target.lines && targetLines
            ? read.lines.map((cells) => {
                const row: Record<string, ImmutableJsonValue> = {};
                target.lines!.map.forEach(({ to }, k) => {
                  const raw = cells[k] ?? null;
                  if (raw === null || isRelation(to)) return;
                  const value = inputValue(targetLines, to, raw);
                  if (value !== undefined) row[to] = value;
                });
                return row;
              })
            : [];
        const lineNumberFieldId =
          targetLines &&
          targetLines.columns.some(
            (c) =>
              c.canonicalFieldId ===
              docgenLineNumberFieldId(targetLines.entityId),
          )
            ? docgenLineNumberFieldId(targetLines.entityId)
            : undefined;
        const request: SemanticOperationExecutionRequest = Object.freeze({
          channel: r.channel,
          context: r.context,
          definition: createOp as RegisteredRecordOperationDefinition,
          idempotencyKey: r.idempotencyKey,
          input,
          inputDigest: digestOperationInput(input),
          parentGuards: parentGuardsFromCatalog(catalog),
          policyVersion: r.policyVersion,
          readBackDefinition: createRead,
          view: r.view,
        });
        const result = await raisedCreate(request, {
          lineEntityId: targetLines?.entityId ?? target.entityId,
          parentRelationId: lineTarget?.relationId ?? target.backLinkRelationId,
          lineNumberFieldId,
          rows,
        });
        if (result.outcome !== 'succeeded') return result;
        // The press reads back the source, as its read-back declares.
        const readBack = await ctx.queryGateway.invoke(r.view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: r.readBackDefinition.queryId,
          arguments: r.authorization.readBackArguments,
        });
        return {
          ...result,
          operationId: r.definition.operationId,
          readBack:
            readBack.outcome === 'exact' ? (readBack.records[0] ?? null) : null,
        };
      } finally {
        try {
          await lockClient.query(
            "SELECT pg_advisory_unlock(hashtextextended('northstar.docgen:' || $1, 0))",
            [key],
          );
        } finally {
          lockClient.release();
        }
      }
    },
  };
}

/** Registered at product assembly (apps/api), never by import. */
export const DOCGEN_FACTORY: PostgresCapabilityOperationExecutorFactory =
  Object.freeze({
    capabilityId: DOCGEN_CAPABILITY,
    verificationRefusal: {
      code: 'DOCGEN_TARGET_INVALID',
      reason: UNBOUND_REASON,
    },
    create: docgenExecutor,
  });
