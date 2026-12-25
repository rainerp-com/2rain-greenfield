/**
 * SALES-TAX-T3A: the tax of an issued document on its paper: each tax by name,
 * its rate, the amount it was taken on and the tax, what was not taxed and why,
 * and the company's own tax number. All of it is what was stored when the
 * document was issued, read through `platform.document_tax_printed` (0297),
 * which rides on the person's right to read the document. It is printed only on
 * a paper that shows the document's total or its tax, never on one that keeps
 * the amounts to itself.
 */
import type { PoolClient } from 'pg';

import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import type { DocumentTemplateRevision } from '../../canonical-model/src/document-template-schema.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { DocumentPdfInput } from './document-pdf.js';
import {
  formatDecimal,
  safeDocumentPdfText,
} from './document-template-sources.js';

interface PrintedTax {
  readonly name: string;
  readonly place: string;
  readonly number: string | null;
  readonly tax: string;
  readonly rates: readonly { readonly rate: string; readonly base: string }[];
  readonly notTaxed: readonly {
    readonly reason: string;
    readonly base: string;
  }[];
}

const ENGLISH = {
  title: 'Tax',
  columns: ['Tax', 'Rate', 'On', 'Amount'],
  number: 'tax number',
  not: 'not charged on',
};
const FRENCH = {
  title: 'Taxe',
  columns: ['Taxe', 'Taux', 'Sur', 'Montant'],
  number: 'numéro de taxe',
  not: 'non perçue sur',
};

/**
 * Whether this paper shows the total or the tax of a type that is issued.
 * Whether the document bears tax is asked of the document, never of the
 * release: a bill issued with tax prints it also after a release without tax
 * was put back.
 */
export function printsTax(
  view: Pick<RequestRuntimeView, 'projections'>,
  template: DocumentTemplateRevision,
): boolean {
  const shown = new Set(
    template.layout.flatMap((block) =>
      block.kind === 'field' ? [block.fieldId] : [],
    ),
  );
  return parsePinnedOperationCatalog(view.projections.operation.payload).some(
    (operation) => {
      const openItem = 'openItem' in operation ? operation.openItem : undefined;
      const issue = openItem && 'issue' in openItem ? openItem.issue : openItem;
      return (
        isOpenItemIssue(issue) &&
        issue.item.entityId === template.entityId &&
        [issue.item.totalFieldId, issue.tax?.taxTotalFieldId].some(
          (id) => id !== undefined && shown.has(id),
        )
      );
    },
  );
}

/** Whether a bill to a customer of this type is taxed by the codes of its lines. */
export function taxedByCode(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
): boolean {
  return parsePinnedOperationCatalog(view.projections.operation.payload).some(
    (operation) => {
      const openItem = 'openItem' in operation ? operation.openItem : undefined;
      const issue = openItem && 'issue' in openItem ? openItem.issue : openItem;
      return (
        isOpenItemIssue(issue) &&
        issue.item.entityId === entityId &&
        issue.tax?.direction === 'output' &&
        issue.tax.effect === 'charge' &&
        !issue.tax.fromInvoice
      );
    },
  );
}

export async function readPrintedTax(
  client: PoolClient,
  view: Pick<RequestRuntimeView, 'release'>,
  template: Pick<DocumentTemplateRevision, 'headerQueryId'>,
  recordId: string,
): Promise<readonly PrintedTax[]> {
  const { rows } = await client.query<{
    printed: { taxes: readonly PrintedTax[] } | null;
  }>('SELECT platform.document_tax_printed($1,$2,$3) AS printed', [
    view.release.releaseId,
    template.headerQueryId,
    recordId,
  ]);
  return rows[0]?.printed?.taxes ?? [];
}

/** The paper's blocks with the tax after its last table, before the totals. */
export function withPrintedTax(
  blocks: DocumentPdfInput['blocks'],
  taxes: readonly PrintedTax[],
  format: DocumentTemplateRevision['format'],
): DocumentPdfInput['blocks'] {
  if (!taxes.length) return blocks;
  const words = format.locale === 'fr-CA' ? FRENCH : ENGLISH;
  const amount = (value: string) => formatDecimal(value, format);
  const text = (value: string) => ({
    kind: 'text' as const,
    text: safeDocumentPdfText(value),
  });
  const charged = taxes.filter((tax) => tax.rates.length);
  const numbers = [
    ...new Set(
      taxes.flatMap((tax) =>
        tax.number ? [`${tax.place}, ${words.number}: ${tax.number}`] : [],
      ),
    ),
  ];
  const added: DocumentPdfInput['blocks'] = [
    ...(charged.length
      ? [
          {
            kind: 'table' as const,
            title: words.title,
            columns: words.columns,
            // One tax is rounded once, also where its lines had two rates.
            rows: charged.map((tax) =>
              [
                tax.name,
                tax.rates.map(({ rate }) => `${rate} %`).join(' + '),
                tax.rates.map(({ base }) => amount(base)).join(' + '),
                amount(tax.tax),
              ].map(safeDocumentPdfText),
            ),
          },
        ]
      : []),
    ...taxes.flatMap((tax) =>
      tax.notTaxed.map((one) =>
        text(`${tax.name}: ${words.not} ${amount(one.base)}. ${one.reason}`),
      ),
    ),
    ...numbers.map(text),
  ];
  const last = blocks.map((block) => block.kind).lastIndexOf('table');
  const at = last < 0 ? blocks.length : last + 1;
  return [...blocks.slice(0, at), ...added, ...blocks.slice(at)];
}
