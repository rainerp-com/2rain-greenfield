"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withStagedBill = withStagedBill;
const strict_1 = __importDefault(require("node:assert/strict"));
// Only in the disposable stock test. No bill writer is enabled. Stage a
// zero-cent allocation in the reversal transaction, after the stock journal
// is attempted and before the adapter retires the receipt. Neither the bill
// fixture nor the attempted mirror can commit.
async function withStagedBill(db, submit) {
    await db.query(`
    CREATE FUNCTION north_star_internal.test_stage_bill() RETURNS trigger
    LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
    DECLARE original platform.stock_clearing_entitlements; claim uuid := gen_random_uuid(); BEGIN
      SELECT * INTO STRICT original FROM platform.stock_clearing_entitlements
        WHERE (tenant_id,environment_id,company_id,transaction_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.mirror_of);
      INSERT INTO platform.bill_clearing_claims
        (tenant_id,environment_id,company_id,claim_id,entity_id,record_id,reason_code,
         grant_id,release_id,inputs_digest)
        SELECT NEW.tenant_id,NEW.environment_id,NEW.company_id,claim,'test.bill',gen_random_uuid(),
               'openItem.issue',gen_random_uuid(),release_id,repeat('0',64)
          FROM platform.stock_books_claims
          WHERE (tenant_id,environment_id,company_id,transaction_id)=
            (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.mirror_of);
      INSERT INTO platform.bill_clearing_settlements
        (tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
         quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor)
        VALUES (NEW.tenant_id,NEW.environment_id,NEW.company_id,claim,original.movement_id,
                gen_random_uuid(),original.currency_code,0.001,0,0,0,0);
      RETURN NEW;
    END $$;
    REVOKE ALL ON FUNCTION north_star_internal.test_stage_bill() FROM PUBLIC;
    CREATE TRIGGER test_stage_bill AFTER INSERT ON platform.stock_accounting_outcomes
      FOR EACH ROW WHEN (NEW.mirror_of IS NOT NULL)
      EXECUTE FUNCTION north_star_internal.test_stage_bill();
  `);
    try {
        await strict_1.default.rejects(submit, (error) => {
            strict_1.default.ok(error instanceof Error &&
                'code' in error &&
                error.code === 'INVENTORY_STOCK_ACCOUNTING_REFUSED' &&
                error.message ===
                    'INVENTORY_STOCK_ACCOUNTING_REFUSED: Void the bills linked to this receipt before reversing it.', 'a zero-cent bill did not stop the reversal with an actionable refusal: ' +
                String(error));
            return true;
        }, 'a live bill allowed receipt reversal');
    }
    finally {
        await db.query(`
      DROP TRIGGER test_stage_bill ON platform.stock_accounting_outcomes;
      DROP FUNCTION north_star_internal.test_stage_bill();
    `);
    }
}
