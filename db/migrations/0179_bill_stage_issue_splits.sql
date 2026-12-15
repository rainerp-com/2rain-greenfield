-- Private issue step for an exact, untaxed bill. The issuer owns the
-- generation, draft locks, approval and journal. A staged claim still
-- cannot commit without the deferred posting check in 0174.
CREATE FUNCTION north_star_internal.bill_stage_issue_splits(
  company uuid, claim_key uuid, review jsonb)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  h platform.bill_clearing_claims;
  binding jsonb; split record; debit jsonb:=review#>'{legs,0}';
  count_lines integer:=0; cleared numeric:=0; BEGIN
  SELECT * INTO h FROM platform.bill_clearing_claims c
    WHERE (c.tenant_id,c.environment_id,c.company_id,c.claim_id)=(t,e,company,claim_key);
  IF NOT FOUND OR h.claimed_xact<>pg_current_xact_id() OR h.reason_code<>'openItem.issue'
     OR EXISTS (SELECT FROM platform.bill_clearing_settlements s
       WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(t,e,company,claim_key))
    THEN RAISE EXCEPTION 'billClaim.freshIssueRequired'; END IF;
  IF (review @> jsonb_build_object('releaseId',h.release_id,'companyId',company,
      'entityId',h.entity_id,'recordId',h.record_id)) IS NOT TRUE
    THEN RAISE EXCEPTION 'billClaim.issueIdentityChanged'; END IF;
  binding:=north_star_internal.open_item_post_binding(
    h.release_id,review->>'operationId','northstar.openitem:capability.open_item_issue');
  IF binding#>>'{item,entityId}' IS DISTINCT FROM h.entity_id
    THEN RAISE EXCEPTION 'billClaim.issueBindingChanged'; END IF;

  -- Only the locked draft determines quantities and costs. Repeated lines
  -- against one receipt are recomputed together before the first insert.
  FOR split IN SELECT * FROM north_star_internal.bill_draft_splits(
      h.release_id,review->>'operationId',company,h.record_id,(review->>'expectedRevision')::bigint)
    LOOP
    IF (review->'lines' @> jsonb_build_array(jsonb_build_object(
        'lineId',split.bill_line_id,'movementId',split.movement_id,
        'quantity',split.quantity,'amountMinor',split.clearing_minor::text,
        'originalEntryId',split.original_entry_id,'originalLine',split.original_line_number,
        'clearingAccountId',split.clearing_account_id))) IS NOT TRUE
      THEN RAISE EXCEPTION 'billClaim.reviewLineChanged'; END IF;
    IF debit->>'accountId' IS DISTINCT FROM split.clearing_account_id::text
      THEN RAISE EXCEPTION 'billClaim.debitAccountChanged'; END IF;
    INSERT INTO platform.bill_clearing_settlements
      (tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
       quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor)
      VALUES (t,e,company,claim_key,split.movement_id,split.bill_line_id,review->>'currency',
        split.quantity::numeric,split.clearing_minor,split.clearing_minor,0,0);
    count_lines:=count_lines+1;
    cleared:=cleared+split.clearing_minor;
  END LOOP;
  IF count_lines=0 OR count_lines IS DISTINCT FROM jsonb_array_length(review->'lines')
    THEN RAISE EXCEPTION 'billClaim.reviewCountChanged'; END IF;
  IF debit->>'side' IS DISTINCT FROM 'D' OR debit->>'amountMinor' IS DISTINCT FROM cleared::text
    THEN RAISE EXCEPTION 'billClaim.debitChanged'; END IF;
  RETURN count_lines; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_stage_issue_splits(uuid,uuid,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
