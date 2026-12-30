import { planReceiptIssueReversal } from './receipt-issue-reversal.js';
import { readReversalHistory, RECEIPT_REVERSAL_HISTORY_SQL, } from './receipt-reversal-history.js';
export const RECEIPT_REVERSAL_CLAIM_SQL = `WITH ctx AS MATERIALIZED (
  SELECT north_star_internal.trusted_tenant_id() AS t,
         north_star_internal.trusted_environment_id() AS e
)
SELECT c.claim_id::text AS "claimId",c.entity_id AS "entityId",c.record_id::text AS "recordId",
  c.reason_code AS "reasonCode",c.grant_id::text AS "grantId",c.release_id::text AS "releaseId",
  c.original_entry_id::text AS "originalEntryId",
  c.claimed_xact=pg_current_xact_id() AS fresh,
  (SELECT count(*) FROM platform.bill_clearing_settlements u, ctx
   WHERE (u.tenant_id,u.environment_id,u.company_id)=(ctx.t,ctx.e,$1::uuid)
     AND u.claim_id=c.claim_id)::int AS staged,
  (SELECT count(*) FROM platform.open_item_approval_grants g, ctx
   WHERE (g.tenant_id,g.environment_id,g.grant_id)=(ctx.t,ctx.e,c.grant_id)
     AND g.capability_id='northstar.openitem:capability.open_item_void'
     AND g.release_id=c.release_id AND g.consumed_xact=pg_current_xact_id()
     AND g.input->>'recordId'=c.record_id::text)::int AS granted
FROM platform.bill_clearing_claims c, ctx
WHERE (c.tenant_id,c.environment_id,c.company_id)=(ctx.t,ctx.e,$1::uuid)
  AND c.claim_id=$2::uuid`;
// The negation is computed by the database from its own original rows. The
// row trigger (0174) independently requires an exact mirror per row.
export const RECEIPT_REVERSAL_STAGE_SQL = `WITH ctx AS MATERIALIZED (
  SELECT north_star_internal.trusted_tenant_id() AS t,
         north_star_internal.trusted_environment_id() AS e
), original AS MATERIALIZED (
  SELECT o.* FROM platform.bill_clearing_settlements o, ctx
  WHERE (o.tenant_id,o.environment_id,o.company_id)=(ctx.t,ctx.e,$1::uuid)
    AND o.claim_id=$3::uuid AND o.reversal_of IS NULL
    AND o.settlement_id=ANY($4::uuid[])
)
INSERT INTO platform.bill_clearing_settlements
  (tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
   quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor,reversal_of)
SELECT o.tenant_id,o.environment_id,o.company_id,$2::uuid,o.movement_id,o.bill_line_id,o.currency_code,
  -o.quantity,-o.clearing_minor,-o.line_cost_minor,-o.price_variance_minor,-o.tax_variance_minor,
  o.settlement_id
FROM original o ORDER BY o.settlement_id
RETURNING reversal_of::text AS "reversalOf",claim_id::text AS "claimId",
  bill_line_id::text AS "billLineId",movement_id::text AS "movementId",
  currency_code AS "currencyCode",trim_scale(quantity)::text AS quantity,
  clearing_minor::text AS "clearingMinor",line_cost_minor::text AS "lineCostMinor",
  price_variance_minor::text AS "priceVarianceMinor",tax_variance_minor::text AS "taxVarianceMinor"`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const DIGEST = /^[0-9a-f]{64}$/u;
function fail(code) {
    throw new Error(`RECEIPT_REVERSAL_STAGE_${code}`);
}
export async function stageReceiptReversal(client, request) {
    const { target, voidClaimId, voidGrantId, expectedDigest } = request;
    if (!UUID.test(target.companyId) ||
        !UUID.test(target.recordId) ||
        !UUID.test(voidClaimId) ||
        !UUID.test(voidGrantId) ||
        !DIGEST.test(expectedDigest))
        fail('INVALID');
    // The fresh void header, its own consumed grant and nothing staged yet.
    const claims = await client.query(RECEIPT_REVERSAL_CLAIM_SQL, [
        target.companyId,
        voidClaimId,
    ]);
    if (claims.rows.length !== 1)
        fail('CLAIM_ABSENT');
    const [claim] = claims.rows;
    if (claim.claimId !== voidClaimId ||
        claim.entityId !== target.entityId ||
        claim.recordId !== target.recordId)
        fail('CLAIM_MISMATCH');
    if (claim.reasonCode !== 'openItem.void' || claim.originalEntryId === null)
        fail('CLAIM_MISMATCH');
    if (claim.fresh !== true)
        fail('CLAIM_STALE');
    if (claim.grantId !== voidGrantId || claim.granted !== 1)
        fail('GRANT_MISMATCH');
    if (claim.staged !== 0)
        fail('ALREADY_STAGED');
    // Read the stored history and set aside exactly this transaction's own
    // header. Any other void claim, undo row or void posting still refuses.
    const history = await client.query(RECEIPT_REVERSAL_HISTORY_SQL, [
        target.companyId,
        target.entityId,
        target.recordId,
    ]);
    if (history.rows.length !== 1)
        fail('HISTORY_INVALID');
    const [stored] = history.rows;
    if (!Array.isArray(stored.claims))
        fail('HISTORY_INVALID');
    const others = stored.claims.filter((c) => !(c.claimId === voidClaimId &&
        c.reasonCode === 'openItem.void' &&
        c.grantId === voidGrantId &&
        c.originalEntryId === claim.originalEntryId));
    if (others.length !== stored.claims.length - 1)
        fail('CLAIM_ABSENT');
    const plan = planReceiptIssueReversal({
        ...readReversalHistory(target, [
            { ...stored, claims: others },
        ]),
        expectedDigest,
    });
    if (claim.originalEntryId !== plan.issueEntryId)
        fail('ENTRY_MISMATCH');
    if (claim.grantId === plan.issueGrantId)
        fail('GRANT_MISMATCH');
    const expected = new Map(plan.allocations.map((a) => [a.reversalOf, a]));
    const staged = await client.query(RECEIPT_REVERSAL_STAGE_SQL, [
        target.companyId,
        voidClaimId,
        plan.issueClaimId,
        [...expected.keys()].sort(),
    ]);
    // Each original exactly once, zero-cent shares included, never repriced.
    if (staged.rows.length !== expected.size)
        fail('STAGE_CHANGED');
    for (const row of staged.rows) {
        const allocation = expected.get(row.reversalOf);
        if (!allocation ||
            row.claimId !== voidClaimId ||
            row.billLineId !== allocation.billLineId ||
            row.movementId !== allocation.movementId ||
            row.currencyCode !== allocation.currencyCode ||
            row.quantity !== allocation.quantity ||
            row.clearingMinor !== allocation.clearingMinor ||
            row.lineCostMinor !== allocation.lineCostMinor ||
            row.priceVarianceMinor !== allocation.priceVarianceMinor ||
            row.taxVarianceMinor !== allocation.taxVarianceMinor)
            fail('STAGE_CHANGED');
        expected.delete(row.reversalOf);
    }
    if (expected.size)
        fail('STAGE_CHANGED');
    return { plan, staged: staged.rows.length };
}
