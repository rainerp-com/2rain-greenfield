-- SOLE-GIVER-1 (the owner's yes of 2026-12-26): a person who may give roles,
-- and is the only one of the company who may, may give THEMSELF a role that
-- holds the right to correct clocked time and nothing else. Every other
-- decision about oneself stays refused (0118). No table, role or permission.

-- The rights of a design that guard corrections of clocked time and nothing
-- else (0303). One that also guards another action or a list is not among them.
CREATE FUNCTION north_star_internal.staff_time_rights(definition jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_agg(p->>'permissionId' ORDER BY p->>'permissionId' COLLATE "C"),'[]'::jsonb)
    FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) p
   WHERE p->>'lifecycle'='active' AND p->'byNameOnly'='true'::jsonb
     AND EXISTS (SELECT FROM jsonb_array_elements(coalesce(definition->'operations','[]')) o
       WHERE o #>> '{permission,targetId}'=p->>'permissionId' AND o #>> '{timeClock,operation}'='correct'
         AND o->>'lifecycle' IS DISTINCT FROM 'retired')
     AND NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(definition->'operations','[]')) o
       WHERE o #>> '{permission,targetId}'=p->>'permissionId' AND o #>> '{timeClock,operation}' IS DISTINCT FROM 'correct')
     AND NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(definition->'queries','[]')) q
       WHERE q #>> '{permission,targetId}'=p->>'permissionId')
$$;

-- The other people who may give roles in this company now: the authority
-- function itself is asked for each. People are counted as 0209 counts them:
-- active, or getting a new passkey. Not an invited seat nobody enrolled, a
-- closed account or a robot. Every other account row is locked first, so an
-- enrolment or a closing under way is waited for and read as committed.
CREATE FUNCTION north_star_internal.staff_role_givers(t uuid,e uuid,p uuid,company uuid)
RETURNS SETOF uuid LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM 1 FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id)=(t,e)
    AND a.principal_id IS DISTINCT FROM p ORDER BY a.principal_id FOR SHARE;
  RETURN QUERY SELECT a.principal_id FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id)=(t,e) AND a.principal_id IS DISTINCT FROM p
      AND (a.status='active' OR (a.status='pending' AND (
        EXISTS (SELECT FROM platform.staff_invitations i
          WHERE (i.tenant_id,i.environment_id,i.principal_id)=(t,e,a.principal_id)
            AND i.kind='recover' AND i.retired_at IS NULL)
        OR EXISTS (SELECT FROM platform.staff_credentials c
          WHERE (c.tenant_id,c.environment_id,c.principal_id)=(t,e,a.principal_id)))))
      AND NOT north_star_internal.is_not_a_person(t,e,a.principal_id)
      AND north_star_internal.staff_membership_authority(t,e,a.principal_id,company,'grant','grant',ARRAY[NULL::uuid,NULL::uuid]); END $$;

-- Whether p may give themself this role version here. False, as before, where
-- the live design has no such right, for a robot and for an unknown version;
-- every other refusal is raised with the sentence the page shows. The caller
-- holds the epoch, so nobody is given or loses a role meanwhile. PZ001: at the
-- verifier the refusal is terminal (0118).
CREATE FUNCTION north_star_internal.staff_self_grant_check(t uuid,e uuid,p uuid,company uuid,wanted uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE definition jsonb; rights jsonb; allowed jsonb; role record; refused text; BEGIN
  PERFORM 1 FROM platform.active_release_pointers WHERE tenant_id=t AND environment_id=e FOR SHARE;
  SELECT app.definition INTO definition FROM north_star_internal.staff_verified_app(t,e) app;
  rights := north_star_internal.staff_time_rights(definition);
  allowed := north_star_internal.staff_selected_grants(definition,rights,false);
  SELECT c.label,c.grants INTO role FROM north_star_internal.staff_role_catalog(t,e) c WHERE c.version=wanted;
  IF rights='[]'::jsonb OR role.grants IS NULL OR north_star_internal.is_not_a_person(t,e,p) THEN RETURN false; END IF;
  IF EXISTS (SELECT FROM north_star_internal.staff_role_givers(t,e,p,company)) THEN
    refused := 'Someone else can give rights in this company, so ask them to give you this role. Nobody gives a role to themself while a second person can, also while that person is getting a new passkey. If they cannot give it, because they do not hold it themself, give this role to someone else, who then corrects the time.';
  ELSIF NOT EXISTS (SELECT FROM jsonb_array_elements(role.grants) g WHERE rights ? (g->>0))
    OR EXISTS (SELECT FROM jsonb_array_elements(role.grants) g WHERE NOT allowed @> jsonb_build_array(g)) THEN
    refused := format('You can give yourself only a role that holds the right to correct time and nothing else, and “%s” is not such a role. In Customize, make a role with only that right, make it live, and give yourself that one.',role.label);
  ELSIF EXISTS (
    SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id,m.legal_entity_id)=(t,e,p,company)
       AND m.staff_company_assignment AND m.revoked_at IS NULL AND g.revoked_at IS NULL
       AND NOT allowed @> jsonb_build_array(jsonb_build_array(g.permission_id,g.resource_id))) THEN
    refused := 'You already have another role in this company, and this one would take its place. Let another person give you a role that holds both.'; END IF;
  IF refused IS NOT NULL THEN
    RAISE EXCEPTION 'decision authority refused' USING ERRCODE='PZ001',DETAIL='self-given role',HINT=refused; END IF;
  RETURN true; END $$;

-- 0118's text; only what is said of oneself (p=ids[1]) changes.
CREATE OR REPLACE FUNCTION north_star_internal.staff_membership_authority(
  t uuid,e uuid,p uuid,company uuid,kind text,answer text,ids uuid[]
) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE allowed boolean; BEGIN
  IF p=ids[1] AND kind IS DISTINCT FROM 'grant' THEN RETURN false; END IF;
  IF (kind='grant' AND (answer <> 'grant' OR cardinality(ids)<>2))
    OR (kind='revoke' AND (answer <> 'revoke' OR cardinality(ids)<>1))
    OR kind NOT IN ('grant','revoke') THEN RETURN false; END IF;

  -- Lock in the same order as the release approver check. The epoch serializes
  -- writers and fences live policy through the proof receipt and role change.
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('northstar.release-approval-authority:'||t::text,0));
  PERFORM 1 FROM platform.current_policy_epochs WHERE tenant_id=t AND environment_id=e FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS (SELECT FROM platform.workflow_definitions WHERE tenant_id=t AND automation_principal_id=p)
    THEN RETURN false; END IF;

  IF platform.staff_has_role(t,e,p,'staff-owner') THEN
    allowed := kind='revoke' OR COALESCE((SELECT eligible FROM platform.release_approver_eligibility_events
      WHERE tenant_id=t AND principal_id=p ORDER BY policy_version DESC LIMIT 1),false);
  ELSE
  allowed := EXISTS (
    SELECT FROM platform.current_policy_memberships AS m
    JOIN platform.current_policy_roles AS role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants AS g USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id,m.legal_entity_id)=(t,e,p,company)
      AND m.staff_company_assignment AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (g.permission_id,g.resource_id)=('northstar.runtime:permission.staff_company_manage','northstar.runtime:gateway.staff-membership')
  ) AND NOT EXISTS (
    WITH available AS (
      SELECT m.principal_id,g.permission_id,g.resource_id
      FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
      WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=(t,e,company)
        AND m.principal_id IN (p,ids[1]) AND m.staff_company_assignment
        AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
    )
    SELECT permission_id,resource_id FROM available WHERE principal_id=ids[1]
    EXCEPT
    SELECT permission_id,resource_id FROM available WHERE principal_id=p
  ); END IF;
  -- SOLE-GIVER-1: who may give roles, and names themself.
  IF allowed AND p=ids[1] THEN
    allowed := north_star_internal.staff_self_grant_check(t,e,p,company,ids[2]); END IF;
  RETURN allowed; END $$;

-- 0208's text; the person who gave themself a role still reads that receipt
-- after a second person can give rights.
CREATE OR REPLACE FUNCTION platform.staff_read_decision_receipt(t uuid,e uuid,identity_key bytea,evidence uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; p platform.staff_decision_proofs; d platform.staff_decision_receipts; registration platform.staff_decision_kinds; BEGIN
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  SELECT * INTO STRICT p FROM platform.staff_decision_proofs WHERE proof_id=evidence AND
    (tenant_id,environment_id,principal_id)=(t,e,s.principal_id);
  registration := north_star_internal.staff_decision_registration(p.decision_kind,p.outcome,p.company_id,cardinality(p.target_ids));
  SELECT * INTO d FROM platform.staff_decision_receipts WHERE proof_id=evidence;
  -- OWNER-SEAT-3: the owner reads why their own decision was not applied even
  -- when the refusal was that they lost the authority to make it.
  IF d.refusal IS DISTINCT FROM 'not-applied'
    AND NOT (p.decision_kind='grant' AND p.target_ids[1]=p.principal_id) THEN
    PERFORM north_star_internal.staff_check_kind_authority(registration,t,e,s.principal_id,p.company_id,p.outcome,p.target_ids); END IF;
  -- The grantor may still read the terminal ceiling refusal for their own proof.
  IF p.decision_kind='grant' AND EXISTS (
    SELECT FROM north_star_internal.staff_role_catalog(t,e) role
    WHERE role.version=p.target_ids[2]
      AND NOT north_star_internal.staff_membership_within_ceiling(t,e,s.principal_id,p.company_id,role.grants)
  ) AND d.refusal IS DISTINCT FROM 'role-ceiling-changed' THEN
    RAISE EXCEPTION 'decision authority refused'; END IF;
  RETURN jsonb_build_object('decision',p.decision_kind,'reference',p.proof_id,'company',p.company_id,'method',p.method,'assurance',p.assurance,
    'authenticatedAt',p.authenticated_at,'decidedAt',CASE WHEN d.refusal IS NULL THEN d.decided_at END,'expired',coalesce(platform.staff_observed_time()>=p.expires_at,true),'request',d.request_id,'attempts',coalesce((
      SELECT jsonb_agg(a.activation_attempt_id ORDER BY array_position(p.target_ids,a.preparation_id))
        FROM platform.release_approvals a WHERE (a.tenant_id,a.environment_id,a.staff_proof_id)=(t,e,evidence)),'[]'::jsonb))
    || jsonb_strip_nulls(jsonb_build_object('refusal',d.refusal,'reason',d.refusal_reason)); END $$;

-- The history, from the signed decisions and their receipts, which nobody can
-- change: every role somebody gave themself, for whoever may give roles in
-- that company. `offered`: the live design has such a right and the reader is
-- an owner; whether they are the only one is asked at the review.
CREATE FUNCTION platform.staff_self_given(t uuid,e uuid,identity_key bytea) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; owner boolean; BEGIN
  IF t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id',true),'')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id',true),'')::uuid
    THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  SELECT s.principal_id INTO actor FROM platform.staff_sessions s
    JOIN platform.staff_accounts a USING (tenant_id,environment_id,principal_id)
   WHERE (s.tenant_id,s.environment_id,s.identity_digest)=(t,e,identity_key) AND s.revoked_at IS NULL AND a.status='active';
  IF actor IS NULL THEN RAISE EXCEPTION 'decision account unavailable'; END IF;
  owner := platform.staff_has_role(t,e,actor,'staff-owner');
  RETURN jsonb_build_object(
    'offered',owner AND EXISTS (SELECT FROM north_star_internal.staff_verified_app(t,e) app
      WHERE jsonb_array_length(north_star_internal.staff_time_rights(app.definition))>0),
    'given',coalesce((SELECT jsonb_agg(row ORDER BY row->>'at' DESC) FROM (
      SELECT jsonb_build_object('staff',p.principal_id,'name',a.display_name,'company',p.company_id,
          'role',p.terms#>>'{targets,1,role}','at',d.decided_at,'held',EXISTS (
            SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
             WHERE (m.tenant_id,m.environment_id,m.principal_id,m.legal_entity_id)=(t,e,p.principal_id,p.company_id)
               AND m.staff_company_assignment AND m.revoked_at IS NULL AND r.revoked_at IS NULL
               AND r.role_key='staff-business:'||(p.terms#>>'{targets,1,roleKey}')||':'||r.role_id::text)) AS row
        FROM platform.staff_decision_proofs p
        JOIN platform.staff_decision_receipts d USING (tenant_id,environment_id,proof_id)
        JOIN platform.staff_accounts a USING (tenant_id,environment_id,principal_id)
       WHERE (p.tenant_id,p.environment_id,p.decision_kind)=(t,e,'grant') AND p.target_ids[1]=p.principal_id AND d.refusal IS NULL
         AND (owner OR EXISTS (
           SELECT FROM platform.current_policy_memberships m
             JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
             JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
            WHERE (m.tenant_id,m.environment_id,m.principal_id,m.legal_entity_id)=(t,e,actor,p.company_id)
              AND m.staff_company_assignment AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
              AND g.permission_id='northstar.runtime:permission.staff_company_manage'))
       ORDER BY d.decided_at DESC LIMIT 200) one),'[]'::jsonb)); END $$;

REVOKE ALL ON FUNCTION north_star_internal.staff_time_rights(jsonb),
  north_star_internal.staff_role_givers(uuid,uuid,uuid,uuid),
  north_star_internal.staff_self_grant_check(uuid,uuid,uuid,uuid,uuid),
  platform.staff_self_given(uuid,uuid,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_self_given(uuid,uuid,bytea) TO north_star_identity;
