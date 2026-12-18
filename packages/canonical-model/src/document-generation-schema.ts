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
    | DocumentGenerationCreateTarget
    | DocumentGenerationBillTarget
    | DocumentGenerationCollectTarget;
}

/**
 * BILLABLE-SOURCES-1: one record type whose records are billable, each record
 * one invoice line: quantity (a number, or the hours between two instants)
 * times a price (a number of the record, or of a record it links to),
 * rounded half-even to the cent. A record is collectable while it is in one
 * of `billableStateIds`, links to the invoice's customer, is in the invoice's
 * currency and was earned (`earnedFieldId`) inside the invoice's period.
 */
export interface DocumentGenerationBillableSource {
  /** A tenant-built, company-owned record type (not a line table). */
  readonly entityId: string;
  /** A link of the record to the invoice's customer type. */
  readonly counterpartyRelationId: string;
  readonly currency: { readonly fieldId: string } | { readonly code: string };
  /** The record states that make it billable (approved, delivered). */
  readonly billableStateIds: readonly string[];
  /** A date of the record: the day it was earned (inside the period). */
  readonly earnedFieldId: string;
  readonly quantity:
    | { readonly kind: 'field'; readonly fieldId: string }
    | {
        readonly kind: 'duration';
        readonly startFieldId: string;
        readonly endFieldId: string;
      };
  readonly price:
    | { readonly kind: 'field'; readonly fieldId: string }
    | {
        readonly kind: 'linked';
        readonly relationId: string;
        readonly fieldId: string;
      }
    | DocumentGenerationBandPrice;
  readonly role?: { readonly roleId: string } | undefined;
  readonly taxCode?:
    { readonly code: string } | { readonly fieldId: string } | undefined;
  /** Plain record cells copied onto the invoice line. */
  readonly copy?: readonly DocumentGenerationMapping[] | undefined;
}

/**
 * RATED-SOURCES-1: the price of a billable record looked up at the press in
 * an owner-built rate table (a company-owned record type you built). The
 * rows whose `match` keys equal the record's are the record's rate sheet;
 * among them the row with the largest `fromFieldId` at or below the measured
 * value (the record's `measureFieldId`, or else the billed quantity) is its
 * band, both edges exact: a value on an edge is in the band that starts
 * there, never in two. Its `priceFieldId` is the price per unit. The amount
 * (quantity x price, half-even to the cent) is drafted onto the invoice line
 * at the press; the open-item core posts exactly that line at issue, so a
 * later change to the table never reprices an issued invoice.
 */
export interface DocumentGenerationBandPrice {
  readonly kind: 'band';
  readonly tableEntityId: string;
  /** A number of a table row: the band starts at this value (inclusive). */
  readonly fromFieldId: string;
  /** A number or amount of a table row: the price per unit in that band. */
  readonly priceFieldId: string;
  /** A stored number of the billed record the band is chosen by. */
  readonly measureFieldId?: string | undefined;
  /** Equal keys (a field or link of each) that pick the record's rows. */
  readonly match?:
    | readonly {
        readonly tableKey: string;
        readonly recordKey: string;
      }[]
    | undefined;
}

/**
 * BILLABLE-SOURCES-1: pressed on a draft invoice (the declaration's source),
 * collects every open billable record of the declared types for the
 * invoice's customer, currency and company, earned inside the invoice's
 * period, one line per record, each record billed once until its invoice is
 * voided (the open-item core's consume-once rows).
 */
export interface DocumentGenerationCollectTarget {
  readonly kind: 'collect';
  /** Date fields of the invoice: the period collected, both days included. */
  readonly periodFromFieldId: string;
  readonly periodToFieldId: string;
  readonly sources: readonly DocumentGenerationBillableSource[];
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
      z.strictObject({
        kind: z.literal('collect'),
        periodFromFieldId: canonicalId,
        periodToFieldId: canonicalId,
        sources: z
          .array(
            z.strictObject({
              entityId: canonicalId,
              counterpartyRelationId: canonicalId,
              currency: z.union([
                z.strictObject({ fieldId: canonicalId }),
                z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
              ]),
              billableStateIds: z.array(canonicalId).min(1).max(12),
              earnedFieldId: canonicalId,
              quantity: z.discriminatedUnion('kind', [
                z.strictObject({
                  kind: z.literal('field'),
                  fieldId: canonicalId,
                }),
                z.strictObject({
                  kind: z.literal('duration'),
                  startFieldId: canonicalId,
                  endFieldId: canonicalId,
                }),
              ]),
              price: z.discriminatedUnion('kind', [
                z.strictObject({
                  kind: z.literal('field'),
                  fieldId: canonicalId,
                }),
                z.strictObject({
                  kind: z.literal('linked'),
                  relationId: canonicalId,
                  fieldId: canonicalId,
                }),
                // RATED-SOURCES-1: a band lookup in an owner rate table.
                z.strictObject({
                  kind: z.literal('band'),
                  tableEntityId: canonicalId,
                  fromFieldId: canonicalId,
                  priceFieldId: canonicalId,
                  measureFieldId: canonicalId.optional(),
                  match: z
                    .array(
                      z.strictObject({
                        tableKey: canonicalId,
                        recordKey: canonicalId,
                      }),
                    )
                    .min(1)
                    .max(4)
                    .optional(),
                }),
              ]),
              role: z.strictObject({ roleId: canonicalId }).optional(),
              taxCode: z
                .union([
                  z.strictObject({ code: z.string().min(1).max(64) }),
                  z.strictObject({ fieldId: canonicalId }),
                ])
                .optional(),
              copy: map.min(1).optional(),
            }),
          )
          .min(1)
          .max(8),
      }),
    ]),
  });
  return {
    documentGenerations: z.array(declaration).min(1).max(64).optional(),
  };
}
