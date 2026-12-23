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

/**
 * STEPS-2: may the approver read what a posting step posts? The record itself,
 * and everything its button's review reads: a stored cost is told only to a
 * person who may read what it was worked out from.
 */
async function mayReadPosted(
  queries: Parameters<typeof recordReadState>[0],
  view: RequestRuntimeView,
  operation: RegisteredOperationDefinition | undefined,
  company: string | null,
  storage: StorageTargetPayloadV1,
): Promise<'read' | 'policy' | 'unavailable'> {
  if (!queries || !operation || company === null) return 'unavailable';
  const eligible = queries.previewEligibility?.bind(queries);
  if (!eligible) return 'unavailable';
  try {
    for (const queryId of new Set([
      operation.readBackQueryId,
      ...(storage.documentStock?.operations
        .find(({ operationId }) => operationId === operation.operationId)
        ?.reads.map(({ queryId }) => queryId) ?? []),
    ]))
      if (
        !queryId ||
        (await eligible(view as never, queryId, company)) !== 'eligible'
      )
        return 'policy';
    return 'read';
  } catch {
    return 'unavailable';
  }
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
  /** STEPS-2: what the asker read of each posting step. */
  figures: readonly {
    readonly stepId: string;
    readonly summary: string;
    readonly columns: readonly string[];
    readonly rows: readonly (readonly string[])[];
  }[] = [],
): Promise<readonly ApprovalLinkedStep[]> {
  const steps = approvedSteps(definition);
  const effect = definition.effect;
  if (!steps.length || effect.kind !== 'transitionStateEffect') return [];
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const told: ApprovalLinkedStep[] = [];
  for (const step of steps) {
    if (step.madeBy && step.setField) {
      // The design's own value, on a record that is not there yet.
      told.push({
        operationId: step.operationId,
        targetEntityId: step.targetEntityId,
        acts: true,
        made: true,
        setField: step.setField,
        access: 'read',
      });
      continue;
    }
    if (step.madeBy) {
      const access = await mayReadPosted(
        queries,
        view,
        operations.find((op) => op.operationId === step.operationId),
        record.companyId,
        await read((_client, storage) => Promise.resolve(storage)),
      );
      const said = figures.find(({ stepId }) => stepId === step.stepId);
      told.push({
        operationId: step.operationId,
        targetEntityId: step.targetEntityId,
        posts: true,
        access,
        ...(access === 'read' && said
          ? {
              figures: {
                summary: said.summary,
                columns: said.columns,
                rows: said.rows,
              },
            }
          : {}),
      });
      continue;
    }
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
