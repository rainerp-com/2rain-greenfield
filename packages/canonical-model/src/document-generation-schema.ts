import { z } from 'zod';

/**
 * X5-DOCGEN declarations (see document-generation.ts). One optional v6 key, a
 * list, emitted only when declared (the `documentTaxes` pattern), so a
 * release without it keeps every byte. Slice 1 declares the `create` target
 * (one record raises another through the target's own create operation);
 * slice 2 adds the `bill` target (a record's lines billed onto an invoice).
 */
export interface DocumentGenerationMapping {
  /** A stored field or a link of the source (or of its line). */
  readonly from: string;
  /** A field or a link of the target (or of its line). */
  readonly to: string;
}

export interface DocumentGenerationDeclaration {
  readonly schemaVersion: 'v6';
  /** The generate operation this declaration drives (recorded once). */
  readonly operationId: string;
  /** The button: "Raise repair order". */
  readonly label: string;
  /** A tenant-built, company-owned record type. */
  readonly sourceEntityId: string;
  /** The source states a press is allowed in; absent: every state. */
  readonly gateStateIds?: readonly string[] | undefined;
  readonly target:
    DocumentGenerationCreateTarget | DocumentGenerationBillTarget;
}

/** X5-DOCGEN slice 2 (A1-A4, A11, A12, N3-N6): lines billed onto an invoice. */
export interface DocumentGenerationBillTarget {
  readonly kind: 'bill';
  /** A declared receivable, debit-side open item with lines. */
  readonly documentEntityId: string;
  /** A link on the source to the document's counterparty type. */
  readonly counterpartyRelationId: string;
  readonly currency: { readonly fieldId: string } | { readonly code: string };
  /** A12: tagged; slice 2 knows only a line table of the source. */
  readonly lines: {
    readonly kind: 'relation';
    /** The source's line table relation (line -> source). */
    readonly relationId: string;
    /** A stored amount of the line, at most two decimals (A11). */
    readonly amountFieldId: string;
    /** A2: one role, or a choice of the line mapped option by option. */
    readonly role?:
      | { readonly roleId: string }
      | {
          readonly fieldId: string;
          readonly map: readonly {
            readonly optionId: string;
            readonly roleId: string;
          }[];
        }
      | undefined;
    readonly taxCode?:
      { readonly code: string } | { readonly fieldId: string } | undefined;
    /** Plain line cells copied onto the invoice line (A11). */
    readonly copy?: readonly DocumentGenerationMapping[] | undefined;
    /**
     * A7, the `invoiced` operand bound to the line table's update and
     * archive: `notOnInvoice` refuses while the line is on any live invoice
     * row, `notIssued` while it is on an issued one.
     */
    readonly lock?: 'notOnInvoice' | 'notIssued' | undefined;
  };
  /** A1: a date field of the source or of its line, or the press day. */
  readonly earned:
    | { readonly kind: 'field'; readonly fieldId: string }
    | { readonly kind: 'pressDay' };
  /** A3, N4: up to 4 more source header fields that freeze a drafted line. */
  readonly fenceFieldIds?: readonly string[] | undefined;
  /** N5: the states a drafted line stays issuable in (default: the gate). */
  readonly holdStateIds?: readonly string[] | undefined;
}

export interface DocumentGenerationCreateTarget {
  readonly kind: 'create';
  readonly entityId: string;
  /**
   * A link on the target to the source, written with the source's ID.
   * X5-DOCGEN-3b: absent only on a built-in target (provenance is the
   * once-store's row until the target can carry a tenant link).
   */
  readonly backLinkRelationId?: string | undefined;
  /** X5-DOCGEN-3b: built-in target fields the press stamps with its instant. */
  readonly stampFieldIds?: readonly string[] | undefined;
  readonly header: readonly DocumentGenerationMapping[];
  readonly lines?:
    | {
        /** The source's line table relation (line -> source). */
        readonly fromRelationId: string;
        /** The target's line table relation (line -> target). */
        readonly toRelationId: string;
        readonly map: readonly DocumentGenerationMapping[];
        /**
         * DOCUMENT-FROM-SOURCE-1: copy only the source lines whose needed
         * quantity is more than what they have, writing the difference
         * (needed less have) into a target line field. Both are stored
         * decimals of the source line; an empty cell counts as zero.
         */
        readonly shortfall?:
          | {
              readonly neededFieldId: string;
              readonly haveFieldId: string;
              readonly toFieldId: string;
            }
          | undefined;
        /**
         * BUILTIN-LINKS-2 (review S1): the source line's quantity is counted
         * in a stored unit, and the target line holds no unit: its quantity
         * is in the item's own (base) unit. The press reads each copied
         * line's unit and its item's base unit in the same transaction and
         * refuses, naming the line, unless an exact conversion exists. The
         * binder derives it from both modules' declarations; it is never
         * chosen by hand.
         */
        readonly unit?:
          | {
              readonly fromFieldId: string;
              readonly itemFieldId: string;
              readonly baseUnitFieldId: string;
            }
          | undefined;
      }
    | undefined;
  /**
   * X5-DOCGEN-3a: one target record per live line of this source line table
   * (line -> source); the header map may read the line's fields and links.
   */
  readonly perLine?: { readonly relationId: string } | undefined;
  readonly repeat: 'once' | 'eachPress';
}

export function documentGenerationSchemas(canonicalId: z.ZodType<string>) {
  const map = z
    .array(z.strictObject({ from: canonicalId, to: canonicalId }))
    .max(24);
  const declaration: z.ZodType<DocumentGenerationDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    operationId: canonicalId,
    label: z.string().min(1).max(60),
    sourceEntityId: canonicalId,
    gateStateIds: z.array(canonicalId).min(1).max(12).optional(),
    target: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('create'),
        entityId: canonicalId,
        backLinkRelationId: canonicalId.optional(),
        stampFieldIds: z.array(canonicalId).min(1).max(4).optional(),
        header: map,
        lines: z
          .strictObject({
            fromRelationId: canonicalId,
            toRelationId: canonicalId,
            map: map.min(1),
            shortfall: z
              .strictObject({
                neededFieldId: canonicalId,
                haveFieldId: canonicalId,
                toFieldId: canonicalId,
              })
              .optional(),
            unit: z
              .strictObject({
                fromFieldId: canonicalId,
                itemFieldId: canonicalId,
                baseUnitFieldId: canonicalId,
              })
              .optional(),
          })
          .optional(),
        perLine: z.strictObject({ relationId: canonicalId }).optional(),
        repeat: z.enum(['once', 'eachPress']),
      }),
      z.strictObject({
        kind: z.literal('bill'),
        documentEntityId: canonicalId,
        counterpartyRelationId: canonicalId,
        currency: z.union([
          z.strictObject({ fieldId: canonicalId }),
          z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
        ]),
        lines: z.strictObject({
          kind: z.literal('relation'),
          relationId: canonicalId,
          amountFieldId: canonicalId,
          role: z
            .union([
              z.strictObject({ roleId: canonicalId }),
              z.strictObject({
                fieldId: canonicalId,
                map: z
                  .array(
                    z.strictObject({
                      optionId: canonicalId,
                      roleId: canonicalId,
                    }),
                  )
                  .min(1)
                  .max(12),
              }),
            ])
            .optional(),
          taxCode: z
            .union([
              z.strictObject({ code: z.string().min(1).max(64) }),
              z.strictObject({ fieldId: canonicalId }),
            ])
            .optional(),
          copy: map.min(1).optional(),
          lock: z.enum(['notOnInvoice', 'notIssued']).optional(),
        }),
        earned: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
          z.strictObject({ kind: z.literal('pressDay') }),
        ]),
        fenceFieldIds: z.array(canonicalId).min(1).max(4).optional(),
        holdStateIds: z.array(canonicalId).min(1).max(12).optional(),
      }),
    ]),
  });
  return {
    documentGenerations: z.array(declaration).min(1).max(64).optional(),
  };
}
