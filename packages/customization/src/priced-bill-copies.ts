import {
  pricedOperandIds,
  pricingBehind,
  type LinePricing,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';

/**
 * PRICED-SUPPLY-1: what a Bill button copies onto a document whose line
 * amount is priced by rules, for the one catalog the Customize form and the
 * AI drafter share. A discount rule of the source line fills the same rule of
 * the document line; every other value is filled from the one source field
 * with the same name. Nothing is guessed: a value with no such field, or with
 * two, is left out, and the binder then refuses a mapping that cannot be
 * priced, so it is never listed.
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
  const rules = pricingBehind(derived(sourceLines), sourceAmount);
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
