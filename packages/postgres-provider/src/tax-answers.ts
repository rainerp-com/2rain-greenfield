/**
 * SALES-TAX-T4A: the tax rules' answers for the lines of one bill, read from
 * the database (0304) for the issue and for the bill's own page. The words are
 * in `tax-answer-words.ts`.
 */
import type { Pool, PoolClient } from 'pg';

import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { withTrustedRequestRead } from './request-context.js';
import type {
  TaxAnswer,
  TaxReasons,
} from '../../canonical-model/src/tax-answer-words.js';

export async function taxAnswers(
  client: PoolClient,
  view: Pick<RequestRuntimeView, 'release'>,
  entityId: string,
  recordId: string,
  company: string,
): Promise<ReadonlyMap<string, TaxAnswer>> {
  const { rows } = await client.query<{ answers: readonly TaxAnswer[] }>(
    'SELECT platform.open_item_tax_answers($1,$2,$3,$4) AS answers',
    [view.release.releaseId, entityId, recordId, company],
  );
  return new Map(rows[0]!.answers.map((answer) => [answer.lineId, answer]));
}

/**
 * Read for the page of a taxed document only, through the right to read that
 * document (0304). Every other record type asks the database nothing.
 */
export function taxReasonsRead(pool: Pool) {
  return async (
    view: RequestRuntimeView,
    record: { readonly entityId: string; readonly recordId: string },
    readId: string,
  ): Promise<TaxReasons | null> => {
    const taxed = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).some((operation) => {
      const openItem = 'openItem' in operation ? operation.openItem : undefined;
      const issue = openItem && 'issue' in openItem ? openItem.issue : openItem;
      return (
        isOpenItemIssue(issue) &&
        issue.item.entityId === record.entityId &&
        issue.tax !== undefined &&
        !issue.tax.fromInvoice
      );
    });
    if (!taxed) return null;
    return withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ reasons: TaxReasons | null }>(
            'SELECT platform.document_tax_reasons($1,$2,$3) AS reasons',
            [view.release.releaseId, readId, record.recordId],
          )
        ).rows[0]?.reasons ?? null,
    );
  };
}
