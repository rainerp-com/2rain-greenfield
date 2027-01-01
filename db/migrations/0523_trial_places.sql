-- PUBLISH-CLEAN-1 slice 2: before a version goes live its trials run in a place of
-- their own beside the company's: another environment of the same tenant, in the same
-- tables. Row security parts two environments already, so nobody who works in the
-- company's sees a trial record. Nothing is ever served from a trial place: it has no
-- pointer and can be given none, and nobody signs in to it.
--
-- No login, no right for anybody, no tick, no clock.

ALTER TABLE platform.environments
  ADD COLUMN trial_of uuid,
  ADD CONSTRAINT environments_trial_of_unique UNIQUE (tenant_id,trial_of),
  ADD CONSTRAINT environments_trial_of_fkey FOREIGN KEY (tenant_id,trial_of)
    REFERENCES platform.environments (tenant_id,id),
  ADD CONSTRAINT environments_trial_of_another CHECK (trial_of<>id);
COMMENT ON COLUMN platform.environments.trial_of IS
  'The environment whose versions are tried here before they go live. Null for every real one.';

-- A trial place has no pointer, so there is no live version in it to serve.
DROP TRIGGER environments_create_active_release_pointer ON platform.environments;
CREATE TRIGGER environments_create_active_release_pointer AFTER INSERT ON platform.environments
  FOR EACH ROW WHEN (NEW.trial_of IS NULL)
  EXECUTE FUNCTION platform.create_active_release_pointer_for_environment();

-- What holds for a trial place, whoever writes. A definer: the login that stores a proof
-- may not read the environments, and row security hides the trial row from it.
CREATE FUNCTION north_star_internal.trial_place_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_TABLE_NAME='environments' THEN
    IF TG_OP='UPDATE' THEN
      RAISE EXCEPTION 'an environment is a trial place from its first moment or never' USING ERRCODE='check_violation'; END IF;
    IF EXISTS (SELECT FROM platform.environments o WHERE (o.tenant_id,o.id)=(NEW.tenant_id,NEW.trial_of) AND o.trial_of IS NOT NULL) THEN
      RAISE EXCEPTION 'a trial place has no trial place of its own' USING ERRCODE='check_violation'; END IF;
  ELSIF TG_TABLE_NAME='active_release_pointers' THEN
    IF EXISTS (SELECT FROM platform.environments o WHERE (o.tenant_id,o.id)=(NEW.tenant_id,NEW.environment_id) AND o.trial_of IS NOT NULL) THEN
      RAISE EXCEPTION 'nothing goes live in a trial place' USING ERRCODE='check_violation'; END IF;
  ELSIF NOT (NEW.executed_tenant_id=NEW.tenant_id AND CASE WHEN NEW.executed_environment_id=NEW.environment_id
      THEN NEW.executed_evidence_id=NEW.verification_evidence_id
      ELSE EXISTS (SELECT FROM platform.environments o
        WHERE (o.tenant_id,o.id,o.trial_of)=(NEW.tenant_id,NEW.executed_environment_id,NEW.environment_id)) END) THEN
    RAISE EXCEPTION 'a proof was made here or in the trial place of here' USING ERRCODE='check_violation'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.trial_place_kept() FROM PUBLIC;
CREATE TRIGGER trial_place_from_the_start BEFORE UPDATE OF trial_of ON platform.environments
  FOR EACH ROW WHEN (NEW.trial_of IS DISTINCT FROM OLD.trial_of) EXECUTE FUNCTION north_star_internal.trial_place_kept();
CREATE TRIGGER trial_place_of_a_real_one BEFORE INSERT ON platform.environments
  FOR EACH ROW WHEN (NEW.trial_of IS NOT NULL) EXECUTE FUNCTION north_star_internal.trial_place_kept();
CREATE TRIGGER trial_place_never_live BEFORE INSERT ON platform.active_release_pointers
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.trial_place_kept();
CREATE TRIGGER trial_place_of_the_proof BEFORE INSERT ON platform.release_verification_evidence
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.trial_place_kept();

-- The row that a proof names is of the same version and has the same results. A foreign
-- key sees it where row security would not.
ALTER TABLE platform.release_verification_evidence
  ADD CONSTRAINT release_verification_evidence_result_unique
    UNIQUE (tenant_id,environment_id,verification_evidence_id,release_root,result_set_digest),
  DROP CONSTRAINT release_verification_evidence_execution_source_fkey,
  ADD CONSTRAINT release_verification_evidence_execution_source_fkey
    FOREIGN KEY (executed_tenant_id,executed_environment_id,executed_evidence_id,release_root,result_set_digest)
    REFERENCES platform.release_verification_evidence
      (tenant_id,environment_id,verification_evidence_id,release_root,result_set_digest);

-- Makes the trial place of an environment, or finds it, and makes the rights that the
-- check's own identity has there equal to those it has in the company's: added and taken
-- away, with the key of each role and the company a membership is limited to. Nobody
-- else has any there. For the installer's login alone: no grant.
CREATE FUNCTION platform.trial_environment(t uuid,e uuid,checker uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE place uuid; BEGIN
  INSERT INTO platform.environments(tenant_id,id,slug,trial_of) VALUES(t,gen_random_uuid(),'trial-of-'||e,e)
    ON CONFLICT (tenant_id,trial_of) DO NOTHING;
  SELECT o.id INTO STRICT place FROM platform.environments o WHERE (o.tenant_id,o.trial_of)=(t,e);

  UPDATE platform.current_policy_memberships m SET revoked_at=clock_timestamp()
    WHERE (m.tenant_id,m.environment_id)=(t,place) AND m.revoked_at IS NULL
      AND NOT EXISTS (SELECT FROM platform.current_policy_memberships c
        WHERE (c.tenant_id,c.environment_id,c.membership_id,c.principal_id)=(t,e,m.membership_id,checker) AND c.revoked_at IS NULL);
  UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
    WHERE (g.tenant_id,g.environment_id)=(t,place) AND g.revoked_at IS NULL
      AND NOT EXISTS (SELECT FROM platform.current_policy_permission_grants c
        WHERE (c.tenant_id,c.environment_id,c.role_id,c.permission_id)=(t,e,g.role_id,g.permission_id) AND c.revoked_at IS NULL);
  UPDATE platform.current_policy_roles r SET revoked_at=clock_timestamp()
    WHERE (r.tenant_id,r.environment_id)=(t,place) AND r.revoked_at IS NULL
      AND NOT EXISTS (SELECT FROM platform.current_policy_roles c
        WHERE (c.tenant_id,c.environment_id,c.role_id)=(t,e,r.role_id) AND c.revoked_at IS NULL);

  INSERT INTO platform.current_policy_roles AS r (tenant_id,environment_id,role_id,role_key,staff_role_version)
    SELECT t,place,c.role_id,c.role_key,c.staff_role_version FROM platform.current_policy_roles c
      WHERE (c.tenant_id,c.environment_id)=(t,e) AND c.revoked_at IS NULL AND c.role_id IN (
        SELECT m.role_id FROM platform.current_policy_memberships m
          WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,checker) AND m.revoked_at IS NULL)
    ON CONFLICT (tenant_id,environment_id,role_id) DO UPDATE
      SET role_key=excluded.role_key,staff_role_version=excluded.staff_role_version,revoked_at=NULL
      WHERE (r.role_key,r.staff_role_version,r.revoked_at) IS DISTINCT FROM (excluded.role_key,excluded.staff_role_version,NULL::timestamptz);
  INSERT INTO platform.current_policy_permission_grants AS g (tenant_id,environment_id,role_id,permission_id,resource_id)
    SELECT t,place,c.role_id,c.permission_id,c.resource_id FROM platform.current_policy_permission_grants c
      WHERE (c.tenant_id,c.environment_id)=(t,e) AND c.revoked_at IS NULL AND EXISTS (SELECT FROM platform.current_policy_roles r
        WHERE (r.tenant_id,r.environment_id,r.role_id)=(t,place,c.role_id) AND r.revoked_at IS NULL)
    ON CONFLICT (tenant_id,environment_id,role_id,permission_id) DO UPDATE
      SET resource_id=excluded.resource_id,revoked_at=NULL
      WHERE (g.resource_id,g.revoked_at) IS DISTINCT FROM (excluded.resource_id,NULL::timestamptz);
  INSERT INTO platform.current_policy_memberships AS m (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
    SELECT t,place,c.membership_id,c.principal_id,c.role_id,c.legal_entity_id FROM platform.current_policy_memberships c
      WHERE (c.tenant_id,c.environment_id,c.principal_id)=(t,e,checker) AND c.revoked_at IS NULL AND EXISTS (SELECT FROM platform.current_policy_roles r
        WHERE (r.tenant_id,r.environment_id,r.role_id)=(t,place,c.role_id) AND r.revoked_at IS NULL)
    ON CONFLICT (tenant_id,environment_id,membership_id) DO UPDATE
      SET principal_id=excluded.principal_id,role_id=excluded.role_id,legal_entity_id=excluded.legal_entity_id,revoked_at=NULL
      WHERE (m.principal_id,m.role_id,m.legal_entity_id,m.revoked_at)
        IS DISTINCT FROM (excluded.principal_id,excluded.role_id,excluded.legal_entity_id,NULL::timestamptz);
  RETURN place; END $$;
REVOKE ALL ON FUNCTION platform.trial_environment(uuid,uuid,uuid) FROM PUBLIC;

-- Who lists environments leaves the trial places out: the workers of workflows, whether
-- a calendar is shared with another business, and whether a sign-in belongs to one.
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ('workflow_environment_ids','FROM platform.environments AS e ORDER BY','FROM platform.environments AS e WHERE e.trial_of IS NULL ORDER BY'),
    ('business_calendar_standing','FROM platform.environments x WHERE x.tenant_id=t)','FROM platform.environments x WHERE x.tenant_id=t AND x.trial_of IS NULL)'),
    ('staff_realm_configured','AND application_origin=expected_application_origin)',
     'AND application_origin=expected_application_origin)
    AND NOT EXISTS (SELECT FROM platform.environments o WHERE (o.tenant_id,o.id)=(t,e) AND o.trial_of IS NOT NULL)')
  ) v(name,was,becomes) LOOP
    SELECT pg_catalog.pg_get_functiondef(f.oid) INTO STRICT said FROM pg_catalog.pg_proc f
      WHERE f.pronamespace='platform'::regnamespace AND f.proname=x.name;
    IF length(said)-length(replace(said,x.was,'')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'PUBLISH-CLEAN-1: % is not the text this change was written for',x.name; END IF;
    EXECUTE replace(said,x.was,x.becomes); END LOOP; END $$;
