-- APPROVAL-FORM-2 (design APPROVAL-ADMIT-1): staff review admits the approval
-- of a move, the second entry of a named list of changes without storage.
-- Nothing here grants anything; it decides which designs a reviewer is shown.
--
-- The list. Each kind brings its own exact shape: a composed staff role, and
-- `requireApproval` of a move with only the settings the reviewer is told in
-- words. Values the asker enters (`argumentFields`), edits (`changes`) and
-- `whileIn` are refused. Anything else, NULL included, is false.
CREATE FUNCTION north_star_internal.staff_reviewable_without_storage(change jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(CASE change->>'kind'
    WHEN 'saveStaffRole' THEN true
    WHEN 'requireApproval' THEN jsonb_typeof(change->'action')='string'
      AND change - ARRAY['kind','entity','action','required','approver','requesterMayDecide'] = '{}'::jsonb
    ELSE false END, false)
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_reviewable_without_storage(jsonb) FROM PUBLIC;

-- 0217's staff_release_terms, unchanged except that the branch without storage
-- asks the list, and the clause marked APPROVAL-FORM-2.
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
          AND g.permission_id NOT LIKE 'northstar.runtime:%'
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
                AND g.permission_id=selected.permission_id))))))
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
