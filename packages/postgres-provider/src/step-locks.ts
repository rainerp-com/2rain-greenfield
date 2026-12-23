/**
 * STEPS-1 (b): one lock order for every action that does steps, whatever the
 * owner's order of the steps is. Before anything is written, the pressed
 * record, every record a step acts on, every booked unit and all their owning
 * parents are locked at once, in the one global row-lock order the booking
 * writer uses (0056): the deepest record type first, then its ID, then the
 * record's ID, compared by the database as there. Two people whose lists touch
 * the same records in opposite order therefore wait for each other; neither
 * holds what the other needs next.
 *
 * It locks and decides nothing. Every step reads its record again afterwards
 * and compares it with what the person reviewed.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { CompiledLinkedStep } from '../../canonical-model/src/linked-step.js';
import { linkableBooking } from '../../canonical-model/src/linked-step.js';
import { stepFamily } from '../../canonical-model/src/step-catalog.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { readLinkedState } from './linked-step-runner.js';

export interface StepLockRecord {
  readonly entityId: string;
  readonly recordId: string;
}

interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
}

/** The longest owning path from a type to a root: a child is above its parent. */
function heightOf(storage: StorageTargetPayloadV1, entityId: string): number {
  const parents = storage.relations.filter(
    (relation) =>
      relation.ownership === 'parentScopedChild' &&
      relation.sourceEntityId === entityId,
  );
  return parents.length
    ? 1 +
        Math.max(
          ...parents.map((relation) =>
            heightOf(storage, relation.targetEntityId),
          ),
        )
    : 0;
}

/** Under the module role. A record that is gone is left to its own step. */
export async function lockStepRecords(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  scope: Scope,
  records: readonly StepLockRecord[],
): Promise<void> {
  const at = [scope.tenantId, scope.environmentId] as const;
  const wanted = new Map<string, StepLockRecord>();
  const add = async (record: StepLockRecord): Promise<void> => {
    const key = `${record.entityId}\u0000${record.recordId}`;
    if (wanted.has(key)) return;
    const entity = storage.entities.find((e) => e.entityId === record.entityId);
    if (!entity) return;
    wanted.set(key, record);
    for (const relation of storage.relations) {
      if (
        relation.ownership !== 'parentScopedChild' ||
        relation.sourceEntityId !== record.entityId
      )
        continue;
      const parent = (
        await client.query<{ parent: string | null }>(
          `SELECT ${identifier(relation.relationColumn.physicalName)}::text AS parent
             FROM ${fulfillmentTable(entity)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
          [...at, record.recordId],
        )
      ).rows[0]?.parent;
      if (parent)
        await add({ entityId: relation.targetEntityId, recordId: parent });
    }
  };
  for (const record of records) await add(record);
  const ordered = await client.query<StepLockRecord>(
    `SELECT n.entity AS "entityId", n.record::text AS "recordId"
       FROM unnest($1::int[],$2::text[],$3::uuid[]) AS n(height,entity,record)
      ORDER BY n.height DESC,n.entity,n.record`,
    [
      [...wanted.values()].map(({ entityId }) => heightOf(storage, entityId)),
      [...wanted.values()].map(({ entityId }) => entityId),
      [...wanted.values()].map(({ recordId }) => recordId),
    ],
  );
  for (const { entityId, recordId } of ordered.rows)
    await client.query(
      `SELECT 1 FROM ${fulfillmentTable(storage.entities.find((e) => e.entityId === entityId)!)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE`,
      [...at, recordId],
    );
}

/** The records a reviewed list touches: each acted record and each booked unit. */
export async function stepLockRecords(
  client: PoolClient,
  releaseId: string,
  operations: readonly Parameters<typeof linkableBooking>[0][],
  own: StepLockRecord,
  steps: readonly {
    readonly compiled: CompiledLinkedStep;
    readonly reviewed: { readonly targetRecordId: string };
  }[],
): Promise<readonly StepLockRecord[]> {
  const records: StepLockRecord[] = [own];
  for (const { compiled, reviewed } of steps) {
    records.push({
      entityId: compiled.targetEntityId,
      recordId: reviewed.targetRecordId,
    });
    if (stepFamily(compiled) !== 'booking') continue;
    const operation = operations.find(
      (candidate) =>
        (candidate as { operationId?: unknown }).operationId ===
        compiled.operationId,
    );
    const booking = operation && linkableBooking(operation);
    if (!booking) continue;
    const state = await readLinkedState(
      client,
      releaseId,
      compiled,
      reviewed.targetRecordId,
    );
    const unit = state.live?.resourceId ?? state.latest?.resourceId;
    if (unit)
      records.push({ entityId: booking.resourceEntity, recordId: unit });
  }
  return records;
}

/** Whether the database gave up because of another person's locks. */
export function lockConflict(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, providerMetadata } = error as {
    readonly code?: unknown;
    readonly providerMetadata?: { readonly sqlstate?: unknown };
  };
  return [code, providerMetadata?.sqlstate].some(
    (state) => state === '40P01' || state === '55P03' || state === '40001',
  );
}
