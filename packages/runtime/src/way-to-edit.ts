import type { ImmutableJsonValue } from './request-runtime-view.js';
import {
  evaluateRegisteredOperationPrecondition,
  parsePinnedOperationCatalog,
} from './semantic-operation-gateway.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

/**
 * BOOKED-STAGES-1: how a person makes a record editable again. Null when it
 * can be edited as it stands, or when that cannot be told from these values;
 * otherwise the names of the actions that take it from its stage straight to
 * one where it can be edited (none: no action does). It reads the released
 * operations only and grants nothing: whoever lacks an action is refused it.
 */
export function wayToEdit(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  values: Readonly<Record<string, ImmutableJsonValue>>,
): readonly string[] | null {
  const active = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).filter((operation) => operation.lifecycle === 'active');
  const updates = active.filter(
    ({ effect }) =>
      effect.kind === 'updateRecordEffect' &&
      effect.entity.targetId === entityId,
  );
  const holds = (
    precondition: Readonly<Record<string, ImmutableJsonValue>>,
    image: Readonly<Record<string, ImmutableJsonValue>>,
  ) =>
    evaluateRegisteredOperationPrecondition(precondition, image, {
      absentUnknown: true,
    }).outcome;
  if (
    !updates.length ||
    updates.some((update) => holds(update.precondition, values) !== 'refused')
  )
    return null;
  return active.flatMap(({ effect, label, precondition }) =>
    effect.kind === 'transitionStateEffect' &&
    effect.entity.targetId === entityId &&
    values[effect.stateFieldId] === effect.fromStateId &&
    holds(precondition, values) === 'holds' &&
    updates.some(
      (update) =>
        holds(update.precondition, {
          ...values,
          [effect.stateFieldId]: effect.toStateId,
        }) === 'holds',
    )
      ? [label ?? 'the action that takes it back']
      : [],
  );
}
