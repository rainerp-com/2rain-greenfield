import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { stageReceiptIssueWith } from '../../packages/postgres-provider/src/receipt-issue-stage.js';

const digest = 'a'.repeat(64);
const target = {
  releaseId: '00000000-0000-4000-8000-000000000001',
  pointerId: '00000000-0000-4000-8000-000000000002',
  fence: 7,
  companyId: '00000000-0000-4000-8000-000000000003',
  entityId: 'tenant.entity.bill',
  operationId: 'tenant.operation.bill_issue',
  recordId: '00000000-0000-4000-8000-000000000004',
  expectedRevision: 2,
  expectedReviewDigest: digest,
  claimId: '00000000-0000-4000-8000-000000000005',
  grantId: '00000000-0000-4000-8000-000000000006',
};
const lines = [
  { lineId: 'l1', movementId: 'm1', quantity: '2', amountMinor: '800' },
  { lineId: 'l2', movementId: 'm1', quantity: '3', amountMinor: '1200' },
];
const plan = {
  companyId: target.companyId,
  releaseId: target.releaseId,
  entityId: target.entityId,
  operationId: target.operationId,
  recordId: target.recordId,
  expectedRevision: target.expectedRevision,
  lines,
  legs: [
    { side: 'D', accountId: 'clearing', amountMinor: '2000' },
    { side: 'C', accountId: 'payable', amountMinor: '2000' },
  ],
  reviewDigest: digest,
};
const claimRow = {
  release_id: target.releaseId,
  entity_id: target.entityId,
  record_id: target.recordId,
  reason_code: 'openItem.issue',
  grant_id: target.grantId,
  original_entry_id: null as string | null,
  current: true,
  staged: false,
};

function harness(
  opts: {
    claim?: Partial<typeof claimRow> | null;
    staged?: () => unknown[];
    reviewed?: Partial<typeof plan>;
  } = {},
) {
  const queries: { sql: string; params: unknown[] }[] = [];
  const reviews: Record<string, unknown>[] = [];
  const client = {
    async query(sql: string, params: unknown[]) {
      queries.push({ sql, params });
      if (sql.includes('platform.bill_clearing_claims'))
        return {
          rows: opts.claim === null ? [] : [{ ...claimRow, ...opts.claim }],
        };
      if (sql.includes('bill_stage_issue_splits'))
        return { rows: opts.staged ? opts.staged() : [{ staged: 2 }] };
      throw new Error('unexpected query ' + sql);
    },
  } as unknown as PoolClient;
  const review = async (_: PoolClient, t: Record<string, unknown>) => {
    reviews.push(t);
    if (t.expectedReviewDigest !== plan.reviewDigest)
      throw new Error('RECEIPT_ISSUE_REVIEW_STALE');
    return { ...plan, ...opts.reviewed } as never;
  };
  const run = (overrides: Record<string, unknown> = {}) =>
    stageReceiptIssueWith(review as never, client, {
      ...target,
      ...overrides,
    } as never);
  const stageCalls = () =>
    queries.filter((q) => q.sql.includes('bill_stage_issue_splits'));
  return { run, queries, reviews, stageCalls };
}

test('a reviewed bill stages its rebuilt plan against the fresh claim', async () => {
  const h = harness();
  const result = await h.run();
  assert.equal(result.staged, 2);
  assert.equal(result.claimId, target.claimId);
  assert.equal(h.reviews.length, 1);
  assert.equal(
    h.reviews[0]!.expectedReviewDigest,
    digest,
    'did not forward the approved review digest',
  );
  assert.ok(!('claimId' in h.reviews[0]!) && !('grantId' in h.reviews[0]!));
  const [call] = h.stageCalls();
  assert.ok(call, 'never staged the reviewed bill');
  assert.deepEqual(call.params.slice(0, 2), [target.companyId, target.claimId]);
  assert.deepEqual(
    JSON.parse(call.params[2] as string),
    plan,
    'staged something other than the rebuilt plan',
  );
  assert.equal(h.queries.length, 2);
  assert.ok(
    !h.queries.some((q) =>
      /\b(INSERT|UPDATE|DELETE|GRANT|COMMIT|ROLLBACK|BEGIN)\b/u.test(q.sql),
    ),
    'the helper wrote or ended the transaction itself',
  );
});

test('a missing or altered review digest stages nothing', async () => {
  for (const expectedReviewDigest of [
    undefined,
    '',
    'A'.repeat(64),
    'a'.repeat(63),
  ]) {
    const h = harness();
    await assert.rejects(
      h.run({ expectedReviewDigest }),
      /RECEIPT_ISSUE_REVIEW_REQUIRED/u,
      'reviewed without a required digest',
    );
    assert.equal(h.reviews.length, 0, 'reviewed without a required digest');
    assert.equal(h.queries.length, 0, 'reviewed without a required digest');
  }
  const altered = harness();
  await assert.rejects(
    altered.run({ expectedReviewDigest: 'b'.repeat(64) }),
    /RECEIPT_ISSUE_REVIEW_STALE/u,
    'staged against an altered review digest',
  );
  assert.equal(
    altered.stageCalls().length,
    0,
    'staged against an altered review digest',
  );
  // A reviewer that returns a different digest must still be refused here.
  const drifted = harness({ reviewed: { reviewDigest: 'c'.repeat(64) } });
  await assert.rejects(
    drifted.run(),
    /RECEIPT_ISSUE_REVIEW_STALE/u,
    'staged a plan whose digest drifted from the approval',
  );
  assert.equal(drifted.stageCalls().length, 0);
  const elsewhere = harness({ reviewed: { recordId: 'other' } });
  await assert.rejects(
    elsewhere.run(),
    /RECEIPT_ISSUE_REVIEW_STALE/u,
    'staged a review of a different draft',
  );
});

test('a claim that differs from the reviewed bill stages nothing', async () => {
  const cases: [Partial<typeof claimRow> | null, RegExp, string][] = [
    [null, /RECEIPT_ISSUE_CLAIM_MISSING/u, 'staged without an issue claim'],
    [
      { current: false },
      /RECEIPT_ISSUE_CLAIM_TRANSACTION/u,
      'staged a claim from another transaction',
    ],
    [{ staged: true }, /RECEIPT_ISSUE_CLAIM_STAGED/u, 'staged a claim twice'],
    [
      { reason_code: 'openItem.void' },
      /RECEIPT_ISSUE_CLAIM_REASON/u,
      'staged a void claim as an issue',
    ],
    [
      { original_entry_id: 'e' },
      /RECEIPT_ISSUE_CLAIM_REASON/u,
      'staged a void claim as an issue',
    ],
    [
      { release_id: 'other' },
      /RECEIPT_ISSUE_CLAIM_RELEASE/u,
      'staged a claim from another release',
    ],
    [
      { record_id: 'other' },
      /RECEIPT_ISSUE_CLAIM_DRAFT/u,
      'staged a claim for another draft',
    ],
    [
      { entity_id: 'other' },
      /RECEIPT_ISSUE_CLAIM_DRAFT/u,
      'staged a claim for another draft',
    ],
    [
      { grant_id: 'other' },
      /RECEIPT_ISSUE_CLAIM_APPROVAL/u,
      'staged a claim under another approval',
    ],
  ];
  for (const [claim, reason, message] of cases) {
    const h = harness({ claim });
    await assert.rejects(h.run(), reason, message);
    assert.equal(h.stageCalls().length, 0, message);
  }
  const h = harness();
  await h.run();
  const [lookup] = h.queries;
  assert.deepEqual(lookup!.params, [target.companyId, target.claimId]);
  assert.match(lookup!.sql, /trusted_tenant_id\(\)/u);
  assert.match(lookup!.sql, /pg_current_xact_id\(\)/u);
});

test('a failed or miscounted staging is refused', async () => {
  const failing = harness({
    staged: () => {
      throw new Error('billClaim.reviewLineChanged');
    },
  });
  await assert.rejects(
    failing.run(),
    /billClaim\.reviewLineChanged/u,
    'swallowed a staging failure',
  );
  for (const rows of [
    [],
    [{ staged: 1 }],
    [{ staged: 3 }],
    [{ staged: '2' }],
    [{ staged: 2 }, { staged: 2 }],
  ]) {
    const h = harness({ staged: () => rows });
    await assert.rejects(
      h.run(),
      /RECEIPT_ISSUE_STAGE_COUNT/u,
      'accepted a staged count other than the reviewed lines',
    );
  }
});
