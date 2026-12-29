/**
 * STEPS-2, S1: what the presses of an action really posted on one record, for
 * "How to undo it". It goes by each press's own request: the change document
 * the action wrote on the record names its receipt, and each step's receipt
 * stands under the key of that press. A stage a record reached before the
 * action had its steps, or by another action, claims nothing. What is void, or
 * back in stock, needs no undoing and is left out. IDs only: whoever shows
 * them reads each record under the person's own right.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  postsItsRecord,
  type CompiledLinkedStep,
} from '../../canonical-model/src/linked-step.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
  type StepPosting,
} from '../../runtime/src/semantic-operation-gateway.js';
import { stepRequestKey } from '../../runtime/src/step-actions.js';
import { fulfillmentTable, quoteFulfillmentIdentifier } from './fulfillment.js';
import {
  linkedStepKeys,
  readLinkedRecord,
  readLinkedState,
} from './linked-step-runner.js';
import { stepStockOperation } from './linked-step-stock.js';
import {
  lineStockMachines,
  LineStockStorage,
  slipLineBackSql,
} from './line-stock-guard.js';

/** A record is finished, reopened and finished again: its last presses. */
const PRESSES = 5;

export async function readStepPostings(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  record: { readonly entityId: string; readonly recordId: string },
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
): Promise<readonly StepPosting[]> {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const lists = new Map<string, readonly CompiledLinkedStep[]>();
  for (const { effect, operationId } of catalog)
    if (
      effect.kind === 'transitionStateEffect' &&
      effect.entity.targetId === record.entityId &&
      effect.linkedSteps?.some(
        (step) => postsItsRecord(step) || stepStockOperation(view, step),
      )
    )
      lists.set(operationId, effect.linkedSteps);
  if (!lists.size) return [];
  const presses = await client.query<{
    action: string;
    key: string;
    principal: string;
  }>(
    `SELECT d.action_id AS action, r.idempotency_key::text AS key, r.principal_id::text AS principal
       FROM platform.trust_business_change_documents d
       JOIN platform.semantic_operation_receipts r
         ON (r.tenant_id,r.environment_id,r.principal_id,r.release_id,r.release_content_hash,r.action_id,r.change_document_id)
           =(d.tenant_id,d.environment_id,d.execution_principal_id,d.release_id,d.release_content_hash,d.action_id,d.change_document_id)
      WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id)=($1,$2,$3,$4)
        AND d.action_id=ANY($5::text[])
      ORDER BY d.revision DESC LIMIT ${String(PRESSES)}`,
    [
      view.tenantId,
      view.environmentId,
      record.entityId,
      record.recordId,
      [...lists.keys()],
    ],
  );
  const postings: StepPosting[] = [];
  for (const press of presses.rows) {
    const steps = lists.get(press.action)!;
    /** The record a step's own receipt names, or null when it has none. */
    const madeBy = async (step: CompiledLinkedStep): Promise<string | null> => {
      const { rows } = await client.query<{ made: string | null }>(
        // A button's receipt is that of the record it creates, under its key.
        `SELECT coalesce(mutation_result->>'slipId',mutation_result->>'documentId',mutation_result->>'recordId') AS made
           FROM platform.semantic_operation_receipts
          WHERE (tenant_id,environment_id,principal_id,idempotency_key)=($1,$2,$3,$5)
          ORDER BY (action_id=$4) DESC, 1 NULLS LAST LIMIT 1`,
        [
          view.tenantId,
          view.environmentId,
          press.principal,
          step.operationId,
          stepRequestKey(press.key, step.stepId),
        ],
      );
      return rows[0]?.made ?? null;
    };
    const done: StepPosting['posted'][number][] = [];
    // DELIVER-UNIT-1: a unit this very press handed over or took back with its
    // stock, while that is still how its booking stands.
    for (const step of steps.filter((one) => stepStockOperation(view, one))) {
      const linked = (
        await withModuleRole(() =>
          readLinkedRecord(
            client,
            storage,
            record.entityId,
            step,
            record.recordId,
          ),
        )
      )?.target;
      const kind =
        linked && (await unitMoved(client, view, step, record, press, linked));
      if (kind)
        done.push({ kind, entityId: step.targetEntityId, recordId: linked });
    }
    for (const step of steps.filter(postsItsRecord)) {
      const maker = steps.find(({ stepId }) => stepId === step.madeBy);
      const recordId = (maker && (await madeBy(maker))) ?? (await madeBy(step));
      const operation = catalog.find(
        ({ operationId }) => operationId === step.operationId,
      );
      if (!recordId || !operation) continue;
      // BILL-FIRST-1: goods a document moved stay where they are until a
      // document of their own moves them back.
      if (step.acts === 'moveGoods') {
        done.push({ kind: 'moved', entityId: step.targetEntityId, recordId });
        continue;
      }
      const stands = await withModuleRole(() =>
        step.tells
          ? invoiceStands(client, storage, operation, step, recordId)
          : slipStands(client, storage, view, catalog, step, recordId),
      );
      if (stands)
        done.push({
          kind: step.tells ? 'issued' : 'taken',
          entityId: step.targetEntityId,
          recordId,
        });
    }
    if (done.length) postings.push({ operationId: press.action, posted: done });
  }
  return postings;
}

/**
 * What this press did to the unit of the linked record's booking, by the step's
 * own line there, or null when it did nothing or the booking stands otherwise
 * by now. Both are read by the booking engine under the reader's own right to
 * that record; who has none is told nothing.
 */
async function unitMoved(
  client: PoolClient,
  view: RequestRuntimeView,
  step: CompiledLinkedStep,
  record: { readonly recordId: string },
  press: { readonly action: string; readonly key: string },
  linkedId: string,
): Promise<'handedOver' | 'returned' | null> {
  const { requestKey } = linkedStepKeys(press.key, press.key, step.stepId);
  await client.query('SAVEPOINT step_booking');
  try {
    const { rows } = await client.query<{
      runs: readonly {
        readonly aOperation: string;
        readonly aRecord: string;
        readonly bookingRequestKey: string | null;
        readonly outcome: string;
      }[];
    }>('SELECT platform.linked_step_runs_for($1,$2,$3) AS runs', [
      view.release.releaseId,
      step.operationId,
      linkedId,
    ]);
    const kind = rows[0]?.runs.find(
      (run) =>
        run.aRecord === record.recordId &&
        run.aOperation === press.action &&
        run.bookingRequestKey === requestKey,
    )?.outcome;
    const state = await readLinkedState(
      client,
      view.release.releaseId,
      step,
      linkedId,
    );
    if (kind === 'handedOver')
      return state.live?.state === 'inUse' ? kind : null;
    if (kind === 'returned')
      return !state.live && state.latest?.state === 'returned' ? kind : null;
    return null;
  } catch {
    return null;
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT step_booking');
  }
}

/** Issued and not void: there is something left to undo. */
async function invoiceStands(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  operation: RegisteredOperationDefinition,
  step: CompiledLinkedStep,
  recordId: string,
): Promise<boolean> {
  const item =
    'openItem' in operation
      ? (
          operation.openItem as
            | {
                item?: {
                  stateFieldId: string;
                  states: Readonly<Record<string, string>>;
                };
              }
            | undefined
        )?.item
      : undefined;
  const entity = storage.entities.find(
    ({ entityId }) => entityId === step.targetEntityId,
  );
  const column =
    entity?.columns.find(
      ({ canonicalFieldId }) => canonicalFieldId === item?.stateFieldId,
    )?.physicalName ??
    entity?.derivedStateFields.find(
      ({ fieldId }) => fieldId === item?.stateFieldId,
    )?.physicalName;
  if (!item || !entity || !column) return false;
  const { rows } = await client.query<{ state: string }>(
    `SELECT ${quoteFulfillmentIdentifier(column)}::text AS state FROM ${fulfillmentTable(entity)}
      WHERE tenant_id=north_star_internal.trusted_tenant_id()
        AND environment_id=north_star_internal.trusted_environment_id()
        AND ${quoteFulfillmentIdentifier(entity.recordIdentity.column)}=$1 AND archived_at IS NULL`,
    [recordId],
  );
  const { open, partiallySettled, settled } = item.states;
  return [open, partiallySettled, settled].includes(rows[0]?.state);
}

/** Taken, and some of it not put back yet. */
export async function slipStands(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  catalog: readonly RegisteredOperationDefinition[],
  step: CompiledLinkedStep,
  recordId: string,
): Promise<boolean> {
  const take = catalog.find(
    (op) =>
      'lineStock' in op &&
      op.lineStock?.slip.issueOperation === step.operationId,
  );
  const posting = catalog.find(
    ({ operationId }) => operationId === step.operationId,
  ) as
    | {
        readonly documentPosting?: {
          readonly lines: { readonly relation: string };
          readonly roles: Readonly<Record<string, string>>;
        };
      }
    | undefined;
  const issue = posting?.documentPosting;
  const lineEntityId = target.relations.find(
    ({ relationId }) => relationId === issue?.lines.relation,
  )?.sourceEntityId;
  if (
    !take ||
    !('lineStock' in take) ||
    !take.lineStock ||
    !issue?.roles.quantity ||
    !lineEntityId
  )
    return false;
  const storage = new LineStockStorage(target);
  const machines = lineStockMachines(
    view.projections.operation.payload,
    take.operationId,
    take.lineStock,
  );
  const slip = storage.entity(machines.slip.entityId);
  const line = storage.entity(lineEntityId);
  const { rows } = await client.query<{ out: boolean }>(
    `SELECT NOT back.returned AND back.quantity>coalesce(back.returned_quantity::numeric,0) AS out
       FROM (SELECT sl.${storage.column(line, issue.roles.quantity)}::numeric AS quantity,
                    ${slipLineBackSql(storage, machines, slip, line, '$2')}
               FROM ${storage.table(slip)} s
               JOIN ${storage.table(line)} sl
                 ON sl.${storage.relation(line, issue.lines.relation)}=s.${storage.id(slip)}
                AND sl.${storage.company(line)}=s.${storage.company(slip)}
              WHERE s.${storage.id(slip)}=$1
                AND s.${storage.column(slip, machines.slip.stateFieldId)}=$3) back`,
    [recordId, machines.back.returned, machines.slip.taken],
  );
  return rows.some(({ out }) => out);
}
