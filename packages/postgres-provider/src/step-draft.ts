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
import type { CompiledLinkedStep } from '../../canonical-model/src/linked-step.js';
import {
  stepPosts,
  type StepActionKind,
} from '../../canonical-model/src/step-catalog.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  digestOperationInput,
  parsePinnedOperationCatalog,
  type SemanticOperationResultEnvelope,
  type StepDraft,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { lineStockMachines } from './line-stock-guard.js';
import { readActionTarget } from './linked-step-runner.js';
import {
  actionLineIds,
  madeInList,
  nameMadeInList,
} from './record-writer-transaction.js';

const NOTHING = 'nothing drafted';
/** A line the list itself added has a new ID at every press. BILL-FIRST-1: so
 * has each record it made, and each line of one. */
const withoutNewIds = (text: string) =>
  [...madeInList()].reduce(
    (said, [id, name]) => said.replaceAll(id, name),
    actionLineIds().reduce(
      (said, id, at) => said.replaceAll(id, `line ${String(at)}`),
      text,
    ),
  );
const digestOf = (value: unknown) =>
  createHash('sha256')
    .update(withoutNewIds(canonicalize(value as never)))
    .digest('hex');

const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations;

/** The record type an action drafts, and the header fields it copies into it. */
export function draftedType(
  view: RequestRuntimeView,
  kind: StepActionKind,
  operationId: string,
  makes?: string,
): { readonly entityId: string; readonly header: readonly string[] } | null {
  if (kind === 'clockIn' || kind === 'clockOut' || kind === 'setField')
    return null;
  // BILL-FIRST-1: the move is the design's own; the day is bound by itself.
  if (kind === 'moveMade' || kind === 'copyDay') return null;
  const catalog = view.projections.operation.payload;
  if (stepPosts(kind)) return null;
  // LOST-UNIT-1B: what these wrote is told and bound by `pressStep` itself.
  if (
    kind === 'endLost' ||
    kind === 'collect' ||
    kind === 'moveBooked' ||
    kind === 'addLine' ||
    kind === 'takeBack'
  )
    return null;
  if (kind === 'billTime')
    return makes ? { entityId: makes, header: [] } : null;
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
    // Generate charges with nothing due names the record and no document.
    `SELECT CASE WHEN mutation_result ? 'documentId' THEN mutation_result->>'documentId'
              ELSE coalesce(mutation_result->>'slipId',mutation_result->>'recordId') END AS made
       FROM platform.semantic_operation_receipts
      WHERE (tenant_id,environment_id,idempotency_key)=($1,$2,$3)`,
    [view.tenantId, view.environmentId, requestKey],
  );
  return receipts.rows.flatMap(({ made }) => (made ? [made] : []));
}

/** The invoice's number field, for an Issue. */
function numberFieldOf(
  view: RequestRuntimeView,
  operationId: string,
): string | undefined {
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => op.operationId === operationId);
  const binding =
    operation && 'openItem' in operation
      ? (operation.openItem as
          { item?: { numberFieldId?: string } } | undefined)
      : undefined;
  return binding?.item?.numberFieldId;
}

/** STEPS-2: the company of a record a step made, and the day it is there. */
export async function companyDayOf(
  client: PoolClient,
  entity: StorageTargetPayloadV1['entities'][number],
  recordId: string,
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
): Promise<Pick<StepDraft, 'company' | 'day'>> {
  if (!entity.legalEntity) return {};
  const column = identifier(entity.legalEntity.column);
  const { rows } = await withModuleRole(() =>
    client.query<{ company: string; day: string | null }>(
      `SELECT ${column}::text AS company,
              north_star_internal.module_civil_date(${column},now())::text AS day
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=north_star_internal.trusted_tenant_id()
          AND environment_id=north_star_internal.trusted_environment_id()
          AND ${identifier(entity.recordIdentity.column)}=$1`,
      [recordId],
    ),
  );
  return rows[0] ?? {};
}

/** Numbers that a create gives anew each time, by its type's own series. */
const numbersOf = (
  view: RequestRuntimeView,
  entityId: string,
): ReadonlySet<string> =>
  new Set(
    parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      ({ effect, inputContract }) =>
        effect.kind === 'createRecordEffect' &&
        effect.entity.targetId === entityId
          ? (inputContract?.assignedFields ?? []).map(({ fieldId }) => fieldId)
          : [],
    ),
  );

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
    /** The press that carries the list: its key and its action. */
    readonly press: { readonly key: string; readonly operationId: string };
    readonly result: SemanticOperationResultEnvelope;
    readonly posted?: string | undefined;
    readonly entityId: string;
    /** LOST-UNIT-1B: the invoice type Generate charges drafts. */
    readonly makes?: string | undefined;
  },
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
): Promise<StepDraft> {
  const { stepId } = request;
  // This very press (its action, its person and its key) was carried out
  // before: its draft is a person's to change since, and is no longer what was
  // shown. Another action under the same key says nothing of this one.
  const again = await client.query<{ done: boolean }>(
    `SELECT EXISTS (SELECT FROM platform.semantic_operation_receipts r
              WHERE (r.tenant_id,r.environment_id,r.idempotency_key,r.action_id,r.principal_id)=($1,$2,$3,$4,$5)
                AND r.xmin<>pg_current_xact_id()::xid) AS done`,
    [
      view.tenantId,
      view.environmentId,
      request.press.key,
      request.press.operationId,
      view.principalId,
    ],
  );
  if (again.rows[0]!.done)
    return { stepId, entityId: null, recordIds: [], digest: '', before: true };
  const { posted } = request;
  const type = posted
    ? { entityId: request.entityId, header: 'all' as const }
    : draftedType(view, request.kind, request.operationId, request.makes);
  const recordIds = posted
    ? [posted]
    : type
      ? await draftedRecords(client, view, request.requestKey, request.result)
      : [];
  // The number a press gives is given anew each time, as the moment is.
  const given = numberFieldOf(view, request.operationId);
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
          column.canonicalFieldId !== given &&
          !numbersOf(view, of.entityId).has(column.canonicalFieldId) &&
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
    const rows = await client.query<{
      id: string;
      cells: (string | null)[];
    }>(
      `SELECT ${identifier(of.recordIdentity.column)}::text AS id, ARRAY[${shown.map(([, column]) => `${identifier(column)}::text`).join(',')}]::text[] AS cells
         FROM ${fulfillmentTable(of)}
        WHERE tenant_id=north_star_internal.trusted_tenant_id()
          AND environment_id=north_star_internal.trusted_environment_id()
          AND ${identifier(key)}=ANY($1::uuid[]) AND archived_at IS NULL`,
      [recordIds],
    );
    const told = rows.rows
      .map(({ id, cells }) => ({
        id,
        text: withoutNewIds(
          canonicalize(
            Object.fromEntries(
              shown.map(([id], at) => [id, cells[at] ?? null]),
            ),
          ),
        ),
      }))
      .sort((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
    // What a later step makes of these names them again. Two that read the same
    // are the same for it.
    if (!posted)
      for (const [at, { id }] of told.entries())
        nameMadeInList(id, `${stepId} ${key} ${String(at)}`);
    return told.map(({ text }) => text);
  };
  if (!posted)
    for (const [at, id] of recordIds.entries())
      nameMadeInList(id, `${stepId} ${String(at)}`);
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
      header:
        type.header === 'all'
          ? await read(entity, entity.recordIdentity.column)
          : type.header.length
            ? await read(entity, entity.recordIdentity.column, type.header)
            : [],
      lines,
    };
  });
  // LOST-SAYS-1: a line that this press did not write stood on it before.
  let joins = false;
  if (!posted)
    for (const relation of storage.relations) {
      if (
        joins ||
        relation.targetEntityId !== type.entityId ||
        relation.ownership !== 'parentScopedChild'
      )
        continue;
      const { rows } = await withModuleRole(() =>
        client.query<{ stood: boolean }>(
          `SELECT EXISTS (SELECT FROM ${fulfillmentTable(storage.entities.find((e) => e.entityId === relation.sourceEntityId)!)}
             WHERE tenant_id=north_star_internal.trusted_tenant_id()
               AND environment_id=north_star_internal.trusted_environment_id()
               AND ${identifier(relation.relationColumn.physicalName)}=ANY($1::uuid[]) AND archived_at IS NULL
               AND xmin<>pg_current_xact_id()::xid) AS stood`,
          [recordIds],
        ),
      );
      joins = rows[0]!.stood;
    }
  return {
    stepId,
    entityId: type.entityId,
    recordIds,
    ...(joins ? { joins: true as const } : {}),
    digest: digestOf({ kind: request.kind, ...drafted }),
    ...(await companyDayOf(client, entity, recordIds[0]!, withModuleRole)),
  };
}

/** How far one press can raise the revision of a record it also drafts from:
 * its steps, and the totals each of them refreshes. */
const RAISED_AT_MOST = 256;

/**
 * STEPS-1: the revision an engine action is asked with: the record as it is by
 * then, whatever the steps before it changed. That nobody else changed it since
 * the review was asked under its lock (`checkReviewedRevisions`), and its lock
 * is held. The same press again asks with the revision it had: its receipt
 * keeps only a digest of what was sent, so the revision is found by it.
 */
export async function stepRevision(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: {
    readonly view: RequestRuntimeView;
    readonly step: CompiledLinkedStep;
    readonly recordId: string;
    readonly reviewedRevision: number;
    readonly requestKey: string;
  },
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
): Promise<number | null> {
  const { view, step, recordId, reviewedRevision } = request;
  const sent = await client.query<{ digest: string }>(
    `SELECT input_digest AS digest FROM platform.semantic_operation_receipts
      WHERE (tenant_id,environment_id,idempotency_key,principal_id)=($1,$2,$3,$4)`,
    [view.tenantId, view.environmentId, request.requestKey, view.principalId],
  );
  if (sent.rows.length) {
    const digests = new Set(sent.rows.map(({ digest }) => digest));
    for (let raised = 0; raised <= RAISED_AT_MOST; raised += 1) {
      const expectedRevision = reviewedRevision + raised;
      const digest = digestOperationInput({ recordId, expectedRevision });
      if (
        digests.has(digest) ||
        // A raised record's receipt binds the press's own input.
        digests.has(
          digestOperationInput({
            pressOperationId: step.operationId,
            pressInputDigest: digest,
          }),
        )
      )
        return expectedRevision;
    }
    return null;
  }
  return (
    (
      await withModuleRole(() =>
        readActionTarget(client, storage, step, recordId),
      )
    )?.revision ?? null
  );
}
