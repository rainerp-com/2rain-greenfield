import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { verifyMatchedCredits } from '../../packages/postgres-provider/src/matched-credits.js';
import type { recheckStoredPayable } from '../../packages/postgres-provider/src/stored-charge-preview.js';

type Checked = Awaited<ReturnType<typeof recheckStoredPayable>>;

// Change only the output of the private allocator in this disposable
// transaction. The real locked balances, matcher and saved bill stay put.
// Each savepoint restores the unmodified function before the next check.
export async function checkReceiptDisagreements(
  db: PoolClient,
  held: Extract<Checked, { ok: true }>,
  recheck: () => Promise<Checked>,
) {
  const [first] = held.baseDistribution.shares;
  assert.ok(first);
  const { movementId, clearingAccountId } = first;
  const credit = {
    movement_id: movementId,
    clearing_account_id: clearingAccountId,
    units: '3.998',
    cents: '1600',
  };
  const source = { movementId, clearingAccountId, currency: 'CAD' };
  await assert.rejects(
    verifyMatchedCredits(
      db,
      [credit],
      [{ ...source, clearingAccountId: randomUUID() }],
      held,
    ),
    /MATCH_CREDIT_CHANGED/u,
    'the recheck accepted a different clearing account',
  );
  await assert.rejects(
    verifyMatchedCredits(
      db,
      [credit, { ...credit, movement_id: randomUUID() }],
      [source],
      held,
    ),
    /MATCH_CREDIT_CHANGED/u,
    'the recheck accepted a spare credit',
  );
  for (const [reason, projection] of [
    [
      'a penny shifted between lines',
      `SELECT bill_line_id,clearing_minor + CASE WHEN clearing_minor=599 THEN 1 ELSE -1 END FROM allocated`,
    ],
    ['a missing allocation', 'SELECT * FROM allocated LIMIT 1'],
    [
      'a duplicate allocation',
      'SELECT * FROM allocated UNION ALL SELECT * FROM allocated',
    ],
  ] as const) {
    await db.query('SAVEPOINT parity');
    try {
      await db.query(`
      ALTER FUNCTION north_star_internal.bill_clearing_relief(numeric,bigint,jsonb) RENAME TO test_original_relief;
      CREATE FUNCTION north_star_internal.bill_clearing_relief(numeric,bigint,jsonb)
        RETURNS TABLE(bill_line_id uuid,clearing_minor bigint)
        LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
          WITH allocated AS (
            SELECT bill_line_id,clearing_minor
            FROM north_star_internal.test_original_relief($1,$2,$3)
          ) ${projection}
        $$;
      REVOKE ALL ON FUNCTION north_star_internal.bill_clearing_relief(numeric,bigint,jsonb)
        FROM PUBLIC,north_star_runtime,north_star_module_runtime;
    `);
      await assert.rejects(
        recheck,
        /MATCH_CREDIT_CHANGED/u,
        'the recheck accepted ' + reason,
      );
    } finally {
      await db.query('ROLLBACK TO parity');
      await db.query('RELEASE parity');
    }
  }
}

// Stage a bill line exactly between discovery and the locked read. This
// models a changed credit without ever committing an unposted claim.
export async function checkChangedCredit(
  db: PoolClient,
  claim: string,
  recheck: () => Promise<Checked>,
) {
  await db.query('SAVEPOINT intervening');
  try {
    await db.query("SELECT set_config('test.receipt_claim',$1,true)", [claim]);
    await db.query(`
    ALTER FUNCTION north_star_internal.bill_lock_receipts(uuid,text,uuid[]) RENAME TO test_lock_original;
    CREATE FUNCTION north_star_internal.bill_lock_receipts(c uuid,cur text,ids uuid[])
      RETURNS TABLE(movement_id uuid,clearing_account_id uuid,open_quantity numeric,open_minor bigint)
      LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
      BEGIN
        INSERT INTO platform.bill_clearing_settlements
          (tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
           quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor)
        VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
          c,current_setting('test.receipt_claim')::uuid,ids[1],gen_random_uuid(),cur,1,400,400,0,0);
        RETURN QUERY SELECT * FROM north_star_internal.test_lock_original(c,cur,ids);
      END $$;
    REVOKE ALL ON FUNCTION north_star_internal.bill_lock_receipts(uuid,text,uuid[])
      FROM PUBLIC,north_star_runtime,north_star_module_runtime;
   `);
    const result = await recheck().catch((cause: unknown) => {
      throw new Error('the recheck missed a change while locking', { cause });
    });
    assert.ok(
      !result.ok && result.code === 'MATCH_QUANTITY_OVER_CAP',
      'the recheck missed a change while locking',
    );
  } finally {
    await db.query('ROLLBACK TO intervening');
    await db.query('RELEASE intervening');
  }
}
