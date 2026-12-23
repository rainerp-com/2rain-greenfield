/**
 * ONE-DOOR-1 (b): the linked step of an action that needs an approval, seen
 * from the approval's side. It is bound into what is approved
 * (`approvalArgumentsDigest`), told to whoever decides, and Approve is refused
 * to a person who may not read the linked record. Read-only.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { CompiledLinkedStep } from '../../canonical-model/src/linked-step.js';
import type { ApprovalLinkedStep } from '../../runtime/src/approval-linked-step.js';
import { recordReadState } from '../../runtime/src/record-read-state.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { readLinkedRecord } from './linked-step-runner.js';

/** The compiled steps of an approved move; empty for every other operation. */
export function approvedSteps(
  definition: RegisteredOperationDefinition,
): readonly CompiledLinkedStep[] {
  return definition.effect.kind === 'transitionStateEffect' &&
    definition.effect.approval
    ? (definition.effect.linkedSteps ?? [])
    : [];
}

export async function approvalLinkedSteps(
  /** One read under the module role, in the caller's scope. */
  read: <T>(
    run: (client: PoolClient, storage: StorageTargetPayloadV1) => Promise<T>,
  ) => Promise<T>,
  /** The reader's own queries; absent, nothing can be shown to be readable. */
  queries: Parameters<typeof recordReadState>[0],
  view: RequestRuntimeView,
  definition: RegisteredOperationDefinition,
  record: { readonly recordId: string; readonly companyId: string | null },
): Promise<readonly ApprovalLinkedStep[]> {
  const steps = approvedSteps(definition);
  const effect = definition.effect;
  if (!steps.length || effect.kind !== 'transitionStateEffect') return [];
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const told: ApprovalLinkedStep[] = [];
  for (const step of steps) {
    const design = {
      operationId: step.operationId,
      targetEntityId: step.targetEntityId,
      ...(step.whenRefused ? { whenRefused: step.whenRefused } : {}),
      ...(step.operationKind === 'action' ? { acts: true as const } : {}),
      ...(step.setField ? { setField: step.setField } : {}),
      ...(step.relationId === undefined ? { own: true as const } : {}),
    };
    const source = await read((client, storage) =>
      readLinkedRecord(
        client,
        storage,
        effect.entity.targetId,
        step,
        record.recordId,
      ),
    );
    if (!source || source.company !== record.companyId) {
      told.push({ ...design, access: 'unavailable' });
      continue;
    }
    if (!source.target) {
      told.push({ ...design, access: 'empty' });
      continue;
    }
    // Asked as the reader, of the linked type's own record read, in the
    // record's company (a linked step stays in one company). A type may have
    // other get queries with rights of their own (its bookings), so the read
    // is the one its create reads back; without one nothing is readable.
    const readBackQueryId = operations.find(
      ({ lifecycle, effect: made }) =>
        lifecycle === 'active' &&
        made.kind === 'createRecordEffect' &&
        made.entity.targetId === step.targetEntityId,
    )?.readBackQueryId;
    const access = readBackQueryId
      ? await recordReadState(queries, view, {
          recordType: step.targetEntityId,
          recordId: source.target,
          companyId: source.company,
          readBackQueryId,
        })
      : 'unavailable';
    told.push({
      ...design,
      access,
      ...(access === 'read' ? { targetRecordId: source.target } : {}),
    });
  }
  return told;
}
