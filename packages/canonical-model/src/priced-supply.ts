import {
  PRICED_LINES_NOT_SUPPLIED,
  pricedLineEntities,
  pricingFieldIds,
  type LinePricing,
} from './line-pricing.js';
import {
  canonicalDecimalText,
  derivedOperandIds,
  evaluateDerivedField,
  exactOf,
  termHeaderReads,
  type CompiledDerivedField,
} from './line-totals.js';
import type { DerivedDecimalDeclaration } from './line-totals-schema.js';
import { quantityEntriesFor } from './quantity-entry.js';
import type {
  ReportCurrencyBinding,
  VersionedNormalizedApplicationPackage,
} from './schemas.js';

/**
 * PRICED-SUPPLY-1: Bill onto a document whose line amount is priced by rules
 * (line-pricing.ts). The press copies what the price is made of (quantity,
 * unit price, no charge, percent off, amount off) onto the billed line and
 * runs the document's OWN rules once, exactly as a typed line does, so what
 * is stored is what posts and the discount stays readable on the line.
 *
 * The amount the button names on the source line is the check that a
 * discount is taken once: a source amount that is itself priced is after its
 * discount and must equal the document's result; any other source amount is
 * before discount and must equal the document's gross. A difference refuses
 * the line by name; it is never billed at either figure. The check cannot see
 * a discount the source keeps in a field nobody named: the binder refuses a
 * button that leaves out a discount the source line's own rules put on what
 * it bills (`billedPricing`, `discountsNotCopied`), and the preview says what stays blank.
 *
 * Tax on a discount is the owner's decision and is not made here: a line with
 * a discount is refused on a taxed document (`DISCOUNT_ON_TAXED_BILL`).
 *
 * Surface reader rung: an earlier runtime would write the undiscounted source
 * amount onto a priced line. Provisional number (integration renumbers).
 */
export const DOCGEN_PRICED_SURFACE_READER = 121;

export const DISCOUNT_ON_TAXED_BILL =
  'has a discount, and how tax applies to a discount is not decided yet; remove the discount or bill it on a document without tax.';

type Def = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = Def['fields'][number];

const derivationsOf = (
  def: VersionedNormalizedApplicationPackage,
  entityId: string,
): readonly DerivedDecimalDeclaration[] =>
  (
    (def as { derivedDecimals?: readonly DerivedDecimalDeclaration[] })
      .derivedDecimals ?? []
  ).filter((d) => d.entityId === entityId);

interface Derivation {
  readonly fieldId: string;
  readonly expression: DerivedDecimalDeclaration['expression'];
  readonly pricing?: LinePricing | undefined;
}

/** The pricing rules behind one value of a line, through the values it reads. */
export function pricingBehind(
  derived: readonly Derivation[],
  fieldId: string,
  seen: ReadonlySet<string> = new Set(),
): readonly LinePricing[] {
  const own = derived.find((d) => d.fieldId === fieldId);
  if (!own || seen.has(fieldId)) return [];
  const next = new Set([...seen, fieldId]);
  return [
    ...(own.pricing ? [own.pricing] : []),
    ...[...derivedOperandIds(own.expression)].flatMap((id) =>
      pricingBehind(derived, id, next),
    ),
  ];
}

/** The entered fields one value of a line is computed from. */
function enteredBehind(
  derived: readonly Derivation[],
  fieldId: string,
  seen: ReadonlySet<string> = new Set(),
): readonly string[] {
  const own = derived.find((d) => d.fieldId === fieldId);
  if (!own || seen.has(fieldId)) return own ? [] : [fieldId];
  const next = new Set([...seen, fieldId]);
  return [
    ...new Set(
      [...derivedOperandIds(own.expression)].flatMap((id) =>
        enteredBehind(derived, id, next),
      ),
    ),
  ];
}

/** The fields a priced document line computes from, which Bill may fill. */
export function pricedOperandIds(
  def: VersionedNormalizedApplicationPackage,
  lineEntityId: string,
): ReadonlySet<string> {
  const derived = derivationsOf(def, lineEntityId);
  if (!pricedLineEntities(def).has(lineEntityId)) return new Set();
  const computed = new Set(derived.map((d) => d.fieldId));
  return new Set(
    derived
      .flatMap((d) => [
        ...derivedOperandIds(d.expression),
        ...pricingFieldIds(d.pricing ?? {}),
      ])
      .filter((id) => !computed.has(id)),
  );
}

/** A bill target whose copies fill a priced document line. */
export function billsPricedLines(
  def: VersionedNormalizedApplicationPackage,
  bill: {
    readonly lines: {
      readonly copy?: readonly { readonly to: string }[] | undefined;
    };
  },
): boolean {
  const priced = [...pricedLineEntities(def)].flatMap((id) => [
    ...pricedOperandIds(def, id),
  ]);
  return (bill.lines.copy ?? []).some((m) => priced.includes(m.to));
}

const RULES = [
  'noChargeFieldId',
  'percentOffFieldId',
  'amountOffFieldId',
] as const;

interface BilledPrice {
  readonly sourceLineEntityId: string;
  readonly sourceAmountFieldId: string;
  readonly documentLineEntityId: string;
  readonly copy: readonly { readonly from: string; readonly to: string }[];
}

/**
 * The pricing rules of a source line that price what this button bills: the
 * one answer for the listed copies (so also the AI drafter's) and the binder.
 * A rule counts only when the value it prices is computed from the same
 * entered fields this button copies into the document's quantity and price;
 * a discount on another amount of the line (what we pay a supplier) is never
 * the customer's. For an amount that is itself priced: the rules behind it.
 */
export function billedPricing(
  def: VersionedNormalizedApplicationPackage,
  bill: BilledPrice,
): readonly LinePricing[] {
  const source = derivationsOf(def, bill.sourceLineEntityId);
  const document = derivationsOf(def, bill.documentLineEntityId);
  const priced = document.find((d) => d.pricing);
  if (!priced) return [];
  const copied = enteredBehind(document, priced.fieldId).map(
    (id) => bill.copy.find((m) => m.to === id)?.from,
  );
  if (copied.some((id) => id === undefined)) return [];
  const price = new Set(copied.flatMap((id) => enteredBehind(source, id!)));
  const behind = pricingBehind(source, bill.sourceAmountFieldId);
  return source.flatMap((d) => {
    const entered = enteredBehind(source, d.fieldId);
    return d.pricing &&
      (!behind.length || behind.includes(d.pricing)) &&
      entered.length === price.size &&
      entered.every((id) => price.has(id))
      ? [d.pricing]
      : [];
  });
}

/**
 * The discounts of a source line this button would leave behind: rules that
 * price the billed amount (`billedPricing`) whose field is not copied into
 * the same rule of the document line, when the named amount is before
 * discount. Each with the document field it belongs in (absent when the
 * document has no such rule). Empty when the named amount is already after
 * its discount: then the amount itself carries it, and must equal the
 * document's result.
 */
export function discountsNotCopied(
  def: VersionedNormalizedApplicationPackage,
  bill: BilledPrice,
): readonly { readonly from: string; readonly to?: string }[] {
  const source = derivationsOf(def, bill.sourceLineEntityId);
  if (pricingBehind(source, bill.sourceAmountFieldId).length) return [];
  const target = derivationsOf(def, bill.documentLineEntityId).find(
    (d) => d.pricing,
  )?.pricing;
  const out = new Map<string, { from: string; to?: string }>();
  for (const pricing of billedPricing(def, bill))
    for (const rule of RULES) {
      const from = pricing[rule];
      if (from === undefined) continue;
      const to = target?.[rule];
      if (!bill.copy.some((m) => m.from === from && m.to === to))
        out.set(from, { from, ...(to !== undefined && { to }) });
    }
  return [...out.values()];
}

interface PricedBill {
  readonly documentLabel: string;
  readonly documentLineEntityId: string;
  readonly documentAmountFieldId: string;
  readonly documentCurrencyFieldId: string;
  readonly sourceLineEntityId: string;
  readonly sourceLinesLabel: string;
  readonly sourceAmountFieldId: string;
  readonly currency: { readonly fieldId: string } | { readonly code: string };
  readonly copy: readonly { readonly from: string; readonly to: string }[];
  readonly currencyOf: (field: Field) => ReportCurrencyBinding | undefined;
}

const NUMBERS: ReadonlySet<string> = new Set([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);

/**
 * Why Bill cannot fill a priced document line, in a plain sentence, or null
 * (also when the line is not priced). A button that copies nothing the price
 * is made of keeps the original refusal.
 */
export function pricedBillProblem(def: Def, bill: PricedBill): string | null {
  if (!pricedLineEntities(def).has(bill.documentLineEntityId)) return null;
  const derived = derivationsOf(def, bill.documentLineEntityId);
  const operands = pricedOperandIds(def, bill.documentLineEntityId);
  const filled = new Map(
    bill.copy.filter((m) => operands.has(m.to)).map((m) => [m.to, m.from]),
  );
  const own = derived.find((d) => d.fieldId === bill.documentAmountFieldId);
  if (
    !filled.size ||
    !own?.pricing ||
    derived.some((d) => d.pricing && d !== own)
  )
    return `${bill.documentLabel}: ${PRICED_LINES_NOT_SUPPLIED}`;
  const field = (id: string) =>
    def.fields.find((f) => f.fieldId === id && f.lifecycle !== 'retired');
  const label = (id: string) => field(id)?.label ?? id;
  // Everything the line computes must come from the line's own numbers: the
  // press has no header read, date or unit conversion to compute it with.
  if (quantityEntriesFor(def, bill.documentLineEntityId).length)
    return `${bill.documentLabel} lines convert units as they are entered; billed lines cannot be priced that way yet.`;
  for (const d of derived) {
    const reads = [...derivedOperandIds(d.expression), d.fieldId];
    if (
      termHeaderReads(d.expression).length ||
      reads.some((id) => {
        const f = field(id);
        return (
          f?.entity.targetId !== bill.documentLineEntityId ||
          !NUMBERS.has(f.fieldType.kind)
        );
      })
    )
      return `${label(d.fieldId)} on ${bill.documentLabel} is computed from more than the line's own numbers; billed lines cannot fill it.`;
  }
  const gross = enteredBehind(derived, own.fieldId);
  const missing = gross.find((id) => !filled.has(id));
  if (missing !== undefined)
    return `${label(own.fieldId)} on ${bill.documentLabel} is computed from ${label(missing)}; copy a field of ${bill.sourceLinesLabel} into it.`;
  // Amounts copy only as amounts, in the currency that is billed.
  for (const [to, from] of filled) {
    const target = field(to);
    const source = field(from);
    if (!target || !source) return `Choose a stored field to copy.`;
    const a = bill.currencyOf(source);
    const b = bill.currencyOf(target);
    if (!a && !b) continue;
    const pair = `${source.label} cannot be copied into ${target.label}`;
    if (!a || !b)
      return `${pair}: one is an amount in a currency and the other is not.`;
    const billed =
      a.kind === 'fixed'
        ? 'code' in bill.currency && bill.currency.code === a.currencyCode
        : 'fieldId' in bill.currency && bill.currency.fieldId === a.fieldId;
    const held =
      b.kind === 'fixed'
        ? 'code' in bill.currency && bill.currency.code === b.currencyCode
        : b.fieldId === bill.documentCurrencyFieldId;
    if (!billed || !held)
      return `${pair}: they are not both amounts in the currency that is billed.`;
  }
  // A gross taken from an already discounted value would be discounted again.
  const source = derivationsOf(def, bill.sourceLineEntityId);
  if (pricingFieldIds(own.pricing).some((id) => filled.has(id)))
    for (const id of gross) {
      const from = filled.get(id)!;
      if (pricingBehind(source, from).length)
        return `${label(from)} already has its discount taken off; copy the amount before discount into ${label(id)}, or do not copy the discount.`;
    }
  // A discount the source line's own rules put on this price, left out of a price taken
  // before discount: the check at the press could not see it.
  const [left] = discountsNotCopied(def, bill);
  if (left)
    return left.to === undefined
      ? `${label(left.from)} on ${bill.sourceLinesLabel} is a discount, and ${bill.documentLabel} lines have no field for it; bill the amount after discount, or choose a document whose pricing has that discount.`
      : `${label(left.from)} on ${bill.sourceLinesLabel} is a discount this button does not copy; copy it into ${label(left.to)}, or bill the amount after discount.`;
  // The named amount checks the whole price, so one part of it cannot be it.
  for (const [to, from] of filled)
    if (
      from === bill.sourceAmountFieldId &&
      (gross.length > 1 || gross[0] !== to)
    )
      return `${label(from)} is only part of a line's price; choose the line's amount to bill.`;
  return null;
}

/** One line's rules took something off (or charged nothing). */
export function takesDiscount(
  rules: readonly LinePricing[],
  value: (fieldId: string) => string | null,
): boolean {
  const some = (id: string | undefined) => {
    const text = id === undefined ? null : value(id);
    return text !== null && exactOf(text)?.coefficient !== 0n;
  };
  return rules.some(
    (r) =>
      (r.noChargeFieldId !== undefined &&
        value(r.noChargeFieldId) === 'true') ||
      some(r.percentOffFieldId) ||
      some(r.amountOffFieldId),
  );
}

export type PricedSupply =
  | {
      readonly kind: 'priced';
      /** The amount the document's rules give, once: stored and posted. */
      readonly amount: string;
      /** The line's other computed values, by field ID. */
      readonly computed: Readonly<Record<string, string | null>>;
    }
  | { readonly kind: 'refused'; readonly reason: string };

/**
 * Price one billed line by the document's own pinned derivations over the
 * cells it will store. `source` is the source line's named amount and whether
 * it is already after its discount.
 */
export function priceSuppliedLine(
  derived: readonly CompiledDerivedField[],
  amountFieldId: string,
  cells: Readonly<Record<string, string | null>>,
  source: { readonly amount: string; readonly discounted: boolean },
): PricedSupply {
  const refuse = (reason: string): PricedSupply => ({
    kind: 'refused',
    reason,
  });
  const values: Record<string, unknown> = { ...cells };
  for (const field of derived)
    if (field.pricing?.noChargeFieldId !== undefined) {
      const ticked = values[field.pricing.noChargeFieldId];
      values[field.pricing.noChargeFieldId] =
        ticked === null || ticked === undefined ? null : ticked === 'true';
    }
  const computed: Record<string, string | null> = {};
  let gross: readonly (string | null)[] = [];
  // The binder admits numbers only on such a line; anything else is absent.
  const text = (outcome: ReturnType<typeof evaluateDerivedField>) =>
    outcome.kind === 'value' && typeof outcome.value === 'string'
      ? outcome.value
      : null;
  for (const field of derived) {
    let outcome: ReturnType<typeof evaluateDerivedField>;
    try {
      outcome = evaluateDerivedField(field, values);
      if (field.fieldId === amountFieldId) {
        // The same value with no rule; a tie may have been rounded either
        // way where the source computed it.
        const plain = {
          expression: field.expression,
          precision: field.precision,
          scale: field.scale,
          ...(field.absentAs && { absentAs: field.absentAs }),
        };
        gross = [plain, { ...plain, pricing: {} }].map((unpriced) =>
          text(evaluateDerivedField(unpriced, values)),
        );
      }
    } catch {
      return refuse('has a quantity, price or discount that is not a number.');
    }
    if (outcome.kind === 'pricingInvalid')
      return refuse(`cannot be priced: ${outcome.reason}`);
    if (outcome.kind !== 'value' && outcome.kind !== 'absent')
      return refuse('comes to an amount that is too large to bill.');
    const value = text(outcome);
    values[field.fieldId] = value;
    computed[field.fieldId] = value;
  }
  const amount = computed[amountFieldId] ?? null;
  if (amount === null)
    return refuse('has no quantity or price to bill; fill it and bill again.');
  const same = (left: string | null) => {
    const a = left === null ? null : exactOf(left);
    const b = exactOf(source.amount);
    return (
      a !== null &&
      b !== null &&
      canonicalDecimalText(a.coefficient, a.scale) ===
        canonicalDecimalText(b.coefficient, b.scale)
    );
  };
  if (source.discounted ? !same(amount) : !gross.some(same))
    return refuse(
      source.discounted
        ? `is ${source.amount} after its discount, but the pricing of the document it is billed on gives ${amount}; correct it and bill again.`
        : `is ${source.amount}, but its quantity and price give ${gross[0] ?? 'nothing'} before any discount; correct it and bill again.`,
    );
  delete computed[amountFieldId];
  return { kind: 'priced', amount, computed };
}
