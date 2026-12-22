import {
  PRICED_LINES_NOT_SUPPLIED,
  pricedLineEntities,
  pricingFieldIds,
  type LinePricing,
} from './line-pricing.js';
import {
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
 * The result decides (round 3): after the document's rules have worked out
 * the line, its amount must equal the amount the button names on the source
 * line, to the cent (`billedAmountDiffers`). A line that differs is refused
 * by name and billed at neither figure, whatever discount was copied or left
 * out. Which source discount goes into the document's discount field is the
 * owner's choice, never worked out here (`discountChoices`).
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

/** Every field of a line one value is computed from, through other values. */
export function fieldsBehind(
  derived: readonly Derivation[],
  fieldId: string,
  seen: ReadonlySet<string> = new Set(),
): readonly string[] {
  const own = derived.find((d) => d.fieldId === fieldId);
  if (!own || seen.has(fieldId)) return [];
  const next = new Set([...seen, fieldId]);
  return [
    ...new Set(
      [...derivedOperandIds(own.expression)].flatMap((id) => [
        id,
        ...fieldsBehind(derived, id, next),
      ]),
    ),
  ];
}

/** The entered fields one value of a line is computed from. */
export function enteredBehind(
  derived: readonly Derivation[],
  fieldId: string,
): readonly string[] {
  return fieldsBehind(derived, fieldId).filter(
    (id) => !derived.some((d) => d.fieldId === id),
  );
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
  // The same discount, already taken off the copied price, would be taken
  // again. Another discount on that price is the owner's to choose.
  const source = derivationsOf(def, bill.sourceLineEntityId);
  const discounts = pricingFieldIds(own.pricing).map((id) => filled.get(id));
  for (const id of gross) {
    const from = filled.get(id)!;
    if (
      pricingBehind(source, from)
        .flatMap(pricingFieldIds)
        .some((taken) => discounts.includes(taken))
    )
      return `${label(from)} already has its discount taken off; copy the amount before discount into ${label(id)}, or do not copy the discount.`;
  }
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
 * cells it will store.
 */
export function priceSuppliedLine(
  derived: readonly CompiledDerivedField[],
  amountFieldId: string,
  cells: Readonly<Record<string, string | null>>,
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
  // The binder admits numbers only on such a line; anything else is absent.
  const text = (outcome: ReturnType<typeof evaluateDerivedField>) =>
    outcome.kind === 'value' && typeof outcome.value === 'string'
      ? outcome.value
      : null;
  for (const field of derived) {
    let outcome: ReturnType<typeof evaluateDerivedField>;
    try {
      outcome = evaluateDerivedField(field, values);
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
  delete computed[amountFieldId];
  return { kind: 'priced', amount, computed };
}

/** Cents as an amount in a sentence. */
const inUnits = (cents: bigint): string => {
  const text = String(cents < 0n ? -cents : cents).padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${text.slice(0, -2)}.${text.slice(-2)}`;
};

/** A discount of a source line as a sentence names it: its field and value. */
export interface NamedDiscount {
  readonly name: string;
  readonly value: string;
}

/**
 * The result decides: why a line is not billed when the document's own
 * pricing gives another amount than the one the owner chose to bill, or null
 * when both are the same to the cent. Both are in the document's currency
 * (the binder admits no other). Names both figures and the discount that was
 * copied, or that the line has and the button does not copy, and the way out:
 * a calculated amount cannot be corrected on the line, only what it is made of.
 */
export function billedAmountDiffers(
  chosen: bigint,
  result: bigint,
  copied: readonly NamedDiscount[],
  missing: readonly NamedDiscount[],
  calculated: boolean,
): string | null {
  if (chosen === result) return null;
  const said = (discounts: readonly NamedDiscount[]) =>
    discounts.map((d) => `${d.name} ${d.value}`).join(', ');
  const why = [
    ...(copied.length ? [`with ${said(copied)} copied`] : []),
    ...(missing.length
      ? [`without ${said(missing)}, which is not copied`]
      : []),
  ];
  const out =
    copied.length && result < chosen
      ? 'If this is the amount before the discount, bill an amount after the discount, such as Net. Otherwise change the line, or the amount or discount this button bills.'
      : !calculated
        ? 'Correct the line, or the amount or discount this button bills.'
        : why.length
          ? 'Change what the amount is calculated from, or the amount or discount this button bills.'
          : 'Bill this line on a document that does not price its lines, or change its quantity or price.';
  return `is ${inUnits(chosen)}, but the pricing of the document it is billed on gives ${inUnits(result)} ${why.length ? why.join(' and ') : 'and no discount was copied'}; it was not billed. ${out}`;
}
