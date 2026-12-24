/**
 * LOST-UNIT-1B: the fields an action asks for, on the page. A button that asks
 * opens them first; what was typed goes with the action as its arguments, and
 * a refusal shows them again, so a wrong day is put right where it was read.
 */
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { ImmutableJsonValue } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml } from './html.js';

/** Posted by this form: a blank field is then an answer, not a missing one. */
export const MOVE_ASKED = 'moveAsked';
type Submission = Readonly<Record<string, string | undefined>>;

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
const nameOf = ({ fieldId }: AskedField) => `value:${fieldId}`;

/** Whether the press came with them, from this form or any other. */
export const wasAsked = (
  fields: readonly AskedField[],
  submission: Submission,
): boolean =>
  submission[MOVE_ASKED] === 'yes' ||
  fields.some((field) => submission[nameOf(field)] !== undefined);

/** What was typed, as the action takes it; a blank one is left out. */
export function askedArguments(
  fields: readonly AskedField[],
  submission: Submission,
): Readonly<Record<string, ImmutableJsonValue>> {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const typed = (submission[nameOf(field)] ?? '').trim();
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

function control(field: AskedField, value: string): string {
  const name = ` name="${escapeHtml(nameOf(field))}"`;
  const choices =
    field.kind === 'booleanFieldType'
      ? [
          { id: 'true', label: 'Yes' },
          { id: 'false', label: 'No' },
        ]
      : field.options;
  if (field.kind === 'booleanFieldType' || field.kind === 'enumFieldType')
    return `<select${name}><option value=""></option>${choices.map(({ id, label }) => `<option value="${escapeHtml(id)}"${id === value ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select>`;
  return `<input${name} type="${field.kind === 'dateFieldType' ? 'date' : 'text'}" value="${escapeHtml(value)}" autocomplete="off">`;
}

/** The form alone: under a refusal, or on a page of its own. */
export function moveQuestions(
  fields: readonly AskedField[],
  operation: { readonly operationId: string; readonly label: string },
  submission: Submission,
  action: string,
): string {
  const hidden = {
    operationId: operation.operationId,
    recordId: submission.recordId ?? '',
    expectedRevision: submission.expectedRevision ?? '',
    idempotencyKey: submission.idempotencyKey ?? '',
    [MOVE_ASKED]: 'yes',
  };
  return `<form method="post" action="${escapeHtml(action)}" data-move-asks>${Object.entries(
    hidden,
  )
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`,
    )
    .join(
      '',
    )}<div class="form-fields">${fields.map((field) => `<div class="form-field"><label><span>${escapeHtml(field.label)}</span>${control(field, submission[nameOf(field)] ?? '')}</label></div>`).join('')}</div><button class="primary-action" type="submit">Review ${escapeHtml(operation.label)}</button><a class="secondary-action" href="${escapeHtml(action)}">Back to record</a></form>`;
}
