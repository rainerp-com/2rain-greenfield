/**
 * PART-FOR-JOB-1: the same business with stock kept in its books: a bill for an
 * arrival, one for work done outside, and what each account holds.
 */
import type { Pool } from 'pg';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { enrolBuilderBooks } from './builder-stock-books.js';
import {
  ARRIVAL,
  companyDay,
  entity,
  JOB,
  ns,
  type Json,
} from './part-for-record-designs.js';
import type { PartForRecordWorld } from './part-for-record-world.js';

import { JOB_INVOICE } from './part-for-record-bills.js';

export * from './part-for-record-bills.js';

type DraftedLine = [values: Json, links: Record<string, string>, total: string];
/** Enrols the company's books, then what a person does with them. */
export async function partForRecordBooks(
  w: PartForRecordWorld,
  pool: Pool,
  first?: readonly string[],
) {
  const books = await enrolBuilderBooks(pool, [...w.scope], false, 'receive');
  for (const [code, role] of [
    ['2000', 'payable'],
    ['6000', 'expense'],
    ['1100', 'receivable'],
    ['4000', 'revenue'],
  ])
    await pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
      [...w.scope, code, 'northstar.ledger:role.' + role],
    );
  const stock = deriveLineStockIds(entity(`${JOB}_lines`));
  for (const operation of first ?? [
    `${ns}operation.${ARRIVAL}_action_receive_stock`,
    stock.issueOperationId,
  ])
    await books.enable(operation);
  /** What each account holds, debit less credit. */
  const ledger = async () =>
    Object.fromEntries(
      (
        await pool.query<{ code: string; net: string }>(
          `SELECT a.account_code AS code,
                  (sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)/100.0)::numeric(12,2)::text AS net
             FROM platform.ledger_lines l
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
            GROUP BY 1 ORDER BY 1`,
          w.scope,
        )
      ).rows.map((r) => [r.code, r.net]),
    );

  /** One bill of one line, still in draft. */
  const drafted = async (
    type: string,
    values: Json,
    links: Record<string, string>,
    total: string,
    currency = 'CAD',
  ) => {
    const { recordId } = await w.world.create(
      type,
      { name: 'Bill', currency, document_date: companyDay() },
      type === JOB_INVOICE
        ? { customer: w.customer }
        : { supplier: w.supplier },
    );
    await w.world.create(
      `${type}_lines`,
      { line_number: '1', amount: total, ...values },
      { parent: recordId, ...links },
    );
    return recordId;
  };
  /** The same, reviewed and confirmed as its page does it. */
  const issue = async (type: string, ...line: DraftedLine) =>
    w.posted(
      `${ns}operation.${type}_action_issue`,
      await drafted(type, ...line),
    );
  return { books, ledger, drafted, issue };
}
