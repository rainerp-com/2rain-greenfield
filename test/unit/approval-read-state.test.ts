/**
 * BATCH-250A fix (review M2-a, M2-b, M2-c, M2-d; rulings): only a policy
 * denial of the record's read is "may not read"; any other read failure
 * refuses Approve with its own sentence and never names the owner; the owner
 * is named only where the owner can approve this request; the workflow
 * approval page hides the summary and inputs and refuses Approve, before the
 * worker is asked, where the read gateway refuses.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APPROVAL_READ_REQUIRED_SENTENCE,
  approvalReadSentence,
} from '../../packages/runtime/src/record-approvals.js';
import { readStateOf } from '../../packages/runtime/src/record-read-state.js';
import { SemanticQueryPolicyDeniedError } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  loadWorkflowApprovals,
  type ApprovalPlan,
  type WorkflowApprovalsService,
} from '../../apps/web/src/workflow-approvals.js';

const GET = 'northstar.app:query.custom_pay_note_get';
const TYPE = 'northstar.app:entity.custom_pay_note';
const query = { queryId: GET };
const scoped = {
  queryId: GET,
  legalEntityScope: { operand: { parameterId: 'company' } },
} as never;
const target = (companyId: string | null = null) => ({
  recordType: TYPE,
  recordId: 'rec-1',
  companyId,
});
type Queries = Parameters<typeof readStateOf>[0];
const gateway = (invoke: () => Promise<unknown>) =>
  ({ invoke }) as unknown as Queries;

test('review M2-c: only a policy denial of the read is "may not read"', async () => {
  const denied = gateway(async () => {
    throw new SemanticQueryPolicyDeniedError(GET, {
      release: { releaseId: 'r', contentHash: 'h' },
    } as never);
  });
  const notFound = gateway(async () => ({ outcome: 'not-found', records: [] }));
  const other = gateway(async () => ({
    outcome: 'exact',
    records: [{ recordId: 'rec-2' }],
  }));
  const exact = gateway(async () => ({
    outcome: 'exact',
    records: [{ recordId: 'rec-1' }],
  }));
  const view = {} as never;
  assert.equal(await readStateOf(exact, view, query, target()), 'read');
  assert.equal(await readStateOf(denied, view, query, target()), 'policy');
  for (const [queries, q, at, what] of [
    [notFound, query, target(), 'a record that was not returned'],
    [other, query, target(), 'another record returned'],
    [undefined, query, target(), 'a view of another person'],
    [exact, scoped, target(null), 'a company-scoped read with no company'],
    [exact, undefined, target(), 'a record type with no get query'],
  ] as const)
    assert.equal(
      await readStateOf(queries, view, q, at),
      'unavailable',
      `${what} was taken for a policy denial`,
    );
  // A record not written yet asks the type's read: refused is policy.
  const eligibility = (answer: 'eligible' | 'ineligible') =>
    ({
      invoke: exact!.invoke,
      previewEligibility: async () => answer,
    }) as unknown as Queries;
  const create = { ...target(), recordId: null };
  assert.equal(
    await readStateOf(eligibility('eligible'), view, query, create),
    'read',
  );
  assert.equal(
    await readStateOf(eligibility('ineligible'), view, query, create),
    'policy',
  );
  assert.equal(await readStateOf(exact, view, query, create), 'unavailable');
});

test('review M2-a, M2-c: the sentence names the owner only where the owner can approve, and a failed read never does', () => {
  const pending = { status: 'PENDING' as const };
  const approved = { status: 'APPROVED' as const };
  assert.equal(
    approvalReadSentence({ ...pending, readRefused: 'policy' }, true),
    APPROVAL_READ_REQUIRED_SENTENCE,
  );
  const selfBarred = approvalReadSentence(
    { ...pending, readRefused: 'policy' },
    false,
  );
  assert.doesNotMatch(
    selfBarred,
    /owner/u,
    'the page says the owner can approve a request the owner may have made and may not decide',
  );
  assert.match(selfBarred, /Another person who may read the record/u);
  for (const mayDecide of [true, false]) {
    const failed = approvalReadSentence(
      { ...pending, readRefused: 'unavailable' },
      mayDecide,
    );
    assert.match(failed, /could not be read just now/u);
    assert.match(failed, /Try again/u);
    assert.doesNotMatch(
      failed,
      /owner|may not read/u,
      'a read that failed for another reason was called "may not read" or sent to the owner',
    );
    // SOURCES-MORE-1: nobody declines what they may not read either, so no
    // Decline is mentioned, whatever the request's state.
    for (const readRefused of ['policy', 'unavailable'] as const)
      for (const state of [pending, approved])
        assert.doesNotMatch(
          approvalReadSentence({ ...state, readRefused }, mayDecide),
          /decline/iu,
          'a request was offered a Decline it does not have',
        );
  }
  assert.doesNotMatch(
    approvalReadSentence({ ...approved, readRefused: 'policy' }, false),
    /owner/u,
  );
});

test('review M2-b, M2-d: the workflow approval page hides the summary and inputs and refuses Approve where the read gateway refuses', async () => {
  const plan: ApprovalPlan = {
    runId: '00000000-0000-4000-8000-000000000001',
    cursor: 0,
    fence: '7',
    digest: 'a'.repeat(64),
    companyId: null,
    operationId: 'northstar.app:operation.custom_pay_note_update',
    summary: 'Raise Ben to 42/h',
    input: { recordId: 'rec-1', patch: { rate: '42' } },
  };
  let decided = 0;
  const service: WorkflowApprovalsService = {
    worklist: async () => ({ approvals: [plan], suspended: [] }),
    decide: async () => {
      decided += 1;
      return true;
    },
    remedy: async () => null,
  };
  const submission = {
    action: 'approve',
    runId: plan.runId,
    cursor: '0',
    fence: plan.fence,
    digest: plan.digest,
  };
  for (const state of ['policy', 'unavailable'] as const) {
    const page = await loadWorkflowApprovals(
      {} as never,
      service,
      submission,
      async () => state,
    );
    assert.equal(decided, 0, `Approve reached the worker on a ${state} read`);
    assert.equal(page.message?.code, 'WORKFLOW_APPROVAL_REFUSED');
    const shown = page.worklist.approvals[0]!;
    assert.equal(shown.summary, '', 'the step summary was shown');
    assert.equal(shown.input, null, 'the step inputs were shown');
    assert.equal(shown.readRefused, state);
  }
  const readable = await loadWorkflowApprovals(
    {} as never,
    service,
    submission,
    async () => 'read',
  );
  assert.equal(decided, 1);
  assert.equal(readable.worklist.approvals[0]!.summary, plan.summary);
  // Decline is never refused for want of the read.
  await loadWorkflowApprovals(
    {} as never,
    service,
    { ...submission, action: 'decline' },
    async () => 'policy',
  );
  assert.equal(decided, 2);
});

test('READ-SCOPE-1: a waiting step with a value this person may not see has neither that value, a summary nor Approve; somebody else’s is not there', async () => {
  const plan: ApprovalPlan = {
    runId: '00000000-0000-4000-8000-000000000001',
    cursor: 0,
    fence: '7',
    digest: 'a'.repeat(64),
    companyId: null,
    operationId: 'northstar.app:operation.custom_pay_note_update',
    summary: 'Raise Ben to 42/h',
    input: { recordId: 'rec-1', patch: { rate: '42', note: 'New' } },
  };
  const decided: string[] = [];
  const service: WorkflowApprovalsService = {
    worklist: async () => ({ approvals: [plan], suspended: [] }),
    decide: async (_actor, _selection, decision) => {
      decided.push(decision);
      return true;
    },
    remedy: async () => null,
  };
  const press = (
    action: string,
    asRead: (one: ApprovalPlan) => Promise<ApprovalPlan | null>,
  ) =>
    loadWorkflowApprovals(
      {} as never,
      service,
      {
        action,
        runId: plan.runId,
        cursor: '0',
        fence: plan.fence,
        digest: plan.digest,
      },
      async () => 'read',
      asRead,
    );
  const unseen = async (one: ApprovalPlan) => ({
    ...one,
    summary: '',
    input: { recordId: 'rec-1', patch: { note: 'New' } },
    withheldFieldIds: ['rate'],
  });
  const page = await press('approve', unseen);
  assert.deepEqual(decided, [], 'an unseen value was approved');
  assert.equal(page.message?.code, 'WORKFLOW_APPROVAL_REFUSED');
  assert.doesNotMatch(JSON.stringify(page.worklist.approvals), /42/u);
  await press('decline', unseen);
  assert.deepEqual(decided, ['DECLINED']);
  for (const action of ['approve', 'decline']) {
    const none = await press(action, async () => null);
    assert.equal(none.message?.code, 'WORKFLOW_APPROVAL_REFUSED');
    assert.deepEqual(none.worklist.approvals, []);
  }
  assert.deepEqual(decided, ['DECLINED'], 'somebody else’s was decided');
});
