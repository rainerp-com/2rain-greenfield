-- BOOKS-EASE-1. Two lists that a form offers in place of a number typed from
-- memory. Both only read; no table, role or right is new.

-- Every account of one company: its number, its name, its kind and whether it is
-- in use. No amount is in it, so it never grows with the entries. The gate is
-- that of ledger_account_kinds (0368): who may read the journals of the company,
-- the pinned release and fence, the current policy epoch, a live company.
CREATE FUNCTION platform.ledger_account_list(company uuid, released uuid, pinned_fence bigint, epoch text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('started',EXISTS (SELECT FROM platform.ledger_companies c
      WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company) AND c.books_start IS NOT NULL),
    'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.account_id,'code',a.account_code,'label',a.label,
        'kind',split_part(a.kind_role_id,':role.',2),'class',r.role_class,'active',a.active)
        ORDER BY a.account_code COLLATE "C",a.account_id),'[]')
      FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,company))); END $$;

-- The steps between this company and another own one that were not reversed,
-- newest first. Only those whose other company this person may post such a step
-- in too: nobody else may reverse one (0189), and nobody else is told of it. At
-- most 200; that more stand is said.
CREATE FUNCTION platform.ledger_intercompany_steps(company uuid, released uuid, pinned_fence bigint)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,pinned_fence))
    OR NOT north_star_internal.ledger_may(company,'northstar.ledger:permission.intercompany_post','northstar.ledger:capability.journal')
    OR north_star_internal.ledger_company_live(company,false) IS NULL THEN RETURN NULL; END IF;
  RETURN (WITH those AS (
      SELECT x.transaction_id,x.from_company_id=company AS ours,
          CASE company WHEN x.from_company_id THEN x.to_company_id ELSE x.from_company_id END AS other,
          x.currency_code,x.amount,x.recorded_at,u.minor_unit,j.accounting_date,j.entry_number
        FROM platform.ledger_intercompany_transactions x
        JOIN platform.ledger_entries j ON (j.tenant_id,j.environment_id,j.entry_id)=(x.tenant_id,x.environment_id,
          CASE company WHEN x.from_company_id THEN x.from_entry_id ELSE x.to_entry_id END)
        JOIN platform.ledger_currencies u ON u.currency_code=x.currency_code
        WHERE (x.tenant_id,x.environment_id)=(t,e) AND company IN (x.from_company_id,x.to_company_id)
          AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_reversals v
            WHERE (v.tenant_id,v.environment_id,v.transaction_id)=(t,e,x.transaction_id))
          AND north_star_internal.ledger_may(CASE company WHEN x.from_company_id THEN x.to_company_id ELSE x.from_company_id END,
            'northstar.ledger:permission.intercompany_post','northstar.ledger:capability.journal')
        ORDER BY x.recorded_at DESC,x.transaction_id LIMIT 201), shown AS (
      SELECT * FROM those ORDER BY recorded_at DESC,transaction_id LIMIT 200)
    SELECT jsonb_build_object('more',(SELECT count(*)>200 FROM those),'steps',(SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id',s.transaction_id,'other',s.other,'ours',s.ours,'day',to_char(s.accounting_date,'YYYY-MM-DD'),'entry',s.entry_number,
        'currency',s.currency_code,'amount',round(s.amount/10::numeric^s.minor_unit,s.minor_unit)::text)
        ORDER BY s.recorded_at DESC,s.transaction_id),'[]') FROM shown s))); END $$;

REVOKE ALL ON FUNCTION platform.ledger_account_list(uuid,uuid,bigint,text),
  platform.ledger_intercompany_steps(uuid,uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_account_list(uuid,uuid,bigint,text),
  platform.ledger_intercompany_steps(uuid,uuid,bigint) TO north_star_runtime;
