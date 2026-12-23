/**
 * STEPS-1 (c): what an engine action of a list just drafted, read inside the
 * list's own transaction: which record it made or added to, and a digest of
 * what stands in it. The review shows the draft and keeps its digest; the
 * confirmation compares. A draft that would now come out another way is
 * undone with everything else.
 *
 * The digest is told to nobody: it is read past the person's own reads, and
 * the page shows the draft through those reads only. Left out of it is what a
 * press gives anew each time: record IDs, numbers and moments.
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { canonicalize } from '@north-star/canonical-model';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { documentGenerationSchemas } from '../../canonical-model/src/document-generation.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import type { StepActionKind } from '../../canonical-model/src/step-catalog.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationResultEnvelope,
  type StepDraft,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { lineStockMachines } from './line-stock-guard.js';

const NOTHING = 'nothing drafted';
const digestOf = (value: unknown) =>
  createHash('sha256')
    .update(canonicalize(value as never))
    .digest('hex');

const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations;

/** The record type an action drafts, and the header fields it copies into it. */
function draftedType(
  view: RequestRuntimeView,
  kind: StepActionKind,
  operationId: string,
): { readonly entityId: string; readonly header: readonly string[] } | null {
  if (kind === 'clockIn' || kind === 'clockOut') return null;
  const catalog = view.projections.operation.payload;
  if (kind === 'makeSlip') {
    const take = parsePinnedOperationCatalog(catalog).find(
      (op) => op.operationId === operationId,
    );
    return take && 'lineStock' in take && take.lineStock
      ? {
          entityId: lineStockMachines(catalog, operationId, take.lineStock).slip
            .entityId,
          header: [],
        }
      : null;
  }
  const generation = GenerationsSchema.parse(
    (view.projections.surface.payload as { documentGenerations?: unknown })
      .documentGenerations,
  )?.find((one) => one.operationId === operationId);
  if (generation?.target.kind === 'create')
    return {
      entityId: generation.target.entityId,
      header: generation.target.header.map(({ to }) => to),
    };
  return generation?.target.kind === 'bill'
    ? { entityId: generation.target.documentEntityId, header: [] }
    : null;
}

/** The records the action's own receipt names, under this list's key. */
async function draftedRecords(
  client: PoolClient,
  view: RequestRuntimeView,
  requestKey: string,
  result: SemanticOperationResultEnvelope,
): Promise<readonly string[]> {
  const raised = (result.capabilityResult as { raised?: unknown } | undefined)
    ?.raised;
  if (Array.isArray(raised)) return raised.map(String);
  const receipts = await client.query<{ made: string | null }>(
    `SELECT coalesce(mutation_result->>'slipId',mutation_result->>'documentId',mutation_result->>'recordId') AS made
       FROM platform.semantic_operation_receipts
      WHERE (tenant_id,environment_id,idempotency_key)=($1,$2,$3)`,
    [view.tenantId, view.environmentId, requestKey],
  );
  return receipts.rows.flatMap(({ made }) => (made ? [made] : []));
}

/** Kinds of field that name a moment or a number given at the press. */
const GIVEN_ANEW = new Set(['instantFieldType', 'dateTimeFieldType']);

export async function readStepDraft(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  request: {
    readonly stepId: string;
    readonly operationId: string;
    readonly kind: StepActionKind;
    readonly requestKey: string;
    /** The key of the press that carries the list. */
    readonly pressKey: string;
    readonly result: SemanticOperationResultEnvelope;
  },
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
): Promise<StepDraft> {
  const { stepId } = request;
  // The press was carried out before: its draft is a person's to change since,
  // and is no longer what was shown.
  const again = await client.query<{ done: boolean }>(
    `SELECT EXISTS (SELECT FROM platform.semantic_operation_receipts r
              WHERE (r.tenant_id,r.environment_id,r.idempotency_key)=($1,$2,$3)
                AND r.xmin<>pg_current_xact_id()::xid) AS done`,
    [view.tenantId, view.environmentId, request.pressKey],
  );
  if (again.rows[0]!.done)
    return { stepId, entityId: null, recordIds: [], digest: '', before: true };
  const type = draftedType(view, request.kind, request.operationId);
  const recordIds = type
    ? await draftedRecords(client, view, request.requestKey, request.result)
    : [];
  const entity = storage.entities.find((e) => e.entityId === type?.entityId);
  if (!type || !entity || !recordIds.length)
    return { stepId, entityId: null, recordIds: [], digest: digestOf(NOTHING) };
  const cells = (
    of: StorageTargetPayloadV1['entities'][number],
    only?: readonly string[],
  ) => [
    ...of.columns
      .filter(
        (column) =>
          (!only || only.includes(column.canonicalFieldId)) &&
          !GIVEN_ANEW.has(column.fieldContract.fieldKind) &&
          !column.canonicalFieldId.endsWith('_line_number'),
      )
      .map((column) => [column.canonicalFieldId, column.physicalName] as const),
    ...storage.relations
      .filter(
        (relation) =>
          relation.sourceEntityId === of.entityId &&
          relation.ownership !== 'parentScopedChild' &&
          (!only || only.includes(relation.relationId)),
      )
      .map(
        (relation) =>
          [relation.relationId, relation.relationColumn.physicalName] as const,
      ),
  ];
  const read = async (
    of: StorageTargetPayloadV1['entities'][number],
    key: string,
    only?: readonly string[],
  ) => {
    const shown = cells(of, only);
    if (!shown.length) return [];
    const rows = await client.query<{ cells: (string | null)[] }>(
      `SELECT ARRAY[${shown.map(([, column]) => `${identifier(column)}::text`).join(',')}]::text[] AS cells
         FROM ${fulfillmentTable(of)}
        WHERE tenant_id=north_star_internal.trusted_tenant_id()
          AND environment_id=north_star_internal.trusted_environment_id()
          AND ${identifier(key)}=ANY($1::uuid[]) AND archived_at IS NULL`,
      [recordIds],
    );
    return rows.rows
      .map(({ cells }) =>
        canonicalize(
          Object.fromEntries(shown.map(([id], at) => [id, cells[at] ?? null])),
        ),
      )
      .sort();
  };
  const drafted = await withModuleRole(async () => {
    const lines: Record<string, readonly string[]> = {};
    for (const relation of storage.relations)
      if (
        relation.targetEntityId === type.entityId &&
        relation.ownership === 'parentScopedChild'
      )
        lines[relation.relationId] = await read(
          storage.entities.find((e) => e.entityId === relation.sourceEntityId)!,
          relation.relationColumn.physicalName,
        );
    return {
      records: recordIds.length,
      header: type.header.length
        ? await read(entity, entity.recordIdentity.column, type.header)
        : [],
      lines,
    };
  });
  return {
    stepId,
    entityId: type.entityId,
    recordIds,
    digest: digestOf({ kind: request.kind, ...drafted }),
  };
}
