import type { PoolClient } from 'pg';
import { reviewReceiptIssue } from './receipt-issue-review.js';

type ReviewTarget = Parameters<typeof reviewReceiptIssue>[1];
type Reviewed = Awaited<ReturnType<typeof reviewReceiptIssue>>;

interface StageTarget extends Omit<ReviewTarget, 'expectedReviewDigest'> {
  /** The digest of the review the approver saw. Never optional here. */
  readonly expectedReviewDigest: string;
  /** The fresh issue claim the caller inserted in this transaction. */
  readonly claimId: string;
  /** The approval grant the caller consumed for that claim. */
  readonly grantId: string;
}

const DIGEST = /^[0-9a-f]{64}$/u;

// Internal: the reviewer is injected only so unit tests can stub the locked
// review. It never accepts a plan. Do not export from any package index.
export async function stageReceiptIssueWith(
  review: (client: PoolClient, target: ReviewTarget) => Promise<Reviewed>,
  client: PoolClient,
  target: StageTarget,
) {
  const { expectedReviewDigest, claimId, grantId, ...rest } = target;
  // reviewReceiptIssue skips the comparison when no digest is given.
  if (
    typeof expectedReviewDigest !== 'string' ||
    !DIGEST.test(expectedReviewDigest)
  )
    throw new Error('RECEIPT_ISSUE_REVIEW_REQUIRED');
  const plan = await review(client, { ...rest, expectedReviewDigest });
  if (plan.reviewDigest !== expectedReviewDigest)
    throw new Error('RECEIPT_ISSUE_REVIEW_STALE');
  if (
    plan.companyId !== rest.companyId ||
    plan.releaseId !== rest.releaseId ||
    plan.entityId !== rest.entityId ||
    plan.operationId !== rest.operationId ||
    plan.recordId !== rest.recordId ||
    plan.expectedRevision !== rest.expectedRevision
  )
    throw new Error('RECEIPT_ISSUE_REVIEW_STALE');
  // Compare xid8 in SQL. The claim must be fresh: inserted by this
  // transaction and carrying no settlement yet.
  const claims = await client.query<{
    release_id: string;
    entity_id: string;
    record_id: string;
    reason_code: string;
    grant_id: string;
    original_entry_id: string | null;
    current: boolean;
    staged: boolean;
  }>(
    `SELECT c.release_id::text,c.entity_id,c.record_id::text,c.reason_code,
       c.grant_id::text,c.original_entry_id::text,
       c.claimed_xact=pg_current_xact_id() AS current,
       EXISTS (SELECT FROM platform.bill_clearing_settlements s
         WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=
           (c.tenant_id,c.environment_id,c.company_id,c.claim_id)) AS staged
     FROM platform.bill_clearing_claims c
     WHERE (c.tenant_id,c.environment_id,c.company_id,c.claim_id)=
       (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),$1,$2)`,
    [rest.companyId, claimId],
  );
  const [claim] = claims.rows;
  if (claims.rows.length !== 1 || !claim)
    throw new Error('RECEIPT_ISSUE_CLAIM_MISSING');
  if (claim.current !== true)
    throw new Error('RECEIPT_ISSUE_CLAIM_TRANSACTION');
  if (claim.staged !== false) throw new Error('RECEIPT_ISSUE_CLAIM_STAGED');
  if (
    claim.reason_code !== 'openItem.issue' ||
    claim.original_entry_id !== null
  )
    throw new Error('RECEIPT_ISSUE_CLAIM_REASON');
  if (claim.release_id !== plan.releaseId)
    throw new Error('RECEIPT_ISSUE_CLAIM_RELEASE');
  if (claim.entity_id !== plan.entityId || claim.record_id !== plan.recordId)
    throw new Error('RECEIPT_ISSUE_CLAIM_DRAFT');
  if (claim.grant_id !== grantId)
    throw new Error('RECEIPT_ISSUE_CLAIM_APPROVAL');
  // Send only the plan rebuilt above. The SQL function re-derives every
  // split from the locked draft and compares it with this plan.
  const staged = await client.query<{ staged: number }>(
    'SELECT north_star_internal.bill_stage_issue_splits($1,$2,$3::jsonb) AS staged',
    [rest.companyId, claimId, JSON.stringify(plan)],
  );
  if (staged.rows.length !== 1 || staged.rows[0]?.staged !== plan.lines.length)
    throw new Error('RECEIPT_ISSUE_STAGE_COUNT');
  return { ...plan, claimId, grantId, staged: plan.lines.length };
}

// Private provider step for an exact, untaxed receipt payable. Run inside the
// issuer's trusted transaction after it holds the approval grant and inserted
// the fresh issue claim. It re-runs the locked review against the required
// approved digest, checks the claim and stages the settlements. It creates no
// claim, approval or journal. On any throw the caller must roll back, since
// settlements may already be staged; on success it must post the matching
// journal in the same transaction, or the deferred check in 0174 refuses.
export function stageReceiptIssue(client: PoolClient, target: StageTarget) {
  return stageReceiptIssueWith(reviewReceiptIssue, client, target);
}
