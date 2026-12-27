-- BUDGET-GROUPS-1: the kind of each account of one company, which says the group
-- an account is in. The statement (0187) carries it; the report by shop (0327) and
-- the accounts that only have a budget do not. It posts nothing and adds no right:
-- the gate is the statement's own, and it tells no name, code or amount.
CREATE FUNCTION platform.ledger_account_kinds(company uuid, released uuid, pinned_fence bigint, epoch text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  RETURN (SELECT coalesce(jsonb_object_agg(a.account_id,a.kind_role_id),'{}') FROM platform.ledger_accounts a
    WHERE (a.tenant_id,a.environment_id,a.company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company)); END $$;
REVOKE ALL ON FUNCTION platform.ledger_account_kinds(uuid,uuid,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_account_kinds(uuid,uuid,bigint,text) TO north_star_runtime;
