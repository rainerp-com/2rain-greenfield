import {
  billsPricedLines,
  pricedOperandIds,
  pricingBehind,
  pricingFieldIds,
  type LinePricing,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';

/**
 * PRICED-SUPPLY-1: what a Bill button copies onto a document whose line
 * amount is priced by rules, for the one catalog the Customize form and the
 * AI drafter share. A discount rule of the source line fills the same rule of
 * the document line; every other value is filled from the one source field
 * with the same name. Nothing is guessed: a value with no such field, or with
 * two, is left out. The binder refuses a mapping that leaves out a quantity,
 * a price, or a discount the source line's own rules name, so those are never
 * listed. A discount field of the document that matches nothing on a source
 * without such rules stays blank: the mapping is listed, and says so
 * (`blankDiscounts`).
 */
export function pricedBillCopies(
  def: VersionedNormalizedApplicationPackage,
  sourceLines: string,
  sourceAmount: string,
  documentLines: string,
): readonly { readonly from: string; readonly to: string }[] {
  const operands = pricedOperandIds(def, documentLines);
  if (!operands.size) return [];
  const derived = (entityId: string) =>
    (
      (
        def as {
          derivedDecimals?: readonly (Parameters<
            typeof pricingBehind
          >[0][number] & { readonly entityId: string })[];
        }
      ).derivedDecimals ?? []
    ).filter((d) => d.entityId === entityId);
  const target = derived(documentLines).find((d) => d.pricing)?.pricing;
  // Behind the amount, or, for an amount before discount, the line's own.
  const behind = pricingBehind(derived(sourceLines), sourceAmount);
  const rules = behind.length
    ? behind
    : derived(sourceLines).flatMap((d) => (d.pricing ? [d.pricing] : []));
  const source: LinePricing | undefined =
    rules.length === 1 ? rules[0] : undefined;
  const byRule = new Map(
    (['noChargeFieldId', 'percentOffFieldId', 'amountOffFieldId'] as const)
      .filter((key) => target?.[key] !== undefined && source?.[key])
      .map((key) => [target![key]!, source![key]!] as const),
  );
  const name = (label: string) =>
    label.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  const live = def.fields.filter((f) => f.lifecycle !== 'retired');
  const own = live.filter((f) => f.entity.targetId === sourceLines);
  return live
    .filter((f) => operands.has(f.fieldId))
    .flatMap((to) => {
      const named = own.filter((f) => name(f.label) === name(to.label));
      const from =
        byRule.get(to.fieldId) ??
        (named.length === 1 ? named[0]!.fieldId : undefined);
      return from === undefined ? [] : [{ from, to: to.fieldId as string }];
    });
}

/**
 * The discount fields of the billed document that a priced button leaves
 * blank, and whether the amount it names is already after its discount. One
 * answer for the listed choice and the approver's text. Null when the button
 * does not price lines.
 */
export function blankDiscounts(
  def: VersionedNormalizedApplicationPackage,
  bill: {
    readonly amountFieldId: string;
    readonly copy?:
      | readonly { readonly from: string; readonly to: string }[]
      | undefined;
  },
): { readonly fieldIds: readonly string[]; readonly after: boolean } | null {
  if (!billsPricedLines(def, { lines: bill })) return null;
  const derived =
    (
      def as unknown as {
        derivedDecimals?: readonly (Parameters<
          typeof pricingBehind
        >[0][number] & {
          readonly entityId: string;
        })[];
      }
    ).derivedDecimals ?? [];
  const copied = new Set((bill.copy ?? []).map((m) => m.to));
  const rules = derived.find(
    (d) =>
      d.pricing &&
      [...pricedOperandIds(def, d.entityId)].some((id) => copied.has(id)),
  )?.pricing;
  return {
    fieldIds: rules
      ? pricingFieldIds(rules).filter((id) => !copied.has(id))
      : [],
    after: pricingBehind(derived, bill.amountFieldId).length > 0,
  };
}
