import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { formatDecimal, safeDocumentPdfText, } from './document-template-sources.js';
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
export function printsTax(view, template) {
    const shown = new Set(template.layout.flatMap((block) => block.kind === 'field' ? [block.fieldId] : []));
    return parsePinnedOperationCatalog(view.projections.operation.payload).some((operation) => {
        const openItem = 'openItem' in operation ? operation.openItem : undefined;
        const issue = openItem && 'issue' in openItem ? openItem.issue : openItem;
        return (isOpenItemIssue(issue) &&
            issue.item.entityId === template.entityId &&
            [issue.item.totalFieldId, issue.tax?.taxTotalFieldId].some((id) => id !== undefined && shown.has(id)));
    });
}
/** Whether a bill to a customer of this type is taxed by the codes of its lines. */
export function taxedByCode(view, entityId) {
    return parsePinnedOperationCatalog(view.projections.operation.payload).some((operation) => {
        const openItem = 'openItem' in operation ? operation.openItem : undefined;
        const issue = openItem && 'issue' in openItem ? openItem.issue : openItem;
        return (isOpenItemIssue(issue) &&
            issue.item.entityId === entityId &&
            issue.tax?.direction === 'output' &&
            issue.tax.effect === 'charge' &&
            !issue.tax.fromInvoice);
    });
}
export async function readPrintedTax(client, view, template, recordId) {
    const { rows } = await client.query('SELECT platform.document_tax_printed($1,$2,$3) AS printed', [
        view.release.releaseId,
        template.headerQueryId,
        recordId,
    ]);
    return rows[0]?.printed?.taxes ?? [];
}
/** The paper's blocks with the tax after its last table, before the totals. */
export function withPrintedTax(blocks, taxes, format) {
    if (!taxes.length)
        return blocks;
    const words = format.locale === 'fr-CA' ? FRENCH : ENGLISH;
    const amount = (value) => formatDecimal(value, format);
    const text = (value) => ({
        kind: 'text',
        text: safeDocumentPdfText(value),
    });
    const charged = taxes.filter((tax) => tax.rates.length);
    const numbers = [
        ...new Set(taxes.flatMap((tax) => tax.number ? [`${tax.place}, ${words.number}: ${tax.number}`] : [])),
    ];
    const added = [
        ...(charged.length
            ? [
                {
                    kind: 'table',
                    title: words.title,
                    columns: words.columns,
                    // One tax is rounded once, also where its lines had two rates.
                    rows: charged.map((tax) => [
                        tax.name,
                        tax.rates.map(({ rate }) => `${rate} %`).join(' + '),
                        tax.rates.map(({ base }) => amount(base)).join(' + '),
                        amount(tax.tax),
                    ].map(safeDocumentPdfText)),
                },
            ]
            : []),
        ...taxes.flatMap((tax) => tax.notTaxed.map((one) => text(`${tax.name}: ${words.not} ${amount(one.base)}. ${one.reason}`))),
        ...numbers.map(text),
    ];
    const last = blocks.map((block) => block.kind).lastIndexOf('table');
    const at = last < 0 ? blocks.length : last + 1;
    return [...blocks.slice(0, at), ...added, ...blocks.slice(at)];
}
