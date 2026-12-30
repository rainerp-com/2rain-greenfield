"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkReceiptDisagreements = checkReceiptDisagreements;
exports.checkChangedCredit = checkChangedCredit;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const matched_credits_js_1 = require("../../packages/postgres-provider/src/matched-credits.js");
// Change only the output of the private allocator in this disposable
// transaction. The real locked balances, matcher and saved bill stay put.
// Each savepoint restores the unmodified function before the next check.
async function checkReceiptDisagreements(db, held, recheck) {
    const [first] = held.baseDistribution.shares;
    strict_1.default.ok(first);
    const { movementId, clearingAccountId } = first;
    const credit = {
        movement_id: movementId,
        clearing_account_id: clearingAccountId,
        units: '3.998',
        cents: '1600',
    };
    const source = { movementId, clearingAccountId, currency: 'CAD' };
    await strict_1.default.rejects((0, matched_credits_js_1.verifyMatchedCredits)(db, [credit], [{ ...source, clearingAccountId: (0, node_crypto_1.randomUUID)() }], held), /MATCH_CREDIT_CHANGED/u, 'the recheck accepted a different clearing account');
    await strict_1.default.rejects((0, matched_credits_js_1.verifyMatchedCredits)(db, [credit, { ...credit, movement_id: (0, node_crypto_1.randomUUID)() }], [source], held), /MATCH_CREDIT_CHANGED/u, 'the recheck accepted a spare credit');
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
    ]) {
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
            await strict_1.default.rejects(recheck, /MATCH_CREDIT_CHANGED/u, 'the recheck accepted ' + reason);
        }
        finally {
            await db.query('ROLLBACK TO parity');
            await db.query('RELEASE parity');
        }
    }
}
// Stage a bill line exactly between discovery and the locked read. This
// models a changed credit without ever committing an unposted claim.
async function checkChangedCredit(db, claim, recheck) {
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
        const result = await recheck().catch((cause) => {
            throw new Error('the recheck missed a change while locking', { cause });
        });
        strict_1.default.ok(!result.ok && result.code === 'MATCH_QUANTITY_OVER_CAP', 'the recheck missed a change while locking');
    }
    finally {
        await db.query('ROLLBACK TO intervening');
        await db.query('RELEASE intervening');
    }
}
