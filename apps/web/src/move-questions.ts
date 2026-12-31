/**
 * LOST-UNIT-1B: the fields an action asks for on its record's own page; the page
 * itself is SurfaceRuntime's (`moveQuestions`). A button that asks opens them
 * first; what was typed goes with the action as its arguments, and a refusal
 * shows them again, so a wrong day is put right where it was read.
 *
 * STANDING-YES-1: what is asked, and how it is taken, is `act-asks.ts`: the same
 * boxes for a person who presses the button and for one who says yes to it.
 */
import {
  actAsks,
  askedValues,
  type ActAsk,
} from '../../../packages/postgres-provider/src/act-asks.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { RegisteredOperationDefinition } from '../../../packages/runtime/src/semantic-operation-gateway.js';

/** Posted by this form: a blank field is then an answer, not a missing one. */
export const MOVE_ASKED = 'moveAsked';
export type AskedSubmission = Readonly<Record<string, string | undefined>>;
export type AskedField = ActAsk;

/** What this button asks; null when a page of its own asks it, or nothing. */
export function askedFields(
  view: Pick<RequestRuntimeView, 'projections'>,
  definition: RegisteredOperationDefinition | undefined,
): readonly AskedField[] | null {
  const asks = actAsks(view, definition);
  return asks?.length ? asks : null;
}
export const askedName = ({ fieldId }: AskedField) => `value:${fieldId}`;

/** Whether the press came with them, from this form or any other. */
export const wasAsked = (
  fields: readonly AskedField[],
  submission: AskedSubmission,
): boolean =>
  submission[MOVE_ASKED] === 'yes' ||
  fields.some((field) => submission[askedName(field)] !== undefined);

/** Another form of a page says yes and no as they are stored. */
const YES_NO: Readonly<Record<string, string>> = { true: 'yes', false: 'no' };
export const askedAnswer = (
  field: AskedField,
  submission: AskedSubmission,
): string => {
  const typed = submission[askedName(field)] ?? '';
  return field.ask.type === 'yesNo' ? (YES_NO[typed] ?? typed) : typed;
};

/** What was typed, as the action takes it, a blank one left out; or what is
 * wrong with it. */
export const askedArguments = (
  definition: RegisteredOperationDefinition | undefined,
  fields: readonly AskedField[],
  submission: AskedSubmission,
): ReturnType<typeof askedValues> =>
  askedValues(
    definition,
    fields,
    Object.fromEntries(
      fields.map((field) => [field.ask.id, askedAnswer(field, submission)]),
    ),
  );
