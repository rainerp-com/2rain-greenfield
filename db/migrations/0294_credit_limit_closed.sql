-- CREDIT-LIMIT-2: a rule that stops an action at the customer's credit limit stays
-- closed for a signed-in owner until its own review (STAFF_PARTS_CLOSED holds the
-- same). 0293's body, its last text, with this one row. CREATE OR REPLACE keeps the
-- grants. No table, and no right for a person.
CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- The day a company's own records begin to ask for a credit limit, 0.00 becomes
-- nothing on credit. Until then a customer at 0 had no limit, so every 0 that
-- stands there becomes empty (no limit) in the same transaction that makes the
-- change live: nobody is stopped only because the rule was added. Asked by the
-- release swap alone, of one column of the caller's own tenant; it can turn 0
-- into empty and nothing else. The two logins are those of 0086, whose probe the
-- swap asks in the same place.
CREATE FUNCTION north_star_internal.credit_limit_zero_to_none(table_name text, column_name text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = off AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  changed integer; BEGIN
  IF t IS NULL OR e IS NULL
     OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'module.trustedScopeRequired'; END IF;
  IF table_name IS NULL OR column_name IS NULL
     OR table_name !~ '^nsm_t_[a-z0-9]{1,57}$' OR column_name !~ '^nsm_c_[a-z0-9]{1,57}$' THEN
    RAISE EXCEPTION 'module.invalidTableName'; END IF;
  EXECUTE format('UPDATE north_star_module.%I SET %I = NULL
      WHERE tenant_id = $1 AND environment_id = $2 AND %I = 0', table_name, column_name, column_name)
    USING t, e;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed; END $$;
REVOKE ALL ON FUNCTION north_star_internal.credit_limit_zero_to_none(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.credit_limit_zero_to_none(text, text)
  TO north_star_runtime, north_star_activation_verifier;
