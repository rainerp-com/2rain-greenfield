import { evaluateRegisteredOperationPrecondition } from '../../../packages/runtime/src/semantic-operation-gateway.js';

/**
 * SMALL-CURES-1 (F): a press that a record as it stands does not allow, in
 * words. The stage is named only where it is what stops the press, and it is
 * the stage of the record that stops it: a line may be stopped by its header.
 */
type Precondition = Parameters<
  typeof evaluateRegisteredOperationPrecondition
>[0];
type Values = Parameters<typeof evaluateRegisteredOperationPrecondition>[1];

/** Of every page: the fields, with the choices of each. */
export type StageFields = ReadonlyMap<
  string,
  {
    readonly options?:
      | readonly { readonly optionId: string; readonly label: string }[]
      | undefined;
  }
>;

/** What stopped it: the rule, and the record as this person reads it. */
export interface StoppedBy {
  readonly values: Values | null | undefined;
  readonly precondition?: Precondition | undefined;
  /** The field of the stage, where the engine said so itself. */
  readonly stageFieldId?: string | undefined;
}

/** The one field that stops it: with another choice in it alone the rule
 * would hold. None where the rule holds, or where it takes more than one. */
function stoppingField(
  { precondition, values }: StoppedBy,
  fields: StageFields,
): string | undefined {
  if (!precondition || !values) return undefined;
  const holds = (image: Values) =>
    evaluateRegisteredOperationPrecondition(precondition, image).outcome ===
    'holds';
  if (holds(values)) return undefined;
  const compared = new Set(
    [...JSON.stringify(precondition).matchAll(/"targetId":"([^"]+)"/gu)].map(
      ([, id]) => id!,
    ),
  );
  const found = [...compared].filter((id) =>
    fields
      .get(id)
      ?.options?.some(({ optionId }) => holds({ ...values, [id]: optionId })),
  );
  return found.length === 1 ? found[0] : undefined;
}

/** `header`: the record a line belongs to, where that is what stops it. */
export function stageStopWords(
  press: string,
  stopped: StoppedBy,
  fields: StageFields,
  header?: { readonly name: string | null; readonly archived: boolean },
): string {
  const cannot = `“${press}” cannot be done`;
  const whose = header
    ? `the record this belongs to${header.name ? `, ${header.name},` : ''}`
    : 'this';
  if (header?.archived)
    return `${cannot}: ${whose} is archived. Nothing was changed.`;
  const field = stopped.stageFieldId ?? stoppingField(stopped, fields);
  const value = field && stopped.values?.[field];
  const stage =
    field &&
    fields.get(field)?.options?.find(({ optionId }) => optionId === value)
      ?.label;
  return stage
    ? `${cannot} while ${whose} is “${stage}”. Nothing was changed.`
    : `${cannot} with ${whose} as it stands now. Nothing was changed.`;
}
