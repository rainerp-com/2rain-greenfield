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
 * - MARKUP-1: without a `relationId` the source stands on the record itself (a
 *   cost on the line), and then a mark-up is owed. `percent` is a mark-up
 *   without a table: so many percent on top, or off.
 *
 * - PRICE-LIST-ANY-1: `prices` makes the source a price: `relationId` is then
 *   the link to the item, `sourceFieldId` the price on a row of the lists.
 *
 * `referenceValueFieldId` keeps what was looked up and `basisFieldId` where
 * it came from, in words. Only the server writes either.
 *
 * LINK-START-1: `fieldId` may be a link of the record, and a source the link
 * of the linked record that points to the same record type. `through` is one
 * link further on; `next` are the places that are asked, in order, after the
 * first and before `otherwise`. What is no number has no
 * `referenceValueFieldId`: whether a person chose it stands in the words.
 *
 * CHOICE-MEMORY-1: `remembers` makes the source what was chosen in this very
 * field on earlier records on which the fields in `same` were the same. It has
 * no `relationId`, and `sourceFieldId` is the field itself; `otherwise` and
 * `next` are linked places, asked where nothing was chosen before. The newest
 * choice counts, and what the form shows of it is a proposal.
 *
 * FIRST-GUESS-1: `day` is the date that says when a record was, for those that
 * were brought in from somewhere else; `guess` lets the form propose a value
 * from the words of the record where nothing was chosen before.
 */
export const STARTING_VALUE_KIND = 'start' as const;

const DECIMAL = z.string().regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u);

const NAME = z.string().min(1).max(180);

/** Below -100 % there is nothing left to take off; 0 is no mark-up. */
const PERCENT = z
  .string()
  .regex(/^-?(?:0|[1-9]\d{0,3})(?:\.\d{1,4})?$/u)
  .refine((value) => Number(value) > -100 && Number(value) !== 0);

/** Where a price stands: the price lists of the catalog, with the customers
 * they are for and the item's own price where none gives one; or one record
 * type of the company with a price for an item from a party. */
function priceSource(id: z.ZodType<string>) {
  const range = z.strictObject({ fromFieldId: id, toFieldId: id });
  return z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('lists'),
      /** From a price to its list. */
      relationId: id,
      itemFieldId: id,
      minimumFieldId: id,
      range,
      rankFieldId: id,
      nameFieldId: id,
      currencyFieldId: id,
      match: z
        .array(z.strictObject({ fieldId: id, value: z.string().min(1) }))
        .max(2),
      assignment: z.strictObject({
        /** From "this list is for" to its list. */
        relationId: id,
        partyFieldId: id,
        range,
      }),
      /** The item's own price, by currency. */
      own: z
        .array(z.strictObject({ code: z.string().length(3), fieldId: id }))
        .min(1)
        .max(8),
      /** The company's choice to sell at list prices only. */
      onlyLists: z.strictObject({ entityId: id, fieldId: id }),
    }),
    z.strictObject({
      kind: z.literal('offers'),
      itemRelationId: id,
      partyRelationId: id,
      minimumFieldId: id,
      range,
      currencyFieldId: id,
      /** The party's own number for the item, and its days to deliver. */
      numberFieldId: id,
      daysFieldId: id,
      /** Where there is none: the last price on a line like this one. */
      lastPaid: z.literal(true).optional(),
    }),
  ]);
}
/** A field of the record itself, or of the record its lines belong to. */
const place = (id: z.ZodType<string>) => ({ via: z.array(id).max(1) });

function startingPrices(id: z.ZodType<string>) {
  return {
    source: priceSource(id),
    quantityFieldId: id,
    /** The line's own unit: a price is for one of the item's. */
    unitFieldId: id.optional(),
    /** Whose price it is: a link to a customer or supplier. */
    party: z.strictObject({ ...place(id), relationId: id }),
    /** The day that counts; null: today, by the company's calendar. */
    day: z.strictObject({ ...place(id), fieldId: id }).nullable(),
  };
}

/** CHOICE-MEMORY-1: the source whose rows are what was chosen before. */
export const REMEMBERED_SOURCE = 'northstar.choices:source.remembered';
/** FIRST-GUESS-1: so many fields of a record are told for a guess at most. */
export const MAXIMUM_TOLD = 60;
/** By how many fields a choice is remembered at most. */
export const MAXIMUM_SAME = 4;

/** With the first and the last: four places at most. */
export const MAXIMUM_NEXT_PLACES = 2;

function shared(id: z.ZodType<string>) {
  return {
    kind: z.literal(STARTING_VALUE_KIND),
    fieldId: id,
    relationId: id.optional(),
    through: id.optional(),
    sourceFieldId: id,
    next: z
      .array(
        z.strictObject({
          relationId: id,
          through: id.optional(),
          fieldId: id,
        }),
      )
      .min(1)
      .max(MAXIMUM_NEXT_PLACES)
      .optional(),
    otherwise: z
      .discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('linked'),
          relationId: id,
          through: id.optional(),
          fieldId: id,
        }),
        z.strictObject({ kind: z.literal('fixed'), value: DECIMAL }),
      ])
      .optional(),
    bands: z
      .strictObject({ entityId: id, upToFieldId: id, percentFieldId: id })
      .optional(),
    percent: PERCENT.optional(),
    atLeastFieldId: id.optional(),
    /**
     * LINK-START-1: the form offers it, already chosen, and a person saves it;
     * nothing is filled in without one. For a link that is more than a name.
     */
    suggest: z.literal(true).optional(),
    basisFieldId: id,
    referenceValueFieldId: id.optional(),
    /** The words of the evidence, as the owner's labels read when it was set. */
    names: z.strictObject({
      source: NAME,
      next: z.array(NAME).min(1).max(MAXIMUM_NEXT_PLACES).optional(),
      otherwise: NAME.optional(),
      bands: NAME.optional(),
      upTo: NAME.optional(),
      atLeast: NAME.optional(),
      same: z.array(NAME).min(1).max(MAXIMUM_SAME).optional(),
    }),
  };
}

export function startingValueSchemas(id: z.ZodType<string>) {
  const declared = z.strictObject({
    ...shared(id),
    schemaVersion: z.literal('v6'),
    entityId: id,
    prices: z
      .strictObject({
        ...startingPrices(id),
        /** Of a plain number, which names no currency itself. */
        currency: z.strictObject({ ...place(id), fieldId: id }).optional(),
      })
      .optional(),
    remembers: z
      .strictObject({
        /** Fields or links of the record, or of the record a line stands on. */
        same: z
          .array(z.strictObject({ ...place(id), fieldId: id }))
          .min(1)
          .max(MAXIMUM_SAME),
        /** The stages in which a record does not count. */
        notIn: z.array(id).min(1).max(32).optional(),
        /** A date of the record, or of the record a line stands on. */
        day: z.strictObject({ ...place(id), fieldId: id }).optional(),
        guess: z.literal(true).optional(),
      })
      .optional(),
  });
  const currency = z.union([
    z.strictObject({ code: z.string().length(3) }),
    /** Through these links, from the record itself, to the field. */
    z.strictObject({ via: z.array(id).max(3), fieldId: id }),
  ]);
  const compiled = z.strictObject({
    ...shared(id),
    /** LINK-START-1: every linked place in the order it is asked. */
    places: z
      .array(
        z.strictObject({
          relationId: id,
          /** The link further on, and the record type it is a link of. */
          through: id.optional(),
          viaEntityId: id,
          entityId: id,
          fieldId: id,
          name: NAME,
          /** A choice: which of the target's stands for each of the source's. */
          options: z.record(z.string(), z.string()).optional(),
        }),
      )
      .max(MAXIMUM_NEXT_PLACES + 2)
      .optional(),
    /** CHOICE-MEMORY-1: asked before every place; `places` may then be none. */
    remembers: z
      .strictObject({
        same: z
          .array(
            z.strictObject({
              /** From a line to its record, where the field stands there. */
              via: id.optional(),
              entityId: id,
              fieldId: id,
              name: NAME,
              kind: z.enum(['text', 'link', 'value']),
              /** Of a choice: what each is called; of a link: its type. */
              options: z.record(z.string(), z.string()).optional(),
              linkTo: id.optional(),
            }),
          )
          .min(1)
          .max(MAXIMUM_SAME),
        /** Of a choice or a currency: what can still be chosen, and its name. */
        choices: z.record(z.string(), z.string()).optional(),
        notIn: z
          .strictObject({ fieldId: id, stateIds: z.array(id).min(1).max(32) })
          .optional(),
        day: z
          .strictObject({ via: id.optional(), entityId: id, fieldId: id })
          .optional(),
        /** What may be told for a guess, and what each is called: of the record
         * and of the one a line stands on, nothing that is restricted. */
        guess: z
          .array(
            z.strictObject({
              above: z.literal(true).optional(),
              fieldId: id,
              name: NAME,
              options: z.record(z.string(), z.string()).optional(),
              linkTo: id.optional(),
            }),
          )
          .max(MAXIMUM_TOLD)
          .optional(),
      })
      .optional(),
    /** The record type the link points to, where the field is one. */
    linkTo: id.optional(),
    /** The most characters the field holds, where a place may have more. */
    longest: z.int().min(1).optional(),
    /** Fixed at creation: it is looked up then, and never again. */
    once: z.literal(true).optional(),
    /**
     * MARKUP-1: money whose record names its currency. The value is looked up
     * only when the source and the table are in the currency of the field.
     */
    currencies: z
      .strictObject({
        own: currency,
        source: currency.optional(),
        bands: currency.optional(),
      })
      .optional(),
    prices: z.strictObject({ ...startingPrices(id), currency }).optional(),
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
export type StartingCurrency = NonNullable<
  CompiledStartingValue['currencies']
>['own'];
export type StartingValueDeclaration = z.infer<
  ReturnType<typeof startingValueSchemas>['declared']
>;
export type CompiledMemory = NonNullable<CompiledStartingValue['remembers']>;
export type StartingPrices = NonNullable<CompiledStartingValue['prices']>;
export type DeclaredPrices = NonNullable<StartingValueDeclaration['prices']>;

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

/** What a price tells besides itself: whose list it stands in, from how many
 * and since when, the item's own price, the supplier's number and days. */
const priceReads = (
  prices: Pick<DeclaredPrices, 'source'> | undefined,
): readonly string[] =>
  prices === undefined
    ? []
    : [
        prices.source.minimumFieldId,
        prices.source.range.fromFieldId,
        ...(prices.source.kind === 'lists'
          ? [
              prices.source.nameFieldId,
              prices.source.assignment.partyFieldId,
              ...prices.source.own.map(({ fieldId }) => fieldId),
            ]
          : [prices.source.numberFieldId, prices.source.daysFieldId]),
      ];

/** PRICE-LIST-ANY-1: the fields by which the price a supplier asks is found, and
 * what is told beside it: whoever may not see one of them is told no price. */
export const offerFields = (rule: {
  readonly sourceFieldId: string;
  readonly prices?: Pick<DeclaredPrices, 'source'> | undefined;
}): readonly string[] =>
  rule.prices?.source.kind === 'offers'
    ? [
        rule.sourceFieldId,
        ...priceReads(rule.prices),
        rule.prices.source.range.toFieldId,
        rule.prices.source.currencyFieldId,
        rule.prices.source.itemRelationId,
        rule.prices.source.partyRelationId,
      ]
    : [];

/** Every field of another record a starting value reads. */
export function startingValueReads(rule: {
  readonly sourceFieldId: string;
  readonly next?: CompiledStartingValue['next'];
  readonly otherwise?: CompiledStartingValue['otherwise'];
  readonly bands?: CompiledStartingValue['bands'];
  readonly percent?: string | undefined;
  readonly atLeastFieldId?: string | undefined;
  readonly prices?: Pick<DeclaredPrices, 'source'> | undefined;
  readonly remembers?: object | undefined;
}): readonly string[] {
  return [
    // CHOICE-MEMORY-1: the field itself, on earlier records, is no other field;
    // who may read those is asked of the person at each press.
    ...(rule.remembers ? [] : [rule.sourceFieldId]),
    ...priceReads(rule.prices),
    ...(rule.next ?? []).map(({ fieldId }) => fieldId),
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
    ...(rule.bands || rule.percent !== undefined || rule.remembers
      ? []
      : [rule.sourceFieldId]),
    ...(rule.prices?.source.kind === 'lists'
      ? rule.prices.source.own.map(({ fieldId }) => fieldId)
      : []),
    ...(rule.next ?? []).map(({ fieldId }) => fieldId),
    ...(rule.otherwise?.kind === 'linked' ? [rule.otherwise.fieldId] : []),
    ...(rule.atLeastFieldId ? [rule.atLeastFieldId] : []),
  ];
}

/** The fields the server writes for it: the value itself and its evidence. */
export function startingValueFields(rule: {
  readonly fieldId: string;
  readonly basisFieldId: string;
  readonly referenceValueFieldId?: string | undefined;
}): readonly string[] {
  return [rule.fieldId, ...startingEvidence(rule)];
}

/** What only the server writes for it: where it came from, and what it was. */
export function startingEvidence(rule: {
  readonly basisFieldId: string;
  readonly referenceValueFieldId?: string | undefined;
}): readonly string[] {
  return [
    rule.basisFieldId,
    ...(rule.referenceValueFieldId === undefined
      ? []
      : [rule.referenceValueFieldId]),
  ];
}

/**
 * LINK-START-1: a link, a choice, a text, an address and the like, or a value
 * from several places or from one link further on. An older runtime would leave
 * it empty, read one place only, or not ask whether the writer may read it.
 */
export function startsByPlaces(
  rule: Pick<
    StartingValueDeclaration,
    'referenceValueFieldId' | 'next' | 'through' | 'otherwise' | 'suggest'
  >,
): boolean {
  return (
    rule.referenceValueFieldId === undefined ||
    rule.next !== undefined ||
    rule.through !== undefined ||
    (rule.otherwise?.kind === 'linked' && rule.otherwise.through !== undefined)
  );
}
/**
 * The key of a new record's input that names what a person left empty on
 * purpose: blank means "fill it in". Amounts keep their promise that an empty
 * one is looked up.
 */
export const LEFT_EMPTY_INPUT = 'leftEmpty';
export const mayBeLeftEmpty = (
  contract:
    { readonly resolvedValues?: readonly object[] | undefined } | undefined,
): readonly string[] =>
  (startingValues(contract?.resolvedValues) as readonly CompiledStartingValue[])
    .filter(
      ({ places, referenceValueFieldId }) =>
        places !== undefined && referenceValueFieldId === undefined,
    )
    .map(({ fieldId }) => fieldId);

/**
 * CHOICE-MEMORY-1: the key of a new record's input that says what the form had
 * proposed, by field. A person who saves that very value checked it, also when
 * somebody else corrected the choice in between.
 */
export const PROPOSED_INPUT = 'proposed';
export const mayBeProposed = (
  contract:
    { readonly resolvedValues?: readonly object[] | undefined } | undefined,
): readonly string[] =>
  (startingValues(contract?.resolvedValues) as readonly CompiledStartingValue[])
    .filter(({ remembers }) => remembers !== undefined)
    .map(({ fieldId }) => fieldId);

/** The links the form suggests and nothing fills in. */
export const suggestedStarts = (
  contract:
    { readonly resolvedValues?: readonly object[] | undefined } | undefined,
): readonly CompiledStartingValue[] =>
  (
    startingValues(contract?.resolvedValues) as readonly CompiledStartingValue[]
  ).filter(({ suggest }) => suggest === true);

/** What the form of a new record shows before it is saved: those, and every
 * value that is remembered (CHOICE-MEMORY-1). */
export const proposedStarts = (
  contract:
    { readonly resolvedValues?: readonly object[] | undefined } | undefined,
): readonly CompiledStartingValue[] =>
  (
    startingValues(contract?.resolvedValues) as readonly CompiledStartingValue[]
  ).filter(({ suggest, remembers }) => suggest === true || !!remembers);

export const START_PLACES_OPERATION_READER = 259;
export function declaresStartPlaces(definition: unknown): boolean {
  const rules = (definition as { resolvedValues?: unknown } | null)
    ?.resolvedValues;
  return (
    Array.isArray(rules) &&
    startingValues(rules as StartingValueDeclaration[]).some(startsByPlaces)
  );
}

export const STARTING_VALUE_OPERATION_READER = 211;
export function declaresStartingValues(definition: unknown): boolean {
  const rules = (definition as { resolvedValues?: unknown } | null)
    ?.resolvedValues;
  return Array.isArray(rules) && rules.some((rule) => isStartingValue(rule));
}

/**
 * MARKUP-1: a cost on the record itself, a percentage without a table, or
 * money whose record names its currency. An older runtime would read no source,
 * leave the mark-up out, or take one currency for another.
 */
export const MARKED_UP_OPERATION_READER = 242;
export function declaresMarkedUpValues(definition: unknown): boolean {
  const { resolvedValues, entities } = (definition ?? {}) as {
    readonly resolvedValues?: unknown;
    readonly entities?: readonly {
      readonly reportSource?: {
        readonly amounts?: readonly {
          readonly fieldId: string;
          readonly currency: { readonly kind: string };
        }[];
      };
    }[];
  };
  const starts = Array.isArray(resolvedValues)
    ? startingValues(resolvedValues as StartingValueDeclaration[])
    : [];
  if (!starts.length) return false;
  const named = new Set(
    (entities ?? []).flatMap(({ reportSource }) =>
      (reportSource?.amounts ?? [])
        .filter(({ currency }) => currency.kind === 'stored')
        .map(({ fieldId }) => fieldId),
    ),
  );
  return starts.some(
    (rule) =>
      (rule.relationId === undefined && !rule.remembers) ||
      rule.percent !== undefined ||
      named.has(rule.fieldId) ||
      named.has(rule.sourceFieldId),
  );
}

/**
 * PRICE-LIST-ANY-1: a price of a price list or of a supplier. An older runtime
 * would look for one field of the item and find none.
 */
export const PRICED_START_OPERATION_READER = 258;
export function declaresPricedStarts(definition: unknown): boolean {
  const { resolvedValues, fields } = (definition ?? {}) as {
    readonly resolvedValues?: unknown;
    readonly fields?: unknown;
  };
  return (
    (Array.isArray(resolvedValues) &&
      startingValues(resolvedValues as StartingValueDeclaration[]).some(
        ({ prices }) => prices !== undefined,
      )) ||
    // An older one would show it to whom the price is hidden from.
    (Array.isArray(fields) &&
      fields.some(
        (one: { readonly tellsFieldId?: unknown }) =>
          one.tellsFieldId !== undefined,
      ))
  );
}

/**
 * CHOICE-MEMORY-1: a field that starts from what was chosen before. An older
 * runtime would take the field itself for a cost beside it.
 */
export const CHOICE_MEMORY_OPERATION_READER = 315;
export function declaresChoiceMemory(definition: unknown): boolean {
  const rules = (definition as { resolvedValues?: unknown } | null)
    ?.resolvedValues;
  return (
    Array.isArray(rules) &&
    startingValues(rules as StartingValueDeclaration[]).some(
      ({ remembers }) => remembers !== undefined,
    )
  );
}

/**
 * FIRST-GUESS-1: a guess where nothing was chosen before, or the day of a
 * record that was brought in. An older runtime refuses the words of the rule.
 */
export const FIRST_GUESS_OPERATION_READER = 353;
export function declaresFirstGuess(definition: unknown): boolean {
  const rules = (definition as { resolvedValues?: unknown } | null)
    ?.resolvedValues;
  return (
    Array.isArray(rules) &&
    startingValues(rules as StartingValueDeclaration[]).some(
      ({ remembers }) =>
        remembers?.guess !== undefined || remembers?.day !== undefined,
    )
  );
}
