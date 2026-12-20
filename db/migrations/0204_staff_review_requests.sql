-- STAFF-DRAFTS-1 (vertical A of STAFF-DRAFTS-DESIGN-1, option B with review
-- R1-R6). A signed-in author drafts on the ERP's own runtime login and asks for
-- an independent review here; the staff worker prepares the review, and only the
-- worker (on the verifier login) can make a change visible to reviewers. The
-- ERP login gets three session-bound functions and no table grant. Each refusal
-- the worker records is a closed code; no exception text reaches the row.

-- Named limits (orchestrator ruling 4): open requests per author and per tenant.
CREATE FUNCTION north_star_internal.staff_review_requests_per_author() RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT 3 $$;
CREATE FUNCTION north_star_internal.staff_review_requests_per_tenant() RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT 10 $$;

CREATE TABLE platform.staff_customize_review_requests (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  request_id uuid NOT NULL DEFAULT gen_random_uuid(),
  patch_id uuid NOT NULL,
  -- Written only by platform.staff_request_customize_review, from the session.
  principal_id uuid NOT NULL,
  session_family_id uuid NOT NULL REFERENCES platform.staff_sessions(family_id),
  expected_pointer_id uuid NOT NULL,
  expected_release_id uuid NOT NULL,
  expected_fence bigint NOT NULL,
  candidate_release_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'REQUESTED',
  refusal_code text,
  -- STAFF-APPROVAL-MERGE-1 (review M3): the code of the last refusal no
  -- closed code names (a CUSTOMIZE_* refusal), shown to the author as is.
  refusal_detail text CONSTRAINT staff_review_request_refusal_detail
    CHECK (refusal_detail ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  attempts integer NOT NULL DEFAULT 0,
  claim_token uuid,
  claimed_at timestamptz,
  -- Recorded before storage is staged, so an interrupted pass can retire it.
  generation_id uuid,
  generation_released boolean NOT NULL DEFAULT false,
  preparation_id uuid,
  -- Review R6: set only by the worker after it verified and admitted the
  -- candidate itself; a candidate row the runtime login wrote is not trusted.
  candidate_admitted boolean NOT NULL DEFAULT false,
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,request_id),
  UNIQUE (request_id),
  FOREIGN KEY (tenant_id,environment_id,patch_id) REFERENCES platform.customization_patches,
  FOREIGN KEY (tenant_id,environment_id,principal_id) REFERENCES platform.staff_accounts,
  CONSTRAINT staff_review_request_status CHECK (status IN
    ('REQUESTED','PREPARING','PREPARED','REFUSED','WITHDRAWN','EXPIRED')),
  CONSTRAINT staff_review_request_refusal CHECK ((status='REFUSED')=(refusal_code IS NOT NULL)),
  CONSTRAINT staff_review_request_refusal_code CHECK (refusal_code IS NULL OR refusal_code IN
    ('STALE','GRANT_LOST','SESSION_ENDED','ACCOUNT_INACTIVE','NOT_REPRODUCIBLE','KIND_NOT_ADMITTED',
     'STORAGE_REFUSED','REPORT_INDEX_UNAVAILABLE','ANOTHER_REVIEW_PENDING','ROLE_NOT_DELEGABLE',
     'POSTING_CONFLICT','INTERNAL')),
  CONSTRAINT staff_review_request_attempts CHECK (attempts BETWEEN 0 AND 3),
  CONSTRAINT staff_review_request_claim CHECK ((status='PREPARING')=(claim_token IS NOT NULL)),
  CONSTRAINT staff_review_request_prepared CHECK (status<>'PREPARED' OR preparation_id IS NOT NULL)
);
CREATE UNIQUE INDEX staff_review_request_open_patch ON platform.staff_customize_review_requests
  (tenant_id,environment_id,patch_id) WHERE status IN ('REQUESTED','PREPARING','PREPARED');
CREATE INDEX staff_review_request_queue ON platform.staff_customize_review_requests
  (tenant_id,environment_id,status,requested_at);
-- Review R4: no login reads or writes the table directly; the owner's functions do.
ALTER TABLE platform.staff_customize_review_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform.staff_customize_review_requests FROM PUBLIC,north_star_runtime,
  north_star_identity,north_star_activation_verifier,north_star_module_runtime,north_star_module_materializer;

-- A request is open while the worker may still prepare it, or while its
-- prepared review is undecided on the live fence and inside the review window.
CREATE FUNCTION north_star_internal.staff_review_request_open(r platform.staff_customize_review_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.status IN ('REQUESTED','PREPARING') OR (r.status='PREPARED'
    AND NOT EXISTS (SELECT FROM platform.release_approvals a
      WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(r.tenant_id,r.environment_id,r.preparation_id))
    AND EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.pointer_id,p.fence)=(r.tenant_id,r.environment_id,r.expected_pointer_id,r.expected_fence))
    AND r.updated_at > clock_timestamp() - interval '23 hours')
$$;

-- STAFF-APPROVAL-MERGE-1 (review M2): a request still waiting for the worker
-- 15 minutes after it was sent; the worker's claim would expire it, so it
-- lapses on its own when no worker runs.
CREATE FUNCTION north_star_internal.staff_review_request_unattended(r platform.staff_customize_review_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.status IN ('REQUESTED','PREPARING') AND r.requested_at <= clock_timestamp() - interval '15 minutes'
$$;

-- STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review N3, N7): a request whose
-- staged storage nobody will use: never prepared, refused, lapsed, withdrawn,
-- or prepared but lapsed undecided. Its storage is retired; its candidate may
-- be sent again on the same base.
CREATE FUNCTION north_star_internal.staff_review_request_spent(r platform.staff_customize_review_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.status IN ('REQUESTED','REFUSED','EXPIRED','WITHDRAWN') OR (r.status='PREPARED'
    AND NOT north_star_internal.staff_review_request_open(r)
    AND NOT EXISTS (SELECT FROM platform.release_approvals a
      WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(r.tenant_id,r.environment_id,r.preparation_id)))
$$;

-- STAFF-APPROVAL-MERGE-1 (review N7): a candidate already offered to reviewers
-- is not offered again, unless every earlier offer was a request for this very
-- patch that lapsed undecided or was withdrawn (re-sent without a redraft).
CREATE FUNCTION north_star_internal.staff_review_candidate_offered(t uuid,e uuid,candidate uuid,patch uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.release_activation_preparations p
    WHERE (p.tenant_id,p.environment_id,p.target_release_id)=(t,e,candidate) AND p.reviewed_diff IS NOT NULL
      AND NOT EXISTS (SELECT FROM platform.staff_customize_review_requests r
        WHERE (r.tenant_id,r.environment_id,r.preparation_id,r.patch_id)=(t,e,p.preparation_id,patch)
          AND r.status IN ('PREPARED','WITHDRAWN','EXPIRED') AND north_star_internal.staff_review_request_spent(r)))
$$;

-- The 0040 author check for a named principal. Owner-only: callable from the
-- definer functions below, never by a login.
CREATE FUNCTION north_star_internal.staff_holds_customize_author(t uuid,e uuid,p uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p) AND m.legal_entity_id IS NULL
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND g.permission_id='northstar.runtime:permission.customize_author'
      AND g.resource_id='northstar.runtime:customization.application')
    AND NOT platform.is_ai_employee(t,e,p)
$$;

-- The verified ERP session behind a handle, in the ambient trusted scope.
CREATE FUNCTION north_star_internal.staff_review_session(t uuid,e uuid,handle bytea,protected_write boolean)
RETURNS platform.staff_sessions LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; s platform.staff_sessions; BEGIN
  actor := platform.staff_session_principal(t,e,handle,protected_write,false);
  IF actor IS NULL OR t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id',true),'')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id',true),'')::uuid
    THEN RAISE EXCEPTION 'STAFF_REVIEW_SESSION_REQUIRED'; END IF;
  SELECT * INTO STRICT s FROM platform.staff_sessions
    WHERE (tenant_id,environment_id,application_digest)=(t,e,handle) AND principal_id=actor;
  PERFORM set_config('north_star.principal_id',actor::text,true);
  RETURN s; END $$;

-- Ask for an independent review of one's own saved change. Every fact but the
-- patch and the previewed base comes from the database.
CREATE FUNCTION platform.staff_request_customize_review(t uuid,e uuid,handle bytea,requested uuid,
  pointer uuid,release uuid,fence bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; k platform.customization_patches; live platform.active_release_pointers;
  existing uuid; made uuid; BEGIN
  s := north_star_internal.staff_review_session(t,e,handle,true);
  PERFORM platform.lock_current_policy_epoch(t,e);
  IF NOT north_star_internal.staff_holds_customize_author(t,e,s.principal_id) THEN
    RAISE EXCEPTION 'STAFF_REVIEW_AUTHOR_REQUIRED'; END IF;
  -- The limits are counted under one lock per tenant.
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.staff-review-requests:'||t::text,0));
  SELECT * INTO k FROM platform.customization_patches WHERE (tenant_id,environment_id,patch_id)=(t,e,requested);
  IF NOT FOUND THEN RAISE EXCEPTION 'STAFF_REVIEW_UNAVAILABLE'; END IF;
  IF k.authored_by IS DISTINCT FROM s.principal_id THEN RAISE EXCEPTION 'STAFF_REVIEW_UNAVAILABLE'; END IF;
  IF EXISTS (SELECT FROM platform.customization_patches o WHERE (o.tenant_id,o.environment_id,o.resulting_release_id)
      =(t,e,k.resulting_release_id) AND o.patch_id<>k.patch_id) THEN
    RAISE EXCEPTION 'STAFF_REVIEW_UNAVAILABLE'; END IF;
  IF EXISTS (SELECT FROM platform.customization_upgrades u WHERE (u.tenant_id,u.environment_id,u.candidate_release_id)
      =(t,e,k.resulting_release_id)) THEN RAISE EXCEPTION 'STAFF_REVIEW_UNAVAILABLE'; END IF;
  SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e FOR SHARE;
  IF NOT FOUND OR live.pointer_id IS DISTINCT FROM pointer OR live.release_id IS DISTINCT FROM release
    OR live.fence IS DISTINCT FROM fence OR k.resulting_release_id=live.release_id
    OR k.parent_revision_id IS DISTINCT FROM (SELECT r.app_package_revision_id FROM platform.tenant_releases r
      WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,live.release_id))
    THEN RAISE EXCEPTION 'STAFF_REVIEW_STALE'; END IF;
  -- STAFF-APPROVAL-MERGE-1 (review M2): a request no worker prepared in 15
  -- minutes (the staff worker is not running) is closed as lapsed before
  -- anything is counted, so it no longer holds a place under the limits.
  UPDATE platform.staff_customize_review_requests r SET status='EXPIRED',claim_token=NULL,updated_at=clock_timestamp()
    WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.status IN ('REQUESTED','PREPARING')
      AND north_star_internal.staff_review_request_unattended(r);
  SELECT r.request_id INTO existing FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.patch_id)=(t,e,k.patch_id) AND north_star_internal.staff_review_request_open(r);
  IF FOUND THEN RETURN existing; END IF;
  -- A candidate is made visible to reviewers once (design minor point: replay).
  IF north_star_internal.staff_review_candidate_offered(t,e,k.resulting_release_id,k.patch_id)
    THEN RAISE EXCEPTION 'STAFF_REVIEW_ALREADY_SUBMITTED'; END IF;
  IF (SELECT count(*) FROM platform.staff_customize_review_requests r WHERE r.tenant_id=t
      AND r.principal_id=s.principal_id AND north_star_internal.staff_review_request_open(r))
      >= north_star_internal.staff_review_requests_per_author() THEN
    RAISE EXCEPTION 'STAFF_REVIEW_AUTHOR_LIMIT'; END IF;
  IF (SELECT count(*) FROM platform.staff_customize_review_requests r WHERE r.tenant_id=t
      AND north_star_internal.staff_review_request_open(r)) >= north_star_internal.staff_review_requests_per_tenant() THEN
    RAISE EXCEPTION 'STAFF_REVIEW_TENANT_LIMIT'; END IF;
  -- STAFF-APPROVAL-MERGE-1 (review N7): a prepared review that lapsed
  -- undecided is closed as expired before it is sent again.
  UPDATE platform.staff_customize_review_requests r SET status='EXPIRED',updated_at=clock_timestamp()
    WHERE (r.tenant_id,r.environment_id,r.patch_id)=(t,e,k.patch_id) AND r.status='PREPARED'
      AND north_star_internal.staff_review_request_spent(r);
  INSERT INTO platform.staff_customize_review_requests(tenant_id,environment_id,patch_id,principal_id,session_family_id,
    expected_pointer_id,expected_release_id,expected_fence,candidate_release_id)
    VALUES (t,e,k.patch_id,s.principal_id,s.family_id,live.pointer_id,live.release_id,live.fence,k.resulting_release_id)
    RETURNING request_id INTO made;
  -- Ruling 5 and review R4: a fixed channel and an empty payload; only a hint.
  PERFORM pg_notify('northstar_staff_review_requests','');
  RETURN made; END $$;

-- The author's own latest request for a patch; nothing about anyone else's.
CREATE FUNCTION platform.staff_review_request_status(t uuid,e uuid,handle bytea,requested uuid)
RETURNS TABLE (status text,refusal_code text,requested_at timestamptz,reviewer_available boolean,refusal_detail text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; BEGIN
  s := north_star_internal.staff_review_session(t,e,handle,false);
  RETURN QUERY SELECT
    -- Review M2: not picked up in 15 minutes reads as such, worker or not.
    CASE WHEN north_star_internal.staff_review_request_unattended(r) THEN 'UNATTENDED'
      WHEN r.status='PREPARED' AND EXISTS (SELECT FROM platform.release_approvals a
        WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,r.preparation_id)) THEN 'APPROVED'
      WHEN r.status='PREPARED' AND NOT north_star_internal.staff_review_request_open(r) THEN 'EXPIRED'
      ELSE r.status END,
    r.refusal_code,r.requested_at,
    -- Ruling 7: another active person who may decide environment-wide reviews.
    EXISTS (SELECT FROM platform.staff_accounts a
      JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,principal_id)
      JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
      WHERE (a.tenant_id,a.environment_id)=(t,e) AND a.status='active' AND a.principal_id<>s.principal_id
        AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND m.legal_entity_id IS NULL
        AND (SELECT v.eligible FROM platform.release_approver_eligibility_events v
             WHERE v.tenant_id=t AND v.principal_id=a.principal_id ORDER BY v.policy_version DESC LIMIT 1) IS TRUE
        AND NOT EXISTS (SELECT FROM platform.workflow_definitions w WHERE w.tenant_id=t AND w.automation_principal_id=a.principal_id)
        AND NOT platform.is_ai_employee(t,e,a.principal_id)),
    r.refusal_detail
  FROM platform.staff_customize_review_requests r
  WHERE (r.tenant_id,r.environment_id,r.patch_id,r.principal_id)=(t,e,requested,s.principal_id)
  ORDER BY r.requested_at DESC,r.request_id LIMIT 1; END $$;

-- Withdraw one's own request before anyone decided it. The worker releases any
-- storage it staged; a withdrawn review is never offered on Decisions.
CREATE FUNCTION platform.staff_withdraw_review_request(t uuid,e uuid,handle bytea,requested uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; changed integer; BEGIN
  s := north_star_internal.staff_review_session(t,e,handle,true);
  -- STAFF-APPROVAL-MERGE-1 (review N2): the request rows are locked first, as
  -- the approval trigger locks them; "still open" is then read after any
  -- approval that held the lock has committed, so both cannot commit.
  PERFORM 1 FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.patch_id,r.principal_id)=(t,e,requested,s.principal_id)
    ORDER BY r.request_id FOR UPDATE;
  UPDATE platform.staff_customize_review_requests r SET status='WITHDRAWN',claim_token=NULL,updated_at=clock_timestamp()
    WHERE (r.tenant_id,r.environment_id,r.patch_id,r.principal_id)=(t,e,requested,s.principal_id)
      AND north_star_internal.staff_review_request_open(r);
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed>0 THEN PERFORM pg_notify('northstar_staff_review_requests',''); END IF;
  RETURN changed>0; END $$;

-- Review P1: the role composer's narrowing preview, counts only, for a session
-- that holds environment-wide Customize author (the same counts the admin read
-- gave; they span every company of the environment, as that grant does).
CREATE FUNCTION platform.staff_role_holder_losses(t uuid,e uuid,handle bytea,role text,kept text[])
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
     AND g.permission_id NOT LIKE 'northstar.runtime:%'
     AND NOT (g.permission_id=ANY(kept))
   GROUP BY GROUPING SETS ((g.permission_id),())
   ORDER BY g.permission_id COLLATE "C" NULLS FIRST; END $$;

-- The worker's functions (verifier login only; review R1: never runtime).
-- Claim: expire what is too old, give a dead claim back, then claim a few.
CREATE FUNCTION platform.staff_claim_review_requests(t uuid,e uuid,most integer)
RETURNS TABLE (request_id uuid,patch_id uuid,principal_id uuid,expected_pointer_id uuid,
  expected_release_id uuid,expected_fence bigint,claim_token uuid,admitted boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  UPDATE platform.staff_customize_review_requests r SET status='EXPIRED',claim_token=NULL,updated_at=clock_timestamp()
    WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.status IN ('REQUESTED','PREPARING')
      AND r.requested_at <= clock_timestamp() - interval '15 minutes';
  UPDATE platform.staff_customize_review_requests r SET claim_token=NULL,updated_at=clock_timestamp(),
      status=CASE WHEN r.attempts>=3 THEN 'REFUSED' ELSE 'REQUESTED' END,
      refusal_code=CASE WHEN r.attempts>=3 THEN 'INTERNAL' END
    WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.status='PREPARING'
      AND r.claimed_at <= clock_timestamp() - interval '5 minutes';
  RETURN QUERY UPDATE platform.staff_customize_review_requests r
    SET status='PREPARING',claim_token=gen_random_uuid(),claimed_at=clock_timestamp(),
      attempts=r.attempts+1,updated_at=clock_timestamp()
    FROM (SELECT q.request_id FROM platform.staff_customize_review_requests q
      WHERE (q.tenant_id,q.environment_id)=(t,e) AND q.status='REQUESTED'
        -- STAFF-APPROVAL-MERGE-1 (review B1): a claim given back with storage
        -- still staged waits until the sweep has retired that storage.
        AND (q.generation_id IS NULL OR q.generation_released)
      ORDER BY q.requested_at,q.request_id LIMIT least(greatest(most,0),4) FOR UPDATE SKIP LOCKED) pick
    WHERE r.request_id=pick.request_id
    RETURNING r.request_id,r.patch_id,r.principal_id,r.expected_pointer_id,r.expected_release_id,r.expected_fence,r.claim_token,
      EXISTS (SELECT FROM platform.staff_customize_review_requests o
        WHERE (o.tenant_id,o.environment_id,o.candidate_release_id)=(r.tenant_id,r.environment_id,r.candidate_release_id)
          AND o.candidate_admitted); END $$;

-- A refusal (closed code) or a retry, by the pass that holds the claim.
-- STAFF-APPROVAL-MERGE-1 (review N4): WAIT gives the claim back without
-- spending an attempt (a waiting swap, a held lock); the 15-minute request
-- age still bounds it.
-- Review M3: a retry may name the refusal no closed code covers (detail).
CREATE FUNCTION platform.staff_mark_review_request(t uuid,e uuid,requested uuid,token uuid,outcome text,
  detail text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE marked text; BEGIN
  IF outcome='WAIT' THEN
    UPDATE platform.staff_customize_review_requests r SET claim_token=NULL,updated_at=clock_timestamp(),
        status='REQUESTED',attempts=greatest(r.attempts-1,0)
      WHERE (r.tenant_id,r.environment_id,r.request_id,r.claim_token)=(t,e,requested,token) AND r.status='PREPARING'
      RETURNING r.status INTO marked;
    RETURN marked; END IF;
  UPDATE platform.staff_customize_review_requests r SET claim_token=NULL,updated_at=clock_timestamp(),
      status=CASE WHEN outcome='RETRY' AND r.attempts<3 THEN 'REQUESTED' ELSE 'REFUSED' END,
      refusal_code=CASE WHEN outcome='RETRY' AND r.attempts<3 THEN NULL WHEN outcome='RETRY' THEN 'INTERNAL' ELSE outcome END,
      refusal_detail=CASE WHEN outcome='RETRY' THEN detail END
    WHERE (r.tenant_id,r.environment_id,r.request_id,r.claim_token)=(t,e,requested,token) AND r.status='PREPARING'
    RETURNING coalesce(r.refusal_code,r.status) INTO marked;
  RETURN marked; END $$;

-- Recorded before the materializer stages storage (review R5, orphan storage).
CREATE FUNCTION platform.staff_record_review_generation(t uuid,e uuid,requested uuid,token uuid,generation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE changed integer; BEGIN
  UPDATE platform.staff_customize_review_requests r SET generation_id=generation,generation_released=false,
      updated_at=clock_timestamp()
    WHERE (r.tenant_id,r.environment_id,r.request_id,r.claim_token)=(t,e,requested,token) AND r.status='PREPARING'
      AND (r.generation_id IS NULL OR r.generation_released);
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed=1; END $$;

-- Review R6: the worker verified and admitted this request's candidate itself.
CREATE FUNCTION platform.staff_record_review_admission(t uuid,e uuid,requested uuid,token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE changed integer; BEGIN
  UPDATE platform.staff_customize_review_requests r SET candidate_admitted=true,updated_at=clock_timestamp()
    WHERE (r.tenant_id,r.environment_id,r.request_id,r.claim_token)=(t,e,requested,token) AND r.status='PREPARING';
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed=1; END $$;

-- Storage a pass staged for a request that will never use it.
CREATE FUNCTION platform.staff_review_generations_to_release(t uuid,e uuid)
RETURNS TABLE (request_id uuid,generation_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.request_id,r.generation_id FROM platform.staff_customize_review_requests r
   WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.generation_id IS NOT NULL AND NOT r.generation_released
     AND north_star_internal.staff_review_request_spent(r)
   ORDER BY r.updated_at,r.request_id LIMIT 16
$$;
-- STAFF-APPROVAL-MERGE-1 (review N3): released only once the generation is
-- gone or terminal; a retire that matched nothing live is not trusted.
CREATE FUNCTION platform.staff_review_generation_released(t uuid,e uuid,requested uuid,generation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE changed integer; BEGIN
  UPDATE platform.staff_customize_review_requests r SET generation_released=true,updated_at=clock_timestamp()
   WHERE (r.tenant_id,r.environment_id,r.request_id,r.generation_id)=(t,e,requested,generation)
     AND north_star_internal.staff_review_request_spent(r)
     AND NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
       WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation)
         AND g.state NOT IN ('EXPIRED','FAILED','SWAPPED'));
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed=1; END $$;

-- STAFF-APPROVAL-MERGE-1 (review B1, orchestrator ruling 2): the inserting
-- function's own refusal checks, in one place. The inserter asks them with
-- the rows the worker built (and raises on rows that do not match); the
-- worker's pre-check asks them with no rows, before it stages storage, so a
-- refusal known then leaves no storage behind. Owner-only.
CREATE FUNCTION north_star_internal.staff_review_refusal(t uuid,e uuid,q platform.staff_customize_review_requests,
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
              AND g.permission_id=selected.permission_id)))
      THEN refusal := 'ROLE_NOT_DELEGABLE';
    -- Storage is shared by every target of a live generation: one staged review at a time.
    -- Before staging (no rows yet) a storage change asks it of every plan.
    ELSIF (rc.generation_id IS NOT NULL OR (receipt IS NULL AND coalesce(storage,false))) AND EXISTS (SELECT FROM north_star_internal.module_storage_generations g
        WHERE (g.tenant_id,g.environment_id,g.source_release_id)=(t,e,live.release_id)
          AND g.generation_id IS DISTINCT FROM rc.generation_id AND g.state IN ('PREPARED','IN_ATTEMPT','RECONCILING','READY_TO_SWAP')
          AND (g.state<>'PREPARED' OR g.expires_at>clock_timestamp()))
      THEN refusal := 'ANOTHER_REVIEW_PENDING'; END IF; END IF;
  RETURN refusal; END $$;

-- Review R1 and R3: the one way a staff review becomes visible to reviewers.
-- Inside this transaction, under the policy epoch lock: the claim is current and
-- young, the author's account is active, the session family that asked is not
-- revoked (idle expiry alone does not cancel; ruling 3), the author holds
-- Customize author now, the patch is the author's and the only one for its
-- candidate, the live pointer is the request's base, a composed role is still
-- delegable by its author, and the rows the worker built name exactly this
-- request's base, candidate and staged storage. The patch id is set here.
CREATE FUNCTION platform.staff_insert_review_preparation(t uuid,e uuid,requested uuid,token uuid,
  receipt jsonb,preparation jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE q platform.staff_customize_review_requests; k platform.customization_patches;
  live platform.active_release_pointers; rc platform.transition_preparation_receipts;
  pr platform.release_activation_preparations; refusal text; author uuid; columns text; BEGIN
  SELECT * INTO q FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.request_id)=(t,e,requested) FOR UPDATE;
  IF NOT FOUND OR q.status<>'PREPARING' OR q.claim_token IS DISTINCT FROM token THEN RETURN 'UNCLAIMED'; END IF;
  author := q.principal_id;
  PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
    set_config('north_star.principal_id',author::text,true);
  PERFORM platform.lock_current_policy_epoch(t,e);
  IF q.requested_at <= clock_timestamp() - interval '15 minutes' THEN
    UPDATE platform.staff_customize_review_requests r SET status='EXPIRED',claim_token=NULL,updated_at=clock_timestamp()
      WHERE r.request_id=q.request_id;
    RETURN 'EXPIRED'; END IF;
  PERFORM 1 FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,author)
    AND a.status='active' FOR SHARE;
  SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e FOR SHARE;
  -- Review B1: the checks the worker's pre-check also asked before staging.
  refusal := north_star_internal.staff_review_refusal(t,e,q,receipt,preparation,NULL);
  pr := jsonb_populate_record(NULL::platform.release_activation_preparations,preparation);
  IF refusal IS NOT NULL THEN
    UPDATE platform.staff_customize_review_requests r SET status='REFUSED',refusal_code=refusal,claim_token=NULL,
      updated_at=clock_timestamp() WHERE r.request_id=q.request_id;
    RETURN refusal; END IF;
  receipt := (receipt - 'created_at') || jsonb_build_object('tenant_id',t,'environment_id',e);
  preparation := (preparation - 'created_at') || jsonb_build_object('tenant_id',t,'environment_id',e,
    'staff_review_patch_id',q.patch_id);
  SELECT string_agg(quote_ident(key),',' ORDER BY key) INTO columns FROM jsonb_object_keys(receipt) key;
  EXECUTE format('INSERT INTO platform.transition_preparation_receipts (%s) SELECT %s FROM '
    'jsonb_populate_record(NULL::platform.transition_preparation_receipts,$1)',columns,columns) USING receipt;
  SELECT string_agg(quote_ident(key),',' ORDER BY key) INTO columns FROM jsonb_object_keys(preparation) key;
  EXECUTE format('INSERT INTO platform.release_activation_preparations (%s) SELECT %s FROM '
    'jsonb_populate_record(NULL::platform.release_activation_preparations,$1)',columns,columns) USING preparation;
  UPDATE platform.staff_customize_review_requests r SET status='PREPARED',preparation_id=pr.preparation_id,
    claim_token=NULL,updated_at=clock_timestamp() WHERE r.request_id=q.request_id;
  RETURN 'PREPARED'; END $$;

-- STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review B2): the result-set digest the
-- staff worker produced for a candidate, recorded before it persists the
-- evidence. The runtime login can write evidence and admission rows; it can
-- neither read nor write this table, so stored evidence the worker finds is
-- its own only when this digest matches it. Requested reviews and staged
-- upgrades share it.
CREATE TABLE platform.staff_worker_evidence_witness (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  release_id uuid NOT NULL,
  result_set_digest text NOT NULL CHECK (result_set_digest ~ '^[0-9a-f]{64}$'),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,release_id),
  FOREIGN KEY (tenant_id,environment_id,release_id) REFERENCES platform.tenant_releases
);
ALTER TABLE platform.staff_worker_evidence_witness ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform.staff_worker_evidence_witness FROM PUBLIC,north_star_runtime,
  north_star_identity,north_star_activation_verifier,north_star_module_runtime,north_star_module_materializer;
-- Recorded only while no evidence exists for the release (the worker is about
-- to persist the evidence it just produced); a later run replaces it.
CREATE FUNCTION platform.staff_record_evidence_witness(t uuid,e uuid,release uuid,digest text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.release_verification_evidence v JOIN platform.tenant_releases r
      ON (r.tenant_id,r.environment_id,r.verification_evidence_id)=(v.tenant_id,v.environment_id,v.verification_evidence_id)
    WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,release)) THEN
    RAISE EXCEPTION 'STAFF_EVIDENCE_ALREADY_STORED'; END IF;
  INSERT INTO platform.staff_worker_evidence_witness(tenant_id,environment_id,release_id,result_set_digest)
    VALUES (t,e,release,digest)
    ON CONFLICT (tenant_id,environment_id,release_id) DO UPDATE
      SET result_set_digest=EXCLUDED.result_set_digest,recorded_at=clock_timestamp(); END $$;
CREATE FUNCTION platform.staff_evidence_witness(t uuid,e uuid,release uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT w.result_set_digest FROM platform.staff_worker_evidence_witness w
   WHERE (w.tenant_id,w.environment_id,w.release_id)=(t,e,release)
$$;

-- STAFF-APPROVAL-MERGE-1 (review B1, orchestrator ruling 2): the upgrade
-- inserter's refusals, in one place: the upgrade exists, its source is live,
-- it is not staged on this pointer and fence yet, and (for a storage plan) no
-- other plan is staged or in flight. Owner-only.
CREATE FUNCTION north_star_internal.staff_upgrade_refusal(t uuid,e uuid,upgrade uuid,storage boolean,own_generation uuid)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE u platform.customization_upgrades; live platform.active_release_pointers; BEGIN
  SELECT * INTO u FROM platform.customization_upgrades c WHERE (c.tenant_id,c.environment_id,c.upgrade_id)=(t,e,upgrade);
  IF NOT FOUND THEN RETURN 'STAFF_UPGRADE_UNAVAILABLE'; END IF;
  SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e;
  IF NOT FOUND OR live.release_id IS DISTINCT FROM u.source_release_id OR u.candidate_release_id=live.release_id
    THEN RETURN 'STAFF_UPGRADE_STALE'; END IF;
  IF EXISTS (SELECT FROM platform.release_activation_preparations p
      WHERE (p.tenant_id,p.environment_id,p.expected_pointer_id,p.expected_fence,p.expected_release_id,p.target_release_id)
        =(t,e,live.pointer_id,live.fence,live.release_id,u.candidate_release_id) AND p.reviewed_diff IS NOT NULL)
    THEN RETURN 'STAFF_UPGRADE_ALREADY_STAGED'; END IF;
  IF coalesce(storage,false) AND EXISTS (SELECT FROM north_star_internal.module_storage_generations g
      WHERE (g.tenant_id,g.environment_id,g.source_release_id)=(t,e,live.release_id)
        AND g.generation_id IS DISTINCT FROM own_generation AND g.state IN ('PREPARED','IN_ATTEMPT','RECONCILING','READY_TO_SWAP')
        AND (g.state<>'PREPARED' OR g.expires_at>clock_timestamp()))
    THEN RETURN 'STAFF_UPGRADE_ANOTHER_REVIEW_PENDING'; END IF;
  RETURN NULL; END $$;

-- STAFF-APPROVAL-MERGE-1 (review B1, orchestrator ruling 2): the worker's
-- one pre-check, asked before it stages storage, for a requested review (its
-- claim) or a drafted upgrade: the inserting functions' own refusal checks,
-- without rows. A refusal it returns is recorded with nothing staged. It
-- writes nothing; the inserters keep every check. Verifier login only.
CREATE FUNCTION platform.staff_preparation_refusal(t uuid,e uuid,requested uuid,token uuid,upgrade uuid,storage boolean)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE q platform.staff_customize_review_requests; BEGIN
  IF (requested IS NULL) = (upgrade IS NULL) THEN RAISE EXCEPTION 'STAFF_PRECHECK_SUBJECT'; END IF;
  IF upgrade IS NOT NULL THEN RETURN north_star_internal.staff_upgrade_refusal(t,e,upgrade,storage,NULL); END IF;
  SELECT * INTO q FROM platform.staff_customize_review_requests r WHERE (r.tenant_id,r.environment_id,r.request_id)=(t,e,requested);
  IF NOT FOUND OR q.status<>'PREPARING' OR q.claim_token IS DISTINCT FROM token THEN RETURN 'UNCLAIMED'; END IF;
  IF q.requested_at <= clock_timestamp() - interval '15 minutes' THEN RETURN 'EXPIRED'; END IF;
  RETURN north_star_internal.staff_review_refusal(t,e,q,NULL,NULL,storage); END $$;

-- STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review I1, orchestrator ruling 3):
-- the one way a drafted platform upgrade becomes visible to reviewers in
-- pilot, where the runtime login holds no INSERT on preparations (above). Only
-- the staff worker's verifier login may call it. The same re-checks as the
-- staff inserter, where they apply to an upgrade: the upgrade row exists and
-- the candidate is its own; its source is the live release (the base is
-- live); the rows name exactly the live pointer, that candidate and this
-- worker's staged storage; the candidate was admitted; one staged decision
-- per upgrade, pointer and fence; one staged storage plan at a time. The
-- staff review patch id is forced NULL: an upgrade is never a single-patch
-- staff review.
CREATE FUNCTION platform.staff_insert_upgrade_preparation(t uuid,e uuid,upgrade uuid,
  receipt jsonb,preparation jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE u platform.customization_upgrades; live platform.active_release_pointers;
  rc platform.transition_preparation_receipts; pr platform.release_activation_preparations; columns text;
  refusal text; BEGIN
  PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true);
  SELECT * INTO u FROM platform.customization_upgrades c WHERE (c.tenant_id,c.environment_id,c.upgrade_id)=(t,e,upgrade);
  IF NOT FOUND THEN RAISE EXCEPTION 'STAFF_UPGRADE_UNAVAILABLE'; END IF;
  SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e FOR SHARE;
  IF NOT FOUND OR live.release_id IS DISTINCT FROM u.source_release_id OR u.candidate_release_id=live.release_id
    THEN RAISE EXCEPTION 'STAFF_UPGRADE_STALE'; END IF;
  rc := jsonb_populate_record(NULL::platform.transition_preparation_receipts,receipt);
  pr := jsonb_populate_record(NULL::platform.release_activation_preparations,preparation);
  IF (pr.tenant_id,pr.environment_id,rc.tenant_id,rc.environment_id) IS DISTINCT FROM (t,e,t,e)
    OR (pr.expected_pointer_id,pr.expected_release_id,pr.expected_fence,pr.target_release_id)
      IS DISTINCT FROM (live.pointer_id,live.release_id,live.fence,u.candidate_release_id)
    OR rc.target_release_id IS DISTINCT FROM u.candidate_release_id OR rc.source_release_id IS DISTINCT FROM live.release_id
    OR pr.transition_preparation_receipt_id IS DISTINCT FROM rc.receipt_id OR pr.reviewed_diff IS NULL
    OR pr.diff_binding_kind IS DISTINCT FROM 'RELEASE_DIFF'
    OR NOT EXISTS (SELECT FROM platform.tenant_release_admissions m
      WHERE (m.tenant_id,m.environment_id,m.release_id)=(t,e,u.candidate_release_id))
    -- Review L1: the evidence the preparation names is the worker's own.
    OR encode(pr.verification_evidence_digest,'hex') IS DISTINCT FROM (SELECT w.result_set_digest
      FROM platform.staff_worker_evidence_witness w WHERE (w.tenant_id,w.environment_id,w.release_id)=(t,e,u.candidate_release_id))
    OR (rc.generation_id IS NULL) IS DISTINCT FROM (pr.transition_plan_digest IS NULL)
    OR (rc.generation_id IS NOT NULL AND NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
        WHERE (g.tenant_id,g.environment_id,g.generation_id,g.preparation_id,g.target_release_id,g.source_release_id)
          =(t,e,rc.generation_id,pr.preparation_id,u.candidate_release_id,live.release_id)
          AND g.state='PREPARED' AND g.expires_at>clock_timestamp()))
    THEN RAISE EXCEPTION 'STAFF_REVIEW_ROWS_MISMATCH'; END IF;
  -- Review B1: one staged decision per upgrade, pointer and fence, and one
  -- staged storage plan at a time; the worker's pre-check asked the same
  -- before it staged.
  refusal := north_star_internal.staff_upgrade_refusal(t,e,upgrade,rc.generation_id IS NOT NULL,rc.generation_id);
  IF refusal IS NOT NULL THEN RAISE EXCEPTION '%',refusal; END IF;
  receipt := (receipt - 'created_at') || jsonb_build_object('tenant_id',t,'environment_id',e);
  preparation := (preparation - 'created_at' - 'staff_review_patch_id') || jsonb_build_object('tenant_id',t,'environment_id',e);
  SELECT string_agg(quote_ident(key),',' ORDER BY key) INTO columns FROM jsonb_object_keys(receipt) key;
  EXECUTE format('INSERT INTO platform.transition_preparation_receipts (%s) SELECT %s FROM '
    'jsonb_populate_record(NULL::platform.transition_preparation_receipts,$1)',columns,columns) USING receipt;
  SELECT string_agg(quote_ident(key),',' ORDER BY key) INTO columns FROM jsonb_object_keys(preparation) key;
  EXECUTE format('INSERT INTO platform.release_activation_preparations (%s) SELECT %s FROM '
    'jsonb_populate_record(NULL::platform.release_activation_preparations,$1)',columns,columns) USING preparation;
  RETURN pr.preparation_id; END $$;

-- STAFF-APPROVAL-MERGE-1 (review N2): 0163's approval claim, with the request
-- rows that name the preparation locked before the terms are read, as a
-- withdraw locks them before it decides. Everything else is 0163's body.
CREATE OR REPLACE FUNCTION north_star_internal.staff_review_claim() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  NEW.staff_review_target := NULL;
  IF EXISTS (SELECT FROM platform.release_activation_preparations p
    WHERE (p.tenant_id,p.environment_id,p.preparation_id)=(NEW.tenant_id,NEW.environment_id,NEW.preparation_id)
      AND p.staff_review_patch_id IS NOT NULL) THEN
    PERFORM 1 FROM platform.staff_customize_review_requests w
      WHERE (w.tenant_id,w.environment_id,w.preparation_id)=(NEW.tenant_id,NEW.environment_id,NEW.preparation_id)
      ORDER BY w.request_id FOR UPDATE;
    IF NEW.staff_proof_id IS NULL OR north_star_internal.staff_release_terms(
      NEW.tenant_id,NEW.environment_id,NEW.preparation_id,'customize') IS NULL THEN
      RAISE EXCEPTION 'staff review is no longer pending' USING ERRCODE='23514'; END IF;
    NEW.staff_review_target := NEW.preparation_id; END IF;
  RETURN NEW; END $$;

REVOKE ALL ON FUNCTION north_star_internal.staff_review_requests_per_author(),
  north_star_internal.staff_review_requests_per_tenant(),
  north_star_internal.staff_review_request_open(platform.staff_customize_review_requests),
  north_star_internal.staff_review_request_spent(platform.staff_customize_review_requests),
  north_star_internal.staff_review_candidate_offered(uuid,uuid,uuid,uuid),
  platform.staff_insert_upgrade_preparation(uuid,uuid,uuid,jsonb,jsonb),
  platform.staff_record_evidence_witness(uuid,uuid,uuid,text),
  platform.staff_evidence_witness(uuid,uuid,uuid),
  north_star_internal.staff_review_request_unattended(platform.staff_customize_review_requests),
  north_star_internal.staff_review_refusal(uuid,uuid,platform.staff_customize_review_requests,jsonb,jsonb,boolean),
  north_star_internal.staff_upgrade_refusal(uuid,uuid,uuid,boolean,uuid),
  platform.staff_preparation_refusal(uuid,uuid,uuid,uuid,uuid,boolean),
  north_star_internal.staff_holds_customize_author(uuid,uuid,uuid),
  north_star_internal.staff_review_session(uuid,uuid,bytea,boolean),
  platform.staff_request_customize_review(uuid,uuid,bytea,uuid,uuid,uuid,bigint),
  platform.staff_review_request_status(uuid,uuid,bytea,uuid),
  platform.staff_withdraw_review_request(uuid,uuid,bytea,uuid),
  platform.staff_role_holder_losses(uuid,uuid,bytea,text,text[]),
  platform.staff_claim_review_requests(uuid,uuid,integer),
  platform.staff_mark_review_request(uuid,uuid,uuid,uuid,text,text),
  platform.staff_record_review_generation(uuid,uuid,uuid,uuid,uuid),
  platform.staff_record_review_admission(uuid,uuid,uuid,uuid),
  platform.staff_review_generations_to_release(uuid,uuid),
  platform.staff_review_generation_released(uuid,uuid,uuid,uuid),
  platform.staff_insert_review_preparation(uuid,uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_request_customize_review(uuid,uuid,bytea,uuid,uuid,uuid,bigint),
  platform.staff_review_request_status(uuid,uuid,bytea,uuid),
  platform.staff_withdraw_review_request(uuid,uuid,bytea,uuid),
  platform.staff_role_holder_losses(uuid,uuid,bytea,text,text[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.staff_claim_review_requests(uuid,uuid,integer),
  platform.staff_mark_review_request(uuid,uuid,uuid,uuid,text,text),
  platform.staff_record_review_generation(uuid,uuid,uuid,uuid,uuid),
  platform.staff_record_review_admission(uuid,uuid,uuid,uuid),
  platform.staff_review_generations_to_release(uuid,uuid),
  platform.staff_review_generation_released(uuid,uuid,uuid,uuid),
  platform.staff_insert_review_preparation(uuid,uuid,uuid,uuid,jsonb,jsonb),
  platform.staff_insert_upgrade_preparation(uuid,uuid,uuid,jsonb,jsonb),
  platform.staff_preparation_refusal(uuid,uuid,uuid,uuid,uuid,boolean),
  platform.staff_record_evidence_witness(uuid,uuid,uuid,text),
  platform.staff_evidence_witness(uuid,uuid,uuid) TO north_star_activation_verifier;

-- Review R1: in pilot the runtime login loses INSERT on preparations and their
-- receipts. The latest body of the store writers is 0058's; this replaces it
-- with that body plus the one revoke, then re-applies the current mode.
CREATE OR REPLACE FUNCTION north_star_internal.staff_configure_store_writers(store_mode text) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ DECLARE
  kernel_table regclass; policy_name name; BEGIN
  IF store_mode IS DISTINCT FROM 'pilot' THEN RETURN; END IF;
  REVOKE INSERT ON platform.release_approvals,platform.release_activation_attempts,platform.release_activation_phase_receipts,
    platform.release_activation_history,platform.release_activation_swap_receipts,platform.release_activation_attempt_outcomes,
    platform.release_activation_outbox,platform.release_activation_verification_receipts,platform.release_activation_reconciliation_starts,
    platform.release_activation_reconciliation_alarms,platform.customization_patches FROM north_star_runtime;
  -- STAFF-DRAFTS-1 (review R1): only the staff worker makes a change visible to
  -- reviewers, through platform.staff_insert_review_preparation. The ERP login
  -- can no longer write a preparation, or its receipt, under a diff it chose.
  REVOKE INSERT ON platform.release_activation_preparations,platform.transition_preparation_receipts FROM north_star_runtime;
  REVOKE UPDATE ON platform.active_release_pointers FROM north_star_runtime;
  REVOKE EXECUTE ON FUNCTION platform.workflow_decide_approval(uuid,integer,bigint,text,text) FROM north_star_runtime;
  GRANT INSERT ON platform.release_approvals,platform.release_activation_attempts,platform.release_activation_phase_receipts,
    platform.release_activation_history,platform.release_activation_swap_receipts,platform.release_activation_attempt_outcomes,
    platform.release_activation_outbox,platform.release_activation_verification_receipts,platform.release_activation_reconciliation_starts,
    platform.release_activation_reconciliation_alarms TO north_star_activation_verifier;
  GRANT UPDATE (release_id,fence) ON platform.active_release_pointers TO north_star_activation_verifier;
  -- Activation uses the existing tenant and environment policies on these kernel
  -- records. Sharing their predicates preserves the scope on retries and recovery.
  FOREACH kernel_table IN ARRAY ARRAY[
    'north_star_internal.module_storage_catalog_receipts','north_star_internal.module_storage_generations',
    'platform.active_release_pointers','platform.app_package_revisions','platform.fresh_tenant_install_evidence',
    'platform.fresh_tenant_intermediate_release_admissions','platform.release_activation_attempt_outcomes',
    'platform.release_activation_attempts','platform.release_activation_authority_epochs','platform.release_activation_control_events',
    'platform.release_activation_history','platform.release_activation_outbox','platform.release_activation_phase_receipts',
    'platform.release_activation_preparations','platform.release_activation_reconciliation_alarms',
    'platform.release_activation_reconciliation_starts','platform.release_activation_swap_receipts',
    'platform.release_activation_verification_receipts','platform.release_approvals','platform.release_approver_eligibility_events',
    'platform.release_executor_authority_events','platform.tenant_release_admissions','platform.tenant_releases',
    'platform.transition_preparation_receipts']::regclass[] LOOP
    EXECUTE format('GRANT SELECT ON %s TO north_star_activation_verifier',kernel_table);
    FOR policy_name IN SELECT polname FROM pg_policy WHERE polrelid=kernel_table
      AND polroles=ARRAY['north_star_runtime'::regrole::oid]
      AND (polcmd='r' OR (polcmd='a' AND has_table_privilege('north_star_activation_verifier',kernel_table,'INSERT'))
           OR (polcmd='w' AND has_any_column_privilege('north_star_activation_verifier',kernel_table,'UPDATE'))) LOOP
      EXECUTE format('ALTER POLICY %I ON %s TO north_star_runtime,north_star_activation_verifier',policy_name,kernel_table); END LOOP; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_configure_store_writers(text) FROM PUBLIC;
SELECT north_star_internal.staff_configure_store_writers((SELECT mode FROM north_star_internal.staff_store_mode));

-- A withdrawn review leaves Decisions. Everything else is 0195's body.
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
        -- ROLE-PUBLISH-SIGNED-1: a composed staff role whose release has no
        -- storage transition has no generation to keep fresh. Its preparation
        -- names no plan, no generation was ever staged for it, and it stays
        -- reviewable within the same window as a prepared generation. No other
        -- patch kind is admitted without prepared storage.
        OR (x.terms->0->'change'->>'kind'='saveStaffRole'
          AND p.transition_plan_digest IS NULL
          AND NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
            WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(t,e,target))
          AND p.created_at > clock_timestamp() - interval '23 hours'))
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
    AND ((kind='customize')=(x.terms IS NOT NULL OR u.upgrade_id IS NOT NULL))
$$;
