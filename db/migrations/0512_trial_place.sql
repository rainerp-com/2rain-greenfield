-- PUBLISH-CLEAN-1 (docs/design-notes/PUBLISH-CLEAN.md): before a version goes live the program tries every type and act
-- of it with trial records. They stood in the company's own lists while it ran. They get a place of their own: an
-- environment of the same business beside the company's, where no release is ever live and nobody signs in.
-- Row security parts the two, as it parts any two environments.

ALTER TABLE platform.environments
  ADD COLUMN trial_of uuid,
  ADD CONSTRAINT environments_trial_of_another CHECK (trial_of <> id),
  ADD CONSTRAINT environments_one_trial UNIQUE (tenant_id, trial_of),
  ADD CONSTRAINT environments_trial_of_fkey FOREIGN KEY (tenant_id, trial_of) REFERENCES platform.environments (tenant_id, id);
INSERT INTO north_star_internal.erasing_columns (schema_name, table_name, column_name, answer) VALUES ('platform', 'environments', 'trial_of', 'none');

-- What is a trial place stays one, and a real one never becomes one; a trial place has none of its own.
CREATE FUNCTION north_star_internal.trial_place_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND NEW.trial_of IS DISTINCT FROM OLD.trial_of THEN RAISE EXCEPTION 'trialPlace.fixed'; END IF;
  IF NEW.trial_of IS NOT NULL AND EXISTS (SELECT FROM platform.environments x
      WHERE (x.tenant_id, x.id) = (NEW.tenant_id, NEW.trial_of) AND x.trial_of IS NOT NULL) THEN
    RAISE EXCEPTION 'trialPlace.ofATrialPlace'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.trial_place_kept() FROM PUBLIC;
CREATE TRIGGER trial_place_kept BEFORE INSERT OR UPDATE ON platform.environments
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.trial_place_kept();

-- No release is ever live in a trial place.
CREATE FUNCTION north_star_internal.trial_place_serves_nothing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NEW.release_id IS NOT NULL AND EXISTS (SELECT FROM platform.environments x
      WHERE (x.tenant_id, x.id) = (NEW.tenant_id, NEW.environment_id) AND x.trial_of IS NOT NULL) THEN
    RAISE EXCEPTION 'trialPlace.servesNothing'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.trial_place_serves_nothing() FROM PUBLIC;
CREATE TRIGGER trial_place_serves_nothing BEFORE INSERT OR UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.trial_place_serves_nothing();

-- A proof names where it was made: itself, or the same result for the same release in the trial place of its own
-- environment. The key is checked whoever asks; row security hides the other row from the login that writes this one.
ALTER TABLE platform.release_verification_evidence
  ADD CONSTRAINT release_verification_evidence_result_unique
    UNIQUE (tenant_id, environment_id, verification_evidence_id, release_root, result_set_digest),
  ADD CONSTRAINT release_verification_evidence_same_result_fkey
    FOREIGN KEY (executed_tenant_id, executed_environment_id, executed_evidence_id, release_root, result_set_digest)
    REFERENCES platform.release_verification_evidence (tenant_id, environment_id, verification_evidence_id, release_root, result_set_digest);
CREATE FUNCTION north_star_internal.proof_made_here() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF (NEW.executed_tenant_id, NEW.executed_environment_id, NEW.executed_evidence_id)
      IS DISTINCT FROM (NEW.tenant_id, NEW.environment_id, NEW.verification_evidence_id)
    AND NOT EXISTS (SELECT FROM platform.environments x
      WHERE (x.tenant_id, x.id, x.trial_of) = (NEW.tenant_id, NEW.executed_environment_id, NEW.environment_id)
        AND NEW.executed_tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'trialPlace.proofFromElsewhere'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.proof_made_here() FROM PUBLIC;
CREATE TRIGGER proof_made_here BEFORE INSERT ON platform.release_verification_evidence
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.proof_made_here();

-- The trial place of an environment, made where it is missing, with the rights of the one identity that checks run as
-- equal to those it holds in the environment itself: neither more, or a check passes there that is refused here, nor
-- less. For the installer's login alone; only what differs is written.
CREATE FUNCTION platform.trial_environment(t uuid, e uuid, checks_as uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ DECLARE place uuid; BEGIN
  INSERT INTO platform.environments (tenant_id, id, slug, trial_of) VALUES (t, gen_random_uuid(), 'trial-' || e::text, e)
    ON CONFLICT (tenant_id, trial_of) DO NOTHING;
  SELECT x.id INTO STRICT place FROM platform.environments x WHERE (x.tenant_id, x.trial_of) = (t, e);
  INSERT INTO platform.current_policy_roles AS r (tenant_id, environment_id, role_id, role_key, revoked_at)
    SELECT t, place, o.role_id, o.role_key, o.revoked_at FROM platform.current_policy_roles o
     WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.role_id IN (SELECT m.role_id FROM platform.current_policy_memberships m
       WHERE (m.tenant_id, m.environment_id, m.principal_id) = (t, e, checks_as))
    ON CONFLICT (tenant_id, environment_id, role_id) DO UPDATE SET role_key = EXCLUDED.role_key, revoked_at = EXCLUDED.revoked_at
      WHERE (r.role_key, r.revoked_at) IS DISTINCT FROM (EXCLUDED.role_key, EXCLUDED.revoked_at);
  INSERT INTO platform.current_policy_permission_grants AS g (tenant_id, environment_id, role_id, permission_id, resource_id, revoked_at)
    SELECT t, place, o.role_id, o.permission_id, o.resource_id, o.revoked_at FROM platform.current_policy_permission_grants o
     WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.role_id IN (SELECT r.role_id FROM platform.current_policy_roles r
       WHERE (r.tenant_id, r.environment_id) = (t, place))
    ON CONFLICT (tenant_id, environment_id, role_id, permission_id) DO UPDATE SET resource_id = EXCLUDED.resource_id, revoked_at = EXCLUDED.revoked_at
      WHERE (g.resource_id, g.revoked_at) IS DISTINCT FROM (EXCLUDED.resource_id, EXCLUDED.revoked_at);
  INSERT INTO platform.current_policy_memberships AS m (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id, revoked_at)
    SELECT t, place, o.membership_id, o.principal_id, o.role_id, o.legal_entity_id, o.revoked_at FROM platform.current_policy_memberships o
     WHERE (o.tenant_id, o.environment_id, o.principal_id) = (t, e, checks_as)
    ON CONFLICT (tenant_id, environment_id, membership_id) DO UPDATE SET role_id = EXCLUDED.role_id, legal_entity_id = EXCLUDED.legal_entity_id,
      revoked_at = EXCLUDED.revoked_at
      WHERE (m.role_id, m.legal_entity_id, m.revoked_at) IS DISTINCT FROM (EXCLUDED.role_id, EXCLUDED.legal_entity_id, EXCLUDED.revoked_at);
  -- What is gone there without a trace is taken back here.
  UPDATE platform.current_policy_memberships m SET revoked_at = clock_timestamp()
   WHERE (m.tenant_id, m.environment_id) = (t, place) AND m.revoked_at IS NULL AND NOT EXISTS (SELECT FROM platform.current_policy_memberships o
     WHERE (o.tenant_id, o.environment_id, o.membership_id, o.principal_id) = (t, e, m.membership_id, m.principal_id));
  UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
   WHERE (g.tenant_id, g.environment_id) = (t, place) AND g.revoked_at IS NULL AND NOT EXISTS (SELECT FROM platform.current_policy_permission_grants o
     WHERE (o.tenant_id, o.environment_id, o.role_id, o.permission_id) = (t, e, g.role_id, g.permission_id));
  RETURN place; END $$;
REVOKE ALL ON FUNCTION platform.trial_environment(uuid, uuid, uuid) FROM PUBLIC;

-- Who lists environments leaves trial places out.
CREATE OR REPLACE FUNCTION platform.workflow_environment_ids()
RETURNS TABLE (tenant_id uuid, environment_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT e.tenant_id, e.id FROM platform.environments AS e WHERE e.trial_of IS NULL ORDER BY e.tenant_id, e.id
$$;
CREATE OR REPLACE FUNCTION platform.staff_realm_configured(t uuid,e uuid,rp text,id_origin text,expected_application_origin text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.staff_relying_parties WHERE tenant_id=t AND environment_id=e
    AND rp_id=rp AND identity_origin=id_origin AND application_origin=expected_application_origin)
    AND NOT EXISTS (SELECT FROM platform.environments x WHERE (x.tenant_id,x.id)=(t,e) AND x.trial_of IS NOT NULL)
$$;
DO $do$ DECLARE said text; was text := 'FROM platform.environments x WHERE x.tenant_id=t)'; BEGIN
  said := pg_catalog.pg_get_functiondef('platform.business_calendar_standing(uuid)'::regprocedure);
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'PUBLISH-CLEAN-1: business_calendar_standing is not the text this change was written for'; END IF;
  EXECUTE replace(said, was, 'FROM platform.environments x WHERE x.tenant_id=t AND x.trial_of IS NULL)'); END $do$;
