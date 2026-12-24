/**
 * The designs of `part-for-record-books.ts`, apart from its database helpers,
 * so that a unit test reads a design without starting one.
 */
/**
 * PART-FOR-JOB-1: the same business with stock kept in its books: a bill for an
 * arrival, one for work done outside, and what each account holds.
 */
import assert from 'node:assert/strict';
import {
  draftReceiptPayable,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import {
  ARRIVAL,
  changed,
  entity,
  field,
  JOB,
  ORDER,
  relation,
  type Json,
} from './part-for-record-designs.js';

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
