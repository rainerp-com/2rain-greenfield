import { z } from 'zod';
import {
  CUSTOMER_LINK_DAYS,
  CUSTOMER_LINK_HOURS,
  CUSTOMER_LINK_READ_DAYS,
} from './documents.js';
import { LABEL_SIZE_IDS } from './label-paper.js';
import { AMOUNT_WORDS_LANGUAGES } from './amount-words.js';

const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const label = z.string().trim().min(1).max(80);
const field = z.strictObject({ fieldId: id, label });
// PAPER-NAMES-1: with `via`, a field of the record one or two links away.
const place = field.extend({
  via: z
    .array(
      z.strictObject({
        relationId: id,
        queryId: id,
        // PARTNER-CODES-1: this step goes to the rows of codes that name the
        // record before it, by their link to it: those of the partner that this
        // link of the printed row, or of the paper's own record, names.
        partner: id.optional(),
      }),
    )
    .min(1)
    .max(2)
    .optional(),
});
// PAPERS-GAPS-1: what a paper does with an empty field. Without it the place
// is printed with nothing in it; `leaveOut` drops the line, name and all;
// `stop` makes no paper and names the field.
const headerField = place.extend({
  kind: z.literal('field'),
  empty: z.enum(['leaveOut', 'stop']).optional(),
  // PAY-FILE-1: an amount in words, in this language.
  words: z.enum(AMOUNT_WORDS_LANGUAGES).optional(),
});
const column = place.extend({ empty: z.literal('stop').optional() });
// PAPERS-GAPS-1: what the lines are sorted by: a field of the line, or of a
// record it links to. Without it they print in the order of their list.
const lineOrder = place.extend({
  direction: z.enum(['ascending', 'descending']),
});
/** An older reader would refuse a design with any of these. */
export const PAPER_GAPS_SURFACE_READER = 302;
// PAPERS-LINKED-1: a table of records that link here, or stand under one.
const linkedRows = {
  queryId: id,
  relationId: id,
  columns: z.array(place).min(1).max(6),
  order: z
    .strictObject({
      fieldId: id,
      direction: z.enum(['ascending', 'descending']),
    })
    .optional(),
  // The stages, by state ID, whose records the company leaves out. None named:
  // every record is printed, with its stage beside it.
  leaveOut: z.array(id).min(1).max(24).optional(),
};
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
    // SCAN-1: on a label size, and never kept, sent or signed.
    'label',
    // YEAR-SLIPS-1: for a row of a report, made by that report alone.
    'reportRow',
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
  // CONTRACT-DRAFT-1: null is a contract without a number of its own. The
  // compiler refuses it on every other kind of document but a label.
  identityFieldId: id.nullable(),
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
    pageSize: z.enum(['A4', 'LETTER', ...LABEL_SIZE_IDS]),
  }),
  layout: z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('heading'), text: label }),
        z.strictObject({
          kind: z.literal('text'),
          text: z.string().trim().min(1).max(500),
        }),
        headerField,
        z.strictObject({
          kind: z.literal('table'),
          label,
          queryId: id,
          parentRelationId: id,
          currencyFieldId: id.nullable(),
          columns: z.array(column).min(1).max(6),
          order: lineOrder.optional(),
        }),
        // SCAN-1: the code of the record, as a QR code or as bars.
        z.strictObject({
          kind: z.literal('code'),
          // `link`: a QR code that says it behind our own address.
          draw: z.enum(['qr', 'bars', 'link']),
        }),
        // YEAR-SLIPS-1: where the figures of the row stand, by the names the
        // report gives them; its further columns are a table under `label`.
        z.strictObject({ kind: z.literal('row'), label }),
        // YEAR-SLIPS-1: a field of the company the paper is of.
        field.extend({ kind: z.literal('company') }),
        // PAPERS-LINKED-1: a figure the record's own read works out.
        field.extend({ kind: z.literal('worked') }),
        z.strictObject({
          kind: z.literal('linkedTable'),
          label,
          ...linkedRows,
          sum: field.optional(),
          lines: z.strictObject(linkedRows).optional(),
        }),
      ]),
    )
    .min(1)
    .max(24),
  pageNumbers: z.boolean(),
});

export const usesPaperGaps = ({
  layout,
}: Pick<z.infer<typeof DocumentTemplateRevisionSchema>, 'layout'>): boolean =>
  layout.some((block) =>
    block.kind === 'field'
      ? block.empty !== undefined
      : block.kind === 'table' &&
        (block.order !== undefined ||
          block.columns.some(({ empty }) => empty !== undefined)),
  );

export const DocumentTemplatePointerSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  templateId: id,
  activeRevisionId: id.nullable(),
});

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
  // LINK-DAYS-1: more than 24 hours only in whole days, and only for a link
  // that asks to approve or decline (the refinement below).
  maximumLifetimeHours: z
    .number()
    .int()
    .min(1)
    .max(CUSTOMER_LINK_DAYS * 24)
    .refine(
      (hours) => hours <= CUSTOMER_LINK_HOURS || hours % 24 === 0,
      'A link lasts up to 24 hours, or whole days.',
    ),
  // READ-LINK-90-1: how long it can be read, counted from the sending. For a
  // link that asks to approve or decline, the hours above are its time to answer.
  readableDays: z.number().int().min(1).max(CUSTOMER_LINK_READ_DAYS).optional(),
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

/**
 * The right to show one field to a customer; `customer_disclose_permission`
 * (0324) says the same. A record's stage has an ID of its own kind.
 */
export const customerDisclosePermission = (fieldId: string): string =>
  fieldId
    .replace(
      ':derived_state_field.',
      ':permission.customer_disclose_derived_state_field.',
    )
    .replace(':field.', ':permission.customer_disclose_');

export function templateFieldIds(revision: DocumentTemplateRevision): string[] {
  return [
    ...new Set(
      [
        revision.identityFieldId,
        revision.currencyFieldId,
        ...revision.layout.flatMap((block) =>
          block.kind === 'field' ||
          block.kind === 'worked' ||
          block.kind === 'company'
            ? [block.fieldId]
            : block.kind === 'linkedTable'
              ? [...block.columns, ...(block.lines?.columns ?? [])].map(
                  (column) => column.fieldId,
                )
              : block.kind === 'table'
                ? [
                    block.currencyFieldId,
                    ...(block.order ? [block.order.fieldId] : []),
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
