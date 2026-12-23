/**
 * Customize patch application, linked step (LINKED-STEP S1 + S2, note §2, §11).
 *
 * `addLinkedStep` puts one step on a lifecycle action: when a person confirms
 * the action on a record of `entity`, the same confirmation also does the
 * linkable `operation` (S1 Hand over, S2 Return, on a unit or pool booking role) on the
 * record the single stored link `link` names. Time is the confirmation moment
 * and an empty link stops the action; S1 offers no other choice. `remove:
 * true` takes the step off (as `requireApproval` takes approval off with
 * `required: false`). Every admission rule (single stored link, unit or pool
 * Hand over or Return on the linked type, one company, no shared ownership tree, no
 * mutual steps, no approval that asks for values, one step) is the compiler's, with
 * its own sentence; this member only places or removes the declaration.
 */
import type { SingleCustomizationPatch } from '../patch.js';
import { unsupported } from '../patch.js';
import {
  type Json,
  type Outcome,
  list,
  localOf,
  namespaceOf,
  refusal,
  slug,
  version,
} from './shared.js';

type Patch = Extract<SingleCustomizationPatch, { kind: 'addLinkedStep' }>;

export function linkedStepId(
  namespace: string,
  entity: string,
  action: string,
): string {
  return `${namespace}:linkedstep.${localOf(entity)}_${slug(action)}`;
}

/**
 * GREEN-TAG-1: the record a step opens stands on the step's own operation, a
 * move or the Return of a booking. Every rule is the compiler's.
 */
function openedRecord(authored: Json, patch: Patch): Outcome | null {
  const operation = list(authored, 'operations').find(
    (candidate) =>
      candidate.operationId === patch.operation &&
      candidate.lifecycle !== 'retired',
  );
  if (!operation)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no step ${String(patch.operation)}.`,
    );
  if (patch.remove === true) {
    if (!operation.opens)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `${patch.action} does not open a record.`,
      );
    delete operation.opens;
    return null;
  }
  if (operation.opens)
    return unsupported(
      'a second opened record',
      `${patch.action} already opens a record; take it off first to change it.`,
    );
  operation.opens = patch.opens as unknown as Json;
  return null;
}

export function addLinkedStep(authored: Json, patch: Patch): Outcome | null {
  if (patch.opens || (patch.remove && patch.operation))
    return openedRecord(authored, patch);
  const machine = list(authored, 'stateMachines').find(
    (candidate) =>
      (candidate.entity as Json).targetId === patch.entity &&
      candidate.lifecycle !== 'retired',
  );
  if (!machine)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no record type with a lifecycle ${patch.entity}.`,
    );
  const transition = (machine.transitions as Json[]).find(
    (candidate) => slug(String(candidate.label)) === slug(patch.action),
  );
  if (!transition)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `This lifecycle has no action named ${patch.action}.`,
    );
  if (patch.remove === true) {
    if (!transition.linkedSteps)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        'This action does not do a linked step.',
      );
    delete transition.linkedSteps;
    return null;
  }
  if (transition.linkedSteps)
    return unsupported(
      'a second linked step',
      'This action already does a linked step; take it off first to change it.',
    );
  if (!patch.link || !patch.operation)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'A linked step names a link and an operation.',
    );
  // LINKED-STEP-MOVE (note §2): an operation that is a lifecycle move on the
  // linked type makes a move step; its id is the move's step id plus `.move`,
  // so adding or removing a hand-over never renames it. Every admission rule
  // (M1-M11) is the compiler's.
  const named = list(authored, 'operations').find(
    (candidate) => candidate.operationId === patch.operation,
  );
  const move =
    (named?.effect as Json | undefined)?.kind === 'transitionStateEffect';
  if (patch.keeps && !move)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Only a step that moves the linked record says whether this one still has it.',
    );
  const stepId = linkedStepId(
    namespaceOf(authored),
    patch.entity,
    patch.action,
  );
  transition.linkedSteps = [
    {
      kind: 'linkedStep',
      operationId: patch.operation,
      relationId: patch.link,
      schemaVersion: version,
      stepId: move ? `${stepId}.move` : stepId,
      time: 'confirmation',
      whenLinkEmpty: 'stop',
      ...(move ? { operationKind: 'move' } : {}),
      ...(patch.keeps ? { keeps: true } : {}),
    },
  ];
  return null;
}
