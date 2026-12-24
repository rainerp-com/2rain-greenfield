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
-- stands there becomes empty (no limit) in the transaction that makes the change
-- live, after the switch: nobody is stopped only because the rule was added.
--
-- It is done ONCE for a limit, for good. A 0 found later was entered while the
-- rule was in force, or by somebody who could read what it means, and a rule that
-- goes live again after a rollback leaves it alone. This table is the memory of
-- that one time, and says whose 0 it was: append-only, one row for each limit.
CREATE TABLE platform.credit_limit_starts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  limit_field_id text NOT NULL CHECK (char_length(limit_field_id) BETWEEN 5 AND 180),
  entity_id text NOT NULL CHECK (char_length(entity_id) BETWEEN 5 AND 180),
  release_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- The customers whose 0 became empty; none where the rule was in force before.
  emptied uuid[] NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,limit_field_id)
);
CREATE INDEX credit_limit_starts_emptied ON platform.credit_limit_starts USING gin (emptied);
ALTER TABLE platform.credit_limit_starts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.credit_limit_starts FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_credit_limit_starts ON platform.credit_limit_starts USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
-- No table grant to anyone: only the functions below touch it.
REVOKE ALL ON platform.credit_limit_starts FROM PUBLIC;
CREATE FUNCTION north_star_internal.credit_limit_start_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'creditLimit.startImmutable'; END $$;
CREATE TRIGGER credit_limit_starts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.credit_limit_starts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.credit_limit_start_immutable();

-- Asked by the release switch alone: the release named must be the one that is
-- live now, in the caller's own tenant. `empties` is false for a limit that the
-- release before it asked for already: then only the memory is kept. It turns 0
-- into empty in that one column and raises the record's revision, so a page that
-- was opened before cannot write its 0 back. The two logins are those of 0086,
-- whose probe the switch asks as well.
CREATE FUNCTION north_star_internal.credit_limit_begin(release uuid, entity text, field text,
  table_name text, column_name text, empties boolean)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = off AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  changed uuid[] := '{}'; BEGIN
  IF t IS NULL OR e IS NULL
     OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'module.trustedScopeRequired'; END IF;
  IF table_name IS NULL OR column_name IS NULL
     OR table_name !~ '^nsm_t_[a-z0-9]{1,57}$' OR column_name !~ '^nsm_c_[a-z0-9]{1,57}$' THEN
    RAISE EXCEPTION 'module.invalidTableName'; END IF;
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.release_id) = (t,e,release)) THEN
    RAISE EXCEPTION 'creditLimit.releaseNotLive'; END IF;
  IF EXISTS (SELECT FROM platform.credit_limit_starts s
      WHERE (s.tenant_id,s.environment_id,s.limit_field_id) = (t,e,field)) THEN RETURN NULL; END IF;
  IF empties THEN
    EXECUTE format('WITH done AS (UPDATE north_star_module.%I SET %I = NULL, revision = revision + 1
          WHERE tenant_id = $1 AND environment_id = $2 AND %I = 0 RETURNING record_id)
        SELECT coalesce(array_agg(record_id ORDER BY record_id), ''{}'') FROM done',
        table_name, column_name, column_name)
      INTO changed USING t, e; END IF;
  INSERT INTO platform.credit_limit_starts(tenant_id,environment_id,limit_field_id,entity_id,release_id,emptied)
    VALUES (t,e,field,entity,release,changed);
  RETURN cardinality(changed); END $$;

-- Whether a limit was in force before, and how many 0 became empty that day.
CREATE FUNCTION platform.credit_limit_start(field text)
RETURNS TABLE(release_id uuid, started_at timestamptz, emptied integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.release_id, s.started_at, cardinality(s.emptied) FROM platform.credit_limit_starts s
    WHERE (s.tenant_id,s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.limit_field_id = field $$;
-- The line in one customer's history.
CREATE FUNCTION platform.credit_limit_emptied_for(record uuid)
RETURNS TABLE(limit_field_id text, release_id uuid, emptied_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.limit_field_id, s.release_id, s.started_at FROM platform.credit_limit_starts s
    WHERE (s.tenant_id,s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.emptied @> ARRAY[record] ORDER BY s.started_at, s.limit_field_id $$;
DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.credit_limit_begin(uuid,text,text,text,text,boolean)',
      'platform.credit_limit_start(text)',
      'platform.credit_limit_emptied_for(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO north_star_runtime', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION north_star_internal.credit_limit_begin(uuid,text,text,text,text,boolean)
  TO north_star_activation_verifier;
