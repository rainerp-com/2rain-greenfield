import { z } from 'zod';

const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const label = z.string().trim().min(1).max(80);
const field = z.strictObject({ fieldId: id, label });
export const DocumentTemplateRevisionSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  templateId: id,
  revisionId: id,
  entityId: id,
  label,
  documentKind: z.enum([
    'quote',
    'purchaseOrder',
    'invoice',
    'workOrder',
    'contract',
    'customerStatement',
  ]),
  statementSource: z
    .strictObject({
      kind: z.literal('frozenOpenItemStatement/v1'),
      accountSurfaceId: id,
      companies: z
        .array(z.uuid())
        .min(1)
        .max(128)
        .refine(
          (values) => new Set(values).size === values.length,
          'Name each certified company once.',
        ),
    })
    .optional(),
  headerQueryId: id,
  identityFieldId: id,
  currencyFieldId: id.nullable(),
  format: z.strictObject({
    locale: z.enum(['en-CA', 'en-US', 'fr-CA']),
    timeZone: z
      .string()
      .min(1)
      .max(64)
      .refine((value) => {
        try {
          return (
            new Intl.DateTimeFormat('en-CA', {
              timeZone: value,
            }).resolvedOptions().timeZone === value
          );
        } catch {
          return false;
        }
      }, 'Use a supported canonical IANA time zone.'),
    currency: z.enum(['CAD', 'USD', 'EUR', 'GBP']),
    dateStyle: z.enum(['short', 'medium', 'long']),
    numberGrouping: z.boolean(),
    pageSize: z.enum(['A4', 'LETTER']),
  }),
  layout: z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('heading'), text: label }),
        z.strictObject({
          kind: z.literal('text'),
          text: z.string().trim().min(1).max(500),
        }),
        field.extend({ kind: z.literal('field') }),
        z.strictObject({
          kind: z.literal('table'),
          label,
          queryId: id,
          parentRelationId: id,
          currencyFieldId: id.nullable(),
          columns: z.array(field).min(1).max(6),
          // OWNER-PRINT-1: number columns whose printed values are summed
          // exactly in one last row. Absent, the block's bytes are unchanged.
          totals: z
            .array(id)
            .min(1)
            .max(6)
            .refine((ids) => new Set(ids).size === ids.length)
            .optional(),
        }),
      ]),
    )
    .min(1)
    .max(24),
  pageNumbers: z.boolean(),
});

export const DocumentTemplatePointerSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  templateId: id,
  activeRevisionId: id.nullable(),
});

/** The field types a table column may be summed in. */
export const TEMPLATE_TOTAL_FIELD_KINDS: readonly string[] = Object.freeze([
  'integerFieldType',
  'exactDecimalFieldType',
  'quantityFieldType',
  'moneyFieldType',
]);

/** Whether a revision prints a total: an older reader would not know it. */
export function templatePrintsTotals(revision: DocumentTemplateRevision) {
  return revision.layout.some(
    (block) => block.kind === 'table' && block.totals !== undefined,
  );
}

export type DocumentTemplateRevision = z.infer<
  typeof DocumentTemplateRevisionSchema
>;
export type DocumentTemplatePointer = z.infer<
  typeof DocumentTemplatePointerSchema
>;

// View admits one dated publication. Each output field is an explicit disclosure
// choice. The company brand source is independently checked at disclosure.
const publication = {
  templateId: id,
  revisionId: id,
  disclosedFieldIds: z.array(id).min(1).max(128),
  includeCompanyName: z.literal(true),
};
// X14 Decide (ADR-0081 amendment 2026-12-05): the same reviewed publication
// plus exactly two customer-designated moves, one per outcome. The compiler
// admits only ordinary transitions; the contact writer checks them again.
export const CustomerLinkDefinitionSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  definitionId: id,
  label,
  entityId: id,
  contactRelationId: id,
  maximumLifetimeHours: z.number().int().min(1).max(24),
  purpose: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('view'), ...publication }),
    z.strictObject({
      kind: z.literal('decide'),
      ...publication,
      approveOperationId: id,
      declineOperationId: id,
    }),
    // X14 slice 2, Submit files: one slot per listed customer category on one
    // files field of the record. Each slot completes with one clean version.
    z.strictObject({
      kind: z.literal('submitFiles'),
      fieldId: id,
      categoryIds: z
        .array(id)
        .min(1)
        .max(4)
        .refine((ids) => new Set(ids).size === ids.length),
    }),
    // X14 4a-1 Sign: the same publication plus the signature slot and the
    // signer position this link asks for.
    z.strictObject({
      kind: z.literal('sign'),
      ...publication,
      fieldId: id,
      position: z.number().int().min(1).max(4),
    }),
  ]),
});
export type CustomerLinkDefinition = z.infer<
  typeof CustomerLinkDefinitionSchema
>;

export function templateFieldIds(revision: DocumentTemplateRevision): string[] {
  return [
    ...new Set(
      [
        revision.identityFieldId,
        revision.currencyFieldId,
        ...revision.layout.flatMap((block) =>
          block.kind === 'field'
            ? [block.fieldId]
            : block.kind === 'table'
              ? [
                  block.currencyFieldId,
                  ...block.columns.map((column) => column.fieldId),
                ]
              : [],
        ),
      ].filter((fieldId): fieldId is string => fieldId !== null),
    ),
  ].sort();
}

export const ContactTaskSchema = z.strictObject({
  definitionId: id,
  archetype: z.literal('task'),
  audience: z.literal('contact'),
  decision: z.strictObject({ slot: z.literal('decision'), label }),
  primaryAction: z.strictObject({
    slot: z.literal('primaryAction'),
    operation: z.enum([
      'readIssuedVersion',
      'decideIssuedVersion',
      'submitRequestedFiles',
      'signIssuedVersion',
    ]),
  }),
});
export function contactTask(
  link: CustomerLinkDefinition,
): z.infer<typeof ContactTaskSchema> {
  return {
    definitionId: link.definitionId,
    archetype: 'task',
    audience: 'contact',
    decision: { slot: 'decision', label: link.label },
    primaryAction: {
      slot: 'primaryAction',
      operation:
        link.purpose.kind === 'decide'
          ? 'decideIssuedVersion'
          : link.purpose.kind === 'submitFiles'
            ? 'submitRequestedFiles'
            : link.purpose.kind === 'sign'
              ? 'signIssuedVersion'
              : 'readIssuedVersion',
    },
  };
}
