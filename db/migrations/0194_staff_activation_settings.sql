-- OWNER-ACTIVATION-3. Three additions to the staff worker's go-live state.
--
-- 1. The owner's go-live setting (owner ruling 2026-12-18): whether a staff-
--    approved customization upgrade goes live automatically is an owner
--    setting stored with the company (its tenant and environment, where the
--    staff realm and its releases live), not only a deployment variable.
--    Default and Recommended: automatic. Versioned and append-only; only a
--    signed-in staff owner sets it (the existing 'staff-owner' role: no new
--    permission). The deployment variable STAFF_WORKER_UPGRADES=hold may
--    still force it off; nothing here can force it on. Designs made in
--    Customize are not affected: their own approval is the go-live decision.
-- 2. Waiting notices: an approved change the worker keeps retrying (a login
--    that is refused, a database that cannot be reached, a switch that
--    committed but is not yet confirmed) is shown to the owner on Customize
--    with a plain reason instead of only on the worker's error stream. A
--    notice never removes the attempt from the worker's discovery.
-- 3. A give-up is refused for an attempt whose swap committed: the worker
--    keeps finishing it instead (review D5), so the realm is never left with
--    a committed, unconfirmed switch nobody retries.
-- Nothing here makes anything live or grants authority over releases.

CREATE TABLE platform.staff_activation_settings (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  version bigint NOT NULL CHECK (version > 0),
  upgrades text NOT NULL CHECK (upgrades IN ('automatic', 'hold')),
  set_by uuid NOT NULL,
  set_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, version),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);

CREATE TABLE platform.staff_activation_waits (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  activation_attempt_id uuid NOT NULL,
  swapped boolean NOT NULL,
  passes integer NOT NULL CHECK (passes > 0),
  reason text NOT NULL CHECK (btrim(reason) <> '' AND length(reason) <= 2000),
  first_waiting_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  last_waiting_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, activation_attempt_id),
  FOREIGN KEY (tenant_id, environment_id, activation_attempt_id)
    REFERENCES platform.release_activation_attempts (tenant_id, environment_id, activation_attempt_id)
);

DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['staff_activation_settings', 'staff_activation_waits'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', tab);
    EXECUTE format('CREATE POLICY scoped_%s ON platform.%I USING (
      tenant_id = nullif(current_setting(''north_star.tenant_id'', true), '''')::uuid
      AND environment_id = nullif(current_setting(''north_star.environment_id'', true), '''')::uuid)', tab, tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC', tab); END LOOP; END $$;

-- Settings are history: read and written only through the definers below.
CREATE FUNCTION north_star_internal.staff_activation_settings_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'staffActivation.settingsImmutable'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_activation_settings_immutable() FROM PUBLIC;
CREATE TRIGGER staff_activation_settings_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.staff_activation_settings
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.staff_activation_settings_immutable();

-- The setting in force: the latest version, else the Recommended default.
CREATE FUNCTION platform.staff_activation_settings_effective()
RETURNS TABLE (upgrades text, version bigint, set_by uuid, set_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'staffActivation.untrustedContext'; END IF;
  RETURN QUERY SELECT x.upgrades, x.version, x.set_by, x.set_at FROM (
    SELECT s.upgrades, s.version, s.set_by, s.set_at FROM platform.staff_activation_settings s
     WHERE (s.tenant_id, s.environment_id) = (t, e)
    UNION ALL SELECT 'automatic'::text, 0::bigint, NULL::uuid, NULL::timestamptz) x
  ORDER BY x.version DESC LIMIT 1; END $$;

-- Whether the signed-in person is a staff owner of this realm.
CREATE FUNCTION platform.staff_activation_settings_owner() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(platform.staff_has_role(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id(),
    nullif(current_setting('north_star.principal_id', true), '')::uuid, 'staff-owner'), false)
$$;

CREATE FUNCTION platform.staff_activation_settings_set(wanted text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  next_version bigint; BEGIN
  IF t IS NULL OR e IS NULL OR p IS NULL OR NOT platform.staff_has_role(t, e, p, 'staff-owner') THEN
    RAISE EXCEPTION 'staffActivation.ownerOnly'; END IF;
  IF wanted IS NULL OR wanted NOT IN ('automatic', 'hold') THEN
    RAISE EXCEPTION 'staffActivation.settingInvalid'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.staff-activation-settings:' || t::text || ':' || e::text, 0));
  SELECT coalesce(max(s.version), 0) + 1 INTO next_version FROM platform.staff_activation_settings s
   WHERE (s.tenant_id, s.environment_id) = (t, e);
  INSERT INTO platform.staff_activation_settings (tenant_id, environment_id, version, upgrades, set_by)
  VALUES (t, e, next_version, wanted, p);
  RETURN next_version; END $$;

REVOKE ALL ON FUNCTION platform.staff_activation_settings_effective() FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.staff_activation_settings_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.staff_activation_settings_set(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_activation_settings_effective()
  TO north_star_runtime, north_star_activation_verifier;
GRANT EXECUTE ON FUNCTION platform.staff_activation_settings_owner() TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.staff_activation_settings_set(text) TO north_star_runtime;

-- Waiting notices: written by the worker on the verifier login, read by the
-- signed-in ERP. Only for a staff-approved attempt that has not verified; a
-- notice is kept current (its passes, reason and last time), never moved to
-- another attempt, never deleted.
GRANT SELECT, INSERT, UPDATE ON platform.staff_activation_waits TO north_star_activation_verifier;
GRANT SELECT ON platform.staff_activation_waits TO north_star_runtime;

CREATE FUNCTION north_star_internal.staff_activation_wait_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP NOT IN ('INSERT', 'UPDATE') THEN RAISE EXCEPTION 'staffActivation.waitImmutable'; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.tenant_id, NEW.environment_id, NEW.activation_attempt_id, NEW.first_waiting_at)
      IS DISTINCT FROM (OLD.tenant_id, OLD.environment_id, OLD.activation_attempt_id, OLD.first_waiting_at) THEN
    RAISE EXCEPTION 'staffActivation.waitImmutable'; END IF;
  IF NOT EXISTS (
      SELECT FROM platform.release_approvals a
       WHERE (a.tenant_id, a.environment_id, a.activation_attempt_id) =
             (NEW.tenant_id, NEW.environment_id, NEW.activation_attempt_id)
         AND a.staff_proof_id IS NOT NULL)
     OR EXISTS (
      SELECT FROM platform.release_activation_verification_receipts r
       WHERE r.activation_attempt_id = NEW.activation_attempt_id
         AND r.status = 'SWAPPED_VERIFIED') THEN
    RAISE EXCEPTION 'staffActivation.waitNotStaffAttempt'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_activation_wait_guard() FROM PUBLIC;
CREATE TRIGGER staff_activation_wait_guard BEFORE INSERT OR UPDATE ON platform.staff_activation_waits
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.staff_activation_wait_guard();
CREATE TRIGGER staff_activation_wait_immutable BEFORE DELETE OR TRUNCATE ON platform.staff_activation_waits
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.staff_activation_wait_guard();

-- 0184's give-up guard, now also refusing an attempt whose swap committed.
CREATE OR REPLACE FUNCTION north_star_internal.staff_activation_give_up_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'staffActivation.giveUpImmutable'; END IF;
  IF NOT EXISTS (
      SELECT FROM platform.release_approvals a
       WHERE (a.tenant_id, a.environment_id, a.activation_attempt_id) =
             (NEW.tenant_id, NEW.environment_id, NEW.activation_attempt_id)
         AND a.staff_proof_id IS NOT NULL)
     OR EXISTS (
      SELECT FROM platform.release_activation_verification_receipts r
       WHERE r.activation_attempt_id = NEW.activation_attempt_id
         AND r.status = 'SWAPPED_VERIFIED') THEN
    RAISE EXCEPTION 'staffActivation.giveUpNotStaffAttempt'; END IF;
  IF EXISTS (
      SELECT FROM platform.release_activation_swap_receipts s
       WHERE s.activation_attempt_id = NEW.activation_attempt_id) THEN
    RAISE EXCEPTION 'staffActivation.giveUpSwapped'; END IF;
  RETURN NEW; END $$;
