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
  type RegisteredTransitionOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  takesAnew,
  type StepDoes,
} from '../../canonical-model/src/record-hold.js';
import {
  moveTargetNow,
  readLinkedRecord,
  stepTargetNow,
} from './linked-step-runner.js';
import type { BoundStep } from './move-approval.js';
import { stepOf } from './record-holds.js';

/** The compiled steps of an approved move; empty for every other operation. */
export function approvedSteps(
  definition: RegisteredOperationDefinition,
): readonly CompiledLinkedStep[] {
  return definition.effect.kind === 'transitionStateEffect' &&
    definition.effect.approval
    ? (definition.effect.linkedSteps ?? [])
    : [];
}

interface StepNow {
  readonly step: CompiledLinkedStep;
  readonly source: Awaited<ReturnType<typeof readLinkedRecord>>;
  /** What the step does to the booked record; `other` for any other step. */
  readonly does: StepDoes;
  /** Whether it takes that record anew. */
  readonly takes: boolean;
  /** Another record than the one the link names, by an exchange. */
  readonly exchanged?: true;
}

/**
 * The approved steps with the record each is about now: the one the link
 * names, or the one an exchange gave the record since (`moveTargetNow`), as
 * the step itself finds it. Under the module role.
 */
async function stepsNow(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  definition: RegisteredTransitionOperationDefinition,
  recordId: string,
): Promise<readonly StepNow[]> {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const now: StepNow[] = [];
  for (const step of approvedSteps(definition)) {
    const source = await readLinkedRecord(
      client,
      storage,
      definition.effect.entity.targetId,
      step,
      recordId,
    );
    const move =
      step.operationKind === 'move'
        ? catalog.find(
            (one): one is RegisteredTransitionOperationDefinition =>
              one.operationId === step.operationId &&
              one.effect.kind === 'transitionStateEffect',
          )
        : undefined;
    if (!move) {
      // STEPS-1 (c): an engine action over a link that can have a unit drafts
      // from the one this record has now; an exchange since asks again.
      const signed = source?.target;
      if (signed)
        source.target = await stepTargetNow(
          client,
          view,
          definition,
          step,
          undefined,
          recordId,
          signed,
        );
      now.push({
        step,
        source,
        does: 'other',
        takes: false,
        ...(source?.target !== signed ? { exchanged: true as const } : {}),
      });
      continue;
    }
    const { does, stopped } = stepOf(
      catalog,
      definition,
      step.relationId!,
      move.effect,
    );
    if (does !== 'other' && source?.target)
      source.target = await moveTargetNow(
        client,
        view,
        definition,
        step,
        { definition: move },
        recordId,
        source.target,
      );
    now.push({
      step,
      source,
      does,
      takes: takesAnew(does, move.effect.fromStateId, stopped),
    });
  }
  return now;
}

/** What an approval is bound to of each step, as the records are now. */
export async function boundSteps(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  definition: RegisteredTransitionOperationDefinition,
  recordId: string,
): Promise<readonly BoundStep[]> {
  if (!approvedSteps(definition).length) return [];
  return (await stepsNow(client, storage, view, definition, recordId)).map(
    ({ step, source, does, exchanged }) =>
      does === 'other'
        ? exchanged
          ? { ...step, about: source?.target ?? null }
          : step
        : { ...step, does, about: source?.target ?? null },
  );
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
  const told: ApprovalLinkedStep[] = [];
  const found = await read((client, storage) =>
    stepsNow(
      client,
      storage,
      view,
      definition as RegisteredTransitionOperationDefinition,
      record.recordId,
    ),
  );
  for (const { step, source, does, takes } of found) {
    const design = {
      operationId: step.operationId,
      targetEntityId: step.targetEntityId,
      ...(step.whenRefused ? { whenRefused: step.whenRefused } : {}),
      ...(step.operationKind === 'action' ? { acts: true as const } : {}),
      ...(step.relationId === undefined ? { own: true as const } : {}),
    };
    if (!source || source.company !== record.companyId) {
      told.push({ ...design, access: 'unavailable' });
      continue;
    }
    if (!source.target) {
      told.push({ ...design, access: 'empty' });
      continue;
    }
    // Asked as the reader, of the query that reads the linked type, in the
    // record's company (a linked step stays in one company).
    const access = await recordReadState(queries, view, {
      recordType: step.targetEntityId,
      recordId: source.target,
      companyId: source.company,
    });
    told.push({
      ...design,
      access,
      ...(access === 'read' ? { targetRecordId: source.target } : {}),
      ...(access === 'read' && does !== 'other'
        ? { does: takes ? ('takes' as const) : does }
        : {}),
    });
  }
  return told;
}
