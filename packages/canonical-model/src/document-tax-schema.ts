import { z } from 'zod';

/**
 * TAX-2 declarations (see document-tax.ts). One optional v6 key, a list,
 * emitted only when declared. An entry names the TAX roles of a document type
 * that already carries an issuing role (today: an open item with lines); its
 * lines, line amounts, document date, currency, subtotal, total, direction and
 * side are read from that role, never repeated here, so two declarations of
 * one fact cannot disagree.
 */
export interface DocumentTaxDeclaration {
  readonly schemaVersion: 'v6';
  /** The document type; it carries an issuing role with lines. */
  readonly entityId: string;
  /**
   * A text field of the line type holding the catalog CODE. A line may be
   * without one until Issue, which refuses it by name (SALES-TAX-T3A). Absent
   * on a credit whose lines each name the invoice line they take back: its tax
   * is worked out from what that invoice was issued with, never from a code.
   */
  readonly lineTaxCodeFieldId?: string | undefined;
  /**
   * A line exemption: the reason (text) and the component IDs it exempts
   * (text, separated by spaces or commas). Declared together or not at all.
   */
  readonly lineExemptionReasonFieldId?: string | undefined;
  readonly lineExemptComponentsFieldId?: string | undefined;
  /** A date field of the document; when set, the tax point. */
  readonly taxPointFieldId?: string | undefined;
  /** The core-written tax total of the document, at its money scale. */
  readonly taxTotalFieldId: string;
  /**
   * SALES-TAX-T7A, a supplier's document only: a text field of the document
   * with the tax as its paper prints it, one figure for each tax by its name.
   * The figure stands instead of ours while it differs by at most the limit,
   * in the currency's smallest unit. The limit is the company's own entry.
   */
  readonly printedTaxFieldId?: string | undefined;
  readonly printedTaxLimitMinor?: number | undefined;
}

/** The highest limit a company can write down (0304 compares whole cents). */
export const PRINTED_TAX_LIMIT_MAXIMUM = 9999;

export function documentTaxSchemas(canonicalId: z.ZodType<string>) {
  const declaration: z.ZodType<DocumentTaxDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    entityId: canonicalId,
    lineTaxCodeFieldId: canonicalId.optional(),
    lineExemptionReasonFieldId: canonicalId.optional(),
    lineExemptComponentsFieldId: canonicalId.optional(),
    taxPointFieldId: canonicalId.optional(),
    taxTotalFieldId: canonicalId,
    printedTaxFieldId: canonicalId.optional(),
    printedTaxLimitMinor: z
      .int()
      .min(0)
      .max(PRINTED_TAX_LIMIT_MAXIMUM)
      .optional(),
  });
  return {
    documentTaxes: z.array(declaration).min(1).max(64).optional(),
  };
}
