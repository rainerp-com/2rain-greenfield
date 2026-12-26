/**
 * PROOF-3: a paper of one record type, as a change of Customize. Apart from the
 * company, so that a unit test takes it without a database.
 */
import { N, ZONE, entity, field, type Json } from './proof-names.js';

export const paper = (
  type: string,
  label: string,
  fields: readonly (readonly [label: string, fieldId: string])[],
  table?: Json,
) => ({
  kind: 'addDocumentTemplateRevision',
  schemaVersion: 'northstar.document-template-revision/v1',
  templateId: `${N}template.${type}_paper`,
  revisionId: `${N}revision.${type}_paper_1`,
  previousRevisionId: null,
  entityId: entity(type),
  label,
  documentKind: 'quote',
  headerQueryId: `${N}query.${type}_get`,
  identityFieldId: field(`${type}_name`),
  currencyFieldId: null,
  format: {
    locale: 'en-CA',
    timeZone: ZONE,
    currency: 'CAD',
    dateStyle: 'medium',
    numberGrouping: true,
    pageSize: 'LETTER',
  },
  layout: [
    { kind: 'heading', text: label },
    ...fields.map(([one, fieldId]) => ({
      kind: 'field',
      label: one,
      fieldId,
    })),
    ...(table ? [table] : []),
  ],
  pageNumbers: true,
});
