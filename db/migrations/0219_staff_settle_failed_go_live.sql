-- BATCH-250C (STORAGE-RETIRE-2 review, blocking item 3 and item 6).
--
-- Item 3: a staff review that was approved and whose go-live then failed for
-- good left its generation PREPARED, IN_ATTEMPT, RECONCILING or READY_TO_SWAP
-- from the live release for ever. 0207's predicate then answered every later
-- storage review of that company ANOTHER_REVIEW_PENDING, and only an operator
-- could clear it. The staff worker now settles it in the pass that already
-- releases spent reviews' storage: the generation becomes EXPIRED (it can then
-- never enter an attempt, `loadGeneration`), and the request records that its
-- storage was released. "Failed for good" is read from recorded facts only:
--   * the review's one approval (0163 staff_review_one_approval) is one the
--     worker never runs again: its attempt has a terminal or consumed outcome,
--     a recorded give-up, an expired approval or a live fence that moved;
--   * its attempt has no swap receipt and no outcome other than NOT_ATTEMPTED
--     or NOT_SWAPPED (never AMBIGUOUS); no activation history shows the target
--     swapped in or out; the target is not the live pointer.
-- A staff preparation admits no second approval, and a switch needs its
-- generation READY_TO_SWAP, read again once it holds the pointer
-- (release-activation-service generationStillReady, review round 2 D3), so an
-- EXPIRED generation can never swap.
-- Nothing is dropped; the materializer decides what the expired generation's
-- storage explains (a generation that changed stored tables inside its
-- attempt stays unaccounted and named, see the materializer).
--
-- Item 6: releasing a lapsed review no longer resets the request's updated_at.
-- staff_review_request_open counts a PREPARED request as waiting while
-- updated_at is younger than 23 hours, so the reset made a lapsed request read
-- open again for another 23 hours although it can never be approved.
--
-- Fix round 1 (review S3, S5, S6): both functions answer only the caller's own
-- company (its session scope, as the readers do); settling waits for a switch
-- that holds the pointer; and a settled approval records why it did not go
-- live in the give-ups the drafting screen already shows.
--
-- No grant changes: both functions keep their signatures and 0207's grant to
-- north_star_activation_verifier.

CREATE FUNCTION north_star_internal.staff_review_go_live_failed(
  t uuid, e uuid, generation uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM north_star_internal.module_storage_generations g
      JOIN platform.release_activation_preparations p
        ON (p.tenant_id,p.environment_id,p.preparation_id)=(g.tenant_id,g.environment_id,g.preparation_id)
       AND p.staff_review_patch_id IS NOT NULL
      JOIN platform.release_approvals a
        ON (a.tenant_id,a.environment_id,a.preparation_id)=(g.tenant_id,g.environment_id,g.preparation_id)
     WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation)
       AND g.state IN ('PREPARED','IN_ATTEMPT','RECONCILING','READY_TO_SWAP')
       -- A committed switch is always finished, never settled here.
       AND NOT EXISTS (SELECT FROM platform.release_activation_swap_receipts s
         WHERE s.activation_attempt_id=a.activation_attempt_id)
       AND NOT EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
         WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id)
           AND o.pointer_outcome NOT IN ('NOT_ATTEMPTED','NOT_SWAPPED'))
       -- The worker never runs this attempt again (staff-decisions.ts
       -- runApprovedActivations): a terminal or consumed outcome, a recorded
       -- give-up, an expired approval, or a live fence that moved past it.
       AND (
         EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
           WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id)
             AND (o.terminal OR o.workflow_disposition='CONSUMED'))
         OR EXISTS (SELECT FROM platform.staff_activation_give_ups given
           WHERE (given.tenant_id,given.environment_id,given.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id))
         OR clock_timestamp() >= a.expires_at
         OR NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
           WHERE (ptr.tenant_id,ptr.environment_id,ptr.pointer_id,ptr.fence)=(a.tenant_id,a.environment_id,a.expected_pointer_id,a.expected_fence)))
       AND NOT EXISTS (SELECT FROM platform.release_activation_history h
         WHERE (h.tenant_id,h.environment_id)=(g.tenant_id,g.environment_id)
           AND g.target_release_id IN (h.to_release_id,h.from_release_id)
           AND h.pointer_outcome IN ('SWAPPED','SWAPPED_THEN_SUPERSEDED','AMBIGUOUS'))
       AND NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
         WHERE (ptr.tenant_id,ptr.environment_id)=(g.tenant_id,g.environment_id)
           AND ptr.release_id=g.target_release_id))
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_review_go_live_failed(uuid,uuid,uuid) FROM PUBLIC;

-- 0218's live-root reader, its newest body, with one more clause (item 3).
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
     AND NOT (
       preparation.staff_review_patch_id IS NOT NULL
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

-- 0207's body plus the failed go-lives (item 3).
CREATE OR REPLACE FUNCTION platform.staff_review_generations_to_release(t uuid,e uuid)
RETURNS TABLE (request_id uuid,generation_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.request_id,r.generation_id FROM platform.staff_customize_review_requests r
   WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.generation_id IS NOT NULL AND NOT r.generation_released
     -- Review S6: the caller's own company only (its session scope).
     AND t = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND e = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND (north_star_internal.staff_review_request_spent(r)
       OR north_star_internal.staff_review_go_live_failed(t,e,r.generation_id))
   ORDER BY r.updated_at,r.request_id LIMIT 16
$$;

-- 0218's body; the failed go-live branch added (item 3); updated_at kept (item 6).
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
