-- STOCK-BOOKS-CARRY-2 slice 2: tell a person that stock accounting is not switched on
-- for an action, instead of "Access denied".
--
-- inventory_book_history (0221) answers NULL both for an action nobody enabled and for
-- a person who lacks a read its cost needs. This read answers true only for the first,
-- and only to a person who holds every one of those reads in that company
-- (inventory_valued_route). Everyone else gets false, and the same refusal as before.
-- The caller has already checked the person's permission for the action itself.
-- One EXECUTE grant, the same as inventory_book_history has (0101).
CREATE FUNCTION north_star_internal.stock_action_not_enabled(op text,c uuid,r uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  IF north_star_internal.inventory_valued_route(op,c,r) IS NULL THEN RETURN false; END IF;
  RETURN EXISTS (SELECT FROM platform.stock_accounting_companies
      WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    AND NOT EXISTS (SELECT FROM platform.stock_document_routes
      WHERE (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,r,op)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_action_not_enabled(text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_action_not_enabled(text,uuid,uuid) TO north_star_module_runtime;
