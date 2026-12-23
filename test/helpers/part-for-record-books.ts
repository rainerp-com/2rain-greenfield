/**
 * PART-FOR-JOB-1: the same business with stock kept in its books: a bill for an
 * arrival, one for work done outside, and what each account holds.
 */
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  draftReceiptPayable,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import { enrolBuilderBooks } from './builder-stock-books.js';
import {
  ARRIVAL,
  changed,
  companyDay,
  entity,
  field,
  JOB,
  ns,
  ORDER,
  relation,
  type Json,
} from './part-for-record-designs.js';
import type { PartForRecordWorld } from './part-for-record-world.js';

export const BILL = 'custom_supplier_bill';
export const OUTSIDE = 'custom_outside_bill';
export const OUTSIDE_CREDIT = 'custom_outside_credit';
export const JOB_INVOICE = 'custom_job_invoice';

/** The bill for an arrival, and one for work done outside, per job. */
export function withBills(base: Json): Json {
  const billed = draftReceiptPayable(base, 'Supplier bill', {
    target: entity(`${ARRIVAL}_lines`),
    account: entity('party'),
    product: entity('item'),
    prefix: 'SB',
    comparison: {
      orderAccountRelationId: relation(`${ORDER}_supplier`),
      orderUnitPriceFieldId: field(`${ORDER}_lines_unit_rate`),
    },
  });
  assert.ok(billed, 'the bill of an arrival is not offered');
  return withJobLines(
    changed(base, billed),
    OUTSIDE,
    openDocument(
      entity(OUTSIDE),
      'Outside bill',
      entity('party'),
      'OB',
      'debit',
      'payable',
    ),
  );
}

/** A money document whose lines name a job, and an order's line. */
const withJobLines = (base: Json, type: string, document: unknown): Json => {
  const patches = [...(document as Json[])];
  const posting = patches.pop()!;
  return changed(base, {
    kind: 'changeSet',
    patches: [
      ...patches,
      {
        kind: 'addLink',
        entity: entity(`${type}_lines`),
        label: 'Job',
        target: entity(JOB),
      },
      {
        kind: 'addLink',
        entity: entity(`${type}_lines`),
        label: 'Ordered as',
        target: entity(`${ORDER}_lines`),
      },
      { ...posting, costObjectLink: relation(`${type}_lines_job`) },
    ],
  });
};

/** What takes a cost away again, and what a customer is billed, per job. */
export const withCreditAndInvoice = (base: Json): Json =>
  withJobLines(
    withJobLines(
      base,
      OUTSIDE_CREDIT,
      openDocument(
        entity(OUTSIDE_CREDIT),
        'Outside credit',
        entity('party'),
        'OC',
        'credit',
        'payable',
        'northstar.ledger:role.expense',
      ),
    ),
    JOB_INVOICE,
    openDocument(
      entity(JOB_INVOICE),
      'Job invoice',
      entity('party'),
      'JI',
      'debit',
      'receivable',
    ),
  );

type DraftedLine = [values: Json, links: Record<string, string>, total: string];
/** Enrols the company's books, then what a person does with them. */
export async function partForRecordBooks(w: PartForRecordWorld, pool: Pool) {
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
  await books.enable(`${ns}operation.${ARRIVAL}_action_receive_stock`);
  await books.enable(stock.issueOperationId);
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
  ) => {
    const { recordId } = await w.world.create(
      type,
      { name: 'Bill', currency: 'CAD', document_date: companyDay() },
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
