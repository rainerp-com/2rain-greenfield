-- ROAD-SIGNED-2: answering a new version of ours in the real sign-in, on the road of
-- a review (0207) and of a step back (0499). A person sends their answers, the staff
-- worker prepares the version with them as that person, somebody says yes with their
-- passkey. BUILT SHUT: while the triggers of 0490 stand nobody is asked, and a
-- request that is made up is refused here.
--
-- Whoever answered is a maker of that version. A version with new answers can only be
-- decided while the request that answered it stands: withdrawn, run out or overtaken,
-- nobody can approve it, and the company is asked again.
--
-- No role and no table right. Two functions for the login of the pages, behind a
-- verified session; three for the login of the staff worker.

ALTER TABLE platform.staff_customize_review_requests
  ADD COLUMN answers jsonb,
  ADD COLUMN upgrade_id uuid,
  ADD COLUMN refusal_findings jsonb,
  ALTER COLUMN candidate_release_id DROP NOT NULL,
  DROP CONSTRAINT staff_review_request_kind,
  ADD CONSTRAINT staff_review_request_kind CHECK (kind IN ('change','stepBack','answers')),
  ADD CONSTRAINT staff_review_request_answers CHECK ((kind='answers')=(answers IS NOT NULL)),
  ADD CONSTRAINT staff_review_request_candidate CHECK (kind='answers' OR candidate_release_id IS NOT NULL),
  ADD CONSTRAINT staff_review_request_upgrade CHECK (CASE WHEN kind='answers'
    THEN status<>'PREPARED' OR upgrade_id IS NOT NULL ELSE upgrade_id IS NULL END),
  ADD CONSTRAINT staff_review_request_findings CHECK (refusal_findings IS NULL
    OR (kind='answers' AND status='REFUSED' AND jsonb_typeof(refusal_findings)='array')),
  ADD CONSTRAINT staff_review_request_upgrade_scope FOREIGN KEY (tenant_id,environment_id,upgrade_id)
    REFERENCES platform.customization_upgrades (tenant_id,environment_id,upgrade_id),
  DROP CONSTRAINT staff_review_request_refusal_code,
  ADD CONSTRAINT staff_review_request_refusal_code CHECK (refusal_code IS NULL OR refusal_code IN
    ('STALE','GRANT_LOST','SESSION_ENDED','ACCOUNT_INACTIVE','NOT_REPRODUCIBLE','KIND_NOT_ADMITTED',
     'STORAGE_REFUSED','REPORT_INDEX_UNAVAILABLE','ANOTHER_REVIEW_PENDING','ROLE_NOT_DELEGABLE',
     'POSTING_CONFLICT','OWNER_SEAT_REQUIRED','RIGHT_COMES_BACK','STEP_BACK_REFUSED','ANSWERS_REFUSED','INTERNAL'));
COMMENT ON COLUMN platform.staff_customize_review_requests.kind IS
  'What is asked for: a saved change, one step back, or a new version of ours with the answers of this person.';
COMMENT ON COLUMN platform.staff_customize_review_requests.answers IS
  'ROAD-SIGNED-2: the answers as the person sent them. Never changed afterwards.';
COMMENT ON COLUMN platform.staff_customize_review_requests.upgrade_id IS
  'ROAD-SIGNED-2: the version that the worker prepared with these answers.';
COMMENT ON COLUMN platform.staff_customize_review_requests.refusal_findings IS
  'ROAD-SIGNED-2: which change does not fit with these answers, by a closed code. No words.';
-- Words of a design, as `customization_patches.payload` and
-- `customization_upgrades.payload` are, and never of a record.
INSERT INTO north_star_internal.erasing_columns(schema_name,table_name,column_name,answer)
  VALUES ('platform','staff_customize_review_requests','answers','none'),
    ('platform','staff_customize_review_requests','refusal_findings','none');

-- Whether answering is shut: as `#answersClosed` of the server asks it.
CREATE FUNCTION north_star_internal.staff_answers_shut() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM pg_catalog.pg_trigger WHERE tgname='upgrade_answers_closed' AND tgenabled<>'D'
    AND tgrelid IN ('platform.customization_upgrades'::regclass,'platform.release_approvals'::regclass))
$$;

-- A step back or answers that may still go live: waiting for the worker or for a yes,
-- or approved and not given up. The body is the one of 0499, for both kinds.
CREATE FUNCTION north_star_internal.staff_asked_waits(r platform.staff_customize_review_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.active_release_pointers p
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
CREATE OR REPLACE FUNCTION north_star_internal.staff_step_back_waits(r platform.staff_customize_review_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.kind='stepBack' AND north_star_internal.staff_asked_waits(r)
$$;

-- The answered versions that a standing request put up. Every other one with new
-- answers is as if nobody had answered.
CREATE FUNCTION north_star_internal.staff_answers_standing(t uuid,e uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.upgrade_id FROM platform.staff_customize_review_requests r
   WHERE (r.tenant_id,r.environment_id,r.kind,r.status)=(t,e,'answers','PREPARED')
     AND north_star_internal.staff_asked_waits(r)
$$;

-- Whether this person sent answers that this version was prepared with. One design
-- stands in one row, which names the first who answered so; the others count too.
CREATE FUNCTION north_star_internal.staff_upgrade_answered_by(t uuid,e uuid,upgrade uuid,p uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.kind,r.upgrade_id,r.principal_id)=(t,e,'answers',upgrade,p))
$$;

-- The approvals of a design, by the move or the edit each stands on.
CREATE FUNCTION north_star_internal.design_approvals(design jsonb)
RETURNS TABLE (at text,approval jsonb) LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT move->>'transitionId',move->'approval' FROM jsonb_array_elements(coalesce(design->'stateMachines','[]')) machine
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(machine->'transitions','[]')) move
   WHERE jsonb_typeof(move->'approval')='object'
  UNION ALL SELECT op->>'operationId',op->'changeApproval' FROM jsonb_array_elements(coalesce(design->'operations','[]')) op
   WHERE jsonb_typeof(op->'changeApproval')='object'
$$;

-- Whether this person may write that role into `design`: the rule that 0301 asks of
-- the author of a role. All that it names is held within one company or everywhere;
-- one that sees shared names is written by whoever sees them there; and what its ticks
-- bring is held.
CREATE FUNCTION north_star_internal.staff_role_writable(t uuid,e uuid,asker uuid,design jsonb,role jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (role->'choices' IS NULL OR north_star_internal.staff_choices_held(t,e,asker,design,role))
    AND EXISTS (SELECT FROM (SELECT NULL::uuid AS company UNION
        SELECT m.legal_entity_id FROM platform.current_policy_memberships m
         WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,asker) AND m.legal_entity_id IS NOT NULL AND m.revoked_at IS NULL) scope
      WHERE NOT EXISTS (SELECT FROM jsonb_array_elements_text(role->'applicationPermissions') named(id)
        WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
          JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
          JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
         WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,asker)
           AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company)
           AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL AND g.permission_id=named.id
           AND (role->'sharedNames' IS DISTINCT FROM 'true'::jsonb OR m.legal_entity_id IS NULL
             OR north_star_internal.staff_role_sees_shared_names(t,e,r.role_id)))))
$$;

-- What this version asks of whoever answered it, or NULL: what a change asks of its
-- author. Asked when it is prepared, at the review, at the signing and in the row of
-- the approval, as everything that `staff_release_terms` asks.
--  RIGHT_COMES_BACK: a permission given by name only would be in every full role, or
--    an answer hands a role what this person does not hold.
--  OWNER_SEAT_REQUIRED: an approval goes or is another one, and not by our version.
CREATE FUNCTION north_star_internal.staff_answers_needs(t uuid,e uuid,asker uuid,u platform.customization_upgrades)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH d AS MATERIALIZED (SELECT platform.document_app(t,e,u.source_release_id) AS now,
      platform.document_app(t,e,u.candidate_release_id) AS next,
      platform.document_app(t,e,north_star_internal.release_shipped_version(t,e,u.source_release_id)) AS ours,
      platform.document_app(t,e,u.base_release_id) AS ours_next),
  -- Everybody with a full role would have these: held as one role that names them.
  opened AS (SELECT p->>'permissionId' AS id FROM d,jsonb_array_elements(coalesce(d.next->'permissions','[]')) p
    WHERE p->>'lifecycle'='active' AND p->'byNameOnly' IS DISTINCT FROM 'true'::jsonb
      AND EXISTS (SELECT FROM jsonb_array_elements(coalesce(d.now->'permissions','[]')) was
        WHERE was->>'permissionId'=p->>'permissionId' AND was->'byNameOnly'='true'::jsonb)),
  handed AS (SELECT one#>'{answer,to,role}' AS role FROM jsonb_array_elements(coalesce(convert_from(u.payload,'UTF8')::jsonb->'answers','[]')) one
     WHERE one#>>'{answer,to,kind}'='saveStaffRole'
    UNION ALL SELECT jsonb_build_object('applicationPermissions',jsonb_agg(id)) FROM opened HAVING count(*)>0),
  gone AS (SELECT was.at FROM d,north_star_internal.design_approvals(d.now) was
      WHERE NOT EXISTS (SELECT FROM north_star_internal.design_approvals(d.next) still WHERE (still.at,still.approval)=(was.at,was.approval))),
  ours AS (SELECT was.at FROM d,north_star_internal.design_approvals(d.ours) was
      WHERE NOT EXISTS (SELECT FROM north_star_internal.design_approvals(d.ours_next) still WHERE (still.at,still.approval)=(was.at,was.approval)))
  SELECT CASE
    WHEN EXISTS (SELECT FROM handed,d WHERE north_star_internal.staff_role_writable(t,e,asker,d.next,handed.role) IS NOT TRUE)
      THEN 'RIGHT_COMES_BACK'
    WHEN EXISTS (SELECT FROM gone WHERE gone.at NOT IN (SELECT ours.at FROM ours))
      AND NOT platform.staff_has_role(t,e,asker,'staff-owner') THEN 'OWNER_SEAT_REQUIRED' END
$$;

-- Whether the new answers of a version are the ones that were sent: every one of
-- them, and no other. How many changes there were, and what stood there before, is
-- worked out by the server; a change that is put in the place of another one may be
-- bound to more by it, and holds all that was sent.
CREATE FUNCTION north_star_internal.staff_answers_as_sent(u platform.customization_upgrades,sent jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH kept AS (SELECT one - 'changes' - 'earlier' AS one
      FROM jsonb_array_elements(coalesce(convert_from(u.payload,'UTF8')::jsonb->'answers','[]')) one
     WHERE north_star_internal.upgrade_answers_new(u.tenant_id,u.environment_id,u.source_release_id,jsonb_build_array(one))),
  given AS (SELECT one FROM jsonb_array_elements(sent->'answers') one),
  pair AS (SELECT kept.one AS kept,given.one AS given FROM kept FULL JOIN given
    ON (kept.one->>'patchId',kept.one->>'member',coalesce(kept.one->>'edit',''))
      =(given.one->>'patchId',given.one->>'member',coalesce(given.one->>'edit','')))
  -- An answer that stands on one side only has no other to be compared with: no.
  SELECT count(*)>0 AND coalesce(bool_and(coalesce(kept - 'answer' = given - 'answer' AND CASE
      WHEN given#>>'{answer,do}'='change' THEN kept#>>'{answer,do}'='change' AND kept#>'{answer,to}' @> (given#>'{answer,to}')
      ELSE kept->'answer' = given->'answer' END,false)),false) FROM pair
$$;

-- What stops the worker from preparing answers. Without `u` it is asked before
-- anything is made, with it of the version that was made. The account, the session and
-- the right to change the application are asked before this (`staff_review_refusal`).
CREATE FUNCTION north_star_internal.staff_answers_refusal(t uuid,e uuid,q platform.staff_customize_review_requests,
  u platform.customization_upgrades)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE live platform.active_release_pointers; BEGIN
  IF north_star_internal.staff_answers_shut() THEN RETURN 'KIND_NOT_ADMITTED'; END IF;
  SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e;
  IF (live.pointer_id,live.release_id,live.fence) IS DISTINCT FROM (q.expected_pointer_id,q.expected_release_id,q.expected_fence)
    THEN RETURN 'STALE'; END IF;
  IF u.upgrade_id IS NULL THEN RETURN NULL; END IF;
  IF (u.tenant_id,u.environment_id,u.source_release_id) IS DISTINCT FROM (t,e,live.release_id)
    OR NOT north_star_internal.staff_answers_as_sent(u,q.answers)
    -- The row names who answered; where the very same answers stand there already,
    -- somebody who sent them before.
    OR NOT (u.authored_by=q.principal_id OR north_star_internal.staff_upgrade_answered_by(t,e,u.upgrade_id,u.authored_by))
    THEN RAISE EXCEPTION 'STAFF_REVIEW_ROWS_MISMATCH'; END IF;
  RETURN north_star_internal.staff_answers_needs(t,e,q.principal_id,u); END $$;

-- Whether a prepared version may be decided as far as its answers go. One without new
-- answers is as before. Else the request that answered it stands, by a person who may
-- still change the application and may still give these answers.
CREATE FUNCTION north_star_internal.staff_answers_stand(p platform.release_activation_preparations,u platform.customization_upgrades)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN NOT convert_from(u.payload,'UTF8')::jsonb ? 'answers' THEN true
    WHEN NOT north_star_internal.upgrade_answers_new(u.tenant_id,u.environment_id,u.source_release_id,
      convert_from(u.payload,'UTF8')::jsonb->'answers') THEN true
    ELSE EXISTS (SELECT FROM platform.staff_customize_review_requests r
        JOIN platform.staff_accounts a USING (tenant_id,environment_id,principal_id)
       WHERE (r.tenant_id,r.environment_id,r.preparation_id,r.kind,r.upgrade_id)
           =(p.tenant_id,p.environment_id,p.preparation_id,'answers',u.upgrade_id)
         AND r.status='PREPARED' AND north_star_internal.staff_review_request_open(r)
         AND a.status='active' AND north_star_internal.staff_holds_customize_author(r.tenant_id,r.environment_id,r.principal_id)
         AND north_star_internal.staff_answers_needs(r.tenant_id,r.environment_id,r.principal_id,u) IS NULL) END
$$;

-- Send the answers to what is asked of the version that the person was shown. What is
-- in them is asked again by the worker, of the live design; here stands who sent them.
CREATE FUNCTION platform.staff_send_upgrade_answers(t uuid,e uuid,handle bytea,pointer uuid,release uuid,fence bigint,given jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; live platform.active_release_pointers;
  waiting platform.staff_customize_review_requests; made uuid; BEGIN
  s := north_star_internal.staff_review_session(t,e,handle,true);
  PERFORM platform.lock_current_policy_epoch(t,e);
  IF NOT north_star_internal.staff_holds_customize_author(t,e,s.principal_id) THEN
    RAISE EXCEPTION 'STAFF_REVIEW_AUTHOR_REQUIRED'; END IF;
  IF north_star_internal.staff_answers_shut() THEN RAISE EXCEPTION 'STAFF_ANSWERS_SHUT'; END IF;
  -- One lock for each tenant, as for a change: two who answer at once stand in line.
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.staff-review-requests:'||t::text,0));
  SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e FOR SHARE;
  IF NOT FOUND OR (live.pointer_id,live.release_id,live.fence) IS DISTINCT FROM (pointer,release,fence) THEN
    RAISE EXCEPTION 'STAFF_ANSWERS_STALE'; END IF;
  IF jsonb_typeof(given) IS DISTINCT FROM 'object' OR octet_length(given::text)>262144
    OR given - ARRAY['sourceReleaseId','baseReleaseRoot','answers','read'] <> '{}'::jsonb
    OR jsonb_typeof(given->'answers') IS DISTINCT FROM 'array' OR jsonb_typeof(given->'read') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'STAFF_ANSWERS_INVALID'; END IF;
  IF jsonb_array_length(given->'answers') NOT BETWEEN 1 AND 512 THEN RAISE EXCEPTION 'STAFF_ANSWERS_INVALID'; END IF;
  UPDATE platform.staff_customize_review_requests r SET status='EXPIRED',claim_token=NULL,updated_at=clock_timestamp()
    WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.status IN ('REQUESTED','PREPARING')
      AND north_star_internal.staff_review_request_unattended(r);
  SELECT * INTO waiting FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.kind)=(t,e,'answers') AND north_star_internal.staff_asked_waits(r)
    ORDER BY r.requested_at LIMIT 1;
  IF FOUND THEN
    IF waiting.principal_id<>s.principal_id THEN RAISE EXCEPTION 'STAFF_ANSWERS_ASKED'; END IF;
    IF waiting.answers=given THEN RETURN waiting.request_id; END IF;
    RAISE EXCEPTION 'STAFF_ANSWERS_YOURS_WAIT'; END IF;
  -- Nobody answers what is not asked: the questions to this very design stand there.
  IF given->>'sourceReleaseId' IS DISTINCT FROM live.release_id::text
    OR NOT EXISTS (SELECT FROM platform.customization_upgrade_refusals f
      WHERE (f.tenant_id,f.environment_id,f.source_release_id,f.base_root)=(t,e,live.release_id,given->>'baseReleaseRoot')
        AND NOT f.resolved AND jsonb_array_length(f.diagnostic->'asks')>0) THEN
    RAISE EXCEPTION 'STAFF_ANSWERS_STALE'; END IF;
  IF (SELECT count(*) FROM platform.staff_customize_review_requests r WHERE r.tenant_id=t
      AND r.principal_id=s.principal_id AND north_star_internal.staff_review_request_open(r))
      >= north_star_internal.staff_review_requests_per_author() THEN
    RAISE EXCEPTION 'STAFF_REVIEW_AUTHOR_LIMIT'; END IF;
  IF (SELECT count(*) FROM platform.staff_customize_review_requests r WHERE r.tenant_id=t
      AND north_star_internal.staff_review_request_open(r)) >= north_star_internal.staff_review_requests_per_tenant() THEN
    RAISE EXCEPTION 'STAFF_REVIEW_TENANT_LIMIT'; END IF;
  INSERT INTO platform.staff_customize_review_requests(tenant_id,environment_id,kind,principal_id,session_family_id,
    expected_pointer_id,expected_release_id,expected_fence,answers)
    VALUES (t,e,'answers',s.principal_id,s.family_id,live.pointer_id,live.release_id,live.fence,given)
    RETURNING request_id INTO made;
  PERFORM pg_notify('northstar_staff_review_requests','');
  RETURN made; END $$;

-- What the page says of the answers to whoever may change the application: whether
-- answering is open, who answered already, how their own last answers ended, and what
-- is under way, as counts. Of other people's answers nothing but a name.
CREATE FUNCTION platform.staff_upgrade_answers_state(t uuid,e uuid,handle bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; live platform.active_release_pointers;
  waiting platform.staff_customize_review_requests; mine platform.staff_customize_review_requests; BEGIN
  s := north_star_internal.staff_review_session(t,e,handle,false);
  IF NOT north_star_internal.staff_holds_customize_author(t,e,s.principal_id) THEN
    RAISE EXCEPTION 'STAFF_REVIEW_AUTHOR_REQUIRED'; END IF;
  IF north_star_internal.staff_answers_shut() THEN
    RETURN jsonb_build_object('open',false,'standing','[]'::jsonb,'underWay','[]'::jsonb,'askedBy',NULL,'mine',NULL); END IF;
  SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e;
  SELECT * INTO waiting FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.kind)=(t,e,'answers') AND north_star_internal.staff_asked_waits(r)
    ORDER BY r.requested_at LIMIT 1;
  SELECT * INTO mine FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.kind,r.principal_id)=(t,e,'answers',s.principal_id)
      AND r.requested_at>clock_timestamp()-interval '30 days'
    ORDER BY r.requested_at DESC,r.request_id LIMIT 1;
  RETURN jsonb_build_object('open',true,
    'standing',(SELECT coalesce(jsonb_agg(one),'[]') FROM north_star_internal.staff_answers_standing(t,e) one),
    'underWay',(SELECT coalesce(jsonb_agg(jsonb_build_object('sort',w.sort,'part',w.part,'many',w.many)),'[]') FROM (
      SELECT * FROM north_star_internal.under_way(t,e)
      UNION ALL SELECT 'approval',m.operation_id,count(*) FROM platform.record_move_approvals m
        WHERE (m.tenant_id,m.environment_id,m.status)=(t,e,'PENDING') AND m.withdrawn_at IS NULL GROUP BY m.operation_id) w),
    'askedBy',CASE WHEN waiting.request_id IS NOT NULL THEN jsonb_build_object('me',waiting.principal_id=s.principal_id,
      'name',(SELECT a.display_name FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,waiting.principal_id))) END,
    'mine',CASE WHEN mine.request_id IS NOT NULL THEN jsonb_build_object('request',mine.request_id,
      'given',mine.answers,'findings',mine.refusal_findings,'overtaken',live.fence IS DISTINCT FROM mine.expected_fence,
      'live',EXISTS (SELECT FROM platform.release_approvals a JOIN platform.release_activation_verification_receipts c
          USING (tenant_id,environment_id,activation_attempt_id)
        WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,mine.preparation_id) AND c.status='SWAPPED_VERIFIED'),
      'gaveUp',(SELECT g.reason FROM platform.release_approvals a JOIN platform.staff_activation_give_ups g
          USING (tenant_id,environment_id,activation_attempt_id)
        WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,mine.preparation_id) ORDER BY g.recorded_at DESC LIMIT 1)) END); END $$;

-- What was sent, for the worker that holds the claim; NULL where it is not its own.
CREATE FUNCTION platform.staff_answers_given(t uuid,e uuid,requested uuid,token uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.answers FROM platform.staff_customize_review_requests r
   WHERE (r.tenant_id,r.environment_id,r.request_id,r.claim_token,r.status,r.kind)=(t,e,requested,token,'PREPARING','answers')
$$;

-- The one way a version with new answers becomes visible to whoever approves: the
-- insert of every new version of ours (0207), and the request that it answers, in one
-- piece. Who answered and what they sent come from the request, never from the worker.
CREATE FUNCTION platform.staff_insert_answers_preparation(t uuid,e uuid,requested uuid,token uuid,upgrade uuid,receipt jsonb,preparation jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE q platform.staff_customize_review_requests; u platform.customization_upgrades; refusal text; made uuid; BEGIN
  SELECT * INTO q FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.request_id)=(t,e,requested) FOR UPDATE;
  IF NOT FOUND OR q.status<>'PREPARING' OR q.kind<>'answers' OR q.claim_token IS DISTINCT FROM token THEN RETURN 'UNCLAIMED'; END IF;
  PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
    set_config('north_star.principal_id',q.principal_id::text,true);
  PERFORM platform.lock_current_policy_epoch(t,e);
  IF q.requested_at <= clock_timestamp() - interval '15 minutes' THEN
    UPDATE platform.staff_customize_review_requests r SET status='EXPIRED',claim_token=NULL,updated_at=clock_timestamp()
      WHERE r.request_id=q.request_id;
    RETURN 'EXPIRED'; END IF;
  PERFORM 1 FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,q.principal_id)
    AND a.status='active' FOR SHARE;
  PERFORM 1 FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e FOR SHARE;
  refusal := north_star_internal.staff_review_refusal(t,e,q,NULL,NULL,NULL);
  IF refusal IS NULL THEN
    SELECT * INTO u FROM platform.customization_upgrades c WHERE (c.tenant_id,c.environment_id,c.upgrade_id)=(t,e,upgrade);
    IF NOT FOUND THEN RAISE EXCEPTION 'STAFF_REVIEW_ROWS_MISMATCH'; END IF;
    refusal := north_star_internal.staff_answers_refusal(t,e,q,u); END IF;
  IF refusal IS NOT NULL THEN
    UPDATE platform.staff_customize_review_requests r SET status='REFUSED',refusal_code=refusal,claim_token=NULL,
      updated_at=clock_timestamp() WHERE r.request_id=q.request_id;
    RETURN refusal; END IF;
  made := platform.staff_insert_upgrade_preparation(t,e,upgrade,receipt,preparation);
  UPDATE platform.staff_customize_review_requests r SET status='PREPARED',preparation_id=made,upgrade_id=u.upgrade_id,
    candidate_release_id=u.candidate_release_id,claim_token=NULL,updated_at=clock_timestamp() WHERE r.request_id=q.request_id;
  RETURN 'PREPARED'; END $$;

-- Answers that do not fit: which change, by a closed code. A sentence is never kept.
CREATE FUNCTION platform.staff_refuse_upgrade_answers(t uuid,e uuid,requested uuid,token uuid,detail text,findings jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE changed integer; BEGIN
  UPDATE platform.staff_customize_review_requests r SET status='REFUSED',refusal_code='ANSWERS_REFUSED',claim_token=NULL,
      refusal_detail=detail,updated_at=clock_timestamp(),
      refusal_findings=(SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('code',one->>'code','patchId',(one->>'patchId')::uuid,
          'memberIndex',(one->>'memberIndex')::integer,'editIndex',(one->>'editIndex')::integer)))
        FROM (SELECT one FROM jsonb_array_elements(CASE WHEN jsonb_typeof(findings)='array' THEN findings ELSE '[]' END) one LIMIT 512) told
       WHERE one->>'code' ~ '^[A-Z][A-Z0-9_]{0,63}$' AND one ? 'patchId')
    WHERE (r.tenant_id,r.environment_id,r.request_id,r.claim_token,r.status,r.kind)=(t,e,requested,token,'PREPARING','answers');
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed=1; END $$;

REVOKE ALL ON FUNCTION north_star_internal.staff_answers_shut(),
  north_star_internal.staff_asked_waits(platform.staff_customize_review_requests),
  north_star_internal.staff_answers_standing(uuid,uuid),
  north_star_internal.staff_upgrade_answered_by(uuid,uuid,uuid,uuid),
  north_star_internal.design_approvals(jsonb),
  north_star_internal.staff_role_writable(uuid,uuid,uuid,jsonb,jsonb),
  north_star_internal.staff_answers_needs(uuid,uuid,uuid,platform.customization_upgrades),
  north_star_internal.staff_answers_as_sent(platform.customization_upgrades,jsonb),
  north_star_internal.staff_answers_refusal(uuid,uuid,platform.staff_customize_review_requests,platform.customization_upgrades),
  north_star_internal.staff_answers_stand(platform.release_activation_preparations,platform.customization_upgrades),
  platform.staff_send_upgrade_answers(uuid,uuid,bytea,uuid,uuid,bigint,jsonb),
  platform.staff_upgrade_answers_state(uuid,uuid,bytea),
  platform.staff_answers_given(uuid,uuid,uuid,uuid),
  platform.staff_insert_answers_preparation(uuid,uuid,uuid,uuid,uuid,jsonb,jsonb),
  platform.staff_refuse_upgrade_answers(uuid,uuid,uuid,uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_send_upgrade_answers(uuid,uuid,bytea,uuid,uuid,bigint,jsonb),
  platform.staff_upgrade_answers_state(uuid,uuid,bytea) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.staff_answers_given(uuid,uuid,uuid,uuid),
  platform.staff_insert_answers_preparation(uuid,uuid,uuid,uuid,uuid,jsonb,jsonb),
  platform.staff_refuse_upgrade_answers(uuid,uuid,uuid,uuid,text,jsonb) TO north_star_activation_verifier;

-- The functions of the road, each changed in one place where it stands, as in 0499: a
-- text that is not there once stops the migration.
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- A version with new answers is decided only while the request behind it stands.
    (1,'north_star_internal','staff_release_terms',$a$    AND (p.staff_step_back_by IS NULL OR north_star_internal.staff_step_back_stands(p))$a$,
      $b$    AND (p.staff_step_back_by IS NULL OR north_star_internal.staff_step_back_stands(p))
    -- ROAD-SIGNED-2: a version with new answers, while whoever sent them stands to it.
    AND (u.upgrade_id IS NULL OR north_star_internal.staff_answers_stand(p,u))$b$),
    -- Whoever sent the answers is a maker, also where the row names somebody else.
    (2,'north_star_internal','staff_release_target',$a$  IF item->>'maker'=p::text OR EXISTS ($a$,
      $b$  IF item->>'maker'=p::text OR north_star_internal.staff_upgrade_answered_by(t,e,upgrade,p) OR EXISTS ($b$),
    (3,'north_star_internal','staff_upgrade_made_by',$a$  SELECT coalesce(($a$,
      $b$  SELECT north_star_internal.staff_upgrade_answered_by(t,e,upgrade,p) OR coalesce(($b$),
    -- The row of the approval locks the request and asks again, as for a change.
    (4,'north_star_internal','staff_review_claim',$a$OR p.staff_step_back_by IS NOT NULL))$a$,
      $b$OR p.staff_step_back_by IS NOT NULL OR EXISTS (SELECT FROM platform.staff_customize_review_requests q
        WHERE (q.tenant_id,q.environment_id,q.preparation_id,q.kind)=(p.tenant_id,p.environment_id,p.preparation_id,'answers'))))$b$),
    (5,'north_star_internal','staff_review_refusal',$a$  IF refusal IS NULL AND q.kind='stepBack' THEN$a$,
      $b$  IF refusal IS NULL AND q.kind='answers' THEN RETURN north_star_internal.staff_answers_refusal(t,e,q,NULL); END IF;
  IF refusal IS NULL AND q.kind='stepBack' THEN$b$),
    -- One that was put up for answers that stand no more is put up again.
    (6,'north_star_internal','staff_upgrade_refusal',$a$ AND p.reviewed_diff IS NOT NULL)
    THEN RETURN 'STAFF_UPGRADE_ALREADY_STAGED'$a$,$b$ AND p.reviewed_diff IS NOT NULL
      AND NOT EXISTS (SELECT FROM platform.staff_customize_review_requests r
        WHERE (r.tenant_id,r.environment_id,r.preparation_id,r.kind)=(t,e,p.preparation_id,'answers')
          AND NOT north_star_internal.staff_asked_waits(r)))
    THEN RETURN 'STAFF_UPGRADE_ALREADY_STAGED'$b$)
  ) v(n,place,name,was,becomes) ORDER BY n LOOP
    SELECT pg_catalog.pg_get_functiondef(f.oid) INTO STRICT said FROM pg_catalog.pg_proc f
      WHERE f.pronamespace=x.place::regnamespace AND f.proname=x.name;
    IF length(said)-length(replace(said,x.was,'')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'ROAD-SIGNED-2: % is not the text this change (%) was written for',x.name,x.n; END IF;
    EXECUTE replace(said,x.was,x.becomes); END LOOP; END $$;
