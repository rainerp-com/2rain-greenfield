-- STORAGE-ON-1 (review BATCH-250C round 3, section 6 item 3, N3, N4).
--
-- Item 3, platform upgrades. A failed upgrade's storage plan kept the company's
-- every staff storage review at ANOTHER_REVIEW_PENDING for ever, and a lapsed
-- one stayed a live root for ever. An upgrade's preparation admits another
-- approval while the live fence is the one it names, so it can still go live
-- after a failure (after its storage was finished, READY_TO_SWAP, only under
-- the approval that finished it). Hence two rules:
--   * it is settled (EXPIRED) only once the live fence has moved past it: the
--     switch compares that fence and no approval can name it again. Never one
--     that is live, was ever live, switched or may have switched;
--   * until then a failed one stops blocking: it counts as waiting only while
--     one of its approvals can still run, or it may have switched. Its own next
--     approval still works; the materializer keeps its tables as they are.
-- N3: an approved change without storage that can never go live is told to its
-- owner and author as one with storage is (0219).
-- N4: the settle leaves a generation whose storage steps are running.
--
-- No grant changes: every replaced function keeps its signature and grants, and
-- the new ones are internal (revoked from PUBLIC, granted to nobody).

-- A platform upgrade's preparation (never a single-patch staff review).
CREATE FUNCTION north_star_internal.staff_upgrade_plan_preparation(p platform.release_activation_preparations)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT p.staff_review_patch_id IS NULL AND EXISTS (SELECT FROM platform.customization_upgrades u
    WHERE (u.tenant_id,u.environment_id,u.source_release_id,u.candidate_release_id)
      =(p.tenant_id,p.environment_id,p.expected_release_id,p.target_release_id))
$$;

-- One of the attempt's records says it switched, or that it may have.
CREATE FUNCTION north_star_internal.staff_attempt_may_have_switched(a platform.release_approvals)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.release_activation_swap_receipts s
      WHERE s.activation_attempt_id=a.activation_attempt_id)
    OR EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
      WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id)
        AND o.pointer_outcome NOT IN ('NOT_ATTEMPTED','NOT_SWAPPED'))
$$;

-- The release is live, or the history says it was or may have been.
CREATE FUNCTION north_star_internal.staff_release_ever_live(t uuid,e uuid,release uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.active_release_pointers ptr
      WHERE (ptr.tenant_id,ptr.environment_id,ptr.release_id)=(t,e,release))
    OR EXISTS (SELECT FROM platform.release_activation_history h
      WHERE (h.tenant_id,h.environment_id)=(t,e) AND release IN (h.to_release_id,h.from_release_id)
        AND h.pointer_outcome IN ('SWAPPED','SWAPPED_THEN_SUPERSEDED','AMBIGUOUS'))
$$;

-- An upgrade's storage plan the live fence has moved past.
CREATE FUNCTION north_star_internal.staff_upgrade_never_goes_live(g north_star_internal.module_storage_generations)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.state IN ('PREPARED','IN_ATTEMPT','RECONCILING','READY_TO_SWAP')
    AND EXISTS (SELECT FROM platform.release_activation_preparations p
      WHERE (p.tenant_id,p.environment_id,p.preparation_id)=(g.tenant_id,g.environment_id,g.preparation_id)
        AND north_star_internal.staff_upgrade_plan_preparation(p)
        AND EXISTS (SELECT FROM platform.active_release_pointers ptr
          WHERE (ptr.tenant_id,ptr.environment_id,ptr.pointer_id)=(p.tenant_id,p.environment_id,p.expected_pointer_id)
            AND ptr.fence>p.expected_fence)
        AND NOT EXISTS (SELECT FROM platform.release_approvals a
          WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(p.tenant_id,p.environment_id,p.preparation_id)
            AND north_star_internal.staff_attempt_may_have_switched(a)))
    AND NOT north_star_internal.staff_release_ever_live(g.tenant_id,g.environment_id,g.target_release_id)
$$;

-- Whether another storage plan of this company has to wait for this one.
CREATE FUNCTION north_star_internal.staff_storage_plan_waits(g north_star_internal.module_storage_generations)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN g.state='PREPARED' THEN g.expires_at>clock_timestamp()
    ELSE g.state IN ('IN_ATTEMPT','RECONCILING','READY_TO_SWAP')
      AND NOT EXISTS (SELECT FROM platform.release_activation_preparations p
        WHERE (p.tenant_id,p.environment_id,p.preparation_id)=(g.tenant_id,g.environment_id,g.preparation_id)
          AND north_star_internal.staff_upgrade_plan_preparation(p)
          AND NOT EXISTS (SELECT FROM platform.release_approvals a
            WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(p.tenant_id,p.environment_id,p.preparation_id)
              AND (north_star_internal.staff_attempt_may_have_switched(a)
                OR (a.expires_at>clock_timestamp()
                  AND NOT EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
                    WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id)
                      AND (o.terminal OR o.workflow_disposition='CONSUMED')))))) END
$$;

-- N3: a staff approval the worker never runs again, that nothing has told the
-- owner about. A lapse counts a minute late, so a switch that read its approval
-- just before is recorded first.
CREATE FUNCTION north_star_internal.staff_approval_never_goes_live(a platform.release_approvals)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT a.staff_proof_id IS NOT NULL
    AND NOT north_star_internal.staff_attempt_may_have_switched(a)
    AND NOT north_star_internal.staff_release_ever_live(a.tenant_id,a.environment_id,a.target_release_id)
    AND NOT EXISTS (SELECT FROM platform.staff_activation_give_ups given
      WHERE (given.tenant_id,given.environment_id,given.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id))
    AND (clock_timestamp()>=a.expires_at+interval '1 minute'
      OR EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
        WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id)
          AND (o.terminal OR o.workflow_disposition='CONSUMED'))
      OR EXISTS (SELECT FROM platform.active_release_pointers ptr
        WHERE (ptr.tenant_id,ptr.environment_id,ptr.pointer_id)=(a.tenant_id,a.environment_id,a.expected_pointer_id)
          AND ptr.fence>a.expected_fence))
$$;
REVOKE ALL ON FUNCTION
  north_star_internal.staff_upgrade_plan_preparation(platform.release_activation_preparations),
  north_star_internal.staff_attempt_may_have_switched(platform.release_approvals),
  north_star_internal.staff_release_ever_live(uuid,uuid,uuid),
  north_star_internal.staff_upgrade_never_goes_live(north_star_internal.module_storage_generations),
  north_star_internal.staff_storage_plan_waits(north_star_internal.module_storage_generations),
  north_star_internal.staff_approval_never_goes_live(platform.release_approvals) FROM PUBLIC;

-- 0219's live-root reader; an upgrade the settle step expired is no root.
CREATE OR REPLACE FUNCTION north_star_internal.module_storage_read_kernel_live_roots(
  requested_tenant_id uuid,
  requested_environment_id uuid
)
RETURNS TABLE (release_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT pointer.release_id
    FROM platform.active_release_pointers AS pointer
   WHERE requested_tenant_id IS NOT NULL
     AND requested_environment_id IS NOT NULL
     AND requested_tenant_id =
           nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND requested_environment_id =
           nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND pointer.tenant_id = requested_tenant_id
     AND pointer.environment_id = requested_environment_id
     AND pointer.release_id IS NOT NULL
  UNION
  SELECT preparation.target_release_id
    FROM platform.release_activation_preparations AS preparation
   WHERE requested_tenant_id IS NOT NULL
     AND requested_environment_id IS NOT NULL
     AND requested_tenant_id =
           nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND requested_environment_id =
           nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND preparation.tenant_id = requested_tenant_id
     AND preparation.environment_id = requested_environment_id
     -- STORAGE-RETIRE-2 (review F2): a preparation that can never go live is
     -- no root. Proven from recorded facts only, never from age alone: no
     -- approval exists; its generation is EXPIRED (it can never enter an
     -- attempt) and either lapsed past its own recorded expiry or belongs to
     -- a staff review its author withdrew or that lapsed undecided; and no
     -- activation ever swapped its target in. An approved, pending or
     -- in-flight preparation stays a root. The staff worker expires a
     -- review's generation only under the request rows' lock, after reading
     -- that no approval holds them (staff_review_generation_released below),
     -- and an approval's terms need a PREPARED, unexpired generation, so an
     -- approval cannot land after this clause stops counting it.
     AND NOT (
       NOT EXISTS (
         SELECT 1
           FROM platform.release_approvals AS approval
          WHERE approval.tenant_id = preparation.tenant_id
            AND approval.environment_id = preparation.environment_id
            AND approval.preparation_id = preparation.preparation_id
       )
       AND EXISTS (
         SELECT 1
           FROM north_star_internal.module_storage_generations AS generation
          WHERE generation.tenant_id = preparation.tenant_id
            AND generation.environment_id = preparation.environment_id
            AND generation.preparation_id = preparation.preparation_id
            AND generation.target_release_id = preparation.target_release_id
            AND generation.state = 'EXPIRED'
            AND (
              generation.expires_at <= clock_timestamp()
              -- STORAGE-ON-1: a platform upgrade is expired only by the
              -- settle step, once the company's live fence has moved past it.
              OR north_star_internal.staff_upgrade_plan_preparation(preparation)
              OR EXISTS (
                SELECT 1
                  FROM platform.staff_customize_review_requests AS request
                 WHERE request.tenant_id = preparation.tenant_id
                   AND request.environment_id = preparation.environment_id
                   AND request.preparation_id = preparation.preparation_id
                   AND request.status IN ('PREPARED', 'WITHDRAWN', 'EXPIRED')
                   AND north_star_internal.staff_review_request_spent(request)
              )
            )
       )
       AND NOT EXISTS (
         SELECT 1
           FROM platform.release_activation_history AS history
          WHERE history.tenant_id = preparation.tenant_id
            AND history.environment_id = preparation.environment_id
            AND preparation.target_release_id IN (
              history.to_release_id, history.from_release_id
            )
            AND history.pointer_outcome IN (
              'SWAPPED', 'SWAPPED_THEN_SUPERSEDED', 'AMBIGUOUS'
            )
       )
     )
     AND (
       NOT EXISTS (
         SELECT 1
           FROM platform.release_approvals AS approval
          WHERE approval.tenant_id = preparation.tenant_id
            AND approval.environment_id = preparation.environment_id
            AND approval.preparation_id = preparation.preparation_id
       )
       OR EXISTS (
         SELECT 1
           FROM platform.release_approvals AS approval
          WHERE approval.tenant_id = preparation.tenant_id
            AND approval.environment_id = preparation.environment_id
            AND approval.preparation_id = preparation.preparation_id
            AND NOT EXISTS (
              SELECT 1
                FROM platform.release_activation_attempt_outcomes AS outcome
               WHERE outcome.tenant_id = approval.tenant_id
                 AND outcome.environment_id = approval.environment_id
                 AND outcome.activation_attempt_id =
                       approval.activation_attempt_id
                 AND (
                   outcome.terminal
                   OR outcome.workflow_disposition = 'CONSUMED'
                 )
            )
            AND NOT EXISTS (
              SELECT 1
                FROM platform.release_activation_history AS history
               WHERE history.tenant_id = approval.tenant_id
                 AND history.environment_id = approval.environment_id
                 AND (
                   history.approval_id = approval.approval_id
                   OR history.activation_attempt_id =
                        approval.activation_attempt_id
                 )
                 AND (
                   history.terminal
                   OR history.workflow_disposition = 'CONSUMED'
                 )
            )
       )
     )
     -- BATCH-250C (item 3): a staff review whose approved go-live failed for
     -- good and whose generation the staff worker then expired
     -- (staff_review_generation_released, 0219) is no root. An EXPIRED
     -- generation can never swap (a switch needs it READY_TO_SWAP) and a staff
     -- preparation admits no second approval; the history still keeps a target
     -- that was ever swapped in or out.
     -- STORAGE-ON-1: so is a platform upgrade's (a preparation has one
     -- generation for good, so an EXPIRED one ends every approval of it).
     AND NOT (
       (preparation.staff_review_patch_id IS NOT NULL
         OR north_star_internal.staff_upgrade_plan_preparation(preparation))
       AND EXISTS (
         SELECT 1
           FROM platform.release_approvals AS approval
          WHERE approval.tenant_id = preparation.tenant_id
            AND approval.environment_id = preparation.environment_id
            AND approval.preparation_id = preparation.preparation_id
       )
       AND EXISTS (
         SELECT 1
           FROM north_star_internal.module_storage_generations AS generation
          WHERE generation.tenant_id = preparation.tenant_id
            AND generation.environment_id = preparation.environment_id
            AND generation.preparation_id = preparation.preparation_id
            AND generation.target_release_id = preparation.target_release_id
            AND generation.state = 'EXPIRED'
       )
       AND NOT EXISTS (
         SELECT 1
           FROM platform.release_activation_history AS history
          WHERE history.tenant_id = preparation.tenant_id
            AND history.environment_id = preparation.environment_id
            AND preparation.target_release_id IN (
              history.to_release_id, history.from_release_id
            )
            AND history.pointer_outcome IN (
              'SWAPPED', 'SWAPPED_THEN_SUPERSEDED', 'AMBIGUOUS'
            )
       )
     )
$$;

-- 0207's refusals; the pending-plan clause asks staff_storage_plan_waits.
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
              AND g.permission_id=selected.permission_id)))
      THEN refusal := 'ROLE_NOT_DELEGABLE';
    -- Storage is shared by every target of a live generation: one staged review at a time.
    -- Before staging (no rows yet) a storage change asks it of every plan.
    ELSIF (rc.generation_id IS NOT NULL OR (receipt IS NULL AND coalesce(storage,false))) AND EXISTS (SELECT FROM north_star_internal.module_storage_generations g
        WHERE (g.tenant_id,g.environment_id,g.source_release_id)=(t,e,live.release_id)
          AND g.generation_id IS DISTINCT FROM rc.generation_id AND north_star_internal.staff_storage_plan_waits(g))
      THEN refusal := 'ANOTHER_REVIEW_PENDING'; END IF; END IF;
  RETURN refusal; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.staff_upgrade_refusal(t uuid,e uuid,upgrade uuid,storage boolean,own_generation uuid)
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
        AND g.generation_id IS DISTINCT FROM own_generation AND north_star_internal.staff_storage_plan_waits(g))
    THEN RETURN 'STAFF_UPGRADE_ANOTHER_REVIEW_PENDING'; END IF;
  RETURN NULL; END $$;

-- 0219's settle step, for upgrades and changes without storage too.
CREATE OR REPLACE FUNCTION platform.staff_review_generations_to_release(t uuid,e uuid)
RETURNS TABLE (request_id uuid,generation_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  (SELECT r.request_id,r.generation_id FROM platform.staff_customize_review_requests r
   WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.generation_id IS NOT NULL AND NOT r.generation_released
     -- Review S6: the caller's own company only (its session scope).
     AND t = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND e = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND (north_star_internal.staff_review_request_spent(r)
       OR north_star_internal.staff_review_go_live_failed(t,e,r.generation_id))
   ORDER BY r.updated_at,r.request_id LIMIT 16)
  UNION ALL
  -- STORAGE-ON-1: a platform upgrade's storage has no request.
  (SELECT NULL::uuid,g.generation_id FROM north_star_internal.module_storage_generations g
   WHERE (g.tenant_id,g.environment_id)=(t,e)
     AND t = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND e = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND north_star_internal.staff_upgrade_never_goes_live(g)
   ORDER BY g.generation_number LIMIT 16)
  UNION ALL
  -- STORAGE-ON-1 (review N3): an approved change without storage that can
  -- never go live has no generation; only its author has to be told.
  (SELECT r.request_id,NULL::uuid FROM platform.staff_customize_review_requests r
     JOIN platform.release_approvals a
       ON (a.tenant_id,a.environment_id,a.preparation_id)=(r.tenant_id,r.environment_id,r.preparation_id)
   WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.generation_id IS NULL
     AND t = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND e = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND north_star_internal.staff_approval_never_goes_live(a)
   ORDER BY r.updated_at,r.request_id LIMIT 16)
$$;

CREATE OR REPLACE FUNCTION platform.staff_review_generation_released(t uuid,e uuid,requested uuid,generation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE changed integer; settled integer; BEGIN
  -- Review S6: the caller's own company only (its session scope); an unset
  -- scope answers nothing.
  IF t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id', true), '')::uuid
     OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id', true), '')::uuid THEN
    RETURN false; END IF;
  -- Review S3: a switch holds the company's pointer FOR UPDATE until it
  -- commits (its swap receipt and history with it), so the statements below
  -- read a switch that already holds the pointer as committed. Pointer
  -- before the request rows, as an approval takes them. Round 2, D4: a
  -- session that hangs holding the pointer ends this wait after the switch's
  -- own 5 s (55P03); the worker logs it and its next pass tries again.
  PERFORM set_config('lock_timeout','5s',true);
  PERFORM 1 FROM platform.active_release_pointers ptr
    WHERE (ptr.tenant_id,ptr.environment_id)=(t,e) FOR SHARE;
  -- STORAGE-ON-1 (review N4): a runner inside the attempt holds the
  -- generation's own lock from its first step to its last. Between two steps
  -- it would add a rule after its release was accounted as harmless, so the
  -- settle leaves it for the next pass.
  IF generation IS NOT NULL AND NOT pg_try_advisory_xact_lock(
      hashtext('north-star:module-storage-generation:v1'),hashtext(generation::text)) THEN
    RETURN false; END IF;
  -- STORAGE-ON-1: a platform upgrade the live fence has moved past.
  IF requested IS NULL THEN
    UPDATE north_star_internal.module_storage_generations g SET state='EXPIRED'
     WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation)
       AND north_star_internal.staff_upgrade_never_goes_live(g);
    GET DIAGNOSTICS settled = ROW_COUNT;
    IF settled = 1 THEN
      -- Its last approval, when nothing told the owner how that one ended.
      INSERT INTO platform.staff_activation_give_ups
        (tenant_id,environment_id,activation_attempt_id,failures,reason)
      SELECT a.tenant_id,a.environment_id,a.activation_attempt_id,1,
        'Another change went live before it, so the staff worker closed it.'
        FROM north_star_internal.module_storage_generations g
        JOIN platform.release_approvals a
          ON (a.tenant_id,a.environment_id,a.preparation_id)=(g.tenant_id,g.environment_id,g.preparation_id)
       WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation)
         AND a.staff_proof_id IS NOT NULL
         AND NOT EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
           WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id))
       ORDER BY a.decided_at DESC,a.approval_id LIMIT 1
      ON CONFLICT DO NOTHING; END IF;
    RETURN settled=1; END IF;
  -- STORAGE-ON-1 (review N3): no storage to settle; the author is told.
  IF generation IS NULL THEN
    INSERT INTO platform.staff_activation_give_ups
      (tenant_id,environment_id,activation_attempt_id,failures,reason)
    SELECT a.tenant_id,a.environment_id,a.activation_attempt_id,1,
      CASE WHEN EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
             WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id))
        THEN 'Its go-live ended without switching it on, so the staff worker closed it.'
        WHEN EXISTS (SELECT FROM platform.active_release_pointers ptr
          WHERE (ptr.tenant_id,ptr.environment_id,ptr.pointer_id,ptr.fence)=(a.tenant_id,a.environment_id,a.expected_pointer_id,a.expected_fence))
        THEN 'Its approval lapsed before it went live, so the staff worker closed it.'
        ELSE 'Another change went live before it, so the staff worker closed it.' END
      FROM platform.staff_customize_review_requests r
      JOIN platform.release_approvals a
        ON (a.tenant_id,a.environment_id,a.preparation_id)=(r.tenant_id,r.environment_id,r.preparation_id)
     WHERE (r.tenant_id,r.environment_id,r.request_id)=(t,e,requested) AND r.generation_id IS NULL
       AND north_star_internal.staff_approval_never_goes_live(a)
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS settled = ROW_COUNT;
    RETURN settled=1; END IF;
  PERFORM 1 FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.request_id)=(t,e,requested) FOR UPDATE;
  UPDATE north_star_internal.module_storage_generations g SET state='EXPIRED'
   WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation) AND g.state='PREPARED'
     AND EXISTS (SELECT FROM platform.staff_customize_review_requests r
       WHERE (r.tenant_id,r.environment_id,r.request_id,r.generation_id)=(t,e,requested,generation)
         AND north_star_internal.staff_review_request_spent(r))
     AND NOT EXISTS (SELECT FROM platform.release_approvals a
       WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,g.preparation_id));
  -- Item 3: a storage step running now is neither waited for (it holds only a
  -- key-share lock on the generation row, through its foreign key) nor stopped
  -- by EXPIRED (in-attempt steps check the approval, never this state:
  -- assertApprovedAttempt). What any step changed is read later, under the
  -- storage lock, by the materializer from its step and backfill rows:
  -- unaccounted and named.
  UPDATE north_star_internal.module_storage_generations g SET state='EXPIRED'
   WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation)
     AND g.state IN ('PREPARED','IN_ATTEMPT','RECONCILING','READY_TO_SWAP')
     AND EXISTS (SELECT FROM platform.staff_customize_review_requests r
       WHERE (r.tenant_id,r.environment_id,r.request_id,r.generation_id)=(t,e,requested,generation))
     AND north_star_internal.staff_review_go_live_failed(t,e,generation);
  GET DIAGNOSTICS settled = ROW_COUNT;
  -- Review S5: an approved change the worker settles tells the owner why it
  -- did not go live, in the give-ups the drafting screen shows (a give-up the
  -- worker recorded first keeps its own reason).
  IF settled = 1 THEN
    INSERT INTO platform.staff_activation_give_ups
      (tenant_id,environment_id,activation_attempt_id,failures,reason)
    SELECT a.tenant_id,a.environment_id,a.activation_attempt_id,1,
      CASE WHEN EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
             WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id))
        THEN 'Its go-live ended without switching it on, so the staff worker closed it.'
        WHEN a.expires_at <= clock_timestamp()
        THEN 'Its approval lapsed before it went live, so the staff worker closed it.'
        ELSE 'Another change went live before it, so the staff worker closed it.' END
      FROM north_star_internal.module_storage_generations g
      JOIN platform.release_approvals a
        ON (a.tenant_id,a.environment_id,a.preparation_id)=(g.tenant_id,g.environment_id,g.preparation_id)
     WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation)
       AND a.staff_proof_id IS NOT NULL
    ON CONFLICT DO NOTHING; END IF;
  UPDATE platform.staff_customize_review_requests r SET generation_released=true
   WHERE (r.tenant_id,r.environment_id,r.request_id,r.generation_id)=(t,e,requested,generation)
     AND (north_star_internal.staff_review_request_spent(r)
       OR EXISTS (SELECT FROM platform.release_approvals a
         WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,r.preparation_id)))
     AND NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
       WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation)
         AND g.state NOT IN ('EXPIRED','FAILED','SWAPPED'));
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed=1; END $$;
