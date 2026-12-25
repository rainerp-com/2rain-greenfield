-- LOT-SERIAL-1/2 (ADR-0016 v2, accepted: owner's yes of 2026-12-22). THE DOOR: a
-- company's setting "Track lots and serial numbers". Until the owner turns it
-- on for a company, no item can be set to a tracking mode and no movement that
-- carries a tracking number posts there; the posting kernel and the item write
-- path both read it. Once the first tracked movement posts, the tracking part
-- of stock identity can never be removed from this database, so the switch is
-- one-way: one row per company, no UPDATE, DELETE or TRUNCATE. The row keeps
-- who turned it on, when, and the exact sentence they confirmed.
--
-- Only the owner seat turns it on: a signed-in staff owner, as in 0194. There
-- is no permission for it, so no role, not even one with "all" permissions, can
-- be given it; an AI employee is refused outright. The runtime role has no
-- table grant and reaches the rows only through the functions below.
CREATE TABLE platform.stock_tracking_switches (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  confirmation text NOT NULL CHECK (length(confirmation) BETWEEN 1 AND 500),
  enabled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments(tenant_id, id)
);
ALTER TABLE platform.stock_tracking_switches ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.stock_tracking_switches FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.stock_tracking_switches FROM PUBLIC, north_star_runtime;

CREATE FUNCTION north_star_internal.stock_tracking_switch_one_way() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'STOCK_TRACKING_SWITCH_ONE_WAY' USING ERRCODE = '55000'; END $$;
CREATE TRIGGER stock_tracking_switches_one_way BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.stock_tracking_switches FOR EACH STATEMENT
  EXECUTE FUNCTION north_star_internal.stock_tracking_switch_one_way();

-- Whether the signed-in person holds the owner seat (0045: an active staff
-- account in the 'staff-owner' role over the whole environment), and is a
-- person.
CREATE FUNCTION platform.stock_tracking_owner() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(platform.staff_has_role(t, e, p, 'staff-owner') AND NOT platform.is_ai_employee(t, e, p), false)
    FROM (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e,
                 nullif(current_setting('north_star.principal_id', true), '')::uuid AS p) who
$$;

-- Is the door open for this company? Read by the posting kernel before it
-- stamps any movement with a tracking number.
CREATE FUNCTION north_star_internal.stock_tracking_enabled(scope_company uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.stock_tracking_switches s
   WHERE (s.tenant_id, s.environment_id, s.company_id) = (north_star_internal.trusted_tenant_id(),
         north_star_internal.trusted_environment_id(), scope_company))
$$;

-- Items are shared by every company of an environment: an item may be set to
-- a tracking mode once at least one company there has opened the door (each
-- company's postings still need their own switch).
CREATE FUNCTION north_star_internal.stock_tracking_enabled_anywhere() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.stock_tracking_switches s
   WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(),
         north_star_internal.trusted_environment_id()))
$$;

-- Which companies have it on, and since when, for the settings screen and the
-- item page. Facts only: who may see a company's name is the reader's own right.
CREATE FUNCTION platform.stock_tracking_companies() RETURNS TABLE (company uuid, enabled_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.company_id, s.enabled_at FROM platform.stock_tracking_switches s
   WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(),
         north_star_internal.trusted_environment_id())
$$;

-- The one governed write. The caller must hold the owner seat, name an active
-- company of this environment, and send the exact confirmation sentence
-- (`STOCK_TRACKING_SETTING.confirmation`). A second call changes nothing and
-- returns the first enable time.
CREATE FUNCTION platform.stock_tracking_enable(scope_company uuid, confirmed text) RETURNS timestamptz
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := north_star_internal.trusted_tenant_id();
  environment uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  enabled timestamptz; BEGIN
  IF tenant IS NULL OR environment IS NULL OR principal IS NULL
     OR NOT platform.stock_tracking_owner() THEN
    RAISE EXCEPTION 'STOCK_TRACKING_DENIED' USING ERRCODE = '42501'; END IF;
  IF NOT north_star_internal.tax_company_live(scope_company, false) THEN
    RAISE EXCEPTION 'STOCK_TRACKING_COMPANY_UNKNOWN' USING ERRCODE = '22023'; END IF;
  IF confirmed IS DISTINCT FROM 'I understand: once the first movement with a lot or serial number posts, the tracking part of stock identity can never be removed from this database. This setting cannot be turned off.' THEN
    RAISE EXCEPTION 'STOCK_TRACKING_CONFIRMATION_REQUIRED' USING ERRCODE = '22023'; END IF;
  INSERT INTO platform.stock_tracking_switches(tenant_id, environment_id, company_id, principal_id, confirmation)
    VALUES (tenant, environment, scope_company, principal, confirmed)
    ON CONFLICT (tenant_id, environment_id, company_id) DO NOTHING;
  SELECT s.enabled_at INTO STRICT enabled FROM platform.stock_tracking_switches s
   WHERE (s.tenant_id, s.environment_id, s.company_id) = (tenant, environment, scope_company);
  RETURN enabled; END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY['north_star_internal.stock_tracking_switch_one_way()',
      'platform.stock_tracking_owner()', 'platform.stock_tracking_companies()', 'north_star_internal.stock_tracking_enabled(uuid)',
      'north_star_internal.stock_tracking_enabled_anywhere()', 'platform.stock_tracking_enable(uuid,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
-- The posting kernel reads under the module runtime role (it sets it after
-- login); the record writer runs as that role too.
GRANT EXECUTE ON FUNCTION north_star_internal.stock_tracking_enabled(uuid),
  north_star_internal.stock_tracking_enabled_anywhere()
  TO north_star_runtime, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.stock_tracking_enable(uuid,text), platform.stock_tracking_owner(),
  platform.stock_tracking_companies() TO north_star_runtime;
