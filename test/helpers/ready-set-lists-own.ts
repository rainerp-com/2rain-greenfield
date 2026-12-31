/**
 * BOOKS-START-1: what a company books of its own beside the lists of a set, as a
 * person does it: an invoice that is read and then issued. Invented amounts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { INVOICE } from './move-in-world.js';
import type { ListsWorld } from './ready-set-lists-world.js';

/** 99.99 of the company's own, of 20 January 2026. */
export async function ownInvoice(w: ListsWorld, customer: string) {
  const { recordId } = await w.world.create(
    INVOICE,
    { name: 'First', currency: 'CAD', document_date: '2026-01-20' },
    { customer },
  );
  await w.world.create(
    `${INVOICE}_lines`,
    { line_number: '1', item: 'Mooring', amount: '99.99' },
    { parent: recordId },
  );
  const { entry, operationGateway, operationMediation } = w.world.runtime;
  const operationId = `northstar.app:operation.${INVOICE}_action_issue`;
  const done = await entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => {
      const { review, grant } = await operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        COMPANY,
      );
      return operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: review.input,
          confirmationGrant: grant,
          idempotencyKey: randomUUID(),
        },
        operationMediation.issueInvocation(view, 'UI'),
      );
    },
  );
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
}

/** The first day as somebody set it by hand, before any set was begun. */
export const dayByHand = async (w: ListsWorld, day: string) => {
  await w.asOwner(
    `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id,environment_id,company_id) DO UPDATE SET books_start=EXCLUDED.books_start`,
    [...w.scope, COMPANY, day],
  );
  await w.asOwner(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    [...w.scope, COMPANY],
  );
};
