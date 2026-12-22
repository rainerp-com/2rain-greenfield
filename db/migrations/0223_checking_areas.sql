-- PREPARE-LANES-1: a checking area is an environment that exists only to run
-- part of the check of another environment's candidate release. It holds no
-- business data, never has a live release and no person can be let into it.
-- No grant is made here: the publishing login that already inserts
-- environments inserts the areas, on first use.
ALTER TABLE platform.environments
  ADD COLUMN checks_environment_id uuid NULL,
  ADD CONSTRAINT environments_checks_environment_fkey
    FOREIGN KEY (tenant_id, checks_environment_id)
    REFERENCES platform.environments (tenant_id, id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  ADD CONSTRAINT environments_checks_another CHECK (checks_environment_id <> id);

-- The marker is decided at insert and never changes, and an area never checks
-- for another area.
CREATE FUNCTION platform.guard_checking_area_marker()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$ BEGIN
  IF TG_OP = 'UPDATE'
    AND NEW.checks_environment_id IS DISTINCT FROM OLD.checks_environment_id
  THEN
    RAISE EXCEPTION 'CHECKING_AREA_MARKER_IMMUTABLE' USING ERRCODE = '23514'; END IF;
  IF NEW.checks_environment_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM platform.environments AS home
     WHERE home.tenant_id = NEW.tenant_id
       AND home.id = NEW.checks_environment_id
       AND home.checks_environment_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'CHECKING_AREA_NESTED' USING ERRCODE = '23514'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION platform.guard_checking_area_marker() FROM PUBLIC;
CREATE TRIGGER environments_guard_checking_area_marker
BEFORE INSERT OR UPDATE ON platform.environments
FOR EACH ROW EXECUTE FUNCTION platform.guard_checking_area_marker();

CREATE FUNCTION platform.refuse_in_checking_area()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM platform.environments AS area
     WHERE area.tenant_id = NEW.tenant_id
       AND area.id = NEW.environment_id
       AND area.checks_environment_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'CHECKING_AREA_CLOSED: % on %.%', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = '23514'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION platform.refuse_in_checking_area() FROM PUBLIC;

-- Never live.
CREATE TRIGGER active_release_pointers_refuse_checking_area
BEFORE UPDATE ON platform.active_release_pointers
FOR EACH ROW EXECUTE FUNCTION platform.refuse_in_checking_area();
CREATE TRIGGER tenant_release_admissions_refuse_checking_area
BEFORE INSERT OR UPDATE ON platform.tenant_release_admissions
FOR EACH ROW EXECUTE FUNCTION platform.refuse_in_checking_area();
CREATE TRIGGER fresh_tenant_admissions_refuse_checking_area
BEFORE INSERT OR UPDATE ON platform.fresh_tenant_intermediate_release_admissions
FOR EACH ROW EXECUTE FUNCTION platform.refuse_in_checking_area();
-- Nobody inside.
CREATE TRIGGER current_policy_roles_refuse_checking_area
BEFORE INSERT OR UPDATE ON platform.current_policy_roles
FOR EACH ROW EXECUTE FUNCTION platform.refuse_in_checking_area();
CREATE TRIGGER current_policy_grants_refuse_checking_area
BEFORE INSERT OR UPDATE ON platform.current_policy_permission_grants
FOR EACH ROW EXECUTE FUNCTION platform.refuse_in_checking_area();
CREATE TRIGGER current_policy_memberships_refuse_checking_area
BEFORE INSERT OR UPDATE ON platform.current_policy_memberships
FOR EACH ROW EXECUTE FUNCTION platform.refuse_in_checking_area();

-- The workflow worker visits every environment but a checking area.
CREATE OR REPLACE FUNCTION platform.workflow_environment_ids()
RETURNS TABLE (tenant_id uuid, environment_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT e.tenant_id, e.id FROM platform.environments AS e
   WHERE e.checks_environment_id IS NULL ORDER BY e.tenant_id, e.id
$$;
