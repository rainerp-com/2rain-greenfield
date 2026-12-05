import {
  STATEMENT_CHILDREN,
  STATEMENT_ENTITY,
  STATEMENT_HEADER,
  STATEMENT_PARENT,
  statementField,
} from '../../packages/canonical-model/src/customer-statement.js';
import type { DocumentTemplateRevision } from '../../packages/canonical-model/src/document-template-schema.js';
import { balanceSurface } from './open-item-account-fixture.js';
import { NS } from './open-item-fixture.js';

export function customerStatementTemplate(
  company: string,
  key = 'aspen_statement',
  surface = balanceSurface,
): DocumentTemplateRevision {
  const field = (role: string, label: string) => ({
    fieldId: statementField(role),
    label,
  });
  return {
    schemaVersion: 'v6',
    templateId: NS + ':template.custom_' + key,
    revisionId: NS + ':revision.custom_' + key + '_1',
    entityId: STATEMENT_ENTITY,
    label: 'Customer Statement',
    documentKind: 'customerStatement',
    statementSource: {
      kind: 'frozenOpenItemStatement/v1',
      accountSurfaceId: surface,
      companies: [company],
    },
    headerQueryId: STATEMENT_HEADER,
    identityFieldId: statementField('identity'),
    currencyFieldId: statementField('currency'),
    format: {
      locale: 'en-CA',
      timeZone: 'America/Edmonton',
      currency: 'CAD',
      dateStyle: 'medium',
      numberGrouping: true,
      pageSize: 'LETTER',
    },
    layout: [
      { kind: 'heading', text: 'Customer Statement' },
      { kind: 'field', ...field('customer', 'Customer') },
      { kind: 'field', ...field('date', 'Business date') },
      { kind: 'field', ...field('currency', 'Currency') },
      { kind: 'field', ...field('charges', 'Open charges') },
      { kind: 'field', ...field('credit', 'Unapplied credit') },
      { kind: 'field', ...field('net', 'Net owed') },
      { kind: 'field', ...field('overdue', 'Overdue charges') },
      {
        kind: 'table',
        label: 'Open items',
        queryId: STATEMENT_CHILDREN,
        parentRelationId: STATEMENT_PARENT,
        currencyFieldId: null,
        columns: [
          field('number', 'Document'),
          field('document_date', 'Date'),
          field('due_date', 'Due'),
          field('original', 'Original'),
          field('applied', 'Applied'),
          field('open', 'Still open'),
        ],
      },
    ],
    pageNumbers: true,
  };
}
