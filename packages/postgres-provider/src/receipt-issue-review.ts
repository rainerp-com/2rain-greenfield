import { createHash } from 'node:crypto';
import {
  canonicalize,
  OPEN_ITEM_ISSUE_CAPABILITY,
} from '@north-star/canonical-model';
import type { PoolClient } from 'pg';
import {
  holdBusinessWriteFence,
  type AdmittingGeneration,
} from './write-fence.js';
import { recheckStoredPayable } from './stored-charge-preview.js';

interface Target extends AdmittingGeneration {
  readonly companyId: string;
  readonly entityId: string;
  readonly operationId: string;
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly expectedReviewDigest?: string;
}

type Checked = Extract<
  Awaited<ReturnType<typeof recheckStoredPayable>>,
  { ok: true }
>;
interface IssueLine {
  id: string;
  item: string;
  receipt: string;
  amount: string;
}

export function receiptIssueLines(
  checked: Checked,
  facts: readonly IssueLine[],
) {
  if (checked.outcome !== 'within' || checked.documentHeld.length)
    throw new Error('RECEIPT_ISSUE_HELD');
  const sources = new Map(checked.sourceLines.map((s) => [s.lineId, s]));
  const shares = new Map(
    checked.baseDistribution.shares.map((s) => [s.lineId, s]),
  );
  const amounts = new Map(facts.map((f) => [f.id, f]));
  const count = checked.lines.length;
  if (
    !count ||
    count !== sources.size ||
    count !== shares.size ||
    count !== amounts.size ||
    count !== facts.length ||
    count !== checked.sourceLines.length ||
    count !== checked.baseDistribution.shares.length
  )
    throw new Error('RECEIPT_ISSUE_LINES_CHANGED');
  let total = 0n;
  const lines = checked.lines.map((line) => {
    const source = sources.get(line.lineId);
    const share = shares.get(line.lineId);
    const fact = amounts.get(line.lineId);
    if (
      !source ||
      !share ||
      !fact ||
      !amounts.delete(line.lineId) ||
      source.productId !== fact.item ||
      source.receiptLineId !== fact.receipt ||
      share.movementId !== line.clearingMovementId ||
      share.clearingMinor !== line.expectedMinor ||
      String(line.chargedMinor) !== fact.amount
    )
      throw new Error('RECEIPT_ISSUE_LINES_CHANGED');
    // This first review has no variance account. Offsetting differences
    // across lines must not turn a non-exact bill into an exact one.
    if (
      line.held.length ||
      line.varianceMinor !== 0n ||
      share.priceVarianceMinor !== 0n ||
      line.chargedMinor !== share.clearingMinor ||
      line.chargedMinor <= 0n
    )
      throw new Error('RECEIPT_ISSUE_EXACT_REQUIRED');
    total += line.chargedMinor;
    return {
      ...source,
      quantity: line.quantity,
      amountMinor: fact.amount,
      movementId: share.movementId,
      clearingAccountId: share.clearingAccountId,
      originalEntryId: share.entryId,
      originalLine: share.lineNumber,
    };
  });
  if (
    total !== checked.chargedTotalMinor ||
    total !== checked.expectedTotalMinor ||
    total > 9223372036854775807n
  )
    throw new Error('RECEIPT_ISSUE_UNBALANCED');
  return lines;
}

type Split = Pick<
  ReturnType<typeof receiptIssueLines>[number],
  | 'lineId'
  | 'movementId'
  | 'quantity'
  | 'amountMinor'
  | 'clearingAccountId'
  | 'originalEntryId'
  | 'originalLine'
>;

// Compare independent SQL allocations by line, never by total or row order.
export function verifyDraftSplits(
  lines: readonly Split[],
  splits: readonly Split[],
) {
  const remaining = new Map(lines.map((line) => [line.lineId, line]));
  if (!lines.length || remaining.size !== lines.length)
    throw new Error('RECEIPT_ISSUE_SPLITS_CHANGED');
  for (const split of splits) {
    const line = remaining.get(split.lineId);
    if (
      !line ||
      line.movementId !== split.movementId ||
      line.quantity !== split.quantity ||
      line.amountMinor !== split.amountMinor ||
      line.clearingAccountId !== split.clearingAccountId ||
      line.originalEntryId !== split.originalEntryId ||
      line.originalLine !== split.originalLine
    )
      throw new Error('RECEIPT_ISSUE_SPLITS_CHANGED');
    remaining.delete(split.lineId);
  }
  if (remaining.size) throw new Error('RECEIPT_ISSUE_SPLITS_CHANGED');
}

// Internal proposal for an exact, untaxed receipt payable. Run in a scoped
// READ COMMITTED transaction. No grant is consumed and no journal is written.
// An issuer would have to recompute this plan and match the approved digest
// in its own transaction. This cannot replace open_item_issue_posting_review.
export async function reviewReceiptIssue(client: PoolClient, target: Target) {
  const {
    companyId,
    recordId,
    entityId,
    operationId,
    releaseId,
    expectedRevision,
  } = target;
  if (!(await holdBusinessWriteFence(client, target)))
    throw new Error('MATCH_RELEASE_STALE');
  const operation = await client.query(
    `SELECT 1 FROM jsonb_array_elements(north_star_internal.ledger_release_projection(
        $1,'northstar.compiler:projection-family.operation-catalog')->'operations') op
      WHERE op->>'operationId'=$2 AND op->>'lifecycle'='active'
        AND op#>>'{effect,capability,targetId}'=$3 AND op->>'confirmation'='humanRequired'
        AND op#>>'{openItem,bindingVersion}'='openItem.issue/v2'
        AND op#>>'{openItem,item,entityId}'=$4 AND op#>>'{openItem,item,direction}'='payable'
        AND op#>>'{openItem,item,side}'='debit' AND NOT ((op->'openItem') ? 'tax')
        AND op#>'{openItem,item,posting,counterRole,stockLines}' IS NOT NULL
        AND north_star_internal.ledger_may($5,op->>'permissionId',$4)`,
    [releaseId, operationId, OPEN_ITEM_ISSUE_CAPABILITY, entityId, companyId],
  );
  if (operation.rowCount !== 1) throw new Error('RECEIPT_ISSUE_UNAVAILABLE');
  // Allow no caller-supplied order roles. The published selection must
  // supply both, and the exact locked supplier and lines feed this review.
  const checked = await recheckStoredPayable(client, {
    releaseId,
    pointerId: target.pointerId,
    fence: target.fence,
    companyId,
    recordId,
    expectedRevision,
    payable: { entityId },
  });
  if (!checked.ok || checked.issueOperationId !== operationId)
    throw new Error('RECEIPT_ISSUE_UNAVAILABLE');
  const { currency, minorScale } = checked.baseDistribution;
  const { rows } = await client.query<{
    day: string;
    map_version: string;
    payable: string;
    clearing: string;
    lines: IssueLine[];
  }>(
    `WITH binding AS MATERIALIZED (
       SELECT north_star_internal.open_item_post_binding($1,$2,$3) AS rule
     ), draft AS MATERIALIZED (
       SELECT rule,north_star_internal.open_item_post_facts(rule,
         north_star_internal.ledger_release_projection($1,'northstar.compiler:projection-family.storage-target'),
         $4,$5) AS facts FROM binding
     ), books AS (
       SELECT m.tenant_id,m.environment_id,m.company_id,m.version,sc.clearing_account,
          c.minor_unit,p.books_start,p.closed_through
       FROM platform.ledger_account_maps m
       JOIN platform.ledger_companies p USING(tenant_id,environment_id,company_id)
       JOIN platform.stock_accounting_companies sc USING(tenant_id,environment_id,company_id)
       JOIN platform.ledger_currencies c ON c.currency_code=$6
       WHERE (m.tenant_id,m.environment_id,m.company_id)=
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),$5)
     )
     SELECT facts->>'day' AS day,b.version::text AS map_version,
       a.account_id AS payable,b.clearing_account AS clearing,
       (SELECT jsonb_agg(jsonb_build_object('id',l->>'lineId','item',l->>'item','receipt',l->>'receipt',
         'amount',north_star_internal.ledger_minor_units((l->>'base')::numeric,b.minor_unit)::text))
         FROM jsonb_array_elements(facts->'lines') l) AS lines
     FROM draft CROSS JOIN books b
     JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id)
     JOIN platform.ledger_accounts original ON
       (original.tenant_id,original.environment_id,original.company_id,original.account_id)=
       (b.tenant_id,b.environment_id,b.company_id,b.clearing_account)
     WHERE facts->>'currency'=$6 AND b.minor_unit=$7 AND (rule#>>'{item,scale}')::int<=b.minor_unit
       AND (facts->>'revision')::bigint=$8 AND facts->>'state'=rule#>>'{item,states,draft}'
       AND north_star_internal.ledger_civil_date(facts->>'day')>=b.books_start
       AND north_star_internal.ledger_civil_date(facts->>'day')<=north_star_internal.ledger_business_day($5,statement_timestamp())
       AND (b.closed_through IS NULL OR north_star_internal.ledger_civil_date(facts->>'day')>b.closed_through)
       AND original.active AND original.kind_role_id='northstar.ledger:role.accrued_liability'
       AND a.active AND a.kind_role_id='northstar.ledger:role.payable'
       AND a.account_id=coalesce((
         SELECT m.account_id FROM platform.ledger_account_bindings m
         WHERE (m.tenant_id,m.environment_id,m.company_id,m.role_id)=
           (b.tenant_id,b.environment_id,b.company_id,a.kind_role_id)
           AND m.qualifier IS NULL AND (m.currency_code=$6 OR m.currency_code IS NULL)
         ORDER BY m.currency_code NULLS LAST LIMIT 1),a.account_id)`,
    [
      releaseId,
      operationId,
      OPEN_ITEM_ISSUE_CAPABILITY,
      recordId,
      companyId,
      currency,
      minorScale,
      expectedRevision,
    ],
  );
  const [book] = rows;
  if (rows.length !== 1 || !book?.lines)
    throw new Error('RECEIPT_ISSUE_BOOKS_UNAVAILABLE');
  const lines = receiptIssueLines(checked, book.lines);
  const splits = await client.query<Split>(
    `SELECT bill_line_id AS "lineId", movement_id AS "movementId", quantity,
       clearing_minor::text AS "amountMinor", clearing_account_id AS "clearingAccountId",
       original_entry_id AS "originalEntryId", original_line_number AS "originalLine"
     FROM north_star_internal.bill_draft_splits($1,$2,$3,$4,$5)`,
    [releaseId, operationId, companyId, recordId, expectedRevision],
  );
  verifyDraftSplits(lines, splits.rows);
  if (lines.some((line) => line.clearingAccountId !== book.clearing))
    throw new Error('RECEIPT_ISSUE_CREDIT_CHANGED');
  const amountMinor = String(checked.chargedTotalMinor);
  const plan = {
    companyId,
    releaseId,
    entityId,
    operationId,
    recordId,
    expectedRevision,
    supplierId: checked.supplierId,
    comparisonDigest: checked.comparisonDigest,
    day: book.day,
    mapVersion: book.map_version,
    currency,
    minorScale,
    lines,
    legs: [
      { side: 'D', accountId: book.clearing, amountMinor },
      { side: 'C', accountId: book.payable, amountMinor },
    ] as const,
  };
  const reviewDigest = createHash('sha256')
    .update(canonicalize({ version: 'receiptIssueReview/v1', plan }))
    .digest('hex');
  if (
    target.expectedReviewDigest !== undefined &&
    target.expectedReviewDigest !== reviewDigest
  )
    throw new Error('RECEIPT_ISSUE_REVIEW_STALE');
  return { ...plan, reviewDigest };
}
