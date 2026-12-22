-- SHARED-NAMES-1: a company staff role may be marked `sharedNames: true`. Its
-- version then carries one more pair, northstar.runtime:permission.shared_names_read
-- on northstar.runtime:scope.shared-names, which the policy evaluator reads
-- together with a read permission of the SAME role. No table, no grant to any
-- database role, and no change to a role that is not marked: its grants, and so
-- its version, are byte for byte what they were.

-- The marked role's grants, sorted as staff_selected_grants sorts them. Not granted.
CREATE FUNCTION north_star_internal.staff_shared_names_grants(grants jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_agg(pair ORDER BY (pair->>0) COLLATE "C",(pair->>1) COLLATE "C")
    FROM jsonb_array_elements(grants || jsonb_build_array(jsonb_build_array(
      'northstar.runtime:permission.shared_names_read','northstar.runtime:scope.shared-names'))) pair
$$;

-- Whether a live role carries the mark. Not granted.
CREATE FUNCTION north_star_internal.staff_role_sees_shared_names(t uuid,e uuid,role uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_permission_grants g
    WHERE (g.tenant_id,g.environment_id,g.role_id)=(t,e,role) AND g.revoked_at IS NULL
      AND (g.permission_id,g.resource_id)=
        ('northstar.runtime:permission.shared_names_read','northstar.runtime:scope.shared-names'))
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_shared_names_grants(jsonb),
  north_star_internal.staff_role_sees_shared_names(uuid,uuid,uuid) FROM PUBLIC;

-- From 0192, with the mark.
CREATE OR REPLACE FUNCTION north_star_internal.staff_role_catalog(t uuid,e uuid)
RETURNS TABLE (version uuid, role_key text, label text, grants jsonb, release_id uuid, fence bigint)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH roles AS (
    SELECT role.value->>'roleKey' AS role_key, role.value->>'label' AS label, app.release_id, app.fence,
      -- SHARED-NAMES-1: a marked role carries the mark as one more pair, in the
      -- same order as the rest, so a narrowed version still lands on this one.
      CASE WHEN role.value->'sharedNames'='true'::jsonb
          AND jsonb_typeof(role.value->'applicationPermissions')='array'
        THEN north_star_internal.staff_shared_names_grants(selected.grants)
        ELSE selected.grants END AS grants
    FROM north_star_internal.staff_verified_app(t,e) app
    CROSS JOIN LATERAL jsonb_array_elements(app.definition->'staffRoles') role
    CROSS JOIN LATERAL (SELECT north_star_internal.staff_selected_grants(app.definition,
      role.value->'applicationPermissions', role.value->'manageStaff'='true'::jsonb) AS grants) selected
  )
  SELECT substr(encode(sha256(convert_to(jsonb_build_array('staff-role/v1',role_key,label,grants)::text,'UTF8')),
    'hex'),1,32)::uuid AS version, role_key, label, grants, release_id, fence FROM roles
$$;

-- From 0118: what a person who is not the owner may give.
CREATE OR REPLACE FUNCTION north_star_internal.staff_membership_within_ceiling(
  t uuid,e uuid,p uuid,company uuid,grants jsonb
) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE marked boolean := EXISTS (SELECT FROM jsonb_array_elements(grants) pair
  WHERE pair->>0='northstar.runtime:permission.shared_names_read'); BEGIN
  IF NOT platform.staff_has_role(t,e,p,'staff-owner') AND EXISTS (
    SELECT pair->>0,pair->>1 FROM jsonb_array_elements(grants) pair
    EXCEPT
    SELECT g.permission_id,g.resource_id
    FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id,m.legal_entity_id)=(t,e,p,company)
      AND m.staff_company_assignment AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      -- SHARED-NAMES-1: a role that sees shared names is given only by a person
      -- who holds all of it in roles that see them. Holding the mark in one
      -- role and a read in another shows that person no such name.
      AND (NOT marked OR north_star_internal.staff_role_sees_shared_names(t,e,r.role_id))
  ) THEN RETURN false; END IF;
  RETURN true; END $$;

-- From 0207: who loses what, told before a role change is sent.
CREATE OR REPLACE FUNCTION platform.staff_role_holder_losses(t uuid,e uuid,handle bytea,role text,kept text[])
RETURNS TABLE (permission_id text,people integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; BEGIN
  s := north_star_internal.staff_review_session(t,e,handle,false);
  IF NOT north_star_internal.staff_holds_customize_author(t,e,s.principal_id) THEN
    RAISE EXCEPTION 'STAFF_REVIEW_AUTHOR_REQUIRED'; END IF;
  RETURN QUERY SELECT g.permission_id, count(DISTINCT m.principal_id)::integer
    FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
   WHERE (m.tenant_id,m.environment_id)=(t,e)
     AND m.staff_company_assignment AND m.revoked_at IS NULL
     AND r.staff_role_version AND r.revoked_at IS NULL AND g.revoked_at IS NULL
     AND r.role_key='staff-business:'||role||':'||r.role_id::text
     -- SHARED-NAMES-1: losing the shared names is a loss like any other.
     AND (g.permission_id NOT LIKE 'northstar.runtime:%' OR g.permission_id='northstar.runtime:permission.shared_names_read')
     AND NOT (g.permission_id=ANY(kept))
   GROUP BY GROUPING SETS ((g.permission_id),())
   ORDER BY g.permission_id COLLATE "C" NULLS FIRST; END $$;

-- From 0223: the author's own rights, asked when a review is requested.
CREATE OR REPLACE FUNCTION north_star_internal.staff_review_refusal(t uuid,e uuid,q platform.staff_customize_review_requests,
  receipt jsonb,preparation jsonb,storage boolean)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE k platform.customization_patches; live platform.active_release_pointers;
  rc platform.transition_preparation_receipts; pr platform.release_activation_preparations;
  refusal text; author uuid := q.principal_id; BEGIN
  PERFORM 1 FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,author)
    AND a.status='active';
  IF NOT FOUND THEN refusal := 'ACCOUNT_INACTIVE';
  ELSIF EXISTS (SELECT FROM platform.staff_sessions s WHERE s.family_id=q.session_family_id AND s.revoked_at IS NOT NULL)
    THEN refusal := 'SESSION_ENDED';
  ELSIF NOT north_star_internal.staff_holds_customize_author(t,e,author) THEN refusal := 'GRANT_LOST'; END IF;
  IF refusal IS NULL THEN
    SELECT * INTO STRICT k FROM platform.customization_patches c WHERE (c.tenant_id,c.environment_id,c.patch_id)=(t,e,q.patch_id);
    SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e;
    rc := jsonb_populate_record(NULL::platform.transition_preparation_receipts,receipt);
    pr := jsonb_populate_record(NULL::platform.release_activation_preparations,preparation);
    IF k.authored_by IS DISTINCT FROM author OR k.resulting_release_id IS DISTINCT FROM q.candidate_release_id
      OR EXISTS (SELECT FROM platform.customization_patches o WHERE (o.tenant_id,o.environment_id,o.resulting_release_id)
        =(t,e,k.resulting_release_id) AND o.patch_id<>k.patch_id)
      OR EXISTS (SELECT FROM platform.customization_upgrades u WHERE (u.tenant_id,u.environment_id,u.candidate_release_id)
        =(t,e,k.resulting_release_id))
      OR live.pointer_id IS DISTINCT FROM q.expected_pointer_id OR live.release_id IS DISTINCT FROM q.expected_release_id
      OR live.fence IS DISTINCT FROM q.expected_fence OR k.resulting_release_id=live.release_id
      OR k.parent_revision_id IS DISTINCT FROM (SELECT r.app_package_revision_id FROM platform.tenant_releases r
        WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,live.release_id))
      OR north_star_internal.staff_review_candidate_offered(t,e,k.resulting_release_id,k.patch_id)
      THEN refusal := 'STALE';
    ELSIF receipt IS NOT NULL AND ((pr.tenant_id,pr.environment_id,rc.tenant_id,rc.environment_id) IS DISTINCT FROM (t,e,t,e)
      OR (pr.expected_pointer_id,pr.expected_release_id,pr.expected_fence,pr.target_release_id)
        IS DISTINCT FROM (live.pointer_id,live.release_id,live.fence,k.resulting_release_id)
      OR rc.target_release_id IS DISTINCT FROM k.resulting_release_id OR rc.source_release_id IS DISTINCT FROM live.release_id
      OR pr.transition_preparation_receipt_id IS DISTINCT FROM rc.receipt_id OR pr.reviewed_diff IS NULL
      OR pr.diff_binding_kind IS DISTINCT FROM 'RELEASE_DIFF'
      OR NOT EXISTS (SELECT FROM platform.staff_customize_review_requests o
        WHERE (o.tenant_id,o.environment_id,o.candidate_release_id)=(t,e,k.resulting_release_id) AND o.candidate_admitted)
      -- Review L1: the evidence the preparation names is the worker's own.
      OR encode(pr.verification_evidence_digest,'hex') IS DISTINCT FROM (SELECT w.result_set_digest
        FROM platform.staff_worker_evidence_witness w WHERE (w.tenant_id,w.environment_id,w.release_id)=(t,e,k.resulting_release_id))
      OR (rc.generation_id IS NULL) IS DISTINCT FROM (pr.transition_plan_digest IS NULL)
      OR (rc.generation_id IS NOT NULL AND (rc.generation_id IS DISTINCT FROM q.generation_id OR q.generation_released
        OR NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
          WHERE (g.tenant_id,g.environment_id,g.generation_id,g.preparation_id,g.target_release_id,g.source_release_id)
            =(t,e,rc.generation_id,pr.preparation_id,k.resulting_release_id,live.release_id)
            AND g.state='PREPARED' AND g.expires_at>clock_timestamp()))))
      THEN RAISE EXCEPTION 'STAFF_REVIEW_ROWS_MISMATCH';
    -- The 0195 delegation rule for a composed role, for the request's author.
    ELSIF k.patch_kind='saveStaffRole' AND NOT EXISTS (SELECT FROM (SELECT NULL::uuid AS company UNION
          SELECT m.legal_entity_id FROM platform.current_policy_memberships m
           WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,author)
             AND m.legal_entity_id IS NOT NULL AND m.revoked_at IS NULL) scope
        WHERE NOT EXISTS (SELECT FROM jsonb_array_elements_text(
            convert_from(k.payload,'UTF8')::jsonb->'role'->'applicationPermissions') selected(permission_id)
          WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
            JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
            JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
            WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,author)
              AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company)
              AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
              AND g.permission_id=selected.permission_id
              -- SHARED-NAMES-1: the same rule staff_release_terms asks.
              AND (convert_from(k.payload,'UTF8')::jsonb->'role'->'sharedNames' IS DISTINCT FROM 'true'::jsonb
                OR m.legal_entity_id IS NULL
                OR north_star_internal.staff_role_sees_shared_names(t,e,r.role_id)))))
      THEN refusal := 'ROLE_NOT_DELEGABLE';
    -- Storage is shared by every target of a live generation: one staged review at a time.
    -- Before staging (no rows yet) a storage change asks it of every plan.
    ELSIF (rc.generation_id IS NOT NULL OR (receipt IS NULL AND coalesce(storage,false))) AND EXISTS (SELECT FROM north_star_internal.module_storage_generations g
        WHERE (g.tenant_id,g.environment_id,g.source_release_id)=(t,e,live.release_id)
          AND g.generation_id IS DISTINCT FROM rc.generation_id AND north_star_internal.staff_storage_plan_waits(g))
      THEN refusal := 'ANOTHER_REVIEW_PENDING'; END IF; END IF;
  RETURN refusal; END $$;

-- From 0231: the reviewed terms, with the count and the author rule.
CREATE OR REPLACE FUNCTION north_star_internal.staff_release_terms(t uuid,e uuid,target uuid,kind text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('preparation',p.preparation_id,'candidate',r.release_id,'root',r.content_hash,
    'maker',r.created_by,'source',a.release_id,'pointer',a.pointer_id,'fence',a.fence::text,
    'verification',v.verification_evidence_id,'verificationDigest',v.result_set_digest,
    'transition',p.transition_preparation_receipt_id,'diffDigest',encode(p.canonical_diff_digest,'hex'),
    'renderedDiffDigest',encode(p.rendered_diff_evidence_digest,'hex'),'diff',p.reviewed_diff,
    'workflowDefinitions',(SELECT jsonb_object_agg(d.workflow_id, jsonb_build_object('digest',we.binding_digest,
      'eventType',d.event_type,'unattendedOperations',we.unattended_operations)) FROM platform.workflow_verification_evidence we
      JOIN platform.workflow_definitions d ON (d.tenant_id,d.environment_id,d.release_id,d.workflow_id) =
        (we.tenant_id,we.environment_id,we.verified_release_id,we.workflow_id) AND we.binding_digest=platform.workflow_definition_digest(d)
      WHERE (we.tenant_id,we.environment_id,we.verification_evidence_id,we.verified_release_id,we.verified_release_root) =
        (r.tenant_id,r.environment_id,r.verification_evidence_id,r.release_id,r.content_hash)),
    'patches',x.terms,'upgrade',u.upgrade_id,'base',u.base_release_id,'upgradePatchIds',convert_from(u.payload,'UTF8')::jsonb->'patchIds')
    -- Ruling 2: a composed role's reviewer is told how many people who hold
    -- the role now lose what it removes when it goes live, counted now. The
    -- count is part of the reviewed terms, so a changed count needs a new review.
    || CASE WHEN x.terms->0->'change'->>'kind'='saveStaffRole' THEN jsonb_build_object('roleHolders',
      (SELECT CASE count(DISTINCT m.principal_id) WHEN 0 THEN 'Nobody who holds this role now loses anything when this goes live.'
          WHEN 1 THEN '1 person who holds this role now loses what this change removes when it goes live.'
          ELSE count(DISTINCT m.principal_id)::text||' people who hold this role now lose what this change removes when it goes live.' END
         FROM platform.current_policy_memberships m
         JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
         JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id)=(t,e) AND m.staff_company_assignment AND m.revoked_at IS NULL
          AND r.staff_role_version AND r.revoked_at IS NULL AND g.revoked_at IS NULL
          AND r.role_key='staff-business:'||(x.terms->0->'change'->'role'->>'roleKey')||':'||r.role_id::text
          AND (g.permission_id NOT LIKE 'northstar.runtime:%'
            -- SHARED-NAMES-1: whoever loses the shared names is counted too.
            OR (g.permission_id='northstar.runtime:permission.shared_names_read'
              AND x.terms->0->'change'->'role'->'sharedNames' IS DISTINCT FROM 'true'::jsonb))
          AND NOT (x.terms->0->'change'->'role'->'applicationPermissions' ? g.permission_id)))
      ELSE '{}'::jsonb END
  FROM platform.release_activation_preparations p
  JOIN platform.active_release_pointers a ON (a.tenant_id,a.environment_id,a.pointer_id,a.fence)
    =(p.tenant_id,p.environment_id,p.expected_pointer_id,p.expected_fence) AND a.release_id IS NOT DISTINCT FROM p.expected_release_id
  JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id,r.content_hash,r.verification_evidence_id)
    =(p.tenant_id,p.environment_id,p.target_release_id,encode(p.target_manifest_root,'hex'),p.verification_evidence_id)
  JOIN platform.release_verification_evidence v ON (v.tenant_id,v.environment_id,v.verification_evidence_id,v.release_root,v.result_set_digest)
    =(r.tenant_id,r.environment_id,r.verification_evidence_id,r.content_hash,encode(p.verification_evidence_digest,'hex'))
  LEFT JOIN platform.customization_upgrades u ON (u.tenant_id,u.environment_id,u.source_release_id,u.candidate_release_id)
    =(p.tenant_id,p.environment_id,p.expected_release_id,p.target_release_id)
  CROSS JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('patch',k.patch_id,'digest',k.payload_digest,
    'change',convert_from(k.payload,'UTF8')::jsonb,'base',k.base_release_root,'parent',k.parent_revision_id,'author',k.authored_by)
    ORDER BY k.patch_id) AS terms FROM platform.customization_patches k
    WHERE (k.tenant_id,k.environment_id,k.resulting_release_id)=(p.tenant_id,p.environment_id,p.target_release_id)
      OR ((k.tenant_id,k.environment_id)=(u.tenant_id,u.environment_id) AND
        convert_from(u.payload,'UTF8')::jsonb->'patchIds' ? k.patch_id::text)) x
  WHERE p.tenant_id=t AND p.environment_id=e AND p.preparation_id=target AND p.reviewed_diff IS NOT NULL
    -- Only this new submission path is single-patch. Preserve historical
    -- release decisions and the existing multi-patch upgrade contract.
    AND (p.staff_review_patch_id IS NULL OR (
      u.upgrade_id IS NULL
      AND jsonb_array_length(x.terms)=1
      AND x.terms->0->>'patch'=p.staff_review_patch_id::text
      AND NOT EXISTS (SELECT FROM platform.release_approvals approved
        WHERE (approved.tenant_id,approved.environment_id,approved.preparation_id)=(t,e,target))
      AND (EXISTS (SELECT FROM north_star_internal.module_storage_generations g
        WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(t,e,target)
          AND g.state='PREPARED' AND g.expires_at>clock_timestamp())
        -- ROLE-PUBLISH-SIGNED-1: a listed change whose release has no storage
        -- transition has no generation to keep fresh. Its preparation names no
        -- plan, no generation was ever staged for it, and it stays reviewable
        -- within the same window as a prepared generation. No unlisted patch
        -- kind is admitted without prepared storage.
        OR (north_star_internal.staff_reviewable_without_storage(x.terms->0->'change')
          AND p.transition_plan_digest IS NULL
          AND NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
            WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(t,e,target))
          AND p.created_at > clock_timestamp() - interval '23 hours'))
      -- APPROVAL-FORM-2: the approval of a move is shown only in its exact
      -- shape, with storage or without. Taking it off, or naming who approves,
      -- can give people more to do, so its author must hold the owner seat now:
      -- asked at review, at signing and when applied (this function is all three).
      AND (x.terms->0->'change'->>'kind' IS DISTINCT FROM 'requireApproval'
        OR (north_star_internal.staff_reviewable_without_storage(x.terms->0->'change')
          AND ((x.terms->0->'change'->'required' IS DISTINCT FROM 'false'::jsonb
              AND NOT (x.terms->0->'change' ? 'approver'))
            OR platform.staff_has_role(t,e,(x.terms->0->>'author')::uuid,'staff-owner'))))
      -- A composed role's author must still hold every permission it names,
      -- all within one scope (ruling D3, same-company rule): environment-wide
      -- grants plus those of at most one company the author is a member of.
      AND (x.terms->0->'change'->>'kind' IS DISTINCT FROM 'saveStaffRole'
        OR EXISTS (SELECT FROM (SELECT NULL::uuid AS company UNION
            SELECT m.legal_entity_id FROM platform.current_policy_memberships m
             WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,(x.terms->0->>'author')::uuid)
               AND m.legal_entity_id IS NOT NULL AND m.revoked_at IS NULL) scope
          WHERE NOT EXISTS (SELECT FROM jsonb_array_elements_text(x.terms->0->'change'->'role'->'applicationPermissions') selected(permission_id)
            WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
              JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
              JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,(x.terms->0->>'author')::uuid)
                AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company)
                AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
                AND g.permission_id=selected.permission_id
                -- SHARED-NAMES-1: a role that sees shared names is written only
                -- by a person who may read everywhere what it names, or who
                -- holds it in a role that sees those names too.
                AND (x.terms->0->'change'->'role'->'sharedNames' IS DISTINCT FROM 'true'::jsonb
                  OR m.legal_entity_id IS NULL
                  OR north_star_internal.staff_role_sees_shared_names(t,e,r.role_id))))))))
    -- STAFF-DRAFTS-1: a review its author withdrew is never offered again.
    AND NOT EXISTS (SELECT FROM platform.staff_customize_review_requests w
      WHERE (w.tenant_id,w.environment_id,w.preparation_id)=(t,e,target) AND w.status='WITHDRAWN')
    -- STAFF-APPROVAL-MERGE-1 (review N7): nor one whose request lapsed
    -- undecided (it may be sent again, which prepares a new review).
    AND NOT EXISTS (SELECT FROM platform.staff_customize_review_requests l
      WHERE (l.tenant_id,l.environment_id,l.preparation_id)=(t,e,target) AND l.status IN ('PREPARED','EXPIRED')
        AND north_star_internal.staff_review_request_spent(l))
    -- LABOUR-COST-1 (owner ruling 3): only a person who holds a permission
    -- may author the change that stops giving it by name only. Every author
    -- of a patch that removes a mark must hold, through an active membership,
    -- role and grant of their own, every permission that is given by name
    -- only in the live release and is held by every full role in the
    -- candidate (exactly what the change opens). The approver needs none.
    AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(coalesce(x.terms,'[]'::jsonb)) k
       CROSS JOIN LATERAL (
         SELECT DISTINCT opened.value->>'permissionId' AS permission_id
           FROM jsonb_array_elements(coalesce(platform.document_app(t,e,r.release_id)->'permissions','[]')) opened
           JOIN jsonb_array_elements(coalesce(platform.document_app(t,e,a.release_id)->'permissions','[]')) was
             ON was.value->>'permissionId'=opened.value->>'permissionId' AND was.value->'byNameOnly'='true'::jsonb
          WHERE opened.value->>'lifecycle'='active' AND opened.value->'byNameOnly' IS DISTINCT FROM 'true'::jsonb) o
       WHERE EXISTS (SELECT FROM jsonb_array_elements(CASE WHEN k->'change'->>'kind'='changeSet'
           THEN coalesce(k->'change'->'patches','[]'::jsonb) ELSE jsonb_build_array(k->'change') END) member
         WHERE member->>'kind'='declarePermissionByName' AND member->>'mark'='all')
         AND NOT EXISTS (SELECT FROM platform.current_policy_memberships m
           JOIN platform.current_policy_roles held_role USING (tenant_id,environment_id,role_id)
           JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
          WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,(k->>'author')::uuid)
            AND m.revoked_at IS NULL AND held_role.revoked_at IS NULL AND g.revoked_at IS NULL
            AND g.permission_id=o.permission_id))
    AND ((kind='customize')=(x.terms IS NOT NULL OR u.upgrade_id IS NOT NULL))
$$;
