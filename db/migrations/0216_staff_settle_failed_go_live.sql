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
-- generation READY_TO_SWAP (release-activation-service readiness), so an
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

-- 0207's body plus the failed go-lives (item 3).
CREATE OR REPLACE FUNCTION platform.staff_review_generations_to_release(t uuid,e uuid)
RETURNS TABLE (request_id uuid,generation_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.request_id,r.generation_id FROM platform.staff_customize_review_requests r
   WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.generation_id IS NOT NULL AND NOT r.generation_released
     AND (north_star_internal.staff_review_request_spent(r)
       OR north_star_internal.staff_review_go_live_failed(t,e,r.generation_id))
   ORDER BY r.updated_at,r.request_id LIMIT 16
$$;

-- 0215's body; the failed go-live branch added (item 3); updated_at kept (item 6).
CREATE OR REPLACE FUNCTION platform.staff_review_generation_released(t uuid,e uuid,requested uuid,generation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE changed integer; BEGIN
  PERFORM 1 FROM platform.staff_customize_review_requests r
    WHERE (r.tenant_id,r.environment_id,r.request_id)=(t,e,requested) FOR UPDATE;
  UPDATE north_star_internal.module_storage_generations g SET state='EXPIRED'
   WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation) AND g.state='PREPARED'
     AND EXISTS (SELECT FROM platform.staff_customize_review_requests r
       WHERE (r.tenant_id,r.environment_id,r.request_id,r.generation_id)=(t,e,requested,generation)
         AND north_star_internal.staff_review_request_spent(r))
     AND NOT EXISTS (SELECT FROM platform.release_approvals a
       WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,g.preparation_id));
  -- Item 3: the generation row is locked by this UPDATE, so a storage step of
  -- the (already terminal) attempt that is still finishing either committed
  -- first and is read here, or finds the generation EXPIRED and stops.
  UPDATE north_star_internal.module_storage_generations g SET state='EXPIRED'
   WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation)
     AND g.state IN ('PREPARED','IN_ATTEMPT','RECONCILING','READY_TO_SWAP')
     AND EXISTS (SELECT FROM platform.staff_customize_review_requests r
       WHERE (r.tenant_id,r.environment_id,r.request_id,r.generation_id)=(t,e,requested,generation))
     AND north_star_internal.staff_review_go_live_failed(t,e,generation);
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
