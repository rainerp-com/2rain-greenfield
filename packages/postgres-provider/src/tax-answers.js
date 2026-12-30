import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { withTrustedRequestRead } from './request-context.js';
export async function taxAnswers(client, view, entityId, recordId, company) {
    const { rows } = await client.query('SELECT platform.open_item_tax_answers($1,$2,$3,$4) AS answers', [view.release.releaseId, entityId, recordId, company]);
    return new Map(rows[0].answers.map((answer) => [answer.lineId, answer]));
}
/**
 * Read for the page of a taxed document only, through the right to read that
 * document (0321). Every other record type asks the database nothing.
 */
export function taxReasonsRead(pool) {
    return async (view, record, readId) => {
        const taxed = parsePinnedOperationCatalog(view.projections.operation.payload).some((operation) => {
            const openItem = 'openItem' in operation ? operation.openItem : undefined;
            const issue = openItem && 'issue' in openItem ? openItem.issue : openItem;
            return (isOpenItemIssue(issue) &&
                issue.item.entityId === record.entityId &&
                issue.tax !== undefined &&
                !issue.tax.fromInvoice);
        });
        if (!taxed)
            return null;
        return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.document_tax_reasons($1,$2,$3) AS reasons', [view.release.releaseId, readId, record.recordId])).rows[0]?.reasons ?? null);
    };
}
