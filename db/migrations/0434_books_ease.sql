-- BOOKS-EASE-1. Three lists that a form offers in place of a number typed from
-- memory. All only read; no table, role or right is new.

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
-- in too: nobody else may reverse one (0189), and nobody else is told of it. The
-- right there is asked once for each company, not for each step. At most 5,000;
-- that more stand is said.
CREATE FUNCTION platform.ledger_intercompany_steps(company uuid, released uuid, pinned_fence bigint)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,pinned_fence))
    OR NOT north_star_internal.ledger_may(company,'northstar.ledger:permission.intercompany_post','northstar.ledger:capability.journal')
    OR north_star_internal.ledger_company_live(company,false) IS NULL THEN RETURN NULL; END IF;
  RETURN (WITH partners AS MATERIALIZED (
      SELECT p.other FROM (SELECT DISTINCT CASE company WHEN x.from_company_id THEN x.to_company_id ELSE x.from_company_id END AS other
          FROM platform.ledger_intercompany_transactions x
          WHERE (x.tenant_id,x.environment_id)=(t,e) AND company IN (x.from_company_id,x.to_company_id)) p
        WHERE north_star_internal.ledger_may(p.other,'northstar.ledger:permission.intercompany_post','northstar.ledger:capability.journal')),
    those AS (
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
          AND CASE company WHEN x.from_company_id THEN x.to_company_id ELSE x.from_company_id END IN (SELECT p.other FROM partners p)
        ORDER BY x.recorded_at DESC,x.transaction_id LIMIT 5001), shown AS (
      SELECT * FROM those ORDER BY recorded_at DESC,transaction_id LIMIT 5000)
    SELECT jsonb_build_object('more',(SELECT count(*)>5000 FROM those),'steps',(SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id',s.transaction_id,'other',s.other,'ours',s.ours,'day',to_char(s.accounting_date,'YYYY-MM-DD'),'entry',s.entry_number,
        'currency',s.currency_code,'amount',round(s.amount/10::numeric^s.minor_unit,s.minor_unit)::text)
        ORDER BY s.recorded_at DESC,s.transaction_id),'[]') FROM shown s))); END $$;

-- What was bought and can be put in use as an asset: each debit on an account of
-- things that are kept, newest first, but for one that is in use already or whose
-- entry was taken back. For who may read the journals and choose such things: the
-- same two rights that putting one in use asks (0344). At most 500; that more
-- stand is said. Whether an entry still stands is asked from the newest on, and
-- only until there are enough: OFFSET 0 keeps that question outside the sort.
CREATE FUNCTION platform.ledger_bought_things(company uuid, released uuid, pinned_fence bigint, epoch text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE
    OR NOT north_star_internal.ledger_may(company,'northstar.ledger:permission.assets_configure','northstar.ledger:capability.fixed_assets')
    THEN RETURN NULL; END IF;
  RETURN (WITH those AS (
      SELECT * FROM (SELECT x.entry_id,x.entry_number,l.line_number,x.accounting_date,a.account_code,a.label,l.currency_code,l.amount,u.minor_unit
        FROM platform.ledger_accounts a
        JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.account_id)=(a.tenant_id,a.environment_id,a.company_id,a.account_id)
        JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=(l.tenant_id,l.environment_id,l.company_id,l.entry_id)
        JOIN platform.ledger_currencies u ON u.currency_code=l.currency_code
        WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,'northstar.ledger:role.fixed_asset') AND l.side='D'
          AND NOT EXISTS (SELECT FROM platform.fixed_assets f
            WHERE (f.tenant_id,f.environment_id,f.source_entry_id,f.source_line_number)=(t,e,l.entry_id,l.line_number) AND f.withdrawn_at IS NULL)
        ORDER BY x.entry_number DESC,l.line_number OFFSET 0) newest
        WHERE north_star_internal.fixed_asset_entry_stands(company,newest.entry_id)
        ORDER BY newest.entry_number DESC,newest.line_number LIMIT 501), shown AS (
      SELECT * FROM those ORDER BY entry_number DESC,line_number LIMIT 500)
    SELECT jsonb_build_object('more',(SELECT count(*)>500 FROM those),'lines',(SELECT coalesce(jsonb_agg(jsonb_build_object(
        'entry',s.entry_number,'line',s.line_number,'day',to_char(s.accounting_date,'YYYY-MM-DD'),'account',s.account_code||' '||s.label,
        'currency',s.currency_code,'amount',round(s.amount/10::numeric^s.minor_unit,s.minor_unit)::text)
        ORDER BY s.entry_number DESC,s.line_number),'[]') FROM shown s))); END $$;

REVOKE ALL ON FUNCTION platform.ledger_account_list(uuid,uuid,bigint,text),
  platform.ledger_intercompany_steps(uuid,uuid,bigint),
  platform.ledger_bought_things(uuid,uuid,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_account_list(uuid,uuid,bigint,text),
  platform.ledger_intercompany_steps(uuid,uuid,bigint),
  platform.ledger_bought_things(uuid,uuid,bigint,text) TO north_star_runtime;
