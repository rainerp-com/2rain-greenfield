import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { recordStoredChargePreview } from '../../packages/postgres-provider/src/stored-charge-preview.js';
import type { planningSession } from './staff-planning-session.js';

// The real posted receipt and both drafts come from the staff workflow.
// Stage earlier splits inside one transaction. No test grant, journal,
// payment or settlement can survive the deferred posting check.
export async function checkReceiptHistory(
  {
    pool,
    tenantId,
    environmentId,
    actor,
  }: Awaited<ReturnType<typeof planningSession>>,
  request: Parameters<typeof recordStoredChargePreview>[1],
  movementId: string,
  partialDraftId: string,
) {
  assert.ok('rule' in request);
  const client = await pool.connect();
  const scope = [tenantId, environmentId, request.companyId];
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id',$1,true),
      set_config('north_star.environment_id',$2,true),
      set_config('north_star.principal_id',$3,true)`,
      [tenantId, environmentId, actor.principalId],
    );
    const evaluate = (recordId = request.recordId) =>
      recordStoredChargePreview(client, { ...request, recordId });
    const refuse = async (
      attempt: () => Promise<unknown>,
      error: RegExp,
      why: string,
    ) => {
      await client.query('SAVEPOINT prior');
      try {
        await assert.rejects(
          attempt,
          (reason: unknown) => {
            assert.match(
              reason instanceof Error ? reason.message : '',
              error,
              why,
            );
            return true;
          },
          why,
        );
      } finally {
        await client.query('ROLLBACK TO prior');
        await client.query('RELEASE prior');
      }
    };
    const claim = async (recordId: string, voiding = false) => {
      const id = randomUUID();
      await client.query(
        `INSERT INTO platform.bill_clearing_claims
        (tenant_id,environment_id,company_id,claim_id,entity_id,record_id,reason_code,grant_id,
         release_id,original_entry_id,inputs_digest)
        VALUES ($1,$2,$3,$4,$5,$6,$7,gen_random_uuid(),$8,$9,repeat('0',64))`,
        [
          ...scope,
          id,
          request.rule.entityId,
          recordId,
          voiding ? 'openItem.void' : 'openItem.issue',
          request.releaseId,
          voiding ? randomUUID() : null,
        ],
      );
      return id;
    };
    const settle = async (
      claimId: string,
      line: string,
      units: string,
      cents: number,
      reverse: string | null = null,
      currency = 'CAD',
      companyId = request.companyId,
    ) => {
      const id = randomUUID();
      await client.query(
        `INSERT INTO platform.bill_clearing_settlements
        (tenant_id,environment_id,company_id,claim_id,settlement_id,movement_id,bill_line_id,currency_code,
         quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor,reversal_of)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,0,0,$11)`,
        [
          tenantId,
          environmentId,
          companyId,
          claimId,
          id,
          movementId,
          line,
          currency,
          units,
          cents,
          reverse,
        ],
      );
      return id;
    };
    // Probe just the retirement row boundary inside this rollback. Reuse
    // the receipt IDs as FK stand-ins. The stock test submits a real mirror.
    const retire = () =>
      client.query(
        `INSERT INTO platform.stock_clearing_retirements
       (tenant_id,environment_id,company_id,movement_id,reversal_movement_id,transaction_id,currency_code)
       SELECT tenant_id,environment_id,company_id,movement_id,movement_id,transaction_id,currency_code
       FROM platform.stock_clearing_entitlements
       WHERE (tenant_id,environment_id,company_id,movement_id)=($1,$2,$3,$4)
       RETURNING movement_id`,
        [...scope, movementId],
      );
    const first = randomUUID();
    const original = await claim(first);
    const line = randomUUID();
    await refuse(
      () => settle(original, line, '1', 400, null, 'USD'),
      /billClaim\.entitlementUnavailable/u,
      'accepted another currency',
    );
    await refuse(
      () => settle(original, line, '1', 400, randomUUID()),
      /billClaim\.claimInvalid/u,
      'an issue acted as a void',
    );
    await refuse(
      () => settle(original, line, '1', 400, null, 'CAD', randomUUID()),
      /billClaim[.]claimInvalid/u,
      'used a claim from another company',
    );
    await refuse(
      () => settle(original, line, '0.0000000000000000001', 0),
      /check constraint/u,
      'rounded an unrepresentable settlement',
    );
    const prior = await settle(original, line, '1', 400);
    await refuse(
      () => settle(original, line, '0.1', 40),
      /unique constraint/u,
      'one bill line settled twice',
    );
    await refuse(
      retire,
      /billClaim[.]liveSettlement/u,
      'a live settlement allowed retirement',
    );
    const short = await evaluate();
    assert.ok(
      !short.ok && short.code === 'MATCH_QUANTITY_OVER_CAP',
      'a second charge spent the same receipt units',
    );
    const second = randomUUID();
    const fractions = await claim(second);
    const zeroA = randomUUID(),
      zeroB = randomUUID();
    const a = await settle(fractions, zeroA, '0.001', 0);
    const b = await settle(fractions, zeroB, '0.001', 0);
    const partial = await evaluate(partialDraftId);
    assert.ok(
      partial.ok && partial.expectedTotalMinor === 1600n,
      'lost the stored receipt cents across earlier splits',
    );
    const undo = await claim(first, true);
    await refuse(
      () => settle(undo, line, '-1', -400, prior, 'CAD', randomUUID()),
      /billClaim[.]claimInvalid/u,
      'void crossed company scope',
    );
    await refuse(
      () => settle(undo, line, '-1', -401, prior),
      /billClaim\.reversalMismatch/u,
      'repriced a void',
    );
    await refuse(
      () => settle(undo, line, '-0.99', -400, prior),
      /billClaim\.reversalMismatch/u,
      'restored different units',
    );
    await refuse(
      () => settle(undo, zeroA, '-0.001', 0, a),
      /billClaim\.reversalMismatch/u,
      'reversed a line from another bill',
    );
    await refuse(
      () => settle(undo, randomUUID(), '-1', -400, prior),
      /billClaim\.reversalMismatch/u,
      'reversed a different line',
    );
    await settle(undo, line, '-1', -400, prior);
    await refuse(
      retire,
      /billClaim[.]liveSettlement/u,
      'voiding one bill released another bill',
    );
    const stillShort = await evaluate();
    assert.ok(
      !stillShort.ok && stillShort.code === 'MATCH_QUANTITY_OVER_CAP',
      'zero-cent settlements lost their units',
    );
    const release = await claim(second, true);
    await settle(release, zeroA, '-0.001', 0, a);
    await refuse(
      retire,
      /billClaim[.]liveSettlement/u,
      'voiding one line released a different line',
    );
    await settle(release, zeroB, '-0.001', 0, b);
    const restored = await evaluate();
    assert.ok(
      restored.ok && restored.expectedTotalMinor === 2000n,
      'voids failed to restore the original credit',
    );
    const recomputed = await evaluate(partialDraftId);
    assert.ok(
      recomputed.ok && recomputed.expectedTotalMinor === 1599n,
      'did not recalculate the partial bill after void',
    );
    await client.query('SAVEPOINT cleared');
    try {
      const retirement = await retire().catch((cause: unknown) => {
        throw new Error('voided settlements still blocked retirement', {
          cause,
        });
      });
      assert.deepEqual(retirement.rows, [{ movement_id: movementId }]);
      await assert.rejects(
        evaluate(),
        /MATCH_DELIVERY_UNAVAILABLE/u,
        'retired receipt still available to bill',
      );
    } finally {
      await client.query('ROLLBACK TO cleared');
      await client.query('RELEASE cleared');
    }
    await refuse(
      () =>
        client.query('SET CONSTRAINTS platform.bill_claim_posted IMMEDIATE'),
      /billClaim\.postingRequired/u,
      'an unposted claim could commit',
    );
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  }
  const effects = await pool.query(
    `SELECT 1 FROM platform.bill_clearing_claims WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3`,
    scope,
  );
  assert.deepEqual(effects.rows, []);
}
