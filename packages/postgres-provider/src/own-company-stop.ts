/**
 * TOGETHER-1: whether the second half of a sale between own companies would be
 * refused, asked of a draft in the transaction that makes it (0385), so that a
 * press never books an income whose bill cannot be made over there.
 */
import type { PoolClient } from 'pg';

import {
  ownBillStopWords,
  type OwnBillStop,
} from '../../canonical-model/src/own-company-bills.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

/** The words of 0385, or null: nothing stands in the way, the customer is no
 * company of ours, or this person may not make the bill there; which of these
 * is not told. */
export async function ownCompanyStop(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  entityId: string,
  recordId: string,
): Promise<string | null> {
  const { rows } = await client.query<{
    facts: { taxed: string | null; otherCurrency: boolean } | null;
  }>('SELECT platform.intercompany_bill_facts($1,$2,$3,$4) AS facts', [
    view.release.releaseId,
    company,
    entityId,
    recordId,
  ]);
  const facts = rows[0]?.facts;
  const why: OwnBillStop | null = facts?.taxed
    ? 'taxed'
    : facts?.otherCurrency
      ? 'otherCurrency'
      : null;
  return why && ownBillStopWords(why, 'the other company', 0);
}
