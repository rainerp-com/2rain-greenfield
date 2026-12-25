import { z } from 'zod';

/**
 * LOOKUP-KEEP-1: the second kind of a resolved value (`resolvedValues`). A
 * field starts as the value of a field of a linked record, may be typed over,
 * and then stays. It is looked up on the server, by the same function as a
 * price from a price list, whoever writes the record.
 *
 * - `otherwise`: what it starts as when the linked record gives nothing: a
 *   field through another link, or a fixed amount.
 * - `bands`: a mark-up from the owner's own table. The row with the smallest
 *   "up to" that is not below the source applies; a row without one is for
 *   everything above.
 * - `atLeastFieldId`: another field of the same linked record; the higher of
 *   the two is taken.
 *
 * `referenceValueFieldId` keeps what was looked up and `basisFieldId` where
 * it came from, in words. Only the server writes either.
 */
export const STARTING_VALUE_KIND = 'start' as const;

const DECIMAL = z.string().regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u);

const NAME = z.string().min(1).max(180);

function shared(id: z.ZodType<string>) {
  return {
    kind: z.literal(STARTING_VALUE_KIND),
    fieldId: id,
    relationId: id,
    sourceFieldId: id,
    otherwise: z
      .discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('linked'),
          relationId: id,
          fieldId: id,
        }),
        z.strictObject({ kind: z.literal('fixed'), value: DECIMAL }),
      ])
      .optional(),
    bands: z
      .strictObject({ entityId: id, upToFieldId: id, percentFieldId: id })
      .optional(),
    atLeastFieldId: id.optional(),
    basisFieldId: id,
    referenceValueFieldId: id,
    /** The words of the evidence, as the owner's labels read when it was set. */
    names: z.strictObject({
      source: NAME,
      otherwise: NAME.optional(),
      bands: NAME.optional(),
      upTo: NAME.optional(),
      atLeast: NAME.optional(),
    }),
  };
}

export function startingValueSchemas(id: z.ZodType<string>) {
  const declared = z.strictObject({
    ...shared(id),
    schemaVersion: z.literal('v6'),
    entityId: id,
  });
  const compiled = z.strictObject({
    ...shared(id),
    /** Absent when the value is copied as it is (text, a date, a yes/no). */
    decimal: z
      .strictObject({
        precision: z.int().min(1).max(38),
        scale: z.int().min(0).max(36),
      })
      .optional(),
  });
  return { declared, compiled };
}

export type CompiledStartingValue = z.infer<
  ReturnType<typeof startingValueSchemas>['compiled']
>;
export type StartingValueDeclaration = z.infer<
  ReturnType<typeof startingValueSchemas>['declared']
>;

/** Whether a resolved value starts from a linked record (or is a price). */
export function isStartingValue<T extends object>(
  rule: T,
): rule is Extract<T, { kind: typeof STARTING_VALUE_KIND }> {
  return (rule as { kind?: unknown }).kind === STARTING_VALUE_KIND;
}

/** The resolved values that are looked up in dated or ranked price lists. */
export function pricedValues<T extends object>(
  rules: readonly T[] | undefined,
): readonly Exclude<T, { kind: typeof STARTING_VALUE_KIND }>[] {
  return (rules ?? []).filter(
    (rule): rule is Exclude<T, { kind: typeof STARTING_VALUE_KIND }> =>
      !isStartingValue(rule),
  );
}

/** The other ones. */
export function startingValues<T extends object>(
  rules: readonly T[] | undefined,
): readonly Extract<T, { kind: typeof STARTING_VALUE_KIND }>[] {
  return (rules ?? []).filter(isStartingValue);
}

/** Every field of another record a starting value reads. */
export function startingValueReads(rule: {
  readonly sourceFieldId: string;
  readonly otherwise?: CompiledStartingValue['otherwise'];
  readonly bands?: CompiledStartingValue['bands'];
  readonly atLeastFieldId?: string | undefined;
}): readonly string[] {
  return [
    rule.sourceFieldId,
    ...(rule.otherwise?.kind === 'linked' ? [rule.otherwise.fieldId] : []),
    ...(rule.bands ? [rule.bands.upToFieldId, rule.bands.percentFieldId] : []),
    ...(rule.atLeastFieldId ? [rule.atLeastFieldId] : []),
  ];
}

/**
 * READ-SCOPE-1: the fields whose value it may take over as it is, with no
 * mark-up between: whoever sees the value may see theirs.
 */
export function startingValueCopies(
  rule: Parameters<typeof startingValueReads>[0],
): readonly string[] {
  return [
    ...(rule.bands ? [] : [rule.sourceFieldId]),
    ...(rule.otherwise?.kind === 'linked' ? [rule.otherwise.fieldId] : []),
    ...(rule.atLeastFieldId ? [rule.atLeastFieldId] : []),
  ];
}

/** The fields the server writes for it: the value itself and its evidence. */
export function startingValueFields(rule: {
  readonly fieldId: string;
  readonly basisFieldId: string;
  readonly referenceValueFieldId: string;
}): readonly string[] {
  return [rule.fieldId, rule.basisFieldId, rule.referenceValueFieldId];
}

export const STARTING_VALUE_OPERATION_READER = 211;
export function declaresStartingValues(definition: unknown): boolean {
  const rules = (definition as { resolvedValues?: unknown } | null)
    ?.resolvedValues;
  return Array.isArray(rules) && rules.some((rule) => isStartingValue(rule));
}
