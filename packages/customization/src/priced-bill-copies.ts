import {
  billDiscountFits,
  billsPricedLines,
  docgenLineNumberFieldId,
  fieldsBehind,
  ownCurrency,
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

/** Whether one value of a line is worked out from another. */
export function workedOutFrom(def: Def, fieldId: string, from: string) {
  const lines = def.fields.find((f) => f.fieldId === fieldId)?.entity.targetId;
  return (
    lines !== undefined &&
    fieldsBehind(derivedOn(def, lines), fieldId).includes(from)
  );
}

type Loose = Readonly<Record<string, unknown>>;

/** Another amount of a line; `code` when it is always in that currency. */
export interface TakenLineTotal {
  readonly id: string;
  readonly label: string;
  readonly code?: string;
}

/**
 * BILL-TAKEN-1: all the other amounts of a line, typed or calculated, however
 * their currency is declared: what was agreed for the line may stand in any of
 * them. The one list for the form, the assistant, the approver and the check
 * of a change handed over; `comparedAmounts` is the same list at run time.
 * Read from a definition before or after it is normalized.
 */
export function takenLineTotals(
  source: unknown,
  lineEntityId: string,
  priceFieldId: string,
): readonly TakenLineTotal[] {
  const { entities = [], fields = [] } = source as {
    readonly entities?: readonly Loose[];
    readonly fields?: readonly Loose[];
  };
  const amounts =
    (
      entities.find((e) => e.entityId === lineEntityId)?.reportSource as
        | {
            readonly amounts?: readonly {
              readonly fieldId: string;
              readonly currency: unknown;
            }[];
          }
        | undefined
    )?.amounts ?? [];
  const price = amounts.find((a) => a.fieldId === priceFieldId);
  if (!price) return [];
  return amounts.flatMap((a) => {
    const field = fields.find((f) => f.fieldId === a.fieldId);
    if (a.fieldId === priceFieldId || !field || field.lifecycle === 'retired')
      return [];
    const own = ownCurrency(a.currency, price.currency);
    return [
      {
        id: a.fieldId,
        label: String(field.label),
        ...(own && 'code' in own && { code: own.code }),
      },
    ];
  });
}

/** Said beside a total that is always in one currency; empty for others. */
export const fixedTotalWords = (
  totals: readonly TakenLineTotal[],
  named: (total: TakenLineTotal) => string = (t) => t.label,
): string =>
  totals
    .flatMap((t) =>
      t.code
        ? [
            ` ${named(t)} is always in ${t.code}, so it is compared only on a record in ${t.code}.`,
          ]
        : [],
    )
    .join('');

/**
 * BILL-TAKEN-1: what a bill of quantity times price does not bill: the line's
 * other amounts, and a discount one of them takes off that price. For the
 * form, the assistant and the approver; empty when the line has no other.
 */
export function takenAmountWords(
  def: Def,
  priceFieldId: string,
  others: readonly TakenLineTotal[],
  named: (id: string) => string,
): string {
  if (!others.length) return '';
  const totals = others.map((t) => t.id);
  const lines = def.fields.find((f) => f.fieldId === priceFieldId)?.entity
    .targetId;
  const derived = lines === undefined ? [] : derivedOn(def, lines);
  const discounts = [
    ...new Set(
      totals.flatMap((id) =>
        pricingBehind(derived, id).flatMap(pricingFieldIds),
      ),
    ),
  ];
  return (
    billedAmountWords(
      `The quantity taken times ${named(priceFieldId)}`,
      totals.map(named),
    ) +
    (discounts.length
      ? ` ${discounts.map(named).join(' and ')} ${discounts.length > 1 ? 'are' : 'is'} not taken off by this button.`
      : '') +
    fixedTotalWords(others, (t) => named(t.id))
  );
}

/**
 * BILL-TAKEN-1: why a new button that bills what was taken may not go to
 * review: its lines keep another amount and it does not name the line total.
 * Asked of what is drafted now, never of a published design, whose page and
 * press say it instead (`comparedAmounts`).
 */
export function unnamedTakenTotal(
  authored: unknown,
  members: readonly unknown[],
): string | null {
  for (const member of members as readonly {
    readonly kind: string;
    readonly label?: string;
    readonly target?: {
      readonly kind: string;
      readonly lines?: {
        readonly kind?: string;
        readonly relation?: string;
        readonly price?: string;
        readonly total?: string;
      };
    };
  }[]) {
    const lines = member.target?.lines;
    if (
      member.kind !== 'declareDocumentGeneration' ||
      member.target?.kind !== 'bill' ||
      lines?.kind !== 'taken' ||
      lines.total !== undefined
    )
      continue;
    const { relations = [] } = authored as {
      readonly relations?: readonly Loose[];
    };
    const relation = relations.find((r) => r.relationId === lines.relation);
    const table = (relation?.sourceEntity as { targetId?: string } | undefined)
      ?.targetId;
    const totals = takenLineTotals(
      authored,
      String(table),
      String(lines.price),
    );
    if (totals.length)
      return `${String(member.label)} bills a quantity times a price, but its lines also keep ${totals.map((t) => t.label).join(' and ')}. Choose which of them is the line total, so that a line agreed at another amount is named before it is billed.`;
  }
  return null;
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
