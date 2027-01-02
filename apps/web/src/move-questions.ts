/**
 * LOST-UNIT-1B: the fields an action asks for on its record's own page; the page
 * itself is SurfaceRuntime's (`moveQuestions`). A button that asks opens them
 * first; what was typed goes with the action as its arguments, and a refusal
 * shows them again, so a wrong day is put right where it was read.
 *
 * STANDING-YES-1: what is asked, and how it is taken, is `act-asks.ts`: the same
 * boxes for a person who presses the button and for one who says yes to it.
 * CHANGE-ACT: here also every other kind of value, in the box of the record's
 * own form, and links.
 */
import { mustFillOf } from '../../../packages/canonical-model/src/move-condition.js';
import {
  askedValues,
  fieldAsks,
  type ActAsk,
} from '../../../packages/postgres-provider/src/act-asks.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import type { RegisteredOperationDefinition } from '../../../packages/runtime/src/semantic-operation-gateway.js';

/** Posted by this form: a blank field is then an answer, not a missing one. */
export const MOVE_ASKED = 'moveAsked';
export type AskedSubmission = Readonly<Record<string, string | undefined>>;
export interface AskedField extends ActAsk {
  /** CHANGE-ACT: a kind that has no plain box; absent: it has one. */
  readonly kind?: string;
  /** CHANGE-ACT: it has to be filled in, here or on the record already. */
  readonly must?: true;
  /** CHANGE-ACT: what the record says already; only read for a must. */
  readonly now?: unknown;
  /** CHANGE-ACT: a link: more records than are listed; letters find others. */
  readonly more?: true;
}
/** CHANGE-ACT: the kind of a link that is asked for. */
export const ASKED_LINK = 'link';
/** CHANGE-ACT: a date with its time and zone (ADR-0087), whatever holds it. */
export const MOMENT = 'moment';
/** CHANGE-ACT: a text that a record's own form shows another box for. */
export const OWN_TEXT = 'ownText';
/** The kinds that have the box of a record's own form. */
const AS_ON_FORM: ReadonlySet<string> = new Set([
  'timeFieldType',
  'dateTimeFieldType',
  'addressFieldType',
]);
/** Goes along when somebody looks for a record by letters: nothing is done. */
export const FIND_LINK = 'moveFind';
export const findName = ({ fieldId }: Pick<AskedField, 'fieldId'>) =>
  `find:${fieldId}`;

/** What this button asks; null when a page of its own asks it, or nothing. */
export function askedFields(
  view: Pick<RequestRuntimeView, 'projections'>,
  definition: RegisteredOperationDefinition | undefined,
): readonly AskedField[] | null {
  const asks = fieldAsks(view, definition, AS_ON_FORM);
  if (!asks?.length) return null;
  const must = mustFillOf(definition?.effect);
  return asks.map(({ kind, ...field }) => ({
    ...field,
    ...(AS_ON_FORM.has(kind) && { kind }),
    ...(must.has(field.fieldId) && { must: true as const }),
  }));
}
/** CHANGE-ACT: what has to be filled in and is not, here or on the record. */
export const notFilledIn = (
  fields: readonly AskedField[],
  given: Readonly<Record<string, ImmutableJsonValue>>,
): readonly AskedField[] =>
  fields.filter(
    (field) =>
      field.must &&
      !Object.hasOwn(given, field.fieldId) &&
      (field.now === undefined || field.now === null || field.now === ''),
  );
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
/** What a box starts with: what was typed, else what the record says already. */
export const askedAnswer = (
  field: AskedField,
  submission: AskedSubmission,
): string => {
  const { now } = field;
  const typed =
    submission[askedName(field)] ??
    (typeof now === 'string' ||
    typeof now === 'number' ||
    typeof now === 'boolean'
      ? String(now)
      : '');
  return field.ask.type === 'yesNo' ? (YES_NO[typed] ?? typed) : typed;
};

/** What was typed, as the action takes it, a blank one left out; or what is
 * wrong with it. */
export const askedArguments = (
  definition: RegisteredOperationDefinition | undefined,
  fields: readonly AskedField[],
  submission: AskedSubmission,
  /** CHANGE-ACT: how the box of a record's own form is read, for a kind that has
   * no plain one; undefined: nothing was filled in. */
  readAsForm: (field: AskedField) => ImmutableJsonValue | undefined = () =>
    undefined,
): ReturnType<typeof askedValues> => {
  const ownBox = ({ kind }: AskedField) =>
    kind !== undefined && kind !== OWN_TEXT;
  const plain = fields.filter((field) => !ownBox(field));
  const taken = askedValues(
    definition,
    plain,
    Object.fromEntries(
      plain.map((field) => [
        field.ask.id,
        askedAnswer({ ...field, now: undefined }, submission),
      ]),
    ),
  );
  if ('says' in taken) return taken;
  return {
    values: {
      ...taken.values,
      ...Object.fromEntries(
        fields.filter(ownBox).flatMap((field) => {
          const value = readAsForm(field);
          return value === undefined ? [] : [[field.fieldId, value]];
        }),
      ),
    },
  };
};
