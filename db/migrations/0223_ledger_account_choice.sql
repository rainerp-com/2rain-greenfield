-- ACCOUNT-MAP-1. "Choose account": which active account a posting role uses
-- when a company has more than one of that kind. The engine is unchanged
-- (ledger_apply_map_put, 0093): it already refuses another company's account,
-- an inactive one, one of another kind and a stale map version. Two things
-- are new here.
--
-- 1. The capability's engine grant is explicit-only (the pattern of 0193 and
--    0201): a role with "all" never holds the operation's app permission; the
--    owner seat, or a role that names the permission, does. No released
--    operation reached this capability before.
DO $$ DECLARE flagged integer; BEGIN
  UPDATE platform.capability_engine_grants SET explicit_only = true
   WHERE binding = '' AND NOT explicit_only AND capability_id = 'northstar.ledger:capability.ledger_map_put';
  GET DIAGNOSTICS flagged = ROW_COUNT;
  IF flagged <> 1 THEN
    RAISE EXCEPTION 'expected 1 account map engine grant row, found %', flagged; END IF; END $$;

-- 2. The facts the page shows before anything is confirmed: the active
--    accounts of this one company that a role may use, by code and name, the
--    account now chosen for each role in every currency, and the map version
--    the choice is made against. Read-only; "not yours" and "not there" are
--    one refusal. It lists no amount, no inactive account and no tax role
--    (which tax account is used is the owner's separate decision).
CREATE FUNCTION platform.ledger_account_choice_read(released uuid, expected_fence bigint, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  version bigint; BEGIN
  IF t IS NULL OR e IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, expected_fence))
     OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure',
       'northstar.ledger:capability.books')
     OR north_star_internal.ledger_company_live(company, false) IS NULL THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  SELECT m.version INTO version FROM platform.ledger_account_maps m
    WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company);
  RETURN jsonb_build_object('version', version::text,
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('accountId', a.account_id, 'roleId', a.kind_role_id,
         'code', a.account_code, 'name', a.label,
         'chosen', EXISTS (SELECT FROM platform.ledger_account_bindings b
           WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id, b.account_id)
               = (t, e, company, a.kind_role_id, a.account_id) AND b.qualifier IS NULL AND b.currency_code IS NULL))
         ORDER BY a.kind_role_id, a.account_code)
       FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.active
        AND a.kind_role_id NOT IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable')), '[]'::jsonb)); END $$;
REVOKE ALL ON FUNCTION platform.ledger_account_choice_read(uuid,bigint,uuid) FROM PUBLIC;
-- STOP (docs/execution/packets/ACCOUNT-MAP-1.md): the app cannot run this
-- function until this grant is allowed. The page refuses in words meanwhile.
--   GRANT EXECUTE ON FUNCTION platform.ledger_account_choice_read(uuid,bigint,uuid) TO north_star_runtime;
