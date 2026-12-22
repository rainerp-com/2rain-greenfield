-- Issue and void must share the same locks as the stock mirror (0164).
-- The caller holds the bill and lines, and supplies each matched movement
-- once, before closed-through. This read neither grants nor posts a claim.
CREATE FUNCTION north_star_internal.bill_lock_receipts(
  c uuid, cur text, movements uuid[])
RETURNS TABLE(movement_id uuid, clearing_account_id uuid, open_quantity numeric, open_minor bigint)
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  credit record;
  locked bigint; BEGIN
  -- A transaction snapshot taken before a competing writer committed
  -- cannot see its settlements or retirement even after the row lock.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'billClaim.freshReadRequired'; END IF;
  IF coalesce(cardinality(movements),0)=0 OR array_ndims(movements)<>1 THEN
    RAISE EXCEPTION 'billClaim.entitlementUnavailable'; END IF;
  PERFORM FROM platform.stock_clearing_entitlements r
    WHERE (r.tenant_id,r.environment_id,r.company_id,r.currency_code)=(t,e,c,cur)
      AND r.movement_id=ANY(movements)
    ORDER BY r.movement_id FOR UPDATE;
  GET DIAGNOSTICS locked = ROW_COUNT;
  -- This also refuses duplicate and null IDs. Never return a partial set.
  IF locked<>cardinality(movements) THEN
    RAISE EXCEPTION 'billClaim.entitlementUnavailable'; END IF;

  -- Deliberately a separate statement, with a fresh snapshot after waiting.
  -- Use the live movement index and the exact undo key (0174).
  FOR credit IN
    SELECT r.movement_id,r.clearing_account_id,r.quantity,r.amount_minor,
           r.quantity-used.units AS units,r.amount_minor-used.cents AS cents,
           retired.movement_id IS NOT NULL AS retired
    FROM platform.stock_clearing_entitlements r
    LEFT JOIN platform.stock_clearing_retirements retired
      USING (tenant_id,environment_id,company_id,movement_id)
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(s.quantity),0) AS units,coalesce(sum(s.clearing_minor),0) AS cents
      FROM platform.bill_clearing_settlements s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,c,r.movement_id)
        AND s.reversal_of IS NULL AND NOT EXISTS (
          SELECT FROM platform.bill_clearing_settlements undo
          WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=
                (t,e,c,s.settlement_id))
    ) used
    WHERE (r.tenant_id,r.environment_id,r.company_id,r.currency_code)=(t,e,c,cur)
      AND r.movement_id=ANY(movements)
    ORDER BY r.movement_id LOOP
    IF credit.retired THEN RAISE EXCEPTION 'billClaim.entitlementUnavailable'; END IF;
    IF credit.units NOT BETWEEN 0 AND credit.quantity OR credit.cents NOT BETWEEN 0 AND credit.amount_minor
       OR (credit.units=0 AND credit.cents<>0) THEN
      RAISE EXCEPTION 'billClaim.entitlementInconsistent'; END IF;
    movement_id:=credit.movement_id;
    clearing_account_id:=credit.clearing_account_id;
    open_quantity:=credit.units;
    open_minor:=credit.cents;
    RETURN NEXT; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_lock_receipts(uuid,text,uuid[])
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
