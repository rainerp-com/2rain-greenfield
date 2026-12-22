-- A full receipt reversal retires its original credit, even when the mirror
-- journal is held. The stock adapter already locked these entitlements in
-- movement order before closed-through (0164). This check grants no claim.
CREATE FUNCTION north_star_internal.bill_require_unsettled_receipt() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  -- A line can use quantity but no cents. Only its exact stored void
  -- (0174) releases it, regardless of the state of any other bill.
  IF EXISTS (
    SELECT FROM platform.bill_clearing_settlements s
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.movement_id)
      AND s.reversal_of IS NULL
      AND NOT EXISTS (
        SELECT FROM platform.bill_clearing_settlements undo
        WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=
              (s.tenant_id,s.environment_id,s.company_id,s.settlement_id))
  ) THEN RAISE EXCEPTION 'billClaim.liveSettlement'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_require_unsettled_receipt()
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER bill_require_unsettled_receipt BEFORE INSERT ON platform.stock_clearing_retirements
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.bill_require_unsettled_receipt();
