/**
 * STANDING-YES-1A: what an act of a design asks of whoever does it (the fields
 * its move stores with it), as asks of the general form, and back again. It goes
 * by the kind of each field and knows no act, field or record type by name.
 */
import {
  askedHere,
  type AskedKind,
} from '../../canonical-model/src/asked-fields.js';
import { mustFillOf } from '../../canonical-model/src/move-condition.js';
import type { StepAsk } from '../../canonical-model/src/step-catalog.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  askedLinksOf,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { fieldLabel, optionLabel } from './page-labels.js';
import type { StepAnswers, StepChoice } from './step-engines.js';

type Field = NonNullable<
  RegisteredOperationDefinition['inputContract']
>['fields'][number];
type Values = Readonly<Record<string, ImmutableJsonValue>>;

/** The fields that a move asks for; an edit says its own, and nobody is asked. */
export const askedFields = (
  definition: RegisteredOperationDefinition | undefined,
): readonly Field[] =>
  definition?.effect.kind === 'transitionStateEffect'
    ? (definition.inputContract?.fields ?? [])
    : [];

export interface ActAsk {
  readonly fieldId: string;
  readonly ask: StepAsk;
  readonly choices?: readonly StepChoice[];
}
const words = (id: string) =>
  id
    .replace(/^.*:[a-z_]+\./u, '')
    .replace(/^custom_/u, '')
    .replaceAll('_', ' ');
const TYPE: Readonly<Record<AskedKind, StepAsk['type']>> = {
  textFieldType: 'text',
  enumFieldType: 'choice',
  booleanFieldType: 'yesNo',
  dateFieldType: 'day',
  // Above nothing is not asked of it: a reading of 0 is an answer.
  exactDecimalFieldType: 'text',
  integerFieldType: 'text',
};

/** In the order of their names. `null`: one of them has no box here. */
export function actAsks(
  view: RequestRuntimeView,
  definition: RegisteredOperationDefinition | undefined,
): readonly ActAsk[] | null {
  const found: ActAsk[] = [];
  // CHANGE-ACT: a link that has to be filled in is filled in on the record.
  if (
    askedLinksOf(definition?.effect).some(
      ({ otherwise }) => otherwise === 'refuse',
    )
  )
    return null;
  const must = mustFillOf(definition?.effect);
  for (const field of askedFields(definition)) {
    const { allowedTexts, bounds, enumOptionIds, fieldId, fieldKind } = field;
    if (!askedHere(fieldKind)) return null;
    const choices = allowedTexts
      ? allowedTexts.map((text) => ({ id: text, label: text }))
      : fieldKind === 'enumFieldType'
        ? enumOptionIds.map((id) => ({
            id,
            label: optionLabel(view, id) ?? words(id),
          }))
        : undefined;
    found.push({
      fieldId,
      ask: {
        id: '',
        label: fieldLabel(view, fieldId) ?? words(fieldId),
        type: allowedTexts ? 'choice' : TYPE[fieldKind],
        required: field.required || must.has(fieldId),
        starts: 'empty',
        ...(bounds.maximumLength !== null && {
          maximumLength: bounds.maximumLength,
        }),
      },
      ...(choices && { choices }),
    });
  }
  return found
    .sort((a, b) => (a.ask.label < b.ask.label ? -1 : 1))
    .map((one, at) => ({
      ...one,
      ask: { ...one.ask, id: `value${String(at + 1)}` },
    }));
}

/** More than the figures, the zeros, the sign and the point of any number here. */
const LONGEST_NUMBER = 80;

/** What was filled in, as the act takes it; or what is wrong with it. What was
 * left empty is not sent: it stays as the record has it. */
export function askedValues(
  definition: RegisteredOperationDefinition | undefined,
  asks: readonly ActAsk[],
  answers: StepAnswers,
):
  { readonly values: Values } | { readonly at: string; readonly says: string } {
  const values: Record<string, ImmutableJsonValue> = {};
  const fields = new Map(
    askedFields(definition).map((one) => [one.fieldId, one] as const),
  );
  for (const { ask, choices, fieldId } of asks) {
    const said = answers[ask.id]?.trim() ?? '';
    if (!said) continue;
    const wrong = (says: string) => ({ at: ask.id, says });
    const { bounds, fieldKind } = fields.get(fieldId)!;
    if (choices && !choices.some(({ id }) => id === said))
      return wrong(`Choose “${ask.label}” from the list.`);
    if (fieldKind === 'booleanFieldType') values[fieldId] = said === 'yes';
    else if (
      fieldKind === 'exactDecimalFieldType' ||
      fieldKind === 'integerFieldType'
    ) {
      const scale = fieldKind === 'integerFieldType' ? 0 : (bounds.scale ?? 0);
      // A form may be long and a number never is: what is longer than any number
      // is refused before anything looks for one in it.
      const parts =
        said.length > LONGEST_NUMBER
          ? null
          : /^(-?)(\d+)(?:\.(\d*))?$/u.exec(said);
      const [, minus = '', given = '', places = ''] = parts ?? [];
      const whole = given.replace(/^0+(?=\d)/u, '');
      const rest = places.replace(/0+$/u, '');
      const digits = (bounds.precision ?? 38) - scale;
      if (
        !parts ||
        rest.length > scale ||
        (whole !== '0' && whole.length > digits)
      )
        return wrong(
          scale
            ? `“${ask.label}” is a number with at most ${String(digits)} figures before the point and ${String(scale)} after it, for example 12.5.`
            : `“${ask.label}” is a whole number.`,
        );
      // As the act takes a number: without what says nothing.
      const exact = `${whole}${rest && `.${rest}`}`;
      values[fieldId] = `${/[1-9]/u.test(exact) ? minus : ''}${exact}`;
    } else values[fieldId] = said;
  }
  return { values };
}
