import {
  checkReceiptDisagreements,
  checkChangedCredit,
} from './receipt-disagreements.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  recordStoredChargePreview,
  recheckStoredPayable,
} from '../../packages/postgres-provider/src/stored-charge-preview.js';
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
  drafts: {
    split: string;
    splitLines: string[];
    other: string;
    wrongBill: string;
  },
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
    const locked = (
      company = request.companyId,
      currency = 'CAD',
      ids: string[] = [movementId],
    ) =>
      client.query(
        `SELECT (open_quantity*1000)::integer AS units,open_minor::text AS cents
        FROM north_star_internal.bill_lock_receipts($1,$2,$3)`,
        [company, currency, ids],
      );
    const absent = /billClaim[.]entitlementUnavailable/u;
    for (const setting of ['tenant_id', 'environment_id']) {
      await refuse(
        async () => {
          await client.query('SELECT set_config($1,$2,true)', [
            'north_star.' + setting,
            randomUUID(),
          ]);
          return locked();
        },
        absent,
        'the bill crossed ' + setting,
      );
    }
    await refuse(
      () => locked(randomUUID()),
      absent,
      'the bill locked another company',
    );
    await refuse(
      () => locked(request.companyId, 'USD'),
      absent,
      'the bill locked another currency',
    );
    await refuse(
      () => locked(request.companyId, 'CAD', []),
      absent,
      'the bill locked an empty set',
    );
    await refuse(
      () => locked(request.companyId, 'CAD', [movementId, randomUUID()]),
      absent,
      'the bill returned a partial set',
    );
    await refuse(
      () => locked(request.companyId, 'CAD', [movementId, movementId]),
      absent,
      'the bill accepted duplicate movements',
    );
    assert.ok(request.orderAccountRelationId);
    const payable = {
      entityId: request.rule.entityId,
      orderUnitPriceFieldId: request.rule.order.unitPriceFieldId,
      orderAccountRelationId: request.orderAccountRelationId,
    };
    const recheck = (
      recordId = request.recordId,
      expectedRevision = request.expectedRevision,
      expectedComparisonDigest?: string,
    ) =>
      recheckStoredPayable(client, {
        ...(expectedComparisonDigest !== undefined && {
          expectedComparisonDigest,
        }),
        companyId: request.companyId,
        releaseId: request.releaseId,
        pointerId: request.pointerId,
        fence: request.fence,
        expectedRevision,
        payable,
        recordId,
      });
    await assert.rejects(
      recheckStoredPayable(client, {
        ...request,
        payable: {
          ...payable,
          orderUnitPriceFieldId: request.rule.order.quantityFieldId,
        },
      }),
      /MATCH_RULE_INVALID/u,
      'the recheck trusted a supplied rule over an invalid source choice',
    );
    const history = async () =>
      (
        await client.query(
          'SELECT count(*) AS n FROM platform.document_match_evaluations WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3',
          scope,
        )
      ).rows;
    const beforeRecheck = await history();
    await assert.rejects(
      recheck(drafts.other),
      /MATCH_PRODUCT_MISMATCH/u,
      'the recheck accepted a different product',
    );
    await assert.rejects(
      recheck(drafts.wrongBill),
      /MATCH_ACCOUNT_MISMATCH/u,
      'the recheck accepted another supplier',
    );
    await assert.rejects(
      recheck(request.recordId, 2),
      /MATCH_DRAFT_STALE/u,
      'the recheck allowed an old revision',
    );
    const probeLock = () =>
      pool.query(
        'SELECT FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR KEY SHARE NOWAIT',
        [movementId],
      );
    assert.equal(
      (await probeLock()).rowCount,
      1,
      'the credit was already locked',
    );
    // Verify the actual lock and absence of writes even if the result
    // refuses a missing lock witness. A refusal alone proves neither.
    const beforeSplit = await recheck(drafts.split).finally(async () => {
      await assert.rejects(
        probeLock(),
        { code: '55P03' },
        'the saved payable did not lock its receipt',
      );
      assert.deepEqual(
        await history(),
        beforeRecheck,
        'the recheck recorded a new preview',
      );
    });

    assert.ok(
      beforeSplit.ok &&
        beforeSplit.outcome === 'held' &&
        beforeSplit.expectedTotalMinor === 1599n,
      'the bill check lost the price hold or the original balance',
    );
    assert.match(
      beforeSplit.comparisonDigest,
      /^[a-f0-9]{64}$/u,
      'missing locked comparison identity',
    );
    assert.deepEqual(
      await recheck(drafts.split, undefined, beforeSplit.comparisonDigest),
      beforeSplit,
      'an unchanged review lost its hold',
    );
    await assert.rejects(
      recheck(drafts.split, undefined, ''),
      /MATCH_COMPARISON_STALE/u,
      'accepted an empty comparison identity',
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
    // This settlement changes the balance from 5 / 2000 to 4 / 1600.
    // The 3.998-unit bill still costs 1599 cents on the same movement.
    const reduced = await recheck(drafts.split);
    assert.ok(reduced.ok);
    assert.equal(
      reduced.varianceDigest,
      beforeSplit.varianceDigest,
      'the unchanged price comparison moved',
    );
    assert.notEqual(
      reduced.comparisonDigest,
      beforeSplit.comparisonDigest,
      'ignored a changed receipt balance at the same price',
    );
    await assert.rejects(
      recheck(drafts.split, undefined, beforeSplit.comparisonDigest),
      /MATCH_COMPARISON_STALE/u,
      'reused a review after the open balance changed',
    );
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
    assert.deepEqual(
      (await locked()).rows,
      [{ units: 3998, cents: '1600' }],
      'the locked balance ignored prior units or cents',
    );
    const allocation = await client.query(
      `SELECT a.clearing_minor::text AS cents
      FROM north_star_internal.bill_lock_receipts($1,'CAD',$2) r
      CROSS JOIN LATERAL north_star_internal.bill_clearing_relief(r.open_quantity,r.open_minor,
        jsonb_build_array(jsonb_build_object('id',$3::text,'quantity','3.998'))) a`,
      [request.companyId, [movementId], randomUUID()],
    );
    assert.deepEqual(
      allocation.rows,
      [{ cents: '1600' }],
      'the final split did not take the locked remainder',
    );
    const partial = await evaluate(partialDraftId);
    assert.ok(
      partial.ok && partial.expectedTotalMinor === 1600n,
      'lost the stored receipt cents across earlier splits',
    );
    await assert.rejects(
      recheck(drafts.split, undefined, beforeSplit.comparisonDigest),
      /MATCH_COMPARISON_STALE/u,
      'accepted a superseded receipt review',
    );
    const spent = await recheck();
    assert.ok(
      !spent.ok && spent.code === 'MATCH_QUANTITY_OVER_CAP',
      'a saved full bill passed after a partial settlement',
    );
    const held = await recheck(drafts.split);
    assert.ok(
      held.ok && held.outcome === 'held',
      'the fresh check cleared a held bill',
    );
    assert.notEqual(
      held.comparisonDigest,
      beforeSplit.comparisonDigest,
      'ignored changed clearing shares',
    );
    assert.equal(held.chargedTotalMinor, 1749n);
    assert.equal(
      held.expectedTotalMinor,
      1600n,
      'the bill did not take the exact remaining cents',
    );
    assert.equal(held.totalVarianceMinor, 149n);
    assert.notEqual(
      held.varianceDigest,
      beforeSplit.varianceDigest,
      'the earlier calculation was reused',
    );
    assert.deepEqual(
      held.baseDistribution.shares
        .map((s) => [
          s.lineId,
          s.movementId,
          s.clearingMinor,
          s.priceVarianceMinor,
        ])
        .sort(),
      [
        [drafts.splitLines[0], movementId, 1001n, -1n],
        [drafts.splitLines[1], movementId, 599n, 150n],
      ].sort(),
      'the bill lost per-line residual cents',
    );
    await checkReceiptDisagreements(client, held, () => recheck(drafts.split));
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
    assert.deepEqual(
      (await locked()).rows,
      [{ units: 4998, cents: '2000' }],
      'the locked balance restored another bill or lost the void',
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
    assert.deepEqual(
      (await locked()).rows,
      [{ units: 5000, cents: '2000' }],
      'the locked balance did not restore the final lines',
    );
    const probe = await claim(randomUUID());
    await checkChangedCredit(client, probe, () => recheck());
    for (const [units, cents, why] of [
      ['5.001', 2000, 'units'],
      ['4', 2001, 'cents'],
      ['5', 1999, 'stranded cents'],
    ] as const) {
      await refuse(
        async () => {
          await settle(probe, randomUUID(), units, cents);
          return locked();
        },
        /billClaim[.]entitlementInconsistent/u,
        'the locked balance admitted invalid ' + why,
      );
    }
    assert.deepEqual(
      await recheck(drafts.split, undefined, beforeSplit.comparisonDigest),
      beforeSplit,
      'exact void did not restore the saved bill check',
    );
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
      await refuse(() => locked(), absent, 'the bill locked a retired receipt');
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
