-- DEPOSIT-HOLD-1 (review N3): a document's posting never picks, by itself, an
-- account set aside for another company (0185: a due-from or due-to account).
-- With one active account of a kind the plan takes it without asking; when that
-- account is designated, the amount would show as an intercompany difference.
-- The plan is otherwise the role plan's own, digest included. An account the
-- company chose for the role in its account map is used as chosen. Refused with
-- the name the role plan uses when it finds no account, so the page asks for
-- the account assignment. No table, grant or permission changes.
ALTER FUNCTION north_star_internal.open_item_post_role_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_account_plan;
CREATE FUNCTION north_star_internal.open_item_post_role_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  plan jsonb := north_star_internal.open_item_post_account_plan(binding,company,item_id,facts,components); picked text; BEGIN
  SELECT leg->>'roleId' INTO picked FROM jsonb_array_elements(plan->'legs') leg
    JOIN platform.ledger_intercompany_accounts d ON (d.tenant_id,d.environment_id,d.company_id)=(t,e,company)
      AND (leg->>'accountId')::uuid IN (d.due_from_account_id,d.due_to_account_id)
    WHERE NOT EXISTS (SELECT FROM platform.ledger_account_bindings b
      WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id,b.account_id)=
            (t,e,company,leg->>'roleId',(leg->>'accountId')::uuid)
        AND b.qualifier IS NOT DISTINCT FROM leg->>'qualifier'
        AND (b.currency_code=plan->>'currency' OR b.currency_code IS NULL))
    ORDER BY 1 LIMIT 1;
  IF picked IS NOT NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: % %',picked,''; END IF;
  RETURN plan; END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_role_plan(jsonb,uuid,uuid,jsonb,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_account_plan(jsonb,uuid,uuid,jsonb,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
