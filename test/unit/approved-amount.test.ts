/**
 * APPROVED-AMOUNT-1 without a database: who is told the figure of a refusal,
 * how it reads on the page, and what the approval of a record says once its
 * amount is another one.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { recordApprovalFacts } from '../../apps/web/src/surface-composition.js';
import { insideApproved } from '../../packages/canonical-model/src/approval-amount.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  APPROVED_AMOUNT_KEPT,
  approvedFigure,
  tellingApprovedAmount,
} from '../../packages/postgres-provider/src/approved-amount.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { ModuleRuntimeInterpreterError } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { projectionBinding } from '../../packages/postgres-provider/src/serving-gateways.js';
import type { RecordApprovalRequest } from '../../packages/runtime/src/record-approvals.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  approvedAmountRelease,
  EST,
  field,
} from '../helpers/approved-amount-design.js';

const RECORD = '71000000-0000-4000-8000-000000000077';
const PLAIN = 'Approved by Priya Holt. Take the approval back.';
const TOLD = 'Approved at 980.00 by Priya Holt. Take the approval back.';

test('the figure is told only where the person’s own read shows the amount', async () => {
  const view = viewOf(approvedAmountRelease());
  const said = async (invoke: () => Promise<unknown>) => {
    const error = await tellingApprovedAmount(
      { invoke } as unknown as SemanticQueryGateway,
      view,
      new ModuleRuntimeInterpreterError(
        APPROVED_AMOUNT_KEPT,
        PLAIN,
        `northstar.app:operation.${EST}_action_approve`,
        { told: TOLD, recordId: RECORD, companyId: RECORD },
      ),
    );
    assert.ok(error instanceof ModuleRuntimeInterpreterError);
    // The figure travels no further than the sentence.
    assert.deepEqual({ ...error.details }, {});
    return error.message;
  };
  const record = (more: object) => async () => ({
    outcome: 'exact',
    records: [{ recordId: RECORD, revision: 1, ...more }],
  });
  const amount = field(`${EST}_amount`);
  assert.equal(await said(record({ values: { [amount]: '980' } })), TOLD);
  for (const read of [
    record({ values: { [amount]: null }, withheldFieldIds: [amount] }),
    record({ values: {} }),
    async () => ({ outcome: 'notFound', records: [] }),
    async () => {
      throw new Error('denied');
    },
  ])
    assert.equal(
      await said(read),
      PLAIN,
      'APPROVED-AMOUNT-1 told: a person who may not read the amount was told it',
    );
  const other = new Error('something else');
  assert.equal(
    await tellingApprovedAmount({} as SemanticQueryGateway, view, other),
    other,
  );
});

test('an order’s total is inside what was approved only at or below it, in the same currency', () => {
  const at = (amount: string | null, currency = 'CAD') => ({
    amount,
    currency,
  });
  const inside = (
    now: ReturnType<typeof at>,
    kind: Parameters<typeof insideApproved>[0] = 'orderTotal',
  ) => insideApproved(kind, at('900.00'), now);
  assert.equal(inside(at('540.00')), true);
  assert.equal(inside(at('900')), true);
  assert.equal(
    inside(at('900.01')),
    false,
    'APPROVED-AMOUNT-1 bound: 900.01 passed for an approved 900.00',
  );
  assert.equal(
    inside(at('540.00', 'USD')),
    false,
    'APPROVED-AMOUNT-1 currency: 540.00 USD passed for an approved 900.00 CAD',
  );
  assert.equal(inside(at(null)), false);
  // A record's own amount or total was approved as it is, down as well as up.
  for (const kind of ['field', 'total'] as const)
    assert.equal(inside(at('540.00'), kind), false);
});

test('the refusal reaches the page in its own words', () => {
  assert.equal(
    plainRefusalSentence(
      new ModuleRuntimeInterpreterError(APPROVED_AMOUNT_KEPT, TOLD),
    ),
    TOLD,
  );
  assert.equal(approvedFigure('1020.0000'), '1,020.00');
  assert.equal(approvedFigure('-1234567.125'), '-1,234,567.125');
});

test('an amount that was changed before says what was approved and what it is now', () => {
  const request = {
    approvalId: RECORD,
    kind: 'move',
    recordId: RECORD,
    input: null,
    requestedBy: 'Nora',
    status: 'CONSUMED',
    amountStep: { step: 1, of: 1, amount: '980', currency: 'CAD' },
  } as unknown as RecordApprovalRequest;
  assert.match(
    recordApprovalFacts(
      { ...request, amountNow: { amount: '1020' } },
      new Map(),
    ),
    /Approved at 980\.00, now 1,020\.00\. Ask for the approval again/u,
  );
  assert.doesNotMatch(recordApprovalFacts(request, new Map()), /now/u);
});

/** A view that carries the pinned catalogs of a compiled release. */
function viewOf(release: unknown): RequestRuntimeView {
  const { compiled } = parseCompiledApplication(release).application;
  const of = (familyId: string) => ({
    ...projectionBinding(compiled, familyId),
    familyId,
    payloadSchemaVersion: 'northstar.query-catalog-payload/v0-provisional',
  });
  return {
    projections: {
      operation: of(PROJECTION_FAMILY_IDS.operationCatalog),
      query: of(PROJECTION_FAMILY_IDS.queryCatalog),
    },
  } as unknown as RequestRuntimeView;
}
