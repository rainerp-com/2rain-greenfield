import {
  billDiscountFits,
  billsPricedLines,
  docgenLineNumberFieldId,
  fieldsBehind,
  pricedOperandIds,
  pricingBehind,
  pricingFieldIds,
  type LinePricing,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';

/**
 * PRICED-SUPPLY-1: what a Bill button copies onto a document whose line
 * amount is priced by rules, for the one catalog the Customize form and the
 * AI drafter share. The quantity and price are filled from the one source
 * field with the same name (none, or two, are left out, and the binder then
 * refuses the mapping). Which discount of the source line goes into a
 * discount field of the document is never worked out: `discountChoices` lists
 * what fits, and the owner chooses. What the press then bills is checked
 * against the amount the owner named (`billedAmountDiffers`).
 */
type Def = VersionedNormalizedApplicationPackage;
interface Copy {
  readonly from: string;
  readonly to: string;
}
interface Derived {
  readonly entityId: string;
  readonly fieldId: string;
  readonly expression: Parameters<typeof fieldsBehind>[0][number]['expression'];
  readonly pricing?: LinePricing | undefined;
}

const derivedOn = (def: Def, entityId: string): readonly Derived[] =>
  (
    (def as { derivedDecimals?: readonly Derived[] }).derivedDecimals ?? []
  ).filter((d) => d.entityId === entityId);
const sameName = (a: string, b: string) => {
  const key = (label: string) =>
    label.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return key(a) === key(b);
};
const liveOn = (def: Def, entityId: string) =>
  def.fields.filter(
    (f) => f.lifecycle !== 'retired' && f.entity.targetId === entityId,
  );

/** The quantity and price copies of a priced mapping, by equal name. */
export function pricedBillCopies(
  def: Def,
  sourceLines: string,
  documentLines: string,
): readonly Copy[] {
  const operands = pricedOperandIds(def, documentLines);
  const discounts = new Set(
    derivedOn(def, documentLines).flatMap((d) =>
      pricingFieldIds(d.pricing ?? {}),
    ),
  );
  const own = liveOn(def, sourceLines);
  return liveOn(def, documentLines)
    .filter((f) => operands.has(f.fieldId) && !discounts.has(f.fieldId))
    .flatMap((to) => {
      const from = own.filter((f) => sameName(f.label, to.label));
      return from.length === 1
        ? [{ from: from[0]!.fieldId as string, to: to.fieldId as string }]
        : [];
    });
}

/** One discount field of the billed document, and what may fill it. */
export interface DiscountChoice {
  readonly into: string;
  readonly intoLabel: string;
  readonly from: readonly { readonly id: string; readonly label: string }[];
  /** The only candidate, when it has the same name; it is said, not silent. */
  readonly preselected?: string;
}

/**
 * The discounts of a source line the owner chooses from, for each discount
 * field of the document: every value of the line that fits it and is not
 * already its quantity, price or billed amount. A calculated value is listed
 * only when it has the field's name or is a discount in one of the line's own
 * rules. Nothing is preselected with two candidates, or with another name.
 */
export function discountChoices(
  def: Def,
  sourceLines: string,
  sourceAmount: string,
  documentLines: string,
  copy: readonly Copy[],
): readonly DiscountChoice[] {
  if (def.languageVersion !== 'v6') return [];
  const pricing = derivedOn(def, documentLines).find((d) => d.pricing)?.pricing;
  if (!pricing || !copy.length) return [];
  const source = derivedOn(def, sourceLines);
  const known = new Set(
    source.flatMap((d) => pricingFieldIds(d.pricing ?? {})),
  );
  const used = new Set<string>([
    sourceAmount,
    docgenLineNumberFieldId(sourceLines),
    ...copy.map((m) => m.from),
  ]);
  return pricingFieldIds(pricing).flatMap((into) => {
    const to = def.fields.find((f) => f.fieldId === into);
    if (!to) return [];
    const from = liveOn(def, sourceLines).filter(
      (f) =>
        !used.has(f.fieldId) &&
        (known.has(f.fieldId) ||
          sameName(f.label, to.label) ||
          !source.some((d) => d.fieldId === f.fieldId)) &&
        billDiscountFits(def, sourceAmount, f as never, to as never),
    );
    const [only] = from;
    return [
      {
        into: into as string,
        intoLabel: to.label,
        from: from.map((f) => ({ id: f.fieldId as string, label: f.label })),
        ...(from.length === 1 &&
          sameName(only!.label, to.label) && {
            preselected: only!.fieldId as string,
          }),
      },
    ];
  });
}

/** The amount named is itself a discount of the line, so it is never billed. */
export function isDiscount(
  def: Def,
  sourceLines: string,
  sourceAmount: string,
  documentLines: string,
): boolean {
  const label = (id: string) =>
    def.fields.find((f) => f.fieldId === id)?.label ?? '';
  const rules = (entityId: string) =>
    derivedOn(def, entityId).flatMap((d) => pricingFieldIds(d.pricing ?? {}));
  return (
    rules(sourceLines).includes(sourceAmount) ||
    rules(documentLines).some((id) => sameName(label(id), label(sourceAmount)))
  );
}

/**
 * The other amounts of a line that are worked out from the billed one, or
 * that it is worked out from (Amount and Net): the form and the approver's
 * text say which of them is billed. Field IDs, in the line's own order.
 */
export function otherAmounts(
  def: Def,
  amountFieldId: string,
): readonly string[] {
  const lines = def.fields.find((f) => f.fieldId === amountFieldId)?.entity
    .targetId;
  if (lines === undefined) return [];
  const derived = derivedOn(def, lines);
  const own = derived.find((d) => d.fieldId === amountFieldId);
  const amounts = new Set(
    (
      def.entities.find((e) => e.entityId === lines) as
        | {
            reportSource?: { amounts?: readonly { fieldId: string }[] };
          }
        | undefined
    )?.reportSource?.amounts?.map((a) => a.fieldId),
  );
  // An entered amount behind it is another total of the line only when it is
  // read on its own; a unit price is one part of it.
  const direct =
    own?.expression.kind === 'field' ? String(own.expression.fieldId) : '';
  const behind = fieldsBehind(derived, amountFieldId).filter(
    (id) => id === direct || derived.some((d) => d.fieldId === id),
  );
  return liveOn(def, lines)
    .filter(
      (f) =>
        f.fieldId !== amountFieldId &&
        (f.fieldType.kind === 'moneyFieldType' || amounts.has(f.fieldId)) &&
        (behind.includes(f.fieldId) ||
          fieldsBehind(derived, f.fieldId).includes(amountFieldId)),
    )
    .map((f) => f.fieldId as string);
}

/** Which of a line's amounts is billed, in one sentence; empty for one. */
export function billedAmountWords(
  amount: string,
  others: readonly string[],
): string {
  return others.length
    ? `${amount} is the amount that is billed. ${others.join(' and ')} on the same line ${others.length > 1 ? 'are other amounts' : 'is another amount'} and can differ; ${others.length > 1 ? 'they are' : 'it is'} not billed.`
    : '';
}

/**
 * The discounts a billed amount is known to be before: it is calculated
 * without them, or the line works out another amount from it by taking them
 * off. A typed amount alone tells nothing, so nothing is said of it.
 */
export function beforeDiscountWords(
  def: Def,
  amountFieldId: string,
  discounts: readonly DiscountChoice[],
): string {
  const amount = def.fields.find((f) => f.fieldId === amountFieldId);
  if (!amount) return '';
  const derived = derivedOn(def, amount.entity.targetId);
  const calculated = derived.some((d) => d.fieldId === amountFieldId);
  const rules = pricingBehind(derived, amountFieldId).flatMap(pricingFieldIds);
  const behind = [...fieldsBehind(derived, amountFieldId), ...rules];
  const takenOff = derived
    .filter((d) => fieldsBehind(derived, d.fieldId).includes(amountFieldId))
    .flatMap((d) => pricingFieldIds(d.pricing ?? {}));
  const known = derived.flatMap((d) => pricingFieldIds(d.pricing ?? {}));
  const names = new Set(
    discounts.flatMap((choice) =>
      choice.from
        .filter(
          (f) =>
            !behind.includes(f.id) &&
            (takenOff.includes(f.id) ||
              (calculated &&
                (known.includes(f.id) || sameName(f.label, choice.intoLabel)))),
        )
        .map((f) => f.label),
    ),
  );
  return names.size
    ? `${amount.label} is the amount before ${[...names].join(', ')}: a line is not billed when such a discount is copied. To bill after the discount, choose an amount after the discount${rules.length ? '' : ', such as Net'}.`
    : '';
}

/**
 * The discount pairs of a priced button as they are stored: each discount
 * field of the document with the source field that fills it, or none. Null
 * when the button does not price lines.
 */
export function chosenDiscounts(
  def: Def,
  copy: readonly Copy[] | undefined,
): readonly { readonly into: string; readonly from?: string }[] | null {
  if (!billsPricedLines(def, { lines: { copy } })) return null;
  const copied = new Map((copy ?? []).map((m) => [m.to, m.from]));
  const rules = (
    (def as { derivedDecimals?: readonly Derived[] }).derivedDecimals ?? []
  ).find(
    (d) =>
      d.pricing &&
      [...pricedOperandIds(def, d.entityId)].some((id) => copied.has(id)),
  )?.pricing;
  return pricingFieldIds(rules ?? {}).map((into) => {
    const from = copied.get(into);
    return { into, ...(from !== undefined && { from }) };
  });
}
