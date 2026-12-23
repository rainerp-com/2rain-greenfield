-- STEPS-1, review round 1 (2): the review of a list of steps runs the whole
-- list in a transaction that can never commit (0105: the marker's deferred
-- fence raises at COMMIT), so that the person reads the engines' own answers.
-- A Hand over or Return in such a list needs a person's approval row, and
-- nobody has said yes yet. An approval written beforehand by the issuer would
-- stay behind, so inside that transaction, and only there, the wrapper writes
-- the row itself: it is bound to this very attempt (0105's trigger compares it
-- when it is consumed) and goes back with everything else.
--
-- 0062's body, its only earlier definition, with the block marked STEPS-1.
-- CREATE OR REPLACE keeps the grants: no role may do anything new, and a
-- booking that is kept still needs the issuer's approval.
CREATE OR REPLACE FUNCTION platform.booking_apply(r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE prior numeric := north_star_internal.booking_module_writes(); answer jsonb;
  trial platform.record_writer_attempts; attempted uuid := gen_random_uuid(); BEGIN
  -- STEPS-1: a person's own review, in its own rehearsal, without an approval.
  IF actor->>'approvalGrantId' IS NULL AND actor->>'channel'='UI' AND actor#>>'{executionPrincipal,kind}'='HUMAN' THEN
    SELECT m.* INTO trial FROM platform.record_writer_attempts m
      WHERE m.transaction_id=pg_current_xact_id_if_assigned()
        AND m.mode='rehearsal'
        AND (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid);
    IF FOUND THEN
      INSERT INTO platform.booking_approval_grants (grant_id,tenant_id,environment_id,principal_id,human_id,release_id,
          fence,operation_id,request_key,input,channel,grant_mode,attempt_id,attempt_bound)
        VALUES (attempted,trial.tenant_id,trial.environment_id,trial.principal_id,trial.principal_id,r,
          expected_fence,action,key,booking_apply.input,'UI',trial.mode,trial.attempt_id,true);
      actor := actor || jsonb_build_object('approvalGrantId',attempted); END IF; END IF;
  answer := north_star_internal.booking_apply(r,expected_fence,action,key,input,actor);
  IF north_star_internal.booking_module_writes() <> prior THEN RAISE EXCEPTION 'booking.unexpectedModuleWrite'; END IF;
  RETURN answer;
EXCEPTION WHEN serialization_failure THEN
  IF SQLERRM='booking.endpointChanged' THEN RETURN jsonb_build_object('refused','booking.tryAgain'); END IF;
  RAISE; END $$;
