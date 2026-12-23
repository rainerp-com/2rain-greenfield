-- BATCH-258 (SUPPLIER-CREDIT-1 beside RETURN-PART-2): goods a supplier had billed
-- went back, and the credit for them is still expected. A design without that
-- return shows it nowhere and offers no way to credit the goods or take them in
-- again, while their bill can still not be voided. So no switch of the live
-- release goes to such a design while a credit is waited for.
--
-- Read-only, for the check a person sees and for the trigger inside the pointer
-- write. No table, column, role, permission or grant.

-- How many returns wait for a credit that release `next` does not read as such.
CREATE FUNCTION north_star_internal.supplier_credits_stranded(t uuid,e uuid,next uuid) RETURNS bigint
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE types text[]; n bigint; BEGIN
  SELECT array_agg(DISTINCT m.operation_id) INTO types FROM platform.stock_return_credits_due d
    JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id) WHERE (d.tenant_id,d.environment_id)=(t,e);
  -- Nearly every business: nothing ever went back after its bill.
  IF types IS NULL THEN RETURN 0; END IF;
  SELECT array_agg(op) INTO types FROM unnest(types) op WHERE NOT EXISTS (
    SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,next)#>'{documentStock,operations}') v
      WHERE v->>'operationId'=op AND v#>>'{block,effect}'='sendBack');
  SELECT count(DISTINCT (m.company_id,m.source_entity_id,m.source_record_id)) INTO n FROM platform.stock_return_credits_due d
    JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (d.tenant_id,d.environment_id)=(t,e) AND m.operation_id=ANY(types)
      AND d.quantity>coalesce((SELECT sum(u.quantity) FROM platform.stock_return_credit_uses u
        WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id)=(d.tenant_id,d.environment_id,d.company_id,d.movement_id)),0);
  RETURN n; END $$;

-- Inside the pointer write, for every activation and rollback. A posting holds
-- the pointer FOR SHARE, so a return that was first is counted here.
CREATE FUNCTION north_star_internal.supplier_credits_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE n bigint:=north_star_internal.supplier_credits_stranded(NEW.tenant_id,NEW.environment_id,NEW.release_id); BEGIN
  IF n>0 THEN RAISE EXCEPTION 'stock.creditsWaiting' USING DETAIL=n::text; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER supplier_credits_kept AFTER UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (OLD.release_id IS NOT NULL AND NEW.release_id IS DISTINCT FROM OLD.release_id)
  EXECUTE FUNCTION north_star_internal.supplier_credits_kept();
REVOKE ALL ON FUNCTION north_star_internal.supplier_credits_stranded(uuid,uuid,uuid),north_star_internal.supplier_credits_kept()
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
