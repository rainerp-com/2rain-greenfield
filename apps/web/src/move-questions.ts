/**
 * LOST-UNIT-1B: the fields an action asks for, read and taken; the page itself
 * is SurfaceRuntime's (`moveQuestions`). A button that asks opens them first; what was typed goes with the action as its arguments, and
 * a refusal shows them again, so a wrong day is put right where it was read.
 */
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { ImmutableJsonValue } from '../../../packages/runtime/src/request-runtime-view.js';

/** Posted by this form: a blank field is then an answer, not a missing one. */
export const MOVE_ASKED = 'moveAsked';
export type AskedSubmission = Readonly<Record<string, string | undefined>>;

export interface AskedField {
  readonly fieldId: string;
  readonly label: string;
  readonly kind: string;
  readonly options: readonly { readonly id: string; readonly label: string }[];
}
const KINDS = new Set([
  'dateFieldType',
  'textFieldType',
  'booleanFieldType',
  'enumFieldType',
]);

/** What this button asks; null when a page of its own asks it, or nothing. */
export function askedFields(
  view: Pick<RequestRuntimeView, 'projections'>,
  fields:
    | readonly { readonly fieldId: string; readonly kind: string }[]
    | null
    | undefined,
  labelOf: (fieldId: string) => string,
): readonly AskedField[] | null {
  if (!fields?.length || fields.some(({ kind }) => !KINDS.has(kind)))
    return null;
  const { surfaces = [] } = view.projections.surface.payload as {
    readonly surfaces?: readonly {
      readonly fields?: readonly {
        readonly fieldId: string;
        readonly options?: readonly {
          readonly optionId: string;
          readonly label: string;
        }[];
      }[];
    }[];
  };
  const shown = surfaces.flatMap((surface) => surface.fields ?? []);
  return fields.map(({ fieldId, kind }) => {
    const field = shown.find((one) => one.fieldId === fieldId);
    return {
      fieldId,
      kind,
      label: labelOf(fieldId),
      options: (field?.options ?? []).map(({ optionId, label }) => ({
        id: optionId,
        label,
      })),
    };
  });
}
export const askedName = ({ fieldId }: AskedField) => `value:${fieldId}`;

/** Whether the press came with them, from this form or any other. */
export const wasAsked = (
  fields: readonly AskedField[],
  submission: AskedSubmission,
): boolean =>
  submission[MOVE_ASKED] === 'yes' ||
  fields.some((field) => submission[askedName(field)] !== undefined);

/** What was typed, as the action takes it; a blank one is left out. */
export function askedArguments(
  fields: readonly AskedField[],
  submission: AskedSubmission,
): Readonly<Record<string, ImmutableJsonValue>> {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const typed = (submission[askedName(field)] ?? '').trim();
      return typed === ''
        ? []
        : [
            [
              field.fieldId,
              field.kind === 'booleanFieldType' ? typed === 'true' : typed,
            ],
          ];
    }),
  );
}
