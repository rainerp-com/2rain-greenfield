-- OWNER-SEAT-1 (proposed ADR-0081 amendment, owner approval pending).
-- The attended install step that creates the owner also seats them: the owner
-- holds everything the company's currently verified published design declares,
-- re-synced when a newer design is verified. Nobody assigns a role to
-- themself (0118 staff_membership_authority still refuses p=ids[1]).

-- The engine grants a registered capability needs, keyed by capability (and,
-- for a read model, its binding) only. Mirrors each executor factory's
-- engineGrants and reportReadRegistration; a PostgreSQL test pins parity.
CREATE TABLE platform.capability_engine_grants (
  capability_id text NOT NULL,
  binding text NOT NULL DEFAULT '',
  permission_id text NOT NULL,
  resource_id text NOT NULL,
  PRIMARY KEY (capability_id, binding, permission_id)
);
REVOKE ALL ON platform.capability_engine_grants FROM PUBLIC,north_star_runtime,north_star_workflow_worker,north_star_identity;
INSERT INTO platform.capability_engine_grants(capability_id,binding,permission_id,resource_id) VALUES
  ('northstar.ledger:capability.ledger_books_start','','northstar.ledger:permission.books_configure','northstar.ledger:capability.books'),
  ('northstar.ledger:capability.ledger_account_put','','northstar.ledger:permission.books_configure','northstar.ledger:capability.books'),
  ('northstar.ledger:capability.ledger_map_put','','northstar.ledger:permission.books_configure','northstar.ledger:capability.books'),
  ('northstar.ledger:capability.ledger_chart_setup','','northstar.ledger:permission.books_configure','northstar.ledger:capability.books'),
  ('northstar.ledger:capability.ledger_books_close','','northstar.ledger:permission.books_close','northstar.ledger:capability.books'),
  ('northstar.ledger:capability.ledger_books_close','','northstar.ledger:permission.journal_read','northstar.ledger:capability.journal'),
  ('northstar.ledger:capability.ledger_books_reopen','','northstar.ledger:permission.books_reopen','northstar.ledger:capability.books'),
  ('northstar.ledger:capability.general_ledger','','northstar.ledger:permission.journal_post','northstar.ledger:capability.journal'),
  ('northstar.ledger:capability.ledger_report_read','northstar.ledger:read_model.journal_inquiry_v1','northstar.ledger:permission.journal_read','northstar.ledger:capability.journal');

-- The design whose generation finished verification (unchanged from 0118).
CREATE FUNCTION north_star_internal.staff_verified_app(t uuid,e uuid)
RETURNS TABLE (definition jsonb, release_id uuid, fence bigint)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT platform.document_app(t,e,p.release_id), p.release_id, p.fence
  FROM platform.active_release_pointers p
  WHERE (p.tenant_id,p.environment_id)=(t,e) AND EXISTS (
    SELECT FROM platform.release_activation_swap_receipts s
    JOIN platform.release_activation_verification_receipts v
      USING (tenant_id,environment_id,activation_attempt_id,pointer_id,activated_release_id,fence)
    WHERE (s.tenant_id,s.environment_id,s.pointer_id,s.activated_release_id,s.fence)=
          (p.tenant_id,p.environment_id,p.pointer_id,p.release_id,p.fence)
      AND v.status='SWAPPED_VERIFIED')
$$;

-- The grants for a selection of the design's active permissions ("all" or an
-- array of permission IDs), plus the engine grants those permissions' active
-- operations and read models need (capabilityEngineGrants, by permission).
CREATE FUNCTION north_star_internal.staff_selected_grants(definition jsonb, selection jsonb, manage boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH base AS (
    SELECT * FROM (VALUES
      ('northstar.runtime:permission.semantic-query-boundary','northstar.runtime:gateway.semantic-query'),
      ('northstar.runtime:permission.semantic-operation-boundary','northstar.runtime:gateway.semantic-operation'),
      ('northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity')) v(permission,resource)
    UNION
    SELECT 'northstar.runtime:permission.staff_company_manage','northstar.runtime:gateway.staff-membership' WHERE manage
    UNION
    SELECT permission->>'permissionId',permission #>> '{resource,targetId}'
      FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) permission
     WHERE permission->>'lifecycle'='active'
       AND (selection='"all"'::jsonb OR selection ? (permission->>'permissionId'))
  ), engine AS (
    SELECT g.permission_id AS permission, g.resource_id AS resource
      FROM platform.capability_engine_grants g
     WHERE g.permission_id NOT IN (SELECT permission FROM base)
       AND (EXISTS (
         SELECT FROM jsonb_array_elements(coalesce(definition->'operations','[]')) op
          WHERE op->>'lifecycle' IS DISTINCT FROM 'retired' AND g.binding=''
            AND op #>> '{effect,kind}'='registeredCapabilityEffect'
            AND op #>> '{effect,capability,targetId}'=g.capability_id
            AND op #>> '{permission,targetId}' IN (SELECT permission FROM base))
       OR EXISTS (
         SELECT FROM jsonb_array_elements(coalesce(definition->'queries','[]')) q
          WHERE q->>'lifecycle' IS DISTINCT FROM 'retired' AND g.binding<>''
            AND q #>> '{readModel,capability,targetId}'=g.capability_id
            AND q #>> '{readModel,binding}'=g.binding
            AND q #>> '{permission,targetId}' IN (SELECT permission FROM base)))
  )
  SELECT jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C")
    FROM (SELECT * FROM base UNION SELECT * FROM engine) AS selected(permission,resource)
$$;

-- 0118's catalog, now also carrying each role's engine grants. The version
-- digest covers the grants, so a role that gains one is a new version.
CREATE OR REPLACE FUNCTION north_star_internal.staff_role_catalog(t uuid,e uuid)
RETURNS TABLE (version uuid, role_key text, label text, grants jsonb, release_id uuid, fence bigint)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH roles AS (
    SELECT role.value->>'roleKey' AS role_key, role.value->>'label' AS label, app.release_id, app.fence,
      north_star_internal.staff_selected_grants(app.definition, role.value->'applicationPermissions',
        role.value->'manageStaff'='true'::jsonb) AS grants
    FROM north_star_internal.staff_verified_app(t,e) app
    CROSS JOIN LATERAL jsonb_array_elements(app.definition->'staffRoles') role
  )
  SELECT substr(encode(sha256(convert_to(jsonb_build_array('staff-role/v1',role_key,label,grants)::text,'UTF8')),
    'hex'),1,32)::uuid AS version, role_key, label, grants, release_id, fence FROM roles
$$;

-- The owner seat: every staff-owner of (t,e) holds the verified design's full
-- selection. Add-only: a revoked seat row stays revoked, and a retired
-- permission is unreachable through the release that retired it.
CREATE FUNCTION north_star_internal.staff_owner_seat_sync(t uuid,e uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE added integer; BEGIN
  INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
    SELECT r.tenant_id,r.environment_id,r.role_id,pair->>0,pair->>1
      FROM platform.current_policy_roles r
      CROSS JOIN north_star_internal.staff_verified_app(t,e) app
      CROSS JOIN LATERAL jsonb_array_elements(
        coalesce(north_star_internal.staff_selected_grants(app.definition,'"all"'::jsonb,false),'[]')) pair
     WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.role_key='staff-owner' AND r.revoked_at IS NULL
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added; END $$;

CREATE FUNCTION north_star_internal.staff_owner_seat_on_verified() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.staff_owner_seat_sync(NEW.tenant_id,NEW.environment_id);
  RETURN NULL; END $$;
CREATE TRIGGER staff_owner_seat_on_verified AFTER INSERT ON platform.release_activation_verification_receipts
  FOR EACH ROW WHEN (NEW.status='SWAPPED_VERIFIED') EXECUTE FUNCTION north_star_internal.staff_owner_seat_on_verified();

-- Called once, inside the attended bootstrap transaction, for the new owner:
-- the seat and the licence to assign roles (release approver eligibility).
CREATE FUNCTION platform.staff_seat_owner(t uuid,e uuid,p uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT EXISTS (
    SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
     JOIN platform.staff_accounts a USING (tenant_id,environment_id,principal_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p) AND r.role_key='staff-owner'
       AND m.legal_entity_id IS NULL AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND a.status='pending')
    THEN RAISE EXCEPTION 'owner seat refused'; END IF;
  IF EXISTS (SELECT FROM platform.release_approver_eligibility_events WHERE tenant_id=t AND principal_id=p)
    THEN RAISE EXCEPTION 'owner seat refused'; END IF;
  PERFORM platform.set_release_approver_eligibility(t,p,true,'00000000-0000-4000-8000-000000000001',gen_random_uuid());
  RETURN north_star_internal.staff_owner_seat_sync(t,e); END $$;

-- The owner names a reviewer (or removes one) with a fresh passkey decision.
-- Never themself, never an automation or AI principal; tenant-wide.
CREATE FUNCTION north_star_internal.staff_reviewer_authority(t uuid,e uuid,p uuid,company uuid,kind text,answer text,ids uuid[])
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF kind<>'reviewer' OR answer NOT IN ('appoint','remove') OR cardinality(ids)<>1 OR p=ids[1]
    OR company IS NOT NULL THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('northstar.release-approval-authority:'||t::text,0));
  PERFORM 1 FROM platform.current_policy_epochs WHERE tenant_id=t AND environment_id=e FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT FROM platform.workflow_definitions WHERE tenant_id=t AND automation_principal_id=p)
    OR platform.is_ai_employee(t,e,p) THEN RETURN false; END IF;
  RETURN platform.staff_has_role(t,e,p,'staff-owner'); END $$;

CREATE FUNCTION north_star_internal.staff_reviewer_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE staff_name text; current_eligible boolean; BEGIN
  IF target=p THEN RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  SELECT display_name INTO staff_name FROM platform.staff_accounts
    WHERE (tenant_id,environment_id,principal_id)=(t,e,target) AND status='active';
  IF NOT FOUND OR platform.is_ai_employee(t,e,target)
    OR EXISTS (SELECT FROM platform.workflow_definitions WHERE tenant_id=t AND automation_principal_id=target)
    THEN RETURN NULL; END IF;
  current_eligible := coalesce((SELECT eligible FROM platform.release_approver_eligibility_events
    WHERE tenant_id=t AND principal_id=target ORDER BY policy_version DESC LIMIT 1),false);
  IF current_eligible = (outcome='appoint') THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('staff',target,'name',staff_name,'reviewer',outcome='appoint'); END $$;

CREATE FUNCTION north_star_internal.staff_consume_reviewer(proof platform.staff_decision_proofs,facts jsonb)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE subject uuid:=proof.target_ids[1]; BEGIN
  IF proof.outcome NOT IN ('appoint','remove') OR subject=proof.principal_id
    OR (facts#>>'{targets,0,staff}')::uuid IS DISTINCT FROM subject
    OR (facts#>>'{targets,0,reviewer}')::boolean IS DISTINCT FROM (proof.outcome='appoint')
    THEN RAISE EXCEPTION 'decision target unavailable'; END IF;
  PERFORM platform.set_release_approver_eligibility(proof.tenant_id,subject,proof.outcome='appoint',
    proof.principal_id,gen_random_uuid());
  RETURN 'complete'; END $$;

REVOKE ALL ON FUNCTION north_star_internal.staff_verified_app(uuid,uuid),
  north_star_internal.staff_selected_grants(jsonb,jsonb,boolean),
  north_star_internal.staff_owner_seat_sync(uuid,uuid),
  north_star_internal.staff_owner_seat_on_verified(),
  north_star_internal.staff_reviewer_authority(uuid,uuid,uuid,uuid,text,text,uuid[]),
  north_star_internal.staff_reviewer_target(uuid,uuid,uuid,uuid,text,text,uuid),
  north_star_internal.staff_consume_reviewer(platform.staff_decision_proofs,jsonb),
  platform.staff_seat_owner(uuid,uuid,uuid) FROM PUBLIC;

INSERT INTO platform.staff_decision_kinds
  (kind,outcomes,company_mode,max_targets,authority_function,label,display_order,terms_reader,consume_function)
VALUES ('reviewer','{appoint,remove}','none',1,'staff_reviewer_authority','Name design reviewer',6,
  'staff_reviewer_target','staff_consume_reviewer');
