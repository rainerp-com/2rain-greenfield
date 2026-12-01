-- A role row holds one immutable staff role version. Ordinary policy readers
-- already join the membership's exact role_id and filter its company.
ALTER TABLE platform.current_policy_roles ADD COLUMN staff_role_version boolean NOT NULL DEFAULT false;
ALTER TABLE platform.current_policy_memberships ADD COLUMN staff_company_assignment boolean NOT NULL DEFAULT false;
ALTER TABLE platform.current_policy_memberships ADD CONSTRAINT staff_assignment_has_company
  CHECK (NOT staff_company_assignment OR legal_entity_id IS NOT NULL);
CREATE UNIQUE INDEX staff_company_assignment_active ON platform.current_policy_memberships
  (tenant_id,environment_id,principal_id,legal_entity_id)
  WHERE staff_company_assignment AND revoked_at IS NULL;
REVOKE INSERT, UPDATE, DELETE ON platform.current_policy_roles, platform.current_policy_permission_grants,
  platform.current_policy_memberships FROM north_star_runtime, north_star_workflow_worker;

CREATE FUNCTION north_star_internal.staff_role_catalog(t uuid,e uuid)
RETURNS TABLE (version uuid, role_key text, label text, grants jsonb)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  -- The physical pointer may already name a candidate whose verification has
  -- not finished. Hold grants until this exact generation is verified.
  WITH app AS (
    SELECT platform.document_app(t,e,p.release_id) AS definition
    FROM platform.active_release_pointers p
    WHERE (p.tenant_id,p.environment_id)=(t,e) AND EXISTS (
      SELECT FROM platform.release_activation_swap_receipts s
      JOIN platform.release_activation_verification_receipts v
        USING (tenant_id,environment_id,activation_attempt_id,pointer_id,activated_release_id,fence)
      WHERE (s.tenant_id,s.environment_id,s.pointer_id,s.activated_release_id,s.fence)=
            (p.tenant_id,p.environment_id,p.pointer_id,p.release_id,p.fence)
        AND v.status='SWAPPED_VERIFIED'
    )
  ),
  roles AS (
    SELECT role.value->>'roleKey' AS role_key, role.value->>'label' AS label,
      (SELECT jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C")
       FROM (
         VALUES ('northstar.runtime:permission.semantic-query-boundary','northstar.runtime:gateway.semantic-query'),
                ('northstar.runtime:permission.semantic-operation-boundary','northstar.runtime:gateway.semantic-operation'),
                ('northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity')
         UNION
         SELECT 'northstar.runtime:permission.staff_company_manage','northstar.runtime:gateway.staff-membership'
           WHERE role.value->'manageStaff'='true'::jsonb
         UNION
         SELECT permission->>'permissionId',permission #>> '{resource,targetId}'
           FROM jsonb_array_elements(app.definition->'permissions') permission
          WHERE permission->>'lifecycle'='active'
            AND (role.value->'applicationPermissions'='"all"'::jsonb
              OR role.value->'applicationPermissions' ? (permission->>'permissionId'))
       ) AS selected(permission,resource)) AS grants
    FROM app CROSS JOIN LATERAL jsonb_array_elements(app.definition->'staffRoles') role
  )
  SELECT substr(encode(sha256(convert_to(jsonb_build_array('staff-role/v1',role_key,label,grants)::text,'UTF8')),
    'hex'),1,32)::uuid AS version, role_key, label, grants FROM roles
$$;

-- The version's first membership seals its permissions permanently.
CREATE FUNCTION north_star_internal.staff_seal_role_grants() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.current_policy_memberships
    WHERE (tenant_id,environment_id,role_id) IN
      ((NEW.tenant_id,NEW.environment_id,NEW.role_id),(OLD.tenant_id,OLD.environment_id,OLD.role_id))
      AND staff_company_assignment)
  THEN RAISE EXCEPTION 'staff role version is immutable'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER staff_seal_role_grants BEFORE INSERT OR UPDATE OR DELETE ON platform.current_policy_permission_grants
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.staff_seal_role_grants();

CREATE FUNCTION north_star_internal.staff_membership_authority(
  t uuid,e uuid,p uuid,company uuid,kind text,answer text,ids uuid[]
) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF p=ids[1] THEN RETURN false; END IF;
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
    RETURN kind='revoke' OR COALESCE((SELECT eligible FROM platform.release_approver_eligibility_events
      WHERE tenant_id=t AND principal_id=p ORDER BY policy_version DESC LIMIT 1),false); END IF;

  RETURN EXISTS (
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
    ), required AS (
      SELECT permission_id,resource_id FROM available WHERE principal_id=ids[1]
      UNION
      SELECT pair->>0,pair->>1 FROM north_star_internal.staff_role_catalog(t,e) AS version
        CROSS JOIN LATERAL jsonb_array_elements(version.grants) pair
        WHERE kind='grant' AND version.version=ids[2]
    )
    SELECT permission_id,resource_id FROM required
    EXCEPT
    SELECT permission_id,resource_id FROM available WHERE principal_id=p
  ); END $$;

CREATE FUNCTION north_star_internal.staff_membership_target(
  t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE staff_name text; previous uuid; role record; BEGIN
  IF platform.document_record_revision(t,e,platform.document_storage(t,e),
    'northstar.app:entity.legal_entity','shared',company) IS NULL THEN RETURN NULL; END IF;

  SELECT display_name INTO staff_name FROM platform.staff_accounts
    WHERE (tenant_id,environment_id,principal_id)=(t,e,target) AND status='active';
  IF FOUND THEN
    SELECT role_id INTO previous FROM platform.current_policy_memberships
      WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=(t,e,target,company)
        AND staff_company_assignment AND revoked_at IS NULL;
    IF kind='revoke' AND previous IS NULL THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('staff',target,'name',staff_name,'previousRoleVersion',previous); END IF;
  IF kind='grant' THEN
    SELECT * INTO role FROM north_star_internal.staff_role_catalog(t,e) WHERE version=target;
    IF FOUND THEN RETURN jsonb_build_object('roleVersion',role.version,'role',role.label,
      'roleKey',role.role_key,'permissions',role.grants); END IF; END IF;
  RETURN NULL; END $$;

CREATE FUNCTION north_star_internal.staff_consume_membership(proof platform.staff_decision_proofs,facts jsonb)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE subject uuid:=proof.target_ids[1]; version uuid:=proof.target_ids[2];
  assignment jsonb:=facts#>'{targets,1}'; scope_t uuid:=proof.tenant_id; scope_e uuid:=proof.environment_id; BEGIN
  IF (facts#>>'{targets,0,staff}')::uuid IS DISTINCT FROM subject
    OR (proof.outcome='grant' AND (assignment->>'roleVersion')::uuid IS DISTINCT FROM version)
    OR proof.outcome NOT IN ('grant','revoke') THEN RAISE EXCEPTION 'decision target unavailable'; END IF;

  UPDATE platform.current_policy_memberships SET revoked_at=transaction_timestamp()
    WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=(scope_t,scope_e,subject,proof.company_id)
      AND staff_company_assignment AND revoked_at IS NULL
      AND (proof.outcome='revoke' OR role_id<>version);
  IF proof.outcome='revoke' THEN RETURN 'complete'; END IF;

  INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key,staff_role_version)
    VALUES (scope_t,scope_e,version,'staff-business:'||(assignment->>'roleKey')||':'||version::text,true)
    ON CONFLICT (tenant_id,environment_id,role_id) DO NOTHING;
  IF FOUND THEN
    INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
      SELECT scope_t,scope_e,version,pair->>0,pair->>1 FROM jsonb_array_elements(assignment->'permissions') pair;
  ELSIF NOT EXISTS (SELECT FROM platform.current_policy_roles WHERE
    (tenant_id,environment_id,role_id)=(scope_t,scope_e,version) AND staff_role_version AND revoked_at IS NULL)
  THEN RAISE EXCEPTION 'staff role version unavailable'; END IF;

  INSERT INTO platform.current_policy_memberships
    (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,staff_company_assignment)
    VALUES (scope_t,scope_e,gen_random_uuid(),subject,version,proof.company_id,true)
    ON CONFLICT (tenant_id,environment_id,principal_id,role_id,legal_entity_id)
    DO UPDATE SET revoked_at=NULL,granted_at=transaction_timestamp()
      WHERE current_policy_memberships.staff_company_assignment AND current_policy_memberships.revoked_at IS NOT NULL;
  IF NOT EXISTS (SELECT FROM platform.current_policy_memberships WHERE
    (tenant_id,environment_id,principal_id,legal_entity_id,role_id)=(scope_t,scope_e,subject,proof.company_id,version)
    AND staff_company_assignment AND revoked_at IS NULL) THEN RAISE EXCEPTION 'staff assignment unavailable'; END IF;
  RETURN 'complete'; END $$;

REVOKE ALL ON FUNCTION north_star_internal.staff_role_catalog(uuid,uuid),
  north_star_internal.staff_seal_role_grants(),
  north_star_internal.staff_membership_authority(uuid,uuid,uuid,uuid,text,text,uuid[]),
  north_star_internal.staff_membership_target(uuid,uuid,uuid,uuid,text,text,uuid),
  north_star_internal.staff_consume_membership(platform.staff_decision_proofs,jsonb) FROM PUBLIC;

INSERT INTO platform.staff_decision_kinds
  (kind,outcomes,company_mode,max_targets,authority_function,label,display_order,terms_reader,consume_function)
VALUES
  ('grant','{grant}','required',2,'staff_membership_authority','Assign company staff role',4,'staff_membership_target','staff_consume_membership'),
  ('revoke','{revoke}','required',1,'staff_membership_authority','Remove company staff role',5,'staff_membership_target','staff_consume_membership');

CREATE FUNCTION platform.staff_company_role_choices(t uuid,e uuid,identity_key bytea,company uuid)
RETURNS TABLE (version uuid,label text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; BEGIN
  IF t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id',true),'')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id',true),'')::uuid OR company IS NULL
    THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  actor := (north_star_internal.staff_decision_session(t,e,identity_key)).principal_id;
  IF NOT north_star_internal.staff_membership_authority(t,e,actor,company,'grant','grant',
    ARRAY[NULL::uuid,NULL::uuid]) THEN RAISE EXCEPTION 'decision authority refused'; END IF;
  IF platform.document_record_revision(t,e,platform.document_storage(t,e),
    'northstar.app:entity.legal_entity','shared',company) IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT role.version,role.label FROM north_star_internal.staff_role_catalog(t,e) role ORDER BY role.label; END $$;
REVOKE ALL ON FUNCTION platform.staff_company_role_choices(uuid,uuid,bytea,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_company_role_choices(uuid,uuid,bytea,uuid) TO north_star_identity;
