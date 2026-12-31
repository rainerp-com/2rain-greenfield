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
  /** CHANGE-ACT: it has to be filled in, here or on the record already. */
  readonly must?: true;
  /** CHANGE-ACT: what the record says already; only read for a must. */
  readonly now?: unknown;
  /** CHANGE-ACT: a link: more records than are listed; letters find others. */
  readonly more?: true;
}
/** CHANGE-ACT: the kind of a link that is asked for. */
export const ASKED_LINK = 'link';
/** The kinds with a plain box; any other has the box of a record's own form. */
const PLAIN = new Set([
  'dateFieldType',
  'textFieldType',
  'booleanFieldType',
  'enumFieldType',
]);
export const plainBox = (kind: string) => PLAIN.has(kind);
const KINDS = new Set([
  ...PLAIN,
  'integerFieldType',
  'exactDecimalFieldType',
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
  fields:
    | readonly { readonly fieldId: string; readonly kind: string }[]
    | null
    | undefined,
  labelOf: (fieldId: string) => string,
  /** CHANGE-ACT: what of it has to be filled in. */
  must: ReadonlySet<string> = new Set(),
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
      ...(must.has(fieldId) && { must: true as const }),
      options: (field?.options ?? []).map(({ optionId, label }) => ({
        id: optionId,
        label,
      })),
    };
  });
}
const NUMBERS = new Set(['integerFieldType', 'exactDecimalFieldType']);
/** As an action takes a number: without what says nothing. */
const plainNumber = (typed: string): string => {
  const parts = /^(-?)0*(\d+?)(?:\.(\d*?)0*)?$/u.exec(typed);
  if (!parts) return typed;
  const [, sign, whole = '0', part = ''] = parts;
  const said = part ? `${whole}.${part}` : whole;
  return sign && said !== '0' ? `-${said}` : said;
};
/** CHANGE-ACT: a date with its time and zone (ADR-0087), whatever holds it. */
export const MOMENT = 'moment';
/** CHANGE-ACT: a text that a record's own form shows another box for. */
export const OWN_TEXT = 'ownText';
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

/** What was typed, as the action takes it; a blank one is left out. */
export function askedArguments(
  fields: readonly AskedField[],
  submission: AskedSubmission,
  /** CHANGE-ACT: how the box of a record's own form is read, for a kind that has
   * no plain one; undefined: nothing was filled in. */
  readAsForm: (field: AskedField) => ImmutableJsonValue | undefined = () =>
    undefined,
): Readonly<Record<string, ImmutableJsonValue>> {
  return Object.fromEntries(
    fields.flatMap((field) => {
      if (
        field.kind === 'dateTimeFieldType' ||
        field.kind === 'addressFieldType' ||
        field.kind === MOMENT
      ) {
        const value = readAsForm(field);
        return value === undefined ? [] : [[field.fieldId, value]];
      }
      const typed = (submission[askedName(field)] ?? '').trim();
      return typed === ''
        ? []
        : [
            [
              field.fieldId,
              field.kind === 'booleanFieldType'
                ? typed === 'true'
                : NUMBERS.has(field.kind)
                  ? plainNumber(typed)
                  : typed,
            ],
          ];
    }),
  );
}
