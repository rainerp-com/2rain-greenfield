-- P2P-0 TOLERANCE-SETTINGS (PROCURE-TO-PAY design read, amendment 5). A
-- company's owner limits for one setting ID: how far a document may differ
-- from what it was expected to be before it is held. Generic: keyed by any
-- setting ID, scoped by company, naming no document type. Nothing reads these
-- rows yet; the match engine (P2P-3) reads them for a document match a business
-- declares in Customize.
--
-- Meaning of a stored limit: NULL = the check is off; 0 = any difference holds.
-- A company that never stored a revision reads the stored default (price 0 %,
-- over-receipt 0 %, absolute limits off, favourable variances held): every
-- difference holds and nothing may be received over the order, which is the
-- built-in behaviour today.
--
-- Every put appends one revision (who, when, what, which preset): the history
-- is the change record. The preset is derived from the stored values, never
-- taken from the caller: values that are not a preset are labelled custom. No UPDATE, DELETE or TRUNCATE; the runtime role has no
-- table grant and reaches the rows only through the functions below.
CREATE TABLE platform.document_tolerances (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  setting_id text NOT NULL CHECK (length(setting_id) BETWEEN 5 AND 180
    AND setting_id ~ '^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*([._-][a-z0-9]+)*$'),
  revision bigint NOT NULL CHECK (revision > 0),
  price_percent numeric(9,4) CHECK (price_percent BETWEEN 0 AND 100),
  line_absolute_minor bigint CHECK (line_absolute_minor >= 0),
  document_absolute_minor bigint CONSTRAINT document_tolerances_document_absolute_minor_check
    CHECK (document_absolute_minor >= 0),
  absolute_currency text CHECK (absolute_currency ~ '^[A-Z]{3}$'),
  over_receipt_percent numeric(9,4) NOT NULL CHECK (over_receipt_percent BETWEEN 0 AND 100),
  hold_favourable boolean NOT NULL,
  preset text NOT NULL CHECK (preset IN ('custom', 'recommended', 'storedDefault')),
  principal_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, setting_id, revision),
  -- An absolute limit is stated in one currency; a currency with no limit is noise.
  CHECK ((absolute_currency IS NULL) = (line_absolute_minor IS NULL AND document_absolute_minor IS NULL)),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments(tenant_id, id)
);
ALTER TABLE platform.document_tolerances ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.document_tolerances FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.document_tolerances FROM PUBLIC, north_star_runtime;

CREATE FUNCTION north_star_internal.document_tolerance_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'DOCUMENT_TOLERANCE_APPEND_ONLY' USING ERRCODE = '55000'; END $$;
CREATE TRIGGER document_tolerances_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_tolerances FOR EACH STATEMENT
  EXECUTE FUNCTION north_star_internal.document_tolerance_append_only();

-- Live authority, on ONE membership that covers the company: with
-- configure_only, that membership's role must also hold the configure grant.
CREATE FUNCTION north_star_internal.document_tolerance_member(company uuid, configure_only boolean) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT company IS NOT NULL AND EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    WHERE (m.tenant_id, m.environment_id, m.principal_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), nullif(current_setting('north_star.principal_id', true), '')::uuid)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company)
      AND (NOT configure_only OR EXISTS (SELECT FROM platform.current_policy_permission_grants g
        WHERE (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
          AND g.revoked_at IS NULL
          AND (g.permission_id, g.resource_id) = ('northstar.runtime:permission.document_tolerance_configure',
               'northstar.runtime:settings.document_tolerance'))))
$$;

-- The company's current limits for one setting: its latest revision, else the
-- stored default at revision 0. A caller with no membership covering the
-- company reads nothing.
CREATE FUNCTION platform.document_tolerance(scope_company uuid, setting text)
RETURNS TABLE (revision bigint, price_percent text, line_absolute_minor bigint, document_absolute_minor bigint,
  absolute_currency text, over_receipt_percent text, hold_favourable boolean, preset text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT north_star_internal.document_tolerance_member(scope_company, false) THEN RETURN; END IF;
  RETURN QUERY SELECT d.revision, trim_scale(d.price_percent)::text, d.line_absolute_minor, d.document_absolute_minor,
      d.absolute_currency, trim_scale(d.over_receipt_percent)::text, d.hold_favourable, d.preset
    FROM platform.document_tolerances d
   WHERE (d.tenant_id, d.environment_id, d.company_id, d.setting_id) = (north_star_internal.trusted_tenant_id(),
         north_star_internal.trusted_environment_id(), scope_company, setting)
   ORDER BY d.revision DESC LIMIT 1;
  IF NOT FOUND THEN RETURN QUERY
    SELECT 0::bigint, '0'::text, NULL::bigint, NULL::bigint, NULL::text, '0'::text, true, 'storedDefault'::text; END IF;
  RETURN; END $$;

-- Every revision of one setting, oldest first, with who stored it and when.
CREATE FUNCTION platform.document_tolerance_history(scope_company uuid, setting text)
RETURNS TABLE (revision bigint, price_percent text, line_absolute_minor bigint, document_absolute_minor bigint,
  absolute_currency text, over_receipt_percent text, hold_favourable boolean, preset text,
  principal_id uuid, recorded_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.revision, trim_scale(d.price_percent)::text, d.line_absolute_minor, d.document_absolute_minor,
      d.absolute_currency, trim_scale(d.over_receipt_percent)::text, d.hold_favourable, d.preset,
      d.principal_id, d.recorded_at
    FROM platform.document_tolerances d
   WHERE (d.tenant_id, d.environment_id, d.company_id, d.setting_id) = (north_star_internal.trusted_tenant_id(),
         north_star_internal.trusted_environment_id(), scope_company, setting)
     AND north_star_internal.document_tolerance_member(scope_company, false)
   ORDER BY d.revision
$$;

-- The one governed write. The caller names the revision it edited; another
-- put in between makes it stale (no lost update). A limit finer than the
-- stored scale is refused, never rounded.
CREATE FUNCTION platform.document_tolerance_put(scope_company uuid, setting text, expected_revision bigint,
  requested_price_percent numeric, requested_line_absolute_minor bigint, requested_document_absolute_minor bigint,
  requested_absolute_currency text, requested_over_receipt_percent numeric, requested_hold_favourable boolean)
  RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := north_star_internal.trusted_tenant_id();
  environment uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  current_revision bigint;
  -- The label of the change record follows the values. Recommended is
  -- canonical-model recommendedDocumentTolerance: 1 %, 5.00 per line in a
  -- CURRENCY_MINOR_UNITS_V0 currency (two minor places), no document limit.
  derived_preset text := CASE
    WHEN requested_price_percent = 0 AND requested_line_absolute_minor IS NULL
     AND requested_document_absolute_minor IS NULL AND requested_absolute_currency IS NULL
     AND requested_over_receipt_percent = 0 AND requested_hold_favourable THEN 'storedDefault'
    WHEN requested_price_percent = 1 AND requested_line_absolute_minor = 500
     AND requested_absolute_currency IN ('CAD', 'USD') AND requested_document_absolute_minor IS NULL
     AND requested_over_receipt_percent = 0 AND requested_hold_favourable THEN 'recommended'
    ELSE 'custom' END; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'DOCUMENT_TOLERANCE_REQUIRES_READ_COMMITTED'; END IF;
  IF tenant IS NULL OR environment IS NULL OR principal IS NULL
     OR NOT north_star_internal.document_tolerance_member(scope_company, true) THEN
    RAISE EXCEPTION 'DOCUMENT_TOLERANCE_DENIED' USING ERRCODE = '42501'; END IF;
  IF requested_price_percent <> round(requested_price_percent, 4)
     OR requested_over_receipt_percent <> round(requested_over_receipt_percent, 4) THEN
    RAISE EXCEPTION 'DOCUMENT_TOLERANCE_INVALID' USING ERRCODE = '22023',
      DETAIL = 'A percentage has at most four decimal places.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'north_star.document_tolerance:' || tenant || ':' || environment || ':' || scope_company || ':' || setting, 0));
  SELECT coalesce(max(d.revision), 0) INTO current_revision FROM platform.document_tolerances d
   WHERE (d.tenant_id, d.environment_id, d.company_id, d.setting_id) = (tenant, environment, scope_company, setting);
  IF expected_revision IS DISTINCT FROM current_revision THEN
    RAISE EXCEPTION 'DOCUMENT_TOLERANCE_STALE' USING ERRCODE = '40001',
      DETAIL = format('Edited revision %s; the current revision is %s.', expected_revision, current_revision); END IF;
  -- A storage CHECK names the refused limit; the caller sees one code.
  <<append>> BEGIN INSERT INTO platform.document_tolerances(tenant_id, environment_id, company_id, setting_id,
      revision, price_percent, line_absolute_minor, document_absolute_minor, absolute_currency,
      over_receipt_percent, hold_favourable, preset, principal_id)
    VALUES (tenant, environment, scope_company, setting, current_revision + 1,
      requested_price_percent, requested_line_absolute_minor, requested_document_absolute_minor,
      requested_absolute_currency, requested_over_receipt_percent, requested_hold_favourable,
      derived_preset, principal);
  -- numeric_value_out_of_range: a percentage too large for numeric(9,4).
  EXCEPTION WHEN check_violation OR not_null_violation OR numeric_value_out_of_range THEN
    RAISE EXCEPTION 'DOCUMENT_TOLERANCE_INVALID' USING ERRCODE = '22023', DETAIL = SQLERRM; END append;
  RETURN current_revision + 1; END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY['north_star_internal.document_tolerance_append_only()',
      'north_star_internal.document_tolerance_member(uuid,boolean)', 'platform.document_tolerance(uuid,text)',
      'platform.document_tolerance_history(uuid,text)',
      'platform.document_tolerance_put(uuid,text,bigint,numeric,bigint,bigint,text,numeric,boolean)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.document_tolerance(uuid,text), platform.document_tolerance_history(uuid,text),
  platform.document_tolerance_put(uuid,text,bigint,numeric,bigint,bigint,text,numeric,boolean)
  TO north_star_runtime;
