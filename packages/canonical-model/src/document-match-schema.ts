import { z } from 'zod';

/**
 * P2P-1 declarations (see document-match.ts). One optional v6 key, a list,
 * emitted only when declared. An entry names how the lines of an issued
 * document type (an open item with lines) are matched against the lines of an
 * order and, for goods, a delivery they consume through a progress link. The
 * target's lines, line amount and currency are read from its issuing role,
 * never repeated here, so two declarations of one fact cannot disagree. The
 * caller passes that stored line amount (the field the issue path totals) to
 * the engine as `amountMinor`; the engine charges exactly it and refuses one
 * the line's own quantity, price and discount do not make.
 *
 * The words are direction-neutral (PROCURE-TO-PAY design read amendment 2):
 * an order is a purchase or a sales order, a delivery is what came in or went
 * out against it, and the target is the bill or the invoice that charges it.
 */
export const DOCUMENT_MATCH_PRICE_BASES = [
  'deliveryCostElseOrder',
  'order',
] as const;
export type DocumentMatchPriceBasis =
  (typeof DOCUMENT_MATCH_PRICE_BASES)[number];

export interface DocumentMatchDeclaration {
  readonly schemaVersion: 'v6';
  /** The match rule's identity; its version is part of every digest. */
  readonly matchId: string;
  readonly version: number;
  /** The matched document type: an issuing role with lines. */
  readonly entityId: string;
  /** Fields of the target's line type (the role's line amount is read). */
  readonly line: {
    readonly quantityFieldId: string;
    readonly unitPriceFieldId: string;
    /** A percentage off the line, 0-100; absent means none. */
    readonly discountFieldId?: string | undefined;
    /** A line class (goods, service, freight); with twoWayClasses. */
    readonly classFieldId?: string | undefined;
    /** The unit the line counts in; declared with the order's or not at all. */
    readonly unitFieldId?: string | undefined;
  };
  /** The order line every target line names, and its price. */
  readonly order: {
    /** A required, company-scoped reference from the target line. */
    readonly relationId: string;
    readonly unitPriceFieldId: string;
    readonly discountFieldId?: string | undefined;
    readonly quantityFieldId: string;
    readonly unitFieldId?: string | undefined;
    /** The order line's parent and the currency the order is in. */
    readonly parentRelationId: string;
    readonly currencyFieldId: string;
  };
  /** Goods lines also consume a delivery line through a progress link. */
  readonly delivery?:
    | {
        readonly progressLinkId: string;
        /** The delivery line's frozen unit cost (deliveryCostElseOrder). */
        readonly unitCostFieldId?: string | undefined;
        /** The delivery header's currency (the measure's source parent). */
        readonly currencyFieldId: string;
      }
    | undefined;
  readonly priceBasis: DocumentMatchPriceBasis;
  /** Line classes matched to the order only (services, freight). */
  readonly twoWayClasses?: readonly string[] | undefined;
  /** The owner tolerance setting the issue evaluates against. */
  readonly toleranceSettingId: string;
  /** A transition permission on the matched type: who approves a hold. */
  readonly deciderPermissionId: string;
}

export function documentMatchSchemas(canonicalId: z.ZodType<string>) {
  const className = z
    .string()
    .min(1)
    .max(180)
    .regex(/^[A-Za-z0-9][A-Za-z0-9 ._:-]*$/u);
  const declaration: z.ZodType<DocumentMatchDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    matchId: canonicalId,
    version: z.number().int().min(1).max(1_000_000),
    entityId: canonicalId,
    line: z.strictObject({
      quantityFieldId: canonicalId,
      unitPriceFieldId: canonicalId,
      discountFieldId: canonicalId.optional(),
      classFieldId: canonicalId.optional(),
      unitFieldId: canonicalId.optional(),
    }),
    order: z.strictObject({
      relationId: canonicalId,
      unitPriceFieldId: canonicalId,
      discountFieldId: canonicalId.optional(),
      quantityFieldId: canonicalId,
      unitFieldId: canonicalId.optional(),
      parentRelationId: canonicalId,
      currencyFieldId: canonicalId,
    }),
    delivery: z
      .strictObject({
        progressLinkId: canonicalId,
        unitCostFieldId: canonicalId.optional(),
        currencyFieldId: canonicalId,
      })
      .optional(),
    priceBasis: z.enum(DOCUMENT_MATCH_PRICE_BASES),
    twoWayClasses: z.array(className).min(1).max(16).optional(),
    toleranceSettingId: canonicalId,
    deciderPermissionId: canonicalId,
  });
  return {
    documentMatches: z.array(declaration).min(1).max(64).optional(),
  };
}
