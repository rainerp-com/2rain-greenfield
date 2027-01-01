-- ROAD-SIGNED-1 (A): one step back in the real sign-in. Whoever may change the
-- application asks for it, the staff worker prepares it, somebody says yes with
-- their passkey, and it goes live: the road of a change (0207), for one kind more.
-- The queue, the lease, the limits, the withdrawal and the running out are the same
-- rows and the same functions.
--
-- Whoever asks for a step back is its maker, so somebody else approves it, or the
-- sole owner by the exception of 0209. Who made the version that comes back decides
-- nothing. There is no shorter way because that version was live once: a right that
-- comes back, an approval that goes away and a wider role are asked of whoever asks,
-- as they are asked of the author of a change.
--
-- No role and no table right. Two new functions for the login of the pages, behind a
-- verified session; one for the login of the staff worker.

ALTER TABLE platform.staff_customize_review_requests
  ADD COLUMN kind text NOT NULL DEFAULT 'change',
  ALTER COLUMN patch_id DROP NOT NULL,
  ADD CONSTRAINT staff_review_request_kind CHECK (kind IN ('change','stepBack')),
  ADD CONSTRAINT staff_review_request_about CHECK ((kind='change')=(patch_id IS NOT NULL)),
  DROP CONSTRAINT staff_review_request_refusal_code,
  ADD CONSTRAINT staff_review_request_refusal_code CHECK (refusal_code IS NULL OR refusal_code IN
    ('STALE','GRANT_LOST','SESSION_ENDED','ACCOUNT_INACTIVE','NOT_REPRODUCIBLE','KIND_NOT_ADMITTED',
     'STORAGE_REFUSED','REPORT_INDEX_UNAVAILABLE','ANOTHER_REVIEW_PENDING','ROLE_NOT_DELEGABLE',
     'POSTING_CONFLICT','OWNER_SEAT_REQUIRED','RIGHT_COMES_BACK','STEP_BACK_REFUSED','INTERNAL'));
COMMENT ON COLUMN platform.staff_customize_review_requests.kind IS
  'ROAD-SIGNED-1: what is asked for: a saved change, or one step back.';
-- A change that was live and taken back is sent again on a later fence: the request
-- that put it live the first time holds no place any more.
DROP INDEX platform.staff_review_request_open_patch;
CREATE UNIQUE INDEX staff_review_request_open_patch ON platform.staff_customize_review_requests
  (tenant_id,environment_id,patch_id,expected_fence) WHERE status IN ('REQUESTED','PREPARING','PREPARED');

ALTER TABLE platform.release_activation_preparations
  ADD COLUMN staff_step_back_by uuid,
  ADD CONSTRAINT staff_step_back_scope FOREIGN KEY (tenant_id,environment_id,staff_step_back_by)
    REFERENCES platform.staff_accounts (tenant_id,environment_id,principal_id),
  ADD CONSTRAINT staff_step_back_alone CHECK (staff_step_back_by IS NULL
    OR (staff_review_patch_id IS NULL AND reviewed_diff IS NOT NULL AND transition_plan_digest IS NULL));
COMMENT ON COLUMN platform.release_activation_preparations.staff_step_back_by IS
  'ROAD-SIGNED-1: the person who asked for this step back, its maker. Written only by staff_insert_review_preparation.';
INSERT INTO north_star_internal.erasing_columns(schema_name,table_name,column_name,answer)
  VALUES ('platform','staff_customize_review_requests','kind','none');

-- The one version that the live one can go back to: the release that was live when it
-- went live, where the live design was made from it. NULL: there is no step back, as
-- after one (`authorizeReverseTransitionIfApplicable` asks the same).
CREATE FUNCTION north_star_internal.staff_step_back_to(t uuid,e uuid)
RETURNS uuid LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT s.previous_release_id FROM platform.release_activation_swap_receipts s
    JOIN platform.release_activation_verification_receipts c
      USING (tenant_id,environment_id,activation_attempt_id,pointer_id,activated_release_id,fence)
    JOIN platform.active_release_pointers a ON (a.tenant_id,a.environment_id,a.pointer_id,a.release_id,a.fence)
      =(s.tenant_id,s.environment_id,s.pointer_id,s.activated_release_id,s.fence)
    JOIN platform.tenant_releases live ON (live.tenant_id,live.environment_id,live.release_id)=(t,e,a.release_id)
    JOIN platform.app_package_revisions made ON (made.tenant_id,made.revision_id)=(live.tenant_id,live.app_package_revision_id)
    JOIN platform.tenant_releases back ON (back.tenant_id,back.environment_id,back.release_id)=(t,e,s.previous_release_id)
   WHERE (a.tenant_id,a.environment_id)=(t,e) AND c.status='SWAPPED_VERIFIED' AND made.provenance='tenantAuthored'
     AND back.app_package_revision_id=made.parent_revision_id
$$;

-- Whether p holds all of these permissions together: everywhere, or everywhere and in
-- one company. What somebody holds in two companies is never put together. `shared`:
-- what gives a role that sees the shared names has to be held everywhere, or in a role
-- that sees them too. It is what 0301 asks of the author of a role.
CREATE FUNCTION north_star_internal.staff_holds_together(t uuid,e uuid,p uuid,permissions text[],shared boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT NULL::uuid AS company UNION SELECT m.legal_entity_id FROM platform.current_policy_memberships m
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p) AND m.revoked_at IS NULL) scope
    WHERE NOT EXISTS (SELECT FROM unnest(permissions) needed(id)
      WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
        JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
        JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
       WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p) AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company)
         AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL AND g.permission_id=needed.id
         AND (NOT shared OR m.legal_entity_id IS NULL OR north_star_internal.staff_role_sees_shared_names(t,e,r.role_id)))))
$$;

-- What a step back from `live` to `back` asks of whoever asks for it, or NULL.
--  RIGHT_COMES_BACK: a permission that is given by name only now would be in every
--    full role again (0217), or a role of the company would name or bring more than it
--    does. For the first, the person holds all that opens. For such a role they are asked
--    what the author of a change to it is asked (0301), of the whole role as it comes
--    back: held together, the shared names, and what its ticks bring in that design. A
--    role with everything, one that manages staff, one that sees the shared names again
--    and a tick that comes back are the owner's.
--  OWNER_SEAT_REQUIRED: an approval of a record type that stays would go, or would be
--    another one. As with a change that may get round an approval (0277), the owner's.
CREATE FUNCTION north_star_internal.staff_step_back_needs(t uuid,e uuid,asker uuid,live uuid,back uuid)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH d AS MATERIALIZED (SELECT platform.document_app(t,e,live) AS now,platform.document_app(t,e,back) AS earlier),
  seat AS (SELECT platform.staff_has_role(t,e,asker,'staff-owner') AS owner),
  opened AS (SELECT coalesce(array_agg(p->>'permissionId'),'{}') AS ids FROM d,jsonb_array_elements(coalesce(d.earlier->'permissions','[]')) p
    WHERE p->>'lifecycle'='active' AND p->'byNameOnly' IS DISTINCT FROM 'true'::jsonb
      AND EXISTS (SELECT FROM jsonb_array_elements(coalesce(d.now->'permissions','[]')) was
        WHERE was->>'permissionId'=p->>'permissionId' AND was->'byNameOnly'='true'::jsonb)),
  role AS (SELECT r AS earlier,(SELECT was FROM jsonb_array_elements(coalesce(d.now->'staffRoles','[]')) was
      WHERE was->>'roleKey'=r->>'roleKey') AS now FROM d,jsonb_array_elements(coalesce(d.earlier->'staffRoles','[]')) r),
  wider AS (SELECT role.earlier AS role,
      (role.earlier->'applicationPermissions'='"all"'::jsonb AND role.now->'applicationPermissions' IS DISTINCT FROM '"all"'::jsonb)
      OR (role.earlier->'manageStaff'='true'::jsonb AND role.now->'manageStaff' IS DISTINCT FROM 'true'::jsonb)
      OR (role.earlier->'sharedNames'='true'::jsonb AND role.now->'sharedNames' IS DISTINCT FROM 'true'::jsonb)
      OR NOT coalesce(role.earlier->'choices','[]') <@ coalesce(role.now->'choices','[]') AS owners FROM role,d
     WHERE role.earlier->'applicationPermissions' IS DISTINCT FROM role.now->'applicationPermissions'
        AND NOT coalesce(role.now->'applicationPermissions'='"all"'::jsonb,false)
        AND NOT coalesce(role.earlier->'applicationPermissions' <@ (role.now->'applicationPermissions'),false)
      OR (role.earlier->'manageStaff'='true'::jsonb AND role.now->'manageStaff' IS DISTINCT FROM 'true'::jsonb)
      OR (role.earlier->'sharedNames'='true'::jsonb AND role.now->'sharedNames' IS DISTINCT FROM 'true'::jsonb)
      OR NOT north_star_internal.staff_choice_grants(d.earlier,role.earlier)
        <@ north_star_internal.staff_choice_grants(d.now,coalesce(role.now,'{}'))),
  -- Each approval of a record type that is in both designs, by the move or the edit it stands on.
  asks AS (SELECT side.which,machine->'entity'->>'targetId' AS entity,move->>'transitionId' AS at,move->'approval' AS approval
      FROM d CROSS JOIN LATERAL (VALUES ('now',d.now),('earlier',d.earlier)) side(which,design)
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(side.design->'stateMachines','[]')) machine
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(machine->'transitions','[]')) move
     WHERE jsonb_typeof(move->'approval')='object'
    UNION ALL SELECT side.which,op#>>'{effect,entity,targetId}',op->>'operationId',op->'changeApproval'
      FROM d CROSS JOIN LATERAL (VALUES ('now',d.now),('earlier',d.earlier)) side(which,design)
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(side.design->'operations','[]')) op
     WHERE jsonb_typeof(op->'changeApproval')='object'),
  stays AS (SELECT n->>'entityId' AS id FROM d,jsonb_array_elements(coalesce(d.now->'entities','[]')) n
    INTERSECT SELECT n->>'entityId' FROM d,jsonb_array_elements(coalesce(d.earlier->'entities','[]')) n)
  SELECT CASE
    WHEN NOT north_star_internal.staff_holds_together(t,e,asker,opened.ids,false) THEN 'RIGHT_COMES_BACK'
    WHEN NOT seat.owner AND EXISTS (SELECT FROM wider,d WHERE wider.owners
        OR jsonb_typeof(wider.role->'applicationPermissions') IS DISTINCT FROM 'array'
        OR NOT north_star_internal.staff_holds_together(t,e,asker,
          ARRAY(SELECT jsonb_array_elements_text(wider.role->'applicationPermissions')),wider.role->'sharedNames' IS NOT DISTINCT FROM 'true'::jsonb)
        OR NOT north_star_internal.staff_choices_held(t,e,asker,d.earlier,wider.role)) THEN 'RIGHT_COMES_BACK'
    WHEN NOT seat.owner AND EXISTS (SELECT FROM (
        (SELECT entity,at,approval FROM asks WHERE which='now' EXCEPT SELECT entity,at,approval FROM asks WHERE which='earlier')
        UNION ALL (SELECT entity,at,approval FROM asks WHERE which='earlier' EXCEPT SELECT entity,at,approval FROM asks WHERE which='now')) other
       WHERE other.entity IS NULL OR other.entity IN (SELECT id FROM stays)) THEN 'OWNER_SEAT_REQUIRED' END
    FROM seat,opened
$$;

-- Whether the live version went live as a new version of ours: a design reviewer
-- decides neither that nor its way back (0192).
CREATE FUNCTION north_star_internal.staff_step_back_of_version(p platform.release_activation_preparations)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT p.staff_step_back_by IS NOT NULL AND EXISTS (SELECT FROM platform.release_activation_swap_receipts s
      JOIN platform.release_approvals a USING (tenant_id,environment_id,approval_id)
     WHERE (s.tenant_id,s.environment_id,s.pointer_id,s.activated_release_id,s.fence)
         =(p.tenant_id,p.environment_id,p.expected_pointer_id,p.expected_release_id,p.expected_fence)
       AND a.customization_upgrade_id IS NOT NULL)
$$;

-- Whether a prepared step back may still be decided: what `staff_release_terms` asks
-- of a change, for a step back. Asked at the review, at the signing, when the yes is
-- recorded and inside that row's own insert.
CREATE FUNCTION north_star_internal.staff_step_back_stands(p platform.release_activation_preparations)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT p.target_release_id=north_star_internal.staff_step_back_to(p.tenant_id,p.environment_id)
    AND p.transition_plan_digest IS NULL AND p.created_at>clock_timestamp()-interval '23 hours'
    AND EXISTS (SELECT FROM platform.staff_customize_review_requests r
      WHERE (r.tenant_id,r.environment_id,r.preparation_id,r.kind,r.status,r.principal_id)
        =(p.tenant_id,p.environment_id,p.preparation_id,'stepBack','PREPARED',p.staff_step_back_by))
    AND NOT EXISTS (SELECT FROM platform.release_approvals a
      WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(p.tenant_id,p.environment_id,p.preparation_id))
    AND north_star_internal.staff_step_back_needs(p.tenant_id,p.environment_id,p.staff_step_back_by,
      p.expected_release_id,p.target_release_id) IS NULL
$$;

-- The maker check for a step back: `item` as whoever is not its maker reads it. The
-- maker reads it only as the sole owner (0209), with what they do.
CREATE FUNCTION north_star_internal.staff_step_back_target(t uuid,e uuid,p uuid,company uuid,kind text,target uuid,item jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE granted jsonb; version boolean := item->'stepBack'->'version'='true'::jsonb; BEGIN
  IF item->>'maker' IS NULL THEN RETURN NULL; END IF;
  IF item->>'maker'<>p::text THEN RETURN item; END IF;
  IF kind='customize' AND company IS NULL THEN
    granted := north_star_internal.staff_sole_owner(t,e,p,target);
    IF granted IS NOT NULL THEN RETURN item || jsonb_build_object('ownApproval',granted || jsonb_build_object('draftedBy','author',
      'sentence','You are the only person who can approve '||CASE WHEN version THEN 'a new version or its way back' ELSE 'changes' END
        ||', so you are approving the step back that you asked for. Nobody else has checked it. To have a second person check, '
        ||CASE WHEN version THEN 'name a second approver.' ELSE 'name a reviewer.' END)); END IF;
    IF platform.staff_has_role(t,e,p,'staff-owner') AND north_star_internal.staff_design_approvers(t,e,p,target)>0 THEN
      RAISE EXCEPTION 'decision requires a separate approver' USING DETAIL='another approver can now decide',
        HINT=coalesce(replace(north_star_internal.staff_recovery_sentence(t,e,p,target),
          'you cannot approve your own change','you cannot approve your own step back'),''); END IF; END IF;
  RAISE EXCEPTION 'decision requires a separate approver'; END $$;

-- The approval row of a step back asks again, as 0209's trigger does for a change:
-- NULL where somebody else than its maker approves, the record of the sole owner's own
-- approval, or a refusal.
CREATE FUNCTION north_star_internal.staff_step_back_own(row_ platform.release_approvals,asker uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE granted jsonb; BEGIN
  IF row_.initiating_human_id IS DISTINCT FROM asker OR row_.customization_upgrade_id IS NOT NULL THEN
    RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  IF row_.approving_human_id IS DISTINCT FROM asker THEN RETURN NULL; END IF;
  SELECT item->'ownApproval' INTO granted FROM platform.staff_decision_proofs proof
    CROSS JOIN LATERAL jsonb_array_elements(proof.terms->'targets') item
   WHERE proof.proof_id=row_.staff_proof_id AND (proof.tenant_id,proof.environment_id)=(row_.tenant_id,row_.environment_id)
     AND proof.decision_kind='customize' AND proof.outcome='approve' AND proof.company_id IS NULL
     AND proof.principal_id=asker AND item->>'preparation'=row_.preparation_id::text;
  IF granted->>'reason' IS DISTINCT FROM 'sole-owner'
    OR north_star_internal.staff_sole_owner(row_.tenant_id,row_.environment_id,asker,row_.preparation_id) IS NULL
    THEN RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  RETURN jsonb_build_object('reason','sole-owner','approvers',(granted->>'approvers')::integer,'draftedBy','author',
    'departures',coalesce(granted->'departures','[]'::jsonb),'author',asker,'proof',row_.staff_proof_id); END $$;

-- What stops the worker from preparing a step back: 0207's refusals, asked before
-- anything is made and again of the rows that it made.
CREATE FUNCTION north_star_internal.staff_step_back_refusal(t uuid,e uuid,q platform.staff_customize_review_requests,
  receipt jsonb,preparation jsonb)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE live platform.active_release_pointers; rc platform.transition_preparation_receipts;
  pr platform.release_activation_preparations; BEGIN
  SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e;
  IF (live.pointer_id,live.release_id,live.fence) IS DISTINCT FROM (q.expected_pointer_id,q.expected_release_id,q.expected_fence)
    OR q.candidate_release_id IS DISTINCT FROM north_star_internal.staff_step_back_to(t,e) THEN RETURN 'STALE'; END IF;
  IF receipt IS NOT NULL THEN
    rc := jsonb_populate_record(NULL::platform.transition_preparation_receipts,receipt);
    pr := jsonb_populate_record(NULL::platform.release_activation_preparations,preparation);
    IF (pr.tenant_id,pr.environment_id,rc.tenant_id,rc.environment_id) IS DISTINCT FROM (t,e,t,e)
      OR (pr.expected_pointer_id,pr.expected_release_id,pr.expected_fence,pr.target_release_id)
        IS DISTINCT FROM (live.pointer_id,live.release_id,live.fence,q.candidate_release_id)
      OR (rc.source_release_id,rc.target_release_id) IS DISTINCT FROM (live.release_id,q.candidate_release_id)
      OR pr.transition_preparation_receipt_id IS DISTINCT FROM rc.receipt_id OR pr.reviewed_diff IS NULL
      OR pr.diff_binding_kind IS DISTINCT FROM 'RELEASE_DIFF'
      OR rc.generation_id IS NOT NULL OR pr.transition_plan_digest IS NOT NULL
      -- The version that comes back is the one that was live, by the evidence that its
      -- own approval named then.
      OR NOT EXISTS (SELECT FROM platform.release_activation_swap_receipts s
          JOIN platform.release_approvals a USING (tenant_id,environment_id,approval_id)
         WHERE (s.tenant_id,s.environment_id,s.pointer_id,s.activated_release_id,s.fence)
             =(t,e,live.pointer_id,q.candidate_release_id,live.fence-1)
           AND a.verification_evidence_digest=pr.verification_evidence_digest)
      THEN RAISE EXCEPTION 'STAFF_REVIEW_ROWS_MISMATCH'; END IF; END IF;
  RETURN north_star_internal.staff_step_back_needs(t,e,q.principal_id,live.release_id,q.candidate_release_id); END $$;

-- A step back that is asked for and may still go live: waiting for the worker or for a
-- yes, or approved and not given up.
CREATE FUNCTION north_star_internal.staff_step_back_waits(r platform.staff_customize_review_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.kind='stepBack' AND EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.pointer_id,p.fence)=(r.tenant_id,r.environment_id,r.expected_pointer_id,r.expected_fence))
    AND ((north_star_internal.staff_review_request_open(r) AND NOT north_star_internal.staff_review_request_unattended(r))
      OR (r.status='PREPARED' AND EXISTS (SELECT FROM platform.release_approvals a
        WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(r.tenant_id,r.environment_id,r.preparation_id)
          AND a.expires_at>clock_timestamp()
          AND NOT EXISTS (SELECT FROM platform.staff_activation_give_ups g
            WHERE (g.tenant_id,g.environment_id,g.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id))
          AND NOT EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
            WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id)
              AND o.terminal))))
$$;

-- Ask for one step back from the version that the person was shown. Everything else
-- comes from the database: who asks, what is live, and what it goes back to.
CREATE FUNCTION platform.staff_request_step_back(t uuid,e uuid,handle bytea,pointer uuid,release uuid,fence bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; live platform.active_release_pointers; back uuid; refusal text;
  waiting platform.staff_customize_review_requests; made uuid; BEGIN
  s := north_star_internal.staff_review_session(t,e,handle,true);
  PERFORM platform.lock_current_policy_epoch(t,e);
  IF NOT north_star_internal.staff_holds_customize_author(t,e,s.principal_id) THEN
    RAISE EXCEPTION 'STAFF_REVIEW_AUTHOR_REQUIRED'; END IF;
  -- One lock for each tenant, as for a change: two who ask at once stand in line.
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.staff-review-requests:'||t::text,0));
  SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e FOR SHARE;
  IF NOT FOUND OR (live.pointer_id,live.release_id,live.fence) IS DISTINCT FROM (pointer,release,fence) THEN
    RAISE EXCEPTION 'STAFF_STEP_BACK_STALE'; END IF;
  back := north_star_internal.staff_step_back_to(t,e);
  IF back IS NULL THEN RAISE EXCEPTION 'STAFF_STEP_BACK_NOTHING'; END IF;
  refusal := north_star_internal.staff_step_back_needs(t,e,s.principal_id,live.release_id,back);
  IF refusal IS NOT NULL THEN RAISE EXCEPTION 'STAFF_STEP_BACK_%',refusal; END IF;
  UPDATE platform.staff_customize_review_requests r SET status='EXPIRED',claim_token=NULL,updated_at=clock_timestamp()
    WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.status IN ('REQUESTED','PREPARING')
      AND north_star_internal.staff_review_request_unattended(r);
  SELECT * INTO waiting FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.kind)=(t,e,'stepBack') AND north_star_internal.staff_step_back_waits(r)
    ORDER BY r.requested_at LIMIT 1;
  IF FOUND THEN
    IF waiting.principal_id=s.principal_id THEN RETURN waiting.request_id; END IF;
    RAISE EXCEPTION 'STAFF_STEP_BACK_ASKED'; END IF;
  IF (SELECT count(*) FROM platform.staff_customize_review_requests r WHERE r.tenant_id=t
      AND r.principal_id=s.principal_id AND north_star_internal.staff_review_request_open(r))
      >= north_star_internal.staff_review_requests_per_author() THEN
    RAISE EXCEPTION 'STAFF_REVIEW_AUTHOR_LIMIT'; END IF;
  IF (SELECT count(*) FROM platform.staff_customize_review_requests r WHERE r.tenant_id=t
      AND north_star_internal.staff_review_request_open(r)) >= north_star_internal.staff_review_requests_per_tenant() THEN
    RAISE EXCEPTION 'STAFF_REVIEW_TENANT_LIMIT'; END IF;
  INSERT INTO platform.staff_customize_review_requests(tenant_id,environment_id,kind,principal_id,session_family_id,
    expected_pointer_id,expected_release_id,expected_fence,candidate_release_id)
    VALUES (t,e,'stepBack',s.principal_id,s.family_id,live.pointer_id,live.release_id,live.fence,back)
    RETURNING request_id INTO made;
  PERFORM pg_notify('northstar_staff_review_requests','');
  RETURN made; END $$;

-- What the page says of a step back to whoever may change the application: whether
-- there is one, what stops it, whether somebody else asked, and how their own last
-- request ended. Counts and the name of a colleague; no row of the company.
CREATE FUNCTION platform.staff_step_back_state(t uuid,e uuid,handle bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; live platform.active_release_pointers; back uuid;
  waiting platform.staff_customize_review_requests; mine platform.staff_customize_review_requests; BEGIN
  s := north_star_internal.staff_review_session(t,e,handle,false);
  IF NOT north_star_internal.staff_holds_customize_author(t,e,s.principal_id) THEN
    RAISE EXCEPTION 'STAFF_REVIEW_AUTHOR_REQUIRED'; END IF;
  SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e;
  back := north_star_internal.staff_step_back_to(t,e);
  SELECT * INTO waiting FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.kind)=(t,e,'stepBack') AND north_star_internal.staff_step_back_waits(r)
    ORDER BY r.requested_at LIMIT 1;
  SELECT * INTO mine FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.kind,r.principal_id)=(t,e,'stepBack',s.principal_id)
      AND r.requested_at>clock_timestamp()-interval '30 days'
    ORDER BY r.requested_at DESC,r.request_id LIMIT 1;
  RETURN jsonb_build_object('release',live.release_id,'back',back,
    'version',EXISTS (SELECT FROM platform.release_activation_swap_receipts w JOIN platform.release_approvals a USING (tenant_id,environment_id,approval_id)
      WHERE (w.tenant_id,w.environment_id,w.pointer_id,w.activated_release_id,w.fence)=(t,e,live.pointer_id,live.release_id,live.fence)
        AND a.customization_upgrade_id IS NOT NULL),
    'needs',CASE WHEN back IS NOT NULL THEN north_star_internal.staff_step_back_needs(t,e,s.principal_id,live.release_id,back) END,
    'stops',CASE WHEN back IS NOT NULL THEN (SELECT to_jsonb(p)||to_jsonb(a)||jsonb_build_object(
        'credits',north_star_internal.supplier_credits_stranded(t,e,back),
        'units',north_star_internal.booking_stock_stranded(t,e,live.release_id,back))
      FROM north_star_internal.part_returns_unread(t,e,live.release_id,back) p,
           north_star_internal.arrival_holds_stranded(t,e,live.release_id,back) a) END,
    'askedBy',CASE WHEN waiting.request_id IS NOT NULL THEN jsonb_build_object('me',waiting.principal_id=s.principal_id,
      'name',(SELECT a.display_name FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,waiting.principal_id))) END,
    'mine',CASE WHEN mine.request_id IS NOT NULL THEN jsonb_build_object('request',mine.request_id,
      'overtaken',live.fence IS DISTINCT FROM mine.expected_fence,
      'since',live.fence>mine.expected_fence+1,
      'live',EXISTS (SELECT FROM platform.release_approvals a JOIN platform.release_activation_verification_receipts c
          USING (tenant_id,environment_id,activation_attempt_id)
        WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,mine.preparation_id) AND c.status='SWAPPED_VERIFIED'),
      'gaveUp',(SELECT g.reason FROM platform.release_approvals a JOIN platform.staff_activation_give_ups g
          USING (tenant_id,environment_id,activation_attempt_id)
        WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,mine.preparation_id) ORDER BY g.recorded_at DESC LIMIT 1)) END); END $$;

-- What the worker's claim is about; NULL where the claim is not its own any more.
CREATE FUNCTION platform.staff_review_request_kind(t uuid,e uuid,requested uuid,token uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.kind FROM platform.staff_customize_review_requests r
   WHERE (r.tenant_id,r.environment_id,r.request_id,r.claim_token,r.status)=(t,e,requested,token,'PREPARING')
$$;

REVOKE ALL ON FUNCTION north_star_internal.staff_step_back_to(uuid,uuid),
  north_star_internal.staff_holds_together(uuid,uuid,uuid,text[],boolean),
  north_star_internal.staff_step_back_needs(uuid,uuid,uuid,uuid,uuid),
  north_star_internal.staff_step_back_of_version(platform.release_activation_preparations),
  north_star_internal.staff_step_back_stands(platform.release_activation_preparations),
  north_star_internal.staff_step_back_target(uuid,uuid,uuid,uuid,text,uuid,jsonb),
  north_star_internal.staff_step_back_own(platform.release_approvals,uuid),
  north_star_internal.staff_step_back_refusal(uuid,uuid,platform.staff_customize_review_requests,jsonb,jsonb),
  north_star_internal.staff_step_back_waits(platform.staff_customize_review_requests),
  platform.staff_request_step_back(uuid,uuid,bytea,uuid,uuid,bigint),
  platform.staff_step_back_state(uuid,uuid,bytea),
  platform.staff_review_request_kind(uuid,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_request_step_back(uuid,uuid,bytea,uuid,uuid,bigint),
  platform.staff_step_back_state(uuid,uuid,bytea) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.staff_review_request_kind(uuid,uuid,uuid,uuid) TO north_star_activation_verifier;

-- The functions of the road, each changed in one place where it stands: another piece
-- may have said the rest anew. A text that is not there once stops the migration.
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- The terms of a step back: its maker is who asked, and no change is signed with it.
    (1,'north_star_internal','staff_release_terms',$a$'maker',r.created_by,$a$,$b$'maker',coalesce(p.staff_step_back_by,r.created_by),$b$),
    (2,'north_star_internal','staff_release_terms',$a$WHERE (k.tenant_id,k.environment_id,k.resulting_release_id)=(p.tenant_id,p.environment_id,p.target_release_id)$a$,
      $b$WHERE (k.tenant_id,k.environment_id,k.resulting_release_id)=(p.tenant_id,p.environment_id,CASE WHEN p.staff_step_back_by IS NULL THEN p.target_release_id END)$b$),
    (3,'north_star_internal','staff_release_terms',$a$=(p.tenant_id,p.environment_id,p.expected_release_id,p.target_release_id)
  CROSS JOIN LATERAL$a$,$b$=(p.tenant_id,p.environment_id,p.expected_release_id,p.target_release_id) AND p.staff_step_back_by IS NULL
  CROSS JOIN LATERAL$b$),
    (4,'north_star_internal','staff_release_terms',$a$AND ((kind='customize')=(x.terms IS NOT NULL OR u.upgrade_id IS NOT NULL))$a$,
      $b$AND ((kind='customize')=(x.terms IS NOT NULL OR u.upgrade_id IS NOT NULL OR p.staff_step_back_by IS NOT NULL))
    -- ROAD-SIGNED-1: a step back, while it may be decided.
    AND (p.staff_step_back_by IS NULL OR north_star_internal.staff_step_back_stands(p))$b$),
    (5,'north_star_internal','staff_release_terms',$a$      ELSE '{}'::jsonb END
  FROM platform.release_activation_preparations p$a$,$b$      ELSE '{}'::jsonb END
    || CASE WHEN p.staff_step_back_by IS NOT NULL THEN jsonb_build_object('stepBack',
      jsonb_build_object('version',north_star_internal.staff_step_back_of_version(p))) ELSE '{}'::jsonb END
  FROM platform.release_activation_preparations p$b$),
    (6,'north_star_internal','staff_release_target',$a$  item := north_star_internal.staff_release_terms(t,e,target,kind);$a$,
      $b$  item := north_star_internal.staff_release_terms(t,e,target,kind);
  IF item ? 'stepBack' THEN RETURN north_star_internal.staff_step_back_target(t,e,p,company,kind,target,item); END IF;$b$),
    (7,'north_star_internal','staff_own_approval',$a$  IF NEW.staff_proof_id IS NULL THEN RETURN NEW; END IF;$a$,
      $b$  IF NEW.staff_proof_id IS NULL THEN RETURN NEW; END IF;
  SELECT p.staff_step_back_by INTO maker FROM platform.release_activation_preparations p
   WHERE (p.tenant_id,p.environment_id,p.preparation_id)=(NEW.tenant_id,NEW.environment_id,NEW.preparation_id);
  IF maker IS NOT NULL THEN NEW.staff_own_approval := north_star_internal.staff_step_back_own(NEW,maker); RETURN NEW; END IF;$b$),
    (8,'north_star_internal','staff_review_claim',$a$AND p.staff_review_patch_id IS NOT NULL)$a$,
      $b$AND (p.staff_review_patch_id IS NOT NULL OR p.staff_step_back_by IS NOT NULL))$b$),
    -- 0192: who only reviews designs decides the way back from a design, never from a version of ours.
    (9,'north_star_internal','staff_upgrade_preparation',$a$  SELECT EXISTS ($a$,
      $b$  SELECT north_star_internal.staff_step_back_of_version(prep) OR EXISTS ($b$),
    (10,'north_star_internal','staff_design_reviewer_scope',$a$AND EXISTS (SELECT FROM platform.customization_patches k
              WHERE (k.tenant_id,k.environment_id,k.resulting_release_id)=(prep.tenant_id,prep.environment_id,prep.target_release_id))$a$,
      $b$AND (prep.staff_step_back_by IS NOT NULL OR EXISTS (SELECT FROM platform.customization_patches k
              WHERE (k.tenant_id,k.environment_id,k.resulting_release_id)=(prep.tenant_id,prep.environment_id,prep.target_release_id)))$b$),
    -- The worker's side.
    (11,'north_star_internal','staff_review_refusal',$a$  IF refusal IS NULL THEN
    SELECT * INTO STRICT k$a$,$b$  IF refusal IS NULL AND q.kind='stepBack' THEN
    RETURN north_star_internal.staff_step_back_refusal(t,e,q,receipt,preparation); END IF;
  IF refusal IS NULL THEN
    SELECT * INTO STRICT k$b$),
    (12,'platform','staff_insert_review_preparation',$a$'staff_review_patch_id',q.patch_id)$a$,
      $b$'staff_review_patch_id',q.patch_id,'staff_step_back_by',CASE WHEN q.kind='stepBack' THEN q.principal_id END)$b$),
    (13,'platform','staff_insert_upgrade_preparation',$a$'created_at' - 'staff_review_patch_id')$a$,
      $b$'created_at' - 'staff_review_patch_id' - 'staff_step_back_by')$b$),
    (14,'platform','staff_mark_review_request',$a$refusal_detail=CASE WHEN outcome='RETRY' THEN detail END$a$,
      $b$refusal_detail=CASE WHEN outcome IN ('RETRY','STEP_BACK_REFUSED') THEN detail END$b$),
    -- A change that went live and was taken back may be sent again.
    (15,'north_star_internal','staff_review_candidate_offered',$a$AND p.reviewed_diff IS NOT NULL$a$,
      $b$AND p.reviewed_diff IS NOT NULL AND p.staff_step_back_by IS NULL
      AND NOT EXISTS (SELECT FROM platform.release_approvals a
        JOIN platform.release_activation_verification_receipts c USING (tenant_id,environment_id,activation_attempt_id)
        WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,p.preparation_id) AND c.status='SWAPPED_VERIFIED')$b$),
    -- One's own request, by the change it is about or by itself.
    (16,'platform','staff_review_request_status',$a$WHERE (r.tenant_id,r.environment_id,r.patch_id,r.principal_id)=(t,e,requested,s.principal_id)$a$,
      $b$WHERE (r.tenant_id,r.environment_id,r.principal_id)=(t,e,s.principal_id) AND requested IN (r.patch_id,r.request_id)$b$),
    (17,'platform','staff_withdraw_review_request',$a$    WHERE (r.tenant_id,r.environment_id,r.patch_id,r.principal_id)=(t,e,requested,s.principal_id)
    ORDER BY$a$,$b$    WHERE (r.tenant_id,r.environment_id,r.principal_id)=(t,e,s.principal_id) AND requested IN (r.patch_id,r.request_id)
    ORDER BY$b$),
    (18,'platform','staff_withdraw_review_request',$a$    WHERE (r.tenant_id,r.environment_id,r.patch_id,r.principal_id)=(t,e,requested,s.principal_id)
      AND$a$,$b$    WHERE (r.tenant_id,r.environment_id,r.principal_id)=(t,e,s.principal_id) AND requested IN (r.patch_id,r.request_id)
      AND$b$),
    -- A yes to a design or a version of ours whose terms are others by now, or whose
    -- live version is another one, was tried again until it ran out, and nobody was
    -- told. Neither passes by itself: it ends here, with its reason.
    (19,'platform','staff_apply_decision',$a$  IF not_applied IS NULL AND kind IN ('reviewer','approver','workflow')$a$,
      $b$  IF not_applied IS NULL AND kind IN ('reviewer','approver','workflow','customize','release')$b$),
    (20,'platform','staff_apply_decision',$a$      IF kind IN ('reviewer','approver','workflow') THEN not_applied := SQLERRM;$a$,
      $b$      IF kind IN ('customize','release') AND SQLERRM='decision target unavailable' AND EXISTS (
          SELECT FROM jsonb_array_elements(proof.terms->'targets') signed WHERE NOT EXISTS (SELECT FROM platform.active_release_pointers a
            WHERE (a.tenant_id,a.environment_id,a.pointer_id::text,a.fence::text)=(t,e,signed->>'pointer',signed->>'fence')))
        THEN not_applied := 'another version went live';
      ELSIF kind IN ('reviewer','approver','workflow') THEN not_applied := SQLERRM;$b$)
  ) v(n,place,name,was,becomes) ORDER BY n LOOP
    SELECT pg_catalog.pg_get_functiondef(f.oid) INTO STRICT said FROM pg_catalog.pg_proc f
      WHERE f.pronamespace=x.place::regnamespace AND f.proname=x.name;
    IF length(said)-length(replace(said,x.was,'')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'ROAD-SIGNED-1: % is not the text this change (%) was written for',x.name,x.n; END IF;
    EXECUTE replace(said,x.was,x.becomes); END LOOP; END $$;
