/**
 * FORM-GAPS-1: an action that asks for something in writing, such as a reason.
 * It is a condition of that one action (`textGiven`): the guard rules hold for
 * every action into a stage, because they say what is true of a record there,
 * and a reason says only why this action was made.
 *
 * The person writes the text on the record before the action, so the stage the
 * action leaves has to be one in which the record can be edited.
 */
import { guardRefusesState } from './document-posting.js';
import { asksField } from './move-condition.js';
import { active, rows, stateFieldIdOf, target } from './record-fact.js';

const NOT_EDITABLE =
  'an action that asks for a text leaves a stage in which the record can be edited, so that a person can write it';

/** Whether a text shows anything when it is read: spaces, and characters that
 * draw nothing (a zero-width space, a filler), are no text. Decided here and
 * not in SQL, where it would depend on the locale of the database. */
export const showsText = (text: unknown): boolean =>
  typeof text === 'string' &&
  /(?![\p{Default_Ignorable_Code_Point}\u2800])[\p{L}\p{N}\p{P}\p{S}]/u.test(
    text,
  );

/** Whether a person can write on a record of this type in this stage. */
export function writableIn(
  revision: unknown,
  entityId: string,
  stateId: string,
): boolean {
  const machine = rows(revision, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entityId,
  );
  return (
    machine !== undefined &&
    rows(revision, 'operations').some((op) => {
      const effect = op.effect as Record<string, unknown> | undefined;
      return (
        active(op) &&
        effect?.kind === 'updateRecordEffect' &&
        target(effect.entity) === entityId &&
        !guardRefusesState(op.precondition, stateFieldIdOf(machine), stateId)
      );
    })
  );
}

/** Asked by the compiler of every design: a stage locked afterwards would
 * leave an action nobody could ever make. */
export function givenTextProblem(
  revision: unknown,
): { readonly subject: string; readonly rule: string } | null {
  for (const machine of rows(revision, 'stateMachines').filter(active))
    for (const move of rows(machine, 'transitions'))
      if (
        rows(move, 'conditions').some(
          (c) => c.kind === 'textGiven' && !asksField(move, c as never),
        ) &&
        !writableIn(revision, target(machine.entity), target(move.fromState))
      )
        return { subject: String(move.transitionId), rule: NOT_EDITABLE };
  return null;
}
