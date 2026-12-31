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
import { mergedSteps, stepsOfMove } from './merged-steps.js';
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

/** CHANGE-ACT: why an action cannot ask for a link of its record: the link is set
 * by its own operation, just before the action, on the record as it stands. */
function askedLinkClosed(
  revision: unknown,
  machine: Record<string, unknown>,
  move: Record<string, unknown>,
): string | null {
  const links = rows(move, 'conditions').filter(
    (c) => c.kind === 'textGiven' && c.asks === true,
  );
  if (!links.length) return null;
  if (move.approval)
    return 'an action that needs a yes cannot ask for a link: the yes is given to the record with its links as they are';
  if (stepsOfMove(mergedSteps(revision), move).length)
    return 'an action that also does steps on other records cannot ask for a link: what the steps do is read before the link is filled in';
  const from = target(move.fromState);
  const open = links.every((link) =>
    rows(revision, 'operations').some((op) => {
      const effect = op.effect as Record<string, unknown> | undefined;
      return (
        active(op) &&
        effect?.kind === 'setRelationEffect' &&
        effect.relationId === link.fieldId &&
        !guardRefusesState(op.precondition, stateFieldIdOf(machine), from)
      );
    }),
  );
  return open && writableIn(revision, target(machine.entity), from)
    ? null
    : 'an action asks for a link where it leaves a stage in which that link may be changed on a saved record';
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
      else {
        const closed = askedLinkClosed(revision, machine, move);
        if (closed) return { subject: String(move.transitionId), rule: closed };
      }
  return null;
}
