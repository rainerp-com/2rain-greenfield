-- STORAGE-RETIRE-2 (review L6): "never live" also asks the activation history.
-- A retired generation's leftovers are accounted as inert only when its target
-- was never an active pointer. The materializer cannot read the activation
-- history (0007 revokes it), so this read-only function returns, for the
-- caller's own trusted scope only, every release the history shows was (or may
-- have been) swapped in. Same scope guards as module_storage_read_kernel_live_roots.
CREATE FUNCTION north_star_internal.module_storage_read_ever_active_releases(
  requested_tenant_id uuid,
  requested_environment_id uuid
)
RETURNS TABLE (release_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT history.to_release_id
    FROM platform.release_activation_history AS history
   WHERE requested_tenant_id IS NOT NULL
     AND requested_environment_id IS NOT NULL
     AND requested_tenant_id =
           nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND requested_environment_id =
           nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND history.tenant_id = requested_tenant_id
     AND history.environment_id = requested_environment_id
     AND history.pointer_outcome IN (
       'SWAPPED', 'SWAPPED_THEN_SUPERSEDED', 'AMBIGUOUS'
     )
  UNION
  -- Review F6: the release a swap replaced was the pointer, even when its
  -- own activation left no history row.
  SELECT history.from_release_id
    FROM platform.release_activation_history AS history
   WHERE requested_tenant_id IS NOT NULL
     AND requested_environment_id IS NOT NULL
     AND requested_tenant_id =
           nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND requested_environment_id =
           nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND history.tenant_id = requested_tenant_id
     AND history.environment_id = requested_environment_id
     AND history.from_release_id IS NOT NULL
     AND history.pointer_outcome IN (
       'SWAPPED', 'SWAPPED_THEN_SUPERSEDED', 'AMBIGUOUS'
     )
  UNION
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
$$;

REVOKE ALL ON FUNCTION
  north_star_internal.module_storage_read_ever_active_releases(uuid, uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  north_star_internal.module_storage_read_ever_active_releases(uuid, uuid)
  TO north_star_module_materializer;

-- STORAGE-RETIRE-2 (review F2): the live-root reader, recreated from its
-- newest body (0033) with one clause.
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
$$;

-- STORAGE-RETIRE-2 (review F2): the staff worker releases a spent review's
-- storage here, no longer by an unlocked UPDATE on the materializer login.
-- The request rows are locked first, as the approval claim trigger (0207
-- staff_review_claim) and a withdrawal lock them; "no approval" is then read
-- by the next statement, after any approval that held the lock committed. So
-- an approval and a lapse never both commit: either the approval wins and the
-- generation stays PREPARED (a root), or the generation is EXPIRED first and
-- the approval's terms refuse it. Everything else is 0207's body.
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
  UPDATE platform.staff_customize_review_requests r SET generation_released=true,updated_at=clock_timestamp()
   WHERE (r.tenant_id,r.environment_id,r.request_id,r.generation_id)=(t,e,requested,generation)
     AND north_star_internal.staff_review_request_spent(r)
     AND NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
       WHERE (g.tenant_id,g.environment_id,g.generation_id)=(t,e,generation)
         AND g.state NOT IN ('EXPIRED','FAILED','SWAPPED'));
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed=1; END $$;
