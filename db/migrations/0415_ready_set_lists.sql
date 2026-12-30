-- BOOKS-START-1, slice 3 (docs/execution/packets/BOOKS-START-1.md): a step of a ready-made set may be done with a list that a
-- person gives, by the one job engine of 0410. Its job is begun under the key of the step, so that key tells whether it is done,
-- as the receipt of an act does. Said anew: one inside function; changed by one phrase: opening_bills_read, at the end. No table,
-- right, role or login, and nothing that writes to the ledger.

-- Whether a step with a list is done. Brought in: its job is over and brought something in, or all of it was there. Taken back: nothing that it
-- brought in is left, by whichever door it went; rows that are acts on the company (accounts) may stay where they are used, once
-- the job that takes them back is over. The company is that of the run.
CREATE FUNCTION north_star_internal.ready_set_list_done(run uuid,step jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH own AS (SELECT b.* FROM platform.bulk_jobs b JOIN platform.ready_set_runs r USING (tenant_id,environment_id,company_id)
      WHERE (b.tenant_id,b.environment_id,r.run_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),run)
        AND b.start_key IN ((step->>'request')::uuid,(step#>>'{undoes,request}')::uuid)
        AND b.owner_principal_id IN (SELECT v.principal_id FROM platform.ready_set_versions v
          WHERE (v.tenant_id,v.environment_id,v.run_id)=(b.tenant_id,b.environment_id,run) AND v.state IN ('agreed','back')))
  SELECT CASE WHEN step ? 'undoes' THEN
      EXISTS (SELECT FROM own b WHERE b.start_key=(step->>'request')::uuid AND b.undo_of IS NOT NULL AND b.state IN ('stopped','done')
        AND (step#>>'{list,act}'='true' OR b.done=b.total))
      OR EXISTS (SELECT FROM own b WHERE b.start_key=(step#>>'{undoes,request}')::uuid AND b.undo_of IS NULL AND b.emptied_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.bulk_job_records x WHERE (x.tenant_id,x.environment_id,x.job_id,x.state)=(b.tenant_id,b.environment_id,b.job_id,'done')
          AND NOT EXISTS (SELECT FROM platform.bulk_jobs u JOIN platform.bulk_job_records y USING (tenant_id,environment_id,job_id)
            WHERE (u.tenant_id,u.environment_id,u.undo_of,y.record_id,y.state)=(b.tenant_id,b.environment_id,b.job_id,x.record_id,'done'))))
    ELSE EXISTS (SELECT FROM own b WHERE b.start_key=(step->>'request')::uuid AND b.undo_of IS NULL AND b.state IN ('stopped','done')
      AND (b.done>0 OR b.skipped=b.total)) END
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_list_done(uuid,jsonb) FROM PUBLIC;

-- Whether a step of a plan did its act: the receipt under its key, or, for a step with a list, the job begun under its key;
-- left by somebody who gave a yes in this very run.
CREATE OR REPLACE FUNCTION north_star_internal.ready_set_step_done(run uuid,step jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT step ? 'request' AND CASE WHEN step ? 'list' THEN north_star_internal.ready_set_list_done(run,step)
    ELSE EXISTS (SELECT FROM platform.semantic_operation_receipts r
    WHERE (r.tenant_id,r.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND r.idempotency_key=(step->>'request')::uuid AND r.action_id=step->>'operation'
      AND r.principal_id IN (SELECT v.principal_id FROM platform.ready_set_versions v
        WHERE (v.tenant_id,v.environment_id,v.run_id)=(r.tenant_id,r.environment_id,run) AND v.state IN ('agreed','back'))) END
$$;

-- A set opens the pages of old papers before the company has books. `opening_bills_read` (0309, 0413) asked the business day of
-- such a company too once PostgreSQL kept one plan for it, from about its sixth call in a session, and failed. It is asked only
-- where there are books; for every company with books the answer is the same as before.
DO $$ DECLARE said text; was text := 'north_star_internal.ledger_business_day(c,clock_timestamp())'; BEGIN
  said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
    WHERE p.pronamespace = 'platform'::regnamespace AND p.proname = 'opening_bills_read'));
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'BOOKS-START-1: opening_bills_read is not the text this change was written for'; END IF;
  EXECUTE replace(said, was, 'CASE WHEN books.company_id IS NOT NULL THEN ' || was || ' END'); END $$;
