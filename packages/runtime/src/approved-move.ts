/**
 * BILL-CONTROL-1: the move an approval stands on, whoever makes it: a person's
 * own action on the record, or the act of an engine that writes the stage itself
 * (Issue of a document of the books). Everything that asks for a yes, gives it,
 * uses it or tells about it reads it here, so nothing goes by the kind of
 * operation.
 */
import type { CompiledApprovedMove } from '../../canonical-model/src/move-approval.js';
import type {
  RegisteredOperationDefinition,
  RegisteredTransitionOperationDefinition,
} from './semantic-operation-gateway.js';

export type MoveApproval = NonNullable<
  RegisteredTransitionOperationDefinition['effect']['approval']
>;

export interface ApprovedMove extends CompiledApprovedMove {
  readonly approval: MoveApproval;
  /** An engine makes it: no other act may, whatever edge it takes from here. */
  readonly byEngine: boolean;
}

export function approvedMoveOf(
  definition: RegisteredOperationDefinition | undefined,
): ApprovedMove | undefined {
  const effect = definition?.effect;
  if (effect?.kind === 'transitionStateEffect')
    return effect.approval
      ? {
          approval: effect.approval,
          byEngine: false,
          entityId: effect.entity.targetId,
          stateFieldId: effect.stateFieldId,
          fromStateId: effect.fromStateId,
          transitionId: effect.transition.targetId,
        }
      : undefined;
  return effect?.kind === 'registeredCapabilityEffect' &&
    effect.approval &&
    effect.approvedMove
    ? { approval: effect.approval, byEngine: true, ...effect.approvedMove }
    : undefined;
}
