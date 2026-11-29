-- Labels are display data. Only a successful, company-scoped issue preview
-- determines which accounts this request may read.
CREATE FUNCTION platform.open_item_issue_posting_review(released uuid, operation text, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE plan jsonb; rows jsonb; minor smallint; BEGIN
  plan := platform.open_item_post_preview(released, operation, item_id, company);
  SELECT jsonb_agg(leg || jsonb_build_object('code', a.account_code, 'label', a.label) ORDER BY n)
    INTO rows FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY AS legs(leg,n)
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id) =
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,(leg->>'accountId')::uuid);
  rows := coalesce(rows,'[]');
  IF jsonb_array_length(rows) <> jsonb_array_length(plan->'legs') THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
  SELECT minor_unit INTO STRICT minor FROM platform.ledger_currencies WHERE currency_code = plan->>'currency';
  RETURN plan || jsonb_build_object('legs',rows,'minorUnit',minor);
END $$;
REVOKE ALL ON FUNCTION platform.open_item_issue_posting_review(uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_issue_posting_review(uuid,text,uuid,uuid) TO north_star_runtime;
