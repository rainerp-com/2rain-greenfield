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
import { approvalFieldWords } from '../../runtime/src/approval-card.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  askedLinksOf,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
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
const NUMBERS: ReadonlySet<string> = new Set([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
/** The unit of a quantity and the one currency of an amount, where the design
 * says it: a number alone could be meant in another. */
const measuredIn = (
  view: Pick<RequestRuntimeView, 'projections'>,
  fieldId: string,
): string => {
  const { logicalFieldBindings = [] } = view.projections.surface.payload as {
    readonly logicalFieldBindings?: readonly {
      readonly fieldId: string;
      readonly currency?: { readonly currencyCode?: string };
      readonly unit?: { readonly label: string };
    }[];
  };
  const { currency, unit } =
    logicalFieldBindings.find((one) => one.fieldId === fieldId) ?? {};
  const said =
    unit?.label ??
    (currency && (currency.currencyCode ?? 'in the currency of the record'));
  return said ? ` (${said})` : '';
};
const TYPE: Readonly<Record<AskedKind, StepAsk['type']>> = {
  textFieldType: 'text',
  enumFieldType: 'choice',
  booleanFieldType: 'yesNo',
  dateFieldType: 'day',
  // Above nothing is not asked of it: a reading of 0 is an answer.
  exactDecimalFieldType: 'text',
  integerFieldType: 'text',
  moneyFieldType: 'text',
  quantityFieldType: 'text',
};

/** In the order the company gave them. `null`: one of them has no box here. */
export function actAsks(
  view: Pick<RequestRuntimeView, 'projections'>,
  definition: RegisteredOperationDefinition | undefined,
): readonly ActAsk[] | null {
  // CHANGE-ACT: a link that has to be filled in is filled in on the record.
  if (
    askedLinksOf(definition?.effect).some(
      ({ otherwise }) => otherwise === 'refuse',
    )
  )
    return null;
  return (
    fieldAsks(view, definition)?.map(({ kind: _kind, ...ask }) => {
      void _kind;
      return ask;
    }) ?? null
  );
}

/** The fields alone, each with its kind. `also`: kinds for which whoever asks has
 * a box of its own. */
export function fieldAsks(
  view: Pick<RequestRuntimeView, 'projections'>,
  definition: RegisteredOperationDefinition | undefined,
  also: ReadonlySet<string> = new Set(),
): readonly (ActAsk & { readonly kind: string })[] | null {
  const found: (ActAsk & { readonly kind: string })[] = [];
  const must = mustFillOf(definition?.effect);
  // What the pages call a field and each of its choices.
  const words = approvalFieldWords(view as never);
  for (const field of askedFields(definition)) {
    const { allowedTexts, bounds, enumOptionIds, fieldId, fieldKind } = field;
    const here = askedHere(fieldKind);
    if (!here && !also.has(fieldKind)) return null;
    const choices = allowedTexts
      ? allowedTexts.map((text) => ({ id: text, label: text }))
      : fieldKind === 'enumFieldType'
        ? enumOptionIds.map((id) => ({
            id,
            label: words(id),
          }))
        : undefined;
    found.push({
      fieldId,
      kind: fieldKind,
      ask: {
        id: '',
        label: `${words(fieldId)}${measuredIn(view, fieldId)}`,
        type: allowedTexts ? 'choice' : here ? TYPE[fieldKind] : 'text',
        required: field.required || must.has(fieldId),
        starts: 'empty',
        ...(bounds.maximumLength !== null && {
          maximumLength: bounds.maximumLength,
        }),
      },
      ...(choices && { choices }),
    });
  }
  return found.map((one, at) => ({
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
    else if (NUMBERS.has(fieldKind)) {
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
